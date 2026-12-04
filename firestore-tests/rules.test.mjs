import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  deleteField,
  deleteDoc,
  serverTimestamp,
  where,
  increment,
  FieldPath,
  writeBatch,
} from "firebase/firestore";
import { beforeAll, afterAll, beforeEach, describe, expect, it } from "vitest";

let testEnv;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "demo-conakupit-rules-test",
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
      host: "127.0.0.1",
      port: 8080,
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

const OWNER = "owner-uid";
const MEMBER = "member-uid";
const OTHER = "other-uid";
const ADMIN = "admin-uid";

async function seed(setupFn) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setupFn(context.firestore());
  });
}

describe("lists/{listId} update rule — ownerId hijack (bug_003)", () => {
  const LIST_ID = "list-1";

  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "lists", LIST_ID), {
        listName: "Nákup",
        listSlug: "nakup",
        ownerId: OWNER,
        members: [OWNER, MEMBER],
        sharedWith: { [MEMBER]: true },
        createdAt: serverTimestamp(),
      });
    });
  });

  it("blocks a non-owner member from rewriting ownerId to themselves", async () => {
    const memberDb = testEnv.authenticatedContext(MEMBER).firestore();
    await assertFails(
      updateDoc(doc(memberDb, "lists", LIST_ID), { ownerId: MEMBER }),
    );
  });

  it("blocks a non-owner member from renaming the list", async () => {
    const memberDb = testEnv.authenticatedContext(MEMBER).firestore();
    await assertFails(
      updateDoc(doc(memberDb, "lists", LIST_ID), { listName: "Hijacked" }),
    );
  });

  it("blocks a non-owner member from changing listSlug", async () => {
    const memberDb = testEnv.authenticatedContext(MEMBER).firestore();
    await assertFails(
      updateDoc(doc(memberDb, "lists", LIST_ID), { listSlug: "hijacked" }),
    );
  });

  it("allows the owner to rename the list and toggle notesEnabled", async () => {
    const ownerDb = testEnv.authenticatedContext(OWNER).firestore();
    await assertSucceeds(
      updateDoc(doc(ownerDb, "lists", LIST_ID), {
        listName: "Nová Nákup",
        listSlug: "nova-nakup",
        notesEnabled: false,
      }),
    );
  });

  it("still allows a member to leave the list (self-leave)", async () => {
    const memberDb = testEnv.authenticatedContext(MEMBER).firestore();
    await assertSucceeds(
      updateDoc(doc(memberDb, "lists", LIST_ID), {
        members: [OWNER],
        [`sharedWith.${MEMBER}`]: deleteField(),
      }),
    );
  });

  it("blocks a non-owner member from adding themselves to sharedWith without leaving", async () => {
    const memberDb = testEnv.authenticatedContext(MEMBER).firestore();
    await assertFails(
      updateDoc(doc(memberDb, "lists", LIST_ID), {
        members: [OWNER, MEMBER, OTHER],
      }),
    );
  });
});

describe("catalogCategories/{categoryId} update rule — isSystem/createdBy escalation (bug_004)", () => {
  const CATEGORY_ID = "cat-1";

  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "catalogCategories", CATEGORY_ID), {
        name: "Mliečne",
        createdBy: MEMBER,
        isSystem: false,
        createdAt: serverTimestamp(),
      });
      // isAdmin() calls get() on users/{request.auth.uid}; that get() throws
      // (denying the whole rule) if the doc doesn't exist, so every uid used
      // below needs a users/ doc — not just the admin.
      await setDoc(doc(db, "users", MEMBER), { email: "m@m.com" });
      await setDoc(doc(db, "users", ADMIN), {
        email: "a@a.com",
        role: "admin",
      });
    });
  });

  it("blocks a non-admin owner from promoting their own category to isSystem", async () => {
    const memberDb = testEnv.authenticatedContext(MEMBER).firestore();
    await assertFails(
      updateDoc(doc(memberDb, "catalogCategories", CATEGORY_ID), {
        isSystem: true,
      }),
    );
  });

  it("blocks a non-admin owner from reassigning createdBy to another uid", async () => {
    const memberDb = testEnv.authenticatedContext(MEMBER).firestore();
    await assertFails(
      updateDoc(doc(memberDb, "catalogCategories", CATEGORY_ID), {
        createdBy: OTHER,
      }),
    );
  });

  it("still allows a non-admin owner to rename their own category", async () => {
    const memberDb = testEnv.authenticatedContext(MEMBER).firestore();
    await assertSucceeds(
      updateDoc(doc(memberDb, "catalogCategories", CATEGORY_ID), {
        name: "Mliečne výrobky",
      }),
    );
  });

  it("allows an admin to promote a category to isSystem", async () => {
    const adminDb = testEnv.authenticatedContext(ADMIN).firestore();
    await assertSucceeds(
      updateDoc(doc(adminDb, "catalogCategories", CATEGORY_ID), {
        isSystem: true,
      }),
    );
  });
});

