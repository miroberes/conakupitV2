import { beforeEach, describe, expect, it, vi } from "vitest";

// This file exists specifically to cover subscribeToCategories's
// per-listmate query isolation: one listmate's denied/failed query must
// not take down the entire categories subscription, and must not affect
// any OTHER listmate's data either. That logic lives entirely inside
// catalog.real.js's aggregation code, which is NOT reachable from
// CatalogContext.test.jsx — that file mocks `subscribeToCategories`
// wholesale, bypassing the real query/emit code path completely. To
// exercise the actual code, we mock firebase/firestore's primitives
// directly, the same way src/firebase.test.js already does for firebase.js.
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

describe("catalog.real subscribeToCategories per-listmate query isolation", () => {
  it("queries each listmate individually, not batched into one `in` query", () => {
    subscribeToCategories("uid1", ["mate1", "mate2"], vi.fn(), vi.fn());

    const inQueries = onSnapshot.mock.calls.filter(
      ([q]) => q.whereClause.op === "in",
    );
    expect(inQueries).toHaveLength(0);

    const mate1 = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==" && w.value === "mate1",
    );
    const mate2 = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==" && w.value === "mate2",
    );
    expect(mate1).toBeTruthy();
    expect(mate2).toBeTruthy();
  });

  it("still emits own+system categories when one listmate's query fails, without calling the shared onError", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    subscribeToCategories("uid1", ["mate1"], onNext, onError);

    const own = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==" && w.value === "uid1",
    );
    const system = findSnapshotCall((w) => w.field === "isSystem");
    const mate = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==" && w.value === "mate1",
    );

    own.onNext(
      docSnapshot([
        { id: "own1", name: "Own", createdBy: "uid1", isSystem: false },
      ]),
    );
    system.onNext(docSnapshot([{ id: "sys1", name: "Sys", isSystem: true }]));
    // Simulate this listmate's query being denied (e.g. permission-denied
    // because their own listMateUids field hasn't synced yet).
    mate.onError(new Error("permission-denied"));

    expect(onNext).toHaveBeenCalledWith([
      { id: "own1", name: "Own", createdBy: "uid1", isSystem: false },
      { id: "sys1", name: "Sys", isSystem: true },
    ]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("one listmate's denied query does not block another listmate's otherwise-authorized categories", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    subscribeToCategories("uid1", ["mate1", "mate2"], onNext, onError);

    const own = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==" && w.value === "uid1",
    );
    const system = findSnapshotCall((w) => w.field === "isSystem");
    const mate1 = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==" && w.value === "mate1",
    );
    const mate2 = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==" && w.value === "mate2",
    );

    own.onNext(docSnapshot([]));
    system.onNext(docSnapshot([]));
    // mate1 hasn't synced their listMateUids yet — their query is denied.
    mate1.onError(new Error("permission-denied"));
    // mate2 IS synced, and has a category readable to uid1.
    mate2.onNext(
      docSnapshot([
        { id: "mate2cat", name: "Mate2", createdBy: "mate2", isSystem: false },
      ]),
    );

    expect(onNext).toHaveBeenCalledWith([
      { id: "mate2cat", name: "Mate2", createdBy: "mate2", isSystem: false },
    ]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("still emits once a failed listmate query later recovers", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    subscribeToCategories("uid1", ["mate1"], onNext, onError);

    const own = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==" && w.value === "uid1",
    );
    const system = findSnapshotCall((w) => w.field === "isSystem");
    const mate = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==" && w.value === "mate1",
    );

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

  it("still propagates a failure of the reader's own query to the shared onError (unlike a listmate query failure)", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    subscribeToCategories("uid1", ["mate1"], onNext, onError);

    const own = findSnapshotCall(
      (w) => w.field === "createdBy" && w.op === "==" && w.value === "uid1",
    );
    const ownFailure = new Error("permission-denied");

    own.onError(ownFailure);

    expect(onError).toHaveBeenCalledWith(ownFailure);
  });

  it("still propagates a failure of the system query to the shared onError", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    subscribeToCategories("uid1", ["mate1"], onNext, onError);

    const system = findSnapshotCall((w) => w.field === "isSystem");
    const systemFailure = new Error("permission-denied");

    system.onError(systemFailure);

    expect(onError).toHaveBeenCalledWith(systemFailure);
  });
});
