import { beforeEach, describe, expect, it, vi } from "vitest";

// This file exists specifically to cover the Finding 1 regression fix in
// subscribeToCategories: a single denied/failed listmate ("mate") chunk
// must not take down the entire categories subscription. That fix lives
// entirely inside catalog.real.js's aggregation logic, which is NOT
// reachable from CatalogContext.test.jsx — that file mocks
// `subscribeToCategories` wholesale, bypassing the real chunking/emit
// code path completely. To exercise the actual fixed code, we mock
// firebase/firestore's primitives directly, the same way src/firebase.test.js
// already does for firebase.js.
vi.mock("firebase/firestore", () => ({
  collection: vi.fn((db, path) => ({ __type: "collection", path })),
  where: vi.fn((field, op, value) => ({ field, op, value })),
  query: vi.fn((col, whereClause) => ({ col, whereClause })),
  onSnapshot: vi.fn(),
  addDoc: vi.fn(),
  deleteDoc: vi.fn(),
  doc: vi.fn(),
  serverTimestamp: vi.fn(),
  updateDoc: vi.fn(),
  writeBatch: vi.fn(),
}));
vi.mock("../firebase", () => ({ getFirebaseDb: vi.fn(() => ({})) }));

import { onSnapshot } from "firebase/firestore";
import { subscribeToCategories } from "./catalog.real";

function docSnapshot(docs) {
  return {
    docs: docs.map(({ id, ...data }) => ({ id, data: () => data })),
  };
}

function findSnapshotCall(matcher) {
  const call = onSnapshot.mock.calls.find(([q]) => matcher(q.whereClause));
  if (!call) throw new Error("no matching onSnapshot call found");
  const [, onNext, onError] = call;
  return { onNext, onError };
}

beforeEach(() => {
  onSnapshot.mockReset();
  onSnapshot.mockImplementation(() => () => {});
});

describe("catalog.real subscribeToCategories mate-chunk resilience", () => {
  it("still emits own+system categories when a mate chunk's onSnapshot fails, without calling the shared onError", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    subscribeToCategories("uid1", ["mate1"], onNext, onError);

    const own = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==",
    );
    const system = findSnapshotCall((w) => w.field === "isSystem");
    const mate = findSnapshotCall((w) => w.op === "in");

    own.onNext(
      docSnapshot([
        { id: "own1", name: "Own", createdBy: "uid1", isSystem: false },
      ]),
    );
    system.onNext(docSnapshot([{ id: "sys1", name: "Sys", isSystem: true }]));
    // Simulate the mate chunk's query being denied (e.g. permission-denied
    // because that listmate's listMateUids field hasn't synced yet).
    mate.onError(new Error("permission-denied"));

    expect(onNext).toHaveBeenCalledWith([
      { id: "own1", name: "Own", createdBy: "uid1", isSystem: false },
      { id: "sys1", name: "Sys", isSystem: true },
    ]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("still emits once the mate chunk later recovers after having failed", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    subscribeToCategories("uid1", ["mate1"], onNext, onError);

    const own = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==",
    );
    const system = findSnapshotCall((w) => w.field === "isSystem");
    const mate = findSnapshotCall((w) => w.op === "in");

    own.onNext(docSnapshot([]));
    system.onNext(docSnapshot([]));
    mate.onError(new Error("permission-denied"));
    onNext.mockClear();

    mate.onNext(
      docSnapshot([
        { id: "mate1cat", name: "Mate", createdBy: "mate1", isSystem: false },
      ]),
    );

    expect(onNext).toHaveBeenCalledWith([
      { id: "mate1cat", name: "Mate", createdBy: "mate1", isSystem: false },
    ]);
  });

  it("still propagates a failure of the reader's own chunk to the shared onError (unlike a mate chunk failure)", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    subscribeToCategories("uid1", ["mate1"], onNext, onError);

    const own = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==",
    );
    const ownFailure = new Error("permission-denied");

    own.onError(ownFailure);

    expect(onError).toHaveBeenCalledWith(ownFailure);
  });

  it("still propagates a failure of the system chunk to the shared onError", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    subscribeToCategories("uid1", ["mate1"], onNext, onError);

    const system = findSnapshotCall((w) => w.field === "isSystem");
    const systemFailure = new Error("permission-denied");

    system.onError(systemFailure);

    expect(onError).toHaveBeenCalledWith(systemFailure);
  });
});