describe("listSends/{sendId} rules", () => {
  const SEND_ID = "send-1";
  const FROM = "sender-uid";
  const TO = "recipient-uid";
  const FROM_EMAIL = "from@example.com";
  const TO_EMAIL = "recipient@example.com";

  function basePendingSend(overrides = {}) {
    return {
      fromUid: FROM,
      fromNickname: "alice",
      toEmailKey: TO_EMAIL,
      listName: "Nákup",
      items: [{ text: "Mlieko", categoryName: null }],
      status: "pending",
      createdAt: serverTimestamp(),
      respondedAt: null,
      ...overrides,
    };
  }

  it("allows the sender to create a pending send to someone else", async () => {
    const senderDb = testEnv
      .authenticatedContext(FROM, { email: FROM_EMAIL })
      .firestore();
    await assertSucceeds(
      setDoc(doc(senderDb, "listSends", SEND_ID), basePendingSend()),
    );
  });

  it("blocks creating a send addressed to yourself", async () => {
    const senderDb = testEnv
      .authenticatedContext(FROM, { email: FROM_EMAIL })
      .firestore();
    await assertFails(
      setDoc(
        doc(senderDb, "listSends", SEND_ID),
        basePendingSend({ toEmailKey: FROM_EMAIL }),
      ),
    );
  });

  it("blocks creating a send that impersonates a different sender", async () => {
    const senderDb = testEnv
      .authenticatedContext(FROM, { email: FROM_EMAIL })
      .firestore();
    await assertFails(
      setDoc(
        doc(senderDb, "listSends", SEND_ID),
        basePendingSend({ fromUid: OTHER }),
      ),
    );
  });

  it("blocks creating a send that isn't pending", async () => {
    const senderDb = testEnv
      .authenticatedContext(FROM, { email: FROM_EMAIL })
      .firestore();
    await assertFails(
      setDoc(
        doc(senderDb, "listSends", SEND_ID),
        basePendingSend({ status: "accepted" }),
      ),
    );
  });

  describe("with a pending send seeded", () => {
    beforeEach(async () => {
      await seed(async (db) => {
        await setDoc(doc(db, "listSends", SEND_ID), basePendingSend());
      });
    });

    it("lets the recipient accept it", async () => {
      const recipientDb = testEnv
        .authenticatedContext(TO, { email: TO_EMAIL })
        .firestore();
      await assertSucceeds(
        updateDoc(doc(recipientDb, "listSends", SEND_ID), {
          status: "accepted",
          respondedAt: serverTimestamp(),
        }),
      );
    });

    it("lets the recipient decline it", async () => {
      const recipientDb = testEnv
        .authenticatedContext(TO, { email: TO_EMAIL })
        .firestore();
      await assertSucceeds(
        updateDoc(doc(recipientDb, "listSends", SEND_ID), {
          status: "declined",
          respondedAt: serverTimestamp(),
        }),
      );
    });

    it("blocks the sender from responding to their own send", async () => {
      const senderDb = testEnv
        .authenticatedContext(FROM, { email: FROM_EMAIL })
        .firestore();
      await assertFails(
        updateDoc(doc(senderDb, "listSends", SEND_ID), {
          status: "accepted",
          respondedAt: serverTimestamp(),
        }),
      );
    });

    it("blocks a third party from reading the send", async () => {
      const otherDb = testEnv.authenticatedContext(OTHER).firestore();
      await assertFails(getDoc(doc(otherDb, "listSends", SEND_ID)));
    });

    it("blocks the recipient from altering the item snapshot when responding", async () => {
      const recipientDb = testEnv
        .authenticatedContext(TO, { email: TO_EMAIL })
        .firestore();
      await assertFails(
        updateDoc(doc(recipientDb, "listSends", SEND_ID), {
          status: "accepted",
          respondedAt: serverTimestamp(),
          items: [],
        }),
      );
    });
  });

  describe("shape validation on create", () => {
    it("blocks a send with listName as a non-string", async () => {
      const senderDb = testEnv
        .authenticatedContext(FROM, { email: FROM_EMAIL })
        .firestore();
      await assertFails(
        setDoc(
          doc(senderDb, "listSends", SEND_ID),
          basePendingSend({ listName: { foo: "bar" } }),
        ),
      );
    });

    it("blocks a send with listName as a number", async () => {
      const senderDb = testEnv
        .authenticatedContext(FROM, { email: FROM_EMAIL })
        .firestore();
      await assertFails(
        setDoc(
          doc(senderDb, "listSends", SEND_ID),
          basePendingSend({ listName: 123 }),
        ),
      );
    });

    it("blocks a send with fromNickname as a non-string", async () => {
      const senderDb = testEnv
        .authenticatedContext(FROM, { email: FROM_EMAIL })
        .firestore();
      await assertFails(
        setDoc(
          doc(senderDb, "listSends", SEND_ID),
          basePendingSend({ fromNickname: { foo: "bar" } }),
        ),
      );
    });

    it("blocks a send with items not a list", async () => {
      const senderDb = testEnv
        .authenticatedContext(FROM, { email: FROM_EMAIL })
        .firestore();
      await assertFails(
        setDoc(
          doc(senderDb, "listSends", SEND_ID),
          basePendingSend({ items: { foo: "bar" } }),
        ),
      );
    });

    it("blocks a send with more than 500 items", async () => {
      const senderDb = testEnv
        .authenticatedContext(FROM, { email: FROM_EMAIL })
        .firestore();
      const tooManyItems = Array(501).fill({ text: "item" });
      await assertFails(
        setDoc(
          doc(senderDb, "listSends", SEND_ID),
          basePendingSend({ items: tooManyItems }),
        ),
      );
    });

    it("blocks a send with respondedAt not null on create", async () => {
      const senderDb = testEnv
        .authenticatedContext(FROM, { email: FROM_EMAIL })
        .firestore();
      await assertFails(
        setDoc(
          doc(senderDb, "listSends", SEND_ID),
          basePendingSend({ respondedAt: serverTimestamp() }),
        ),
      );
    });

    it("allows a valid send with exactly 500 items", async () => {
      const senderDb = testEnv
        .authenticatedContext(FROM, { email: FROM_EMAIL })
        .firestore();
      const exactItems = Array(500).fill({ text: "item" });
      await assertSucceeds(
        setDoc(
          doc(senderDb, "listSends", SEND_ID),
          basePendingSend({ items: exactItems }),
        ),
      );
    });
  });

  it("rejects create when toEmailKey equals the caller's own token email", async () => {
    const db = testEnv
      .authenticatedContext(FROM, { email: "from@example.com" })
      .firestore();
    await assertFails(
      setDoc(doc(db, "listSends", "send-self"), {
        fromUid: FROM,
        fromNickname: "from",
        toEmailKey: "from@example.com",
        listName: "Nákup",
        items: [],
        status: "pending",
        createdAt: serverTimestamp(),
        respondedAt: null,
      }),
    );
  });
});

describe("users/{uid} read rules — enumeration lockdown", () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "users", "u-alice"), {
        email: "alice@example.com",
        nickname: "alice",
      });
    });
  });

  it("allows an authenticated get by exact uid", async () => {
    const db = testEnv.authenticatedContext("someone").firestore();
    await assertSucceeds(getDoc(doc(db, "users", "u-alice")));
  });

  it("denies a collection query (list) by any authenticated user", async () => {
    const db = testEnv.authenticatedContext("someone").firestore();
    await assertFails(
      getDocs(
        query(
          collection(db, "users"),
          where("email", "==", "alice@example.com"),
        ),
      ),
    );
  });

  it("denies an unfiltered collection list", async () => {
    const db = testEnv.authenticatedContext("someone").firestore();
    await assertFails(getDocs(collection(db, "users")));
  });
});

describe("nicknames/{key} — no enumeration", () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "nicknames", "alice"), { uid: "u-alice" });
    });
  });

  it("allows an authenticated get by exact key", async () => {
    const db = testEnv.authenticatedContext("someone").firestore();
    await assertSucceeds(getDoc(doc(db, "nicknames", "alice")));
  });

  it("denies an unfiltered collection list", async () => {
    const db = testEnv.authenticatedContext("someone").firestore();
    await assertFails(getDocs(collection(db, "nicknames")));
  });

  it("denies a filtered collection query", async () => {
    const db = testEnv.authenticatedContext("someone").firestore();
    await assertFails(
      getDocs(
        query(collection(db, "nicknames"), where("uid", "==", "u-alice")),
      ),
    );
  });
});

describe("listInvites/{inviteId} rules", () => {
  const LIST_ID = "list-inv-1";
  const OWNER_UID = "owner-inv";
  const OWNER_EMAIL = "owner@example.com";
  const INVITEE_EMAIL = "invitee@example.com";
  const INVITE_ID = `${LIST_ID}_${INVITEE_EMAIL}`;

  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "lists", LIST_ID), {
        listName: "Nákup",
        listSlug: "nakup",
        ownerId: OWNER_UID,
        members: [OWNER_UID],
        sharedWith: {},
        createdAt: serverTimestamp(),
      });
    });
  });

  const validInvite = () => ({
    listId: LIST_ID,
    listName: "Nákup",
    fromUid: OWNER_UID,
    fromNickname: "owner",
    toEmailKey: INVITEE_EMAIL,
    status: "pending",
    createdAt: serverTimestamp(),
    respondedAt: null,
  });

  it("lets the list owner create a well-formed invite", async () => {
    const db = testEnv
      .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
      .firestore();
    await assertSucceeds(
      setDoc(doc(db, "listInvites", INVITE_ID), validInvite()),
    );
  });

  it("rejects a non-owner creating an invite", async () => {
    const db = testEnv
      .authenticatedContext("stranger", { email: "s@example.com" })
      .firestore();
    await assertFails(
      setDoc(doc(db, "listInvites", INVITE_ID), {
        ...validInvite(),
        fromUid: "stranger",
      }),
    );
  });

  it("rejects an invite whose id does not equal listId_toEmailKey", async () => {
    const db = testEnv
      .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
      .firestore();
    await assertFails(
      setDoc(
        doc(db, "listInvites", `${LIST_ID}_wrong@example.com`),
        validInvite(),
      ),
    );
  });

  it("rejects a self-invite (toEmailKey == caller token email)", async () => {
    const db = testEnv
      .authenticatedContext(OWNER_UID, { email: INVITEE_EMAIL })
      .firestore();
    await assertFails(setDoc(doc(db, "listInvites", INVITE_ID), validInvite()));
  });

  it("rejects create with status != pending", async () => {
    const db = testEnv
      .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
      .firestore();
    await assertFails(
      setDoc(doc(db, "listInvites", INVITE_ID), {
        ...validInvite(),
        status: "accepted",
      }),
    );
  });

  describe("with a pending invite present", () => {
    beforeEach(async () => {
      await seed(async (db) => {
        await setDoc(doc(db, "listInvites", INVITE_ID), {
          ...validInvite(),
          createdAt: serverTimestamp(),
        });
      });
    });

    it("lets the addressee read it by matching token email", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertSucceeds(getDoc(doc(db, "listInvites", INVITE_ID)));
    });

    it("lets the sender read it", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertSucceeds(getDoc(doc(db, "listInvites", INVITE_ID)));
    });

    it("denies read to an unrelated user", async () => {
      const db = testEnv
        .authenticatedContext("nobody", { email: "nobody@example.com" })
        .firestore();
      await assertFails(getDoc(doc(db, "listInvites", INVITE_ID)));
    });

    it("lets the addressee query pending invites for their own email", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertSucceeds(
        getDocs(
          query(
            collection(db, "listInvites"),
            where("toEmailKey", "==", INVITEE_EMAIL),
            where("status", "==", "pending"),
          ),
        ),
      );
    });

    it("denies a query for someone else's email", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertFails(
        getDocs(
          query(
            collection(db, "listInvites"),
            where("toEmailKey", "==", "someone.else@example.com"),
          ),
        ),
      );
    });

    it("lets the owner query their list's invites scoped by fromUid (deleteList cascade)", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertSucceeds(
        getDocs(
          query(
            collection(db, "listInvites"),
            where("listId", "==", LIST_ID),
            where("fromUid", "==", OWNER_UID),
          ),
        ),
      );
    });

    it("denies an unscoped where(listId) query — the read rule needs fromUid/toEmailKey", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertFails(
        getDocs(
          query(collection(db, "listInvites"), where("listId", "==", LIST_ID)),
        ),
      );
    });

    it("lets the addressee accept (pending -> accepted, status+respondedAt only)", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertSucceeds(
        updateDoc(doc(db, "listInvites", INVITE_ID), {
          status: "accepted",
          respondedAt: serverTimestamp(),
        }),
      );
    });

    it("rejects the addressee changing any other field", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertFails(
        updateDoc(doc(db, "listInvites", INVITE_ID), {
          status: "accepted",
          fromUid: "invitee-uid",
        }),
      );
    });

    it("rejects a non-addressee updating status", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertFails(
        updateDoc(doc(db, "listInvites", INVITE_ID), { status: "declined" }),
      );
    });

    it("lets the sender delete their own invite (deleteList cascade)", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertSucceeds(deleteDoc(doc(db, "listInvites", INVITE_ID)));
    });

    it("denies the addressee deleting the invite", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertFails(deleteDoc(doc(db, "listInvites", INVITE_ID)));
    });
  });

  describe("re-inviting after a decline", () => {
    beforeEach(async () => {
      await seed(async (db) => {
        await setDoc(doc(db, "listInvites", INVITE_ID), {
          ...validInvite(),
          status: "declined",
          respondedAt: serverTimestamp(),
        });
      });
    });

    it("rejects the owner overwriting the declined doc via setDoc (routes through update)", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertFails(
        setDoc(doc(db, "listInvites", INVITE_ID), validInvite()),
      );
    });

    it("lets the owner find the declined doc via the fromUid-scoped query (no status filter)", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertSucceeds(
        getDocs(
          query(
            collection(db, "listInvites"),
            where("listId", "==", LIST_ID),
            where("fromUid", "==", OWNER_UID),
          ),
        ),
      );
    });

    it("lets the owner delete the declined doc then create a fresh pending one", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertSucceeds(deleteDoc(doc(db, "listInvites", INVITE_ID)));
      await assertSucceeds(
        setDoc(doc(db, "listInvites", INVITE_ID), validInvite()),
      );
    });
  });
});

describe("lists/{listId} update — self-join via invite", () => {
  const LIST_ID = "list-join-1";
  const OWNER_UID = "owner-join";
  const JOINER_UID = "joiner-uid";
  const JOINER_EMAIL = "joiner@example.com";
  const INVITE_ID = `${LIST_ID}_${JOINER_EMAIL}`;

  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "lists", LIST_ID), {
        listName: "Nákup",
        listSlug: "nakup",
        ownerId: OWNER_UID,
        members: [OWNER_UID],
        sharedWith: {},
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, "listInvites", INVITE_ID), {
        listId: LIST_ID,
        listName: "Nákup",
        fromUid: OWNER_UID,
        fromNickname: "owner",
        toEmailKey: JOINER_EMAIL,
        status: "pending",
        createdAt: serverTimestamp(),
        respondedAt: null,
      });
    });
  });

  const joinerDb = () =>
    testEnv
      .authenticatedContext(JOINER_UID, { email: JOINER_EMAIL })
      .firestore();

  it("lets the addressee add exactly themselves to members + sharedWith", async () => {
    await assertSucceeds(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID],
        sharedWith: { [JOINER_UID]: true },
      }),
    );
  });

  it("rejects the join when the invite is not pending", async () => {
    await seed(async (db) => {
      await updateDoc(doc(db, "listInvites", INVITE_ID), {
        status: "accepted",
      });
    });
    await assertFails(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID],
        sharedWith: { [JOINER_UID]: true },
      }),
    );
  });

  it("rejects the join when there is no invite for that email", async () => {
    const otherDb = testEnv
      .authenticatedContext("no-invite-uid", { email: "noinvite@example.com" })
      .firestore();
    await assertFails(
      updateDoc(doc(otherDb, "lists", LIST_ID), {
        members: [OWNER_UID, "no-invite-uid"],
        sharedWith: { "no-invite-uid": true },
      }),
    );
  });

  it("rejects adding another uid alongside self", async () => {
    await assertFails(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID, "smuggled-uid"],
        sharedWith: { [JOINER_UID]: true },
      }),
    );
  });

  it("rejects touching another field during the join", async () => {
    await assertFails(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID],
        sharedWith: { [JOINER_UID]: true },
        listName: "Hijacked",
      }),
    );
  });

  it("rejects the join when the invite fromUid is not the list owner", async () => {
    await seed(async (db) => {
      await updateDoc(doc(db, "listInvites", INVITE_ID), {
        fromUid: "someone-else",
      });
    });
    await assertFails(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID],
        sharedWith: { [JOINER_UID]: true },
      }),
    );
  });

  it("rejects a join whose members diff also removes an existing member", async () => {
    await assertFails(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [JOINER_UID],
        sharedWith: { [JOINER_UID]: true },
      }),
    );
  });

  it("rejects the self-join branch when the caller is already a member", async () => {
    await seed(async (db) => {
      await updateDoc(doc(db, "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID],
      });
    });
    await assertFails(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID],
        sharedWith: { [JOINER_UID]: true },
      }),
    );
  });
});

describe("lists/{listId}/items — counter (supplement) writes", () => {
  const LIST_ID = "counter-list";
  const OWNER_ITEM = "supp-owner";
  const LEGACY_ITEM = "supp-legacy";
  const MEMBER_ITEM = "supp-member";
  const DAY = "2026-12-04";
  const OTHER_DAY = "2026-12-03";
  const history = (day) => new FieldPath("history", day);

  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "lists", LIST_ID), {
        listName: "Vitamíny",
        listSlug: "vitaminy",
        listType: "counter",
        ownerId: OWNER,
        members: [OWNER, MEMBER],
        sharedWith: { [MEMBER]: true },
        createdAt: serverTimestamp(),
      });
      const items = (id) => doc(db, "lists", LIST_ID, "items", id);
      await setDoc(items(OWNER_ITEM), {
        listItemText: "Vitamín D",
        listItemDone: false,
        createdBy: OWNER,
        createdAt: serverTimestamp(),
        history: { [OTHER_DAY]: 4 },
      });
      // an item from before daily history existed: a single running count
      await setDoc(items(LEGACY_ITEM), {
        listItemText: "Zinok",
        listItemDone: false,
        createdBy: OWNER,
        createdAt: serverTimestamp(),
        count: 5,
      });
      await setDoc(items(MEMBER_ITEM), {
        listItemText: "Horčík",
        listItemDone: false,
        createdBy: MEMBER,
        createdAt: serverTimestamp(),
        history: {},
      });
    });
  });

  const ownerItem = (id) =>
    doc(
      testEnv.authenticatedContext(OWNER).firestore(),
      "lists",
      LIST_ID,
      "items",
      id,
    );

  const readItem = async (id) => {
    let data;
    await seed(async (db) => {
      data = (await getDoc(doc(db, "lists", LIST_ID, "items", id))).data();
    });
    return data;
  };

  it("lets the owner count a dose: increment of history.<day>", async () => {
    await assertSucceeds(
      updateDoc(ownerItem(OWNER_ITEM), history(DAY), increment(1)),
    );
  });

  it("adds up several taps on the same day without touching other days", async () => {
    const ref = ownerItem(OWNER_ITEM);
    await assertSucceeds(updateDoc(ref, history(DAY), increment(1)));
    await assertSucceeds(updateDoc(ref, history(DAY), increment(1)));
    await assertSucceeds(updateDoc(ref, history(DAY), increment(1)));
    await assertSucceeds(updateDoc(ref, history(DAY), increment(-1)));

    expect((await readItem(OWNER_ITEM)).history).toEqual({
      [OTHER_DAY]: 4,
      [DAY]: 2,
    });
  });

  it("lets the owner reset one day to 0", async () => {
    await assertSucceeds(
      updateDoc(ownerItem(OWNER_ITEM), history(OTHER_DAY), 0),
    );

    expect((await readItem(OWNER_ITEM)).history).toEqual({ [OTHER_DAY]: 0 });
  });

  it("lets the owner reset a day on several supplements in one batch", async () => {
    const db = testEnv.authenticatedContext(OWNER).firestore();
    const batch = writeBatch(db);
    [OWNER_ITEM, LEGACY_ITEM, MEMBER_ITEM].forEach((id) =>
      batch.update(doc(db, "lists", LIST_ID, "items", id), history(DAY), 0),
    );

    await assertSucceeds(batch.commit());
  });

  it("creates the history map on an item from before daily history existed", async () => {
    await assertSucceeds(
      updateDoc(ownerItem(LEGACY_ITEM), history(DAY), increment(1)),
    );

    expect(await readItem(LEGACY_ITEM)).toMatchObject({
      count: 5,
      history: { [DAY]: 1 },
    });
  });

  it("lets the owner create a supplement with an empty history and a category", async () => {
    const db = testEnv.authenticatedContext(OWNER).firestore();
    await assertSucceeds(
      setDoc(doc(db, "lists", LIST_ID, "items", "new-supp"), {
        listItemText: "Selén",
        listItemDone: false,
        createdAt: serverTimestamp(),
        createdBy: OWNER,
        history: {},
        categoryId: "cat-minerals",
      }),
    );
  });

  it("lets the owner rename a supplement, set its category and clear it again", async () => {
    const ref = ownerItem(OWNER_ITEM);
    await assertSucceeds(
      updateDoc(ref, { listItemText: "Vitamín D3", categoryId: "cat-1" }),
    );
    await assertSucceeds(updateDoc(ref, { categoryId: deleteField() }));

    const data = await readItem(OWNER_ITEM);
    expect(data.listItemText).toBe("Vitamín D3");
    expect(data).not.toHaveProperty("categoryId");
  });

  it("lets a member count doses on a supplement they created themselves", async () => {
    const db = testEnv.authenticatedContext(MEMBER).firestore();
    await assertSucceeds(
      updateDoc(
        doc(db, "lists", LIST_ID, "items", MEMBER_ITEM),
        history(DAY),
        increment(1),
      ),
    );
  });

  it("blocks a member from changing doses on someone else's supplement (why counter lists are not shared)", async () => {
    const db = testEnv.authenticatedContext(MEMBER).firestore();
    await assertFails(
      updateDoc(
        doc(db, "lists", LIST_ID, "items", OWNER_ITEM),
        history(DAY),
        increment(1),
      ),
    );
  });

  it("blocks a user who is not a member of the list", async () => {
    const db = testEnv.authenticatedContext(OTHER).firestore();
    await assertFails(
      updateDoc(
        doc(db, "lists", LIST_ID, "items", OWNER_ITEM),
        history(DAY),
        increment(1),
      ),
    );
  });

  it("blocks an unauthenticated write", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      updateDoc(
        doc(db, "lists", LIST_ID, "items", OWNER_ITEM),
        history(DAY),
        increment(1),
      ),
    );
  });
});
