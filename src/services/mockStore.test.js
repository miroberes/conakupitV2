import { beforeEach, describe, expect, it, vi } from "vitest";
import * as store from "./mockStore";

const SESSION_STORAGE_KEY = "conakupit.mockAuth.currentUser";

beforeEach(() => {
  store.resetStore();
  sessionStorage.clear();
});

describe("mockStore seed data", () => {
  it("seeds two fake user accounts with findable credentials", () => {
    expect(store.findUserByEmail("alice@example.com")).toEqual({
      uid: expect.any(String),
      email: "alice@example.com",
    });
    expect(store.findUserByEmail("bob@example.com")).toEqual({
      uid: expect.any(String),
      email: "bob@example.com",
    });
  });

  it("returns null from findUserByEmail for an unknown email", () => {
    expect(store.findUserByEmail("nobody@example.com")).toBeNull();
  });

  it("seeds a shared list visible to both seeded users", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    let bobLists;
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });

    const sharedListId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Nákup",
    );
    expect(sharedListId).toBeDefined();
    expect(bobLists[sharedListId]).toBeDefined();
    expect(bobLists[sharedListId].listName).toBe("Nákup");
  });

  it("seeds a private list visible only to its owner", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    let bobLists;
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });

    const drogeriaId = Object.keys(bobLists).find(
      (id) => bobLists[id].listName === "Drogéria",
    );
    expect(drogeriaId).toBeDefined();
    expect(aliceLists[drogeriaId]).toBeUndefined();
  });

  it("scopes categories to the requesting user's own, system, and listmates' categories", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceCategories;
    store.subscribeToCategories(alice.uid, (data) => {
      aliceCategories = data;
    });

    expect(aliceCategories.some((c) => c.name === "Mliečne")).toBe(true); // alice's own
    expect(aliceCategories.some((c) => c.name === "Novinky")).toBe(true); // isSystem
    // bob's own, non-system — but alice and bob are listmates via the
    // seeded "Nákup" list, so this is now visible to her
    expect(aliceCategories.some((c) => c.name === "Iné")).toBe(true);
  });

  it("excludes another user's private categories when they share no list", () => {
    let categories;
    store.subscribeToCategories("some-uid", (data) => {
      categories = data;
    });

    expect(categories.some((c) => c.name === "Mliečne")).toBe(false); // alice's own
    expect(categories.some((c) => c.name === "Iné")).toBe(false); // bob's own
    expect(categories.some((c) => c.name === "Novinky")).toBe(true); // isSystem
  });

  it("scopes catalog items to the given category ids", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceCategories;
    store.subscribeToCategories(alice.uid, (data) => {
      aliceCategories = data;
    });
    let aliceItems;
    store.subscribeToCatalog(
      aliceCategories.map((c) => c.id),
      (data) => {
        aliceItems = data;
      },
    );

    expect(aliceItems.some((item) => item.text === "Mlieko")).toBe(true);
    // subscribeToCatalog is a low-level primitive: it returns items for
    // whatever category ids it's handed, with no authorization logic of
    // its own. Here it's handed bob's "Iné" category id (via
    // aliceCategories, since alice and bob are listmates on "Nákup"), so
    // "Sviečka" comes back. This is NOT the same thing as asserting that
    // Alice is authorized to see it as a chip suggestion — that decision
    // is CatalogContext's job (it deliberately excludes listmates'
    // category ids before calling subscribeToCatalog; see
    // CatalogContext.test.jsx's "subscribeToCatalog category id
    // filtering" suite and e2e/catalog-privacy.spec.js, which assert
    // Alice does NOT see "Sviečka" as a suggestion).
    expect(aliceItems.some((item) => item.text === "Sviečka")).toBe(true);
  });

  it("emits an empty array from subscribeToCatalog when given no category ids", () => {
    let items;
    store.subscribeToCatalog([], (data) => {
      items = data;
    });
    expect(items).toEqual([]);
  });
});

describe("mockStore auth", () => {
  it("logs in with a seeded account's correct credentials", () => {
    const user = store.loginWithCredentials("alice@example.com", "Alice1234");
    expect(user.email).toBe("alice@example.com");
    expect(store.getCurrentUser()).toEqual(user);
  });

  it("rejects an incorrect password", () => {
    expect(() =>
      store.loginWithCredentials("alice@example.com", "wrong-password"),
    ).toThrow();
  });

  it("rejects an unknown email", () => {
    expect(() =>
      store.loginWithCredentials("nobody@example.com", "whatever"),
    ).toThrow();
  });

  it("signs up a brand new account and logs in as it", () => {
    const user = store.signupWithCredentials("carol@example.com", "Carol123");
    expect(user.email).toBe("carol@example.com");
    expect(store.getCurrentUser()).toEqual(user);
    expect(store.findUserByEmail("carol@example.com")).toEqual(user);
  });

  it("rejects signing up with an already-registered email", () => {
    expect(() =>
      store.signupWithCredentials("alice@example.com", "whatever1"),
    ).toThrow();
  });

  it("logs out, clearing the current user", () => {
    store.loginWithCredentials("alice@example.com", "Alice1234");
    store.logoutCurrentUser();
    expect(store.getCurrentUser()).toBeNull();
  });

  it("notifies subscribeToAuthState subscribers on login and logout", () => {
    const seen = [];
    store.subscribeToAuthState((user) => seen.push(user));
    store.loginWithCredentials("alice@example.com", "Alice1234");
    store.logoutCurrentUser();

    expect(seen).toHaveLength(3);
    expect(seen[0]).toBeNull();
    expect(seen[1]?.email).toBe("alice@example.com");
    expect(seen[2]).toBeNull();
  });
});

describe("mockStore session persistence", () => {
  // Simulates a full page reload (e.g. typing/opening a URL directly):
  // vi.resetModules() + a fresh dynamic import re-runs mockStore.js's
  // top-level module code from scratch, exactly like a real reload would,
  // while sessionStorage (a jsdom global, not part of the module registry)
  // survives untouched — the same way it survives a real browser reload.
  it("restores the logged-in user after a simulated page reload", async () => {
    store.loginWithCredentials("alice@example.com", "Alice1234");
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toContain(
      "alice@example.com",
    );

    vi.resetModules();
    const freshStore = await import("./mockStore");

    expect(freshStore.getCurrentUser()).toEqual({
      uid: expect.any(String),
      email: "alice@example.com",
    });
  });

  it("stays logged out after a simulated page reload if no one was logged in", async () => {
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();

    vi.resetModules();
    const freshStore = await import("./mockStore");

    expect(freshStore.getCurrentUser()).toBeNull();
  });

  it("does not restore a session after logging out, even on a simulated page reload", async () => {
    store.loginWithCredentials("alice@example.com", "Alice1234");
    store.logoutCurrentUser();
    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();

    vi.resetModules();
    const freshStore = await import("./mockStore");

    expect(freshStore.getCurrentUser()).toBeNull();
  });

  it("does not restore a session left over from resetStore()'s clean-slate contract", () => {
    // resetStore() (used by this file's beforeEach) must always yield a
    // logged-out store regardless of sessionStorage contents — restoration
    // only happens on the lazy first-touch init path, not on every reset.
    sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ uid: "mock-alice", email: "alice@example.com" }),
    );

    store.resetStore();

    expect(store.getCurrentUser()).toBeNull();
  });
});

describe("mockStore lists and items", () => {
  it("creates a new list owned by the given user", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });

    store.createList(alice.uid, "Nový zoznam");

    const created = Object.values(aliceLists).find(
      (l) => l.listName === "Nový zoznam",
    );
    expect(created).toBeDefined();
    expect(created.members).toEqual([alice.uid]);
  });

  it("persists the given listSlug when creating a list", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });

    store.createList(alice.uid, "Nový zoznam", "novy-zoznam");

    const created = Object.values(aliceLists).find(
      (l) => l.listName === "Nový zoznam",
    );
    expect(created.listSlug).toBe("novy-zoznam");
  });

  it("updateListName persists a new listSlug alongside the new name", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, "Starý názov", "stary-nazov");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Starý názov",
    );

    store.updateListName(listId, "Nový názov", "novy-nazov");

    expect(aliceLists[listId].listName).toBe("Nový názov");
    expect(aliceLists[listId].listSlug).toBe("novy-nazov");
  });

  it("creates, updates, and deletes items on a list, in createdAt order", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, "Testovací zoznam");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Testovací zoznam",
    );

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });

    store.createItem(listId, "Prvá položka", alice.uid);
    store.createItem(listId, "Druhá položka", alice.uid);

    const orderedTexts = Object.values(items).map((i) => i.listItemText);
    expect(orderedTexts).toEqual(["Prvá položka", "Druhá položka"]);

    const [firstItemId] = Object.keys(items);
    store.updateItem(listId, firstItemId, { listItemDone: true });
    expect(items[firstItemId].listItemDone).toBe(true);

    store.deleteItem(listId, firstItemId);
    expect(items[firstItemId]).toBeUndefined();
  });

  it("stamps createdBy on new items", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, "Testovací zoznam 2");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Testovací zoznam 2",
    );

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.createItem(listId, "Položka", alice.uid);

    const [itemId] = Object.keys(items);
    expect(items[itemId].createdBy).toBe(alice.uid);
  });

  it("markItemDone appends to doneBy and sets listItemDone true; markItemUndone appends to undoneBy and sets it false", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, "Testovací zoznam 3");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Testovací zoznam 3",
    );

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.createItem(listId, "Položka", alice.uid);
    const [itemId] = Object.keys(items);

    store.markItemDone(listId, itemId, bob.uid, "bob");
    expect(items[itemId].listItemDone).toBe(true);
    expect(items[itemId].doneBy).toHaveLength(1);
    expect(items[itemId].doneBy[0]).toMatchObject({
      uid: bob.uid,
      nickname: "bob",
    });
    expect(typeof items[itemId].doneBy[0].at).toBe("number");

    store.markItemUndone(listId, itemId, alice.uid, "alice");
    expect(items[itemId].listItemDone).toBe(false);
    expect(items[itemId].undoneBy).toHaveLength(1);
    expect(items[itemId].undoneBy[0]).toMatchObject({
      uid: alice.uid,
      nickname: "alice",
    });

    // doneBy history is preserved across the undo
    expect(items[itemId].doneBy).toHaveLength(1);
  });

  it("deletes a list, cascading its items and their notes", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, "Na zmazanie");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Na zmazanie",
    );

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.createItem(listId, "Mlieko", alice.uid);
    const [itemId] = Object.keys(items);
    store.createNote(listId, itemId, "Skús eshop X", alice.uid, "alice");

    store.deleteList(listId);

    expect(aliceLists[listId]).toBeUndefined();

    let itemsAfterDelete;
    store.subscribeToItems(listId, (data) => {
      itemsAfterDelete = data;
    });
    expect(itemsAfterDelete).toEqual({});

    let notesAfterDelete;
    store.subscribeToNotes(listId, itemId, (data) => {
      notesAfterDelete = data;
    });
    expect(notesAfterDelete).toEqual({});
  });

  it("deletes a list's pending invites when the list is deleted", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, "Zoznam s pozvankou");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Zoznam s pozvankou",
    );

    store.createListInvite(listId, "Nákup", alice.uid, "owner", "x@y.com");

    let incoming;
    store.subscribeToIncomingListInvites("x@y.com", (data) => {
      incoming = data;
    });
    expect(incoming).toHaveLength(1);

    store.deleteList(listId);
    expect(incoming).toEqual([]);
  });

  it("shares a list with another user and can remove that share", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, "Zdieľaný zoznam");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Zdieľaný zoznam",
    );

    let bobLists;
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });
    store.shareList(listId, bob.uid);
    expect(bobLists[listId]).toBeDefined();
    expect(bobLists[listId].sharedWith[bob.uid]).toBe(true);

    store.removeShare(listId, bob.uid);
    expect(bobLists[listId]).toBeUndefined();
  });

  it("makes a shared user's private categories visible once they share a list, and hides them again once removed", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const categoryId = store.createCategory("Súkromné", alice.uid, false);

    let carolCategories;
    store.subscribeToCategories("carol-uid", (data) => {
      carolCategories = data;
    });
    expect(carolCategories.some((c) => c.id === categoryId)).toBe(false);

    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, "Nový súkromný zoznam");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Nový súkromný zoznam",
    );
    store.shareList(listId, "carol-uid");

    expect(carolCategories.some((c) => c.id === categoryId)).toBe(true);

    store.removeShare(listId, "carol-uid");

    expect(carolCategories.some((c) => c.id === categoryId)).toBe(false);
  });
});

describe("mockStore notes", () => {
  function setupListWithItem() {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, "Zoznam s poznámkami");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Zoznam s poznámkami",
    );
    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.createItem(listId, "Položka", alice.uid);
    const itemId = Object.keys(items)[0];
    return { alice, listId, itemId };
  }

  it("defaults notesEnabled to enabled when absent on both list and item", () => {
    const { alice, listId, itemId } = setupListWithItem();

    expect(() =>
      store.createNote(listId, itemId, "Skús eshop X", alice.uid, "alice"),
    ).not.toThrow();
  });

  it("rejects note creation when the list has notesEnabled: false", () => {
    const { alice, listId, itemId } = setupListWithItem();
    store.updateListName(
      listId,
      "Zoznam s poznámkami",
      "zoznam-s-poznamkami",
      false,
    );

    expect(() =>
      store.createNote(listId, itemId, "Skús eshop X", alice.uid, "alice"),
    ).toThrow();
  });

  it("rejects note creation when the item has notesEnabled: false", () => {
    const { alice, listId, itemId } = setupListWithItem();
    store.updateItem(listId, itemId, { notesEnabled: false });

    expect(() =>
      store.createNote(listId, itemId, "Skús eshop X", alice.uid, "alice"),
    ).toThrow();
  });

  it("allows note creation again after re-enabling a disabled list", () => {
    const { alice, listId, itemId } = setupListWithItem();
    store.updateListName(
      listId,
      "Zoznam s poznámkami",
      "zoznam-s-poznamkami",
      false,
    );
    store.updateListName(
      listId,
      "Zoznam s poznámkami",
      "zoznam-s-poznamkami",
      true,
    );

    expect(() =>
      store.createNote(listId, itemId, "Skús eshop X", alice.uid, "alice"),
    ).not.toThrow();
  });

  it("allows note creation again after re-enabling a disabled item", () => {
    const { alice, listId, itemId } = setupListWithItem();
    store.updateItem(listId, itemId, { notesEnabled: false });
    store.updateItem(listId, itemId, { notesEnabled: true });

    expect(() =>
      store.createNote(listId, itemId, "Skús eshop X", alice.uid, "alice"),
    ).not.toThrow();
  });

  it("creates and lists notes in createdAt order, stamping createdBy/createdByNickname", () => {
    const { alice, listId, itemId } = setupListWithItem();
    const bob = store.findUserByEmail("bob@example.com");

    let notes;
    store.subscribeToNotes(listId, itemId, (data) => {
      notes = data;
    });

    store.createNote(listId, itemId, "Skús eshop X", alice.uid, "alice");
    store.createNote(listId, itemId, "Radšej lacnejšie", bob.uid, "bob");

    const values = Object.values(notes);
    expect(values.map((n) => n.noteText)).toEqual([
      "Skús eshop X",
      "Radšej lacnejšie",
    ]);
    expect(values[0].createdBy).toBe(alice.uid);
    expect(values[0].createdByNickname).toBe("alice");
  });

  it("deletes a single note", () => {
    const { alice, listId, itemId } = setupListWithItem();
    let notes;
    store.subscribeToNotes(listId, itemId, (data) => {
      notes = data;
    });
    store.createNote(listId, itemId, "Poznámka", alice.uid, "alice");
    const [noteId] = Object.keys(notes);

    store.deleteNote(listId, itemId, noteId);

    expect(notes[noteId]).toBeUndefined();
  });

  it("cascade-deletes an item's notes when the item itself is deleted", () => {
    const { alice, listId, itemId } = setupListWithItem();
    let notes;
    store.subscribeToNotes(listId, itemId, (data) => {
      notes = data;
    });
    store.createNote(listId, itemId, "Poznámka", alice.uid, "alice");
    expect(Object.keys(notes)).toHaveLength(1);

    store.deleteItem(listId, itemId);

    expect(notes).toEqual({});
  });

  it("stamps the parent item's lastNoteAt and the author's notesViewedBy on note creation", () => {
    const { alice, listId, itemId } = setupListWithItem();
    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });

    store.createNote(listId, itemId, "Skús eshop X", alice.uid, "alice");

    expect(items[itemId].lastNoteAt).toBeDefined();
    expect(items[itemId].notesViewedBy[alice.uid]).toBe(
      items[itemId].lastNoteAt,
    );
  });

  it("does not stamp notesViewedBy for a different member when a note is created", () => {
    const { alice, listId, itemId } = setupListWithItem();
    const bob = store.findUserByEmail("bob@example.com");
    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });

    store.createNote(listId, itemId, "Skús eshop X", alice.uid, "alice");

    expect(items[itemId].notesViewedBy[bob.uid]).toBeUndefined();
  });

  it("markNotesViewed stamps just the given user's notesViewedBy key to now", () => {
    const { alice, listId, itemId } = setupListWithItem();
    const bob = store.findUserByEmail("bob@example.com");
    store.createNote(listId, itemId, "Skús eshop X", bob.uid, "bob");

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.markNotesViewed(listId, itemId, alice.uid);

    expect(items[itemId].notesViewedBy[alice.uid]).toBeDefined();
    expect(items[itemId].notesViewedBy[bob.uid]).toBeDefined();
  });

  it("markNotesUnread clears only the given user's notesViewedBy key", () => {
    const { alice, listId, itemId } = setupListWithItem();
    store.createNote(listId, itemId, "Skús eshop X", alice.uid, "alice");

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.markNotesUnread(listId, itemId, alice.uid);

    expect(items[itemId].notesViewedBy[alice.uid]).toBeUndefined();
    expect(items[itemId].lastNoteAt).toBeDefined();
  });

  it("full cycle: add -> view -> new note from another user -> still unread for the first user", () => {
    const { alice, listId, itemId } = setupListWithItem();
    const bob = store.findUserByEmail("bob@example.com");
    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });

    store.createNote(listId, itemId, "Skús eshop X", bob.uid, "bob");
    store.markNotesViewed(listId, itemId, alice.uid);
    const viewedAt = items[itemId].notesViewedBy[alice.uid];

    store.createNote(listId, itemId, "Radšej lacnejšie", bob.uid, "bob");

    expect(items[itemId].lastNoteAt).toBeGreaterThan(viewedAt);
    expect(items[itemId].notesViewedBy[alice.uid]).toBe(viewedAt);
  });
});

describe("mockStore seeded list slugs", () => {
  it("seeds listSlug values for the seeded lists", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    const nakup = Object.values(aliceLists).find((l) => l.listName === "Nákup");
    expect(nakup.listSlug).toBe("nakup");

    const bob = store.findUserByEmail("bob@example.com");
    let bobLists;
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });
    const drogeria = Object.values(bobLists).find(
      (l) => l.listName === "Drogéria",
    );
    expect(drogeria.listSlug).toBe("drogeria");
  });
});

describe("mockStore catalog", () => {
  it("seeds a system category owned by the admin user", () => {
    const admin = store.findUserByEmail("admin@example.com");
    let categories;
    store.subscribeToCategories(admin.uid, (data) => {
      categories = data;
    });

    const novinky = categories.find((c) => c.name === "Novinky");
    expect(novinky).toBeDefined();
    expect(novinky.isSystem).toBe(true);
    expect(novinky.createdBy).toBe(admin.uid);
  });

  it("createCategory adds a new category and notifies subscribers", () => {
    const someUid = "some-uid";
    let categories;
    store.subscribeToCategories(someUid, (data) => {
      categories = data;
    });
    const before = categories.length;

    const id = store.createCategory("Testovacia kategória", someUid, false);

    expect(categories.length).toBe(before + 1);
    expect(id).toBeDefined();
    const created = categories.find((c) => c.id === id);
    expect(created).toEqual({
      id,
      name: "Testovacia kategória",
      createdBy: someUid,
      isSystem: false,
      createdAt: expect.any(Number),
    });
  });

  it("adds a new catalog item under the given category and notifies subscribers", () => {
    const categoryId = store.createCategory("Ovocie", "some-uid", false);
    let catalogItems;
    store.subscribeToCatalog([categoryId], (data) => {
      catalogItems = data;
    });
    const before = catalogItems.length;

    store.saveToCatalog("Testovacia položka", categoryId, "some-uid");

    expect(catalogItems.length).toBe(before + 1);
    const created = catalogItems.find(
      (item) => item.text === "Testovacia položka",
    );
    expect(created).toBeDefined();
    expect(created.categoryId).toBe(categoryId);
  });
});

describe("mockStore catalog mutation and profile", () => {
  it("saveToCatalog records the given uid as createdBy", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const categoryId = store.createCategory("Ovocie", alice.uid, false);
    let catalogItems;
    store.subscribeToCatalog([categoryId], (data) => {
      catalogItems = data;
    });

    store.saveToCatalog("Banány", categoryId, alice.uid);

    const created = catalogItems.find((item) => item.text === "Banány");
    expect(created).toBeDefined();
    expect(created.createdBy).toBe(alice.uid);
  });

  it("updateCatalogItem merges the given fields", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const categoryId = store.createCategory("Ovocie", alice.uid, false);
    let catalogItems;
    store.subscribeToCatalog([categoryId], (data) => {
      catalogItems = data;
    });
    store.saveToCatalog("Banány", categoryId, alice.uid);
    const { id } = catalogItems.find((item) => item.text === "Banány");

    store.updateCatalogItem(id, { text: "Banán" });

    const updated = catalogItems.find((item) => item.id === id);
    expect(updated.text).toBe("Banán");
    expect(updated.categoryId).toBe(categoryId);
    expect(updated.createdBy).toBe(alice.uid);
  });

  it("updateCatalogItem can move an item to a different category", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const fromCategoryId = store.createCategory("Ovocie", alice.uid, false);
    const toCategoryId = store.createCategory("Zelenina", alice.uid, false);
    let catalogItems;
    store.subscribeToCatalog([fromCategoryId, toCategoryId], (data) => {
      catalogItems = data;
    });
    store.saveToCatalog("Mrkva", fromCategoryId, alice.uid);
    const { id } = catalogItems.find((item) => item.text === "Mrkva");

    store.updateCatalogItem(id, { categoryId: toCategoryId });

    const updated = catalogItems.find((item) => item.id === id);
    expect(updated.categoryId).toBe(toCategoryId);
  });

  it("deleteCatalogItem removes the item", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const categoryId = store.createCategory("Ovocie", alice.uid, false);
    let catalogItems;
    store.subscribeToCatalog([categoryId], (data) => {
      catalogItems = data;
    });
    store.saveToCatalog("Banány", categoryId, alice.uid);
    const { id } = catalogItems.find((item) => item.text === "Banány");

    store.deleteCatalogItem(id);

    expect(catalogItems.find((item) => item.id === id)).toBeUndefined();
  });

  it("renameCategory updates the category's name only", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let categories;
    store.subscribeToCategories(alice.uid, (data) => {
      categories = data;
    });
    const categoryId = store.createCategory("Ovocie", alice.uid, false);

    store.renameCategory(categoryId, "Ovocie a orechy");

    const renamed = categories.find((c) => c.id === categoryId);
    expect(renamed.name).toBe("Ovocie a orechy");
    expect(renamed.createdBy).toBe(alice.uid);
  });

  it("deleteCategory removes the given items and the category itself", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let categories;
    store.subscribeToCategories(alice.uid, (data) => {
      categories = data;
    });
    const categoryId = store.createCategory("Ovocie", alice.uid, false);
    const otherCategoryId = store.createCategory("Zelenina", alice.uid, false);
    let catalogItems;
    store.subscribeToCatalog([categoryId, otherCategoryId], (data) => {
      catalogItems = data;
    });
    store.saveToCatalog("Banány", categoryId, alice.uid);
    store.saveToCatalog("Jablká", categoryId, alice.uid);
    store.saveToCatalog("Mrkva", otherCategoryId, alice.uid);
    const banany = catalogItems.find((item) => item.text === "Banány");
    const jablka = catalogItems.find((item) => item.text === "Jablká");
    const mrkva = catalogItems.find((item) => item.text === "Mrkva");

    store.deleteCategory(categoryId, [banany.id, jablka.id]);

    expect(catalogItems.find((item) => item.id === banany.id)).toBeUndefined();
    expect(catalogItems.find((item) => item.id === jablka.id)).toBeUndefined();
    expect(catalogItems.find((item) => item.id === mrkva.id)).toBeDefined();
    expect(categories.find((c) => c.id === categoryId)).toBeUndefined();
    expect(categories.find((c) => c.id === otherCategoryId)).toBeDefined();
  });

  it("subscribeToUserProfile yields the user's stored profile fields", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let profile;
    store.subscribeToUserProfile(alice.uid, (data) => {
      profile = data;
    });

    expect(profile).toEqual({ email: "alice@example.com", nickname: "alice" });
  });

  it("upsertUser merges the email without discarding other profile fields", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let profile;
    store.subscribeToUserProfile(alice.uid, (data) => {
      profile = data;
    });

    store.upsertUser(alice.uid, "alice+new@example.com");

    expect(profile).toEqual({
      email: "alice+new@example.com",
      nickname: "alice",
    });
  });

  it("notifies subscribeToUserProfile subscribers when upsertUser runs again", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const seen = [];
    store.subscribeToUserProfile(alice.uid, (data) => seen.push(data));

    store.upsertUser(alice.uid, "alice+updated@example.com");

    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual({
      email: "alice+updated@example.com",
      nickname: "alice",
    });
  });
});

describe("mockStore account deletion", () => {
  beforeEach(() => {
    store.resetStore();
  });

  it("getAccountOwnershipManifest splits owned vs member-only lists and returns only bob's own non-system categories", () => {
    const manifest = store.getAccountOwnershipManifest("mock-bob");

    expect(manifest.ownedLists.map((l) => l.listName)).toEqual(["Drogéria"]);
    expect(manifest.memberOnlyLists.map((l) => l.listName)).toEqual(["Nákup"]);
    expect(manifest.ownCategories.map((c) => c.name)).toEqual(["Iné"]);
  });

  it("getAccountOwnershipManifest excludes system categories even when created by the uid", () => {
    const manifest = store.getAccountOwnershipManifest("mock-admin");
    expect(manifest.ownCategories).toEqual([]);
  });

  it("deleteOwnCategory removes the category and its catalog items", () => {
    const before = store.getAccountOwnershipManifest("mock-alice");
    const pekarenId = before.ownCategories.find((c) => c.name === "Pekáreň").id;

    store.deleteOwnCategory(pekarenId);

    const after = store.getAccountOwnershipManifest("mock-alice");
    expect(after.ownCategories.find((c) => c.id === pekarenId)).toBeUndefined();

    let catalog = null;
    store.subscribeToCatalog([pekarenId], (data) => {
      catalog = data;
    })();
    expect(catalog).toEqual([]);
  });

  it("deleteUserProfile removes the profile so subscribeToUserProfile emits null", () => {
    store.deleteUserProfile("mock-bob");

    let profile = "not-set";
    store.subscribeToUserProfile("mock-bob", (data) => {
      profile = data;
    })();
    expect(profile).toBeNull();
  });

  it("markAccountDeletionRequested sets a timestamp without clobbering the existing email", () => {
    store.markAccountDeletionRequested("mock-bob");

    let profile = null;
    store.subscribeToUserProfile("mock-bob", (data) => {
      profile = data;
    })();
    expect(profile.email).toBe("bob@example.com");
    expect(profile.accountDeletionRequestedAt).toBeDefined();
  });

  it("cancelAccountDeletion removes the requested-at flag but keeps the rest of the profile", () => {
    store.markAccountDeletionRequested("mock-bob");

    store.cancelAccountDeletion("mock-bob");

    let profile = null;
    store.subscribeToUserProfile("mock-bob", (data) => {
      profile = data;
    })();
    expect(profile.email).toBe("bob@example.com");
    expect(profile.accountDeletionRequestedAt).toBeUndefined();
  });

  it("markAccountDataDeleted replaces the profile with only the deletion flags, dropping the email", () => {
    store.markAccountDataDeleted("mock-bob");

    let profile = null;
    store.subscribeToUserProfile("mock-bob", (data) => {
      profile = data;
    })();
    expect(profile).toEqual({
      accountDeletionRequestedAt: expect.any(Number),
      allDataDeleted: true,
      dataDeletedAt: expect.any(Number),
    });
  });

  it("reauthenticateCurrentUser resolves silently on a correct password", () => {
    expect(() =>
      store.reauthenticateCurrentUser("bob@example.com", "Bob12345"),
    ).not.toThrow();
  });

  it("reauthenticateCurrentUser throws auth/invalid-credential on a wrong password", () => {
    expect(() =>
      store.reauthenticateCurrentUser("bob@example.com", "wrong-password"),
    ).toThrow(expect.objectContaining({ code: "auth/invalid-credential" }));
  });

  it("deleteCurrentUserAccount clears the session and removes the login credentials", () => {
    store.loginWithCredentials("bob@example.com", "Bob12345");

    store.deleteCurrentUserAccount();

    expect(store.getCurrentUser()).toBeNull();
    expect(() =>
      store.loginWithCredentials("bob@example.com", "Bob12345"),
    ).toThrow();
  });
});

describe("mockStore nicknames", () => {
  it("seeds alice/bob/admin with nicknames matching their local-part convention", () => {
    expect(
      store.getUser(store.findUserByEmail("alice@example.com").uid).nickname,
    ).toBe("alice");
    expect(
      store.getUser(store.findUserByEmail("bob@example.com").uid).nickname,
    ).toBe("bob");
    expect(
      store.getUser(store.findUserByEmail("admin@example.com").uid).nickname,
    ).toBe("admin");
  });

  it("seeds a legacy account with credentials but no nickname", () => {
    const legacy = store.findUserByEmail("legacy@example.com");
    expect(legacy).not.toBeNull();
    expect(store.getUser(legacy.uid).nickname).toBeUndefined();
  });

  it("reports a nickname available before it's claimed, and unavailable after", () => {
    expect(store.checkNicknameAvailable("Zuzka")).toBe(true);
    store.claimNickname("mock-legacy", "Zuzka");
    expect(store.checkNicknameAvailable("Zuzka")).toBe(false);
  });

  it("treats near-duplicate (diacritic/case) nicknames as the same reservation", () => {
    store.claimNickname("mock-legacy", "Miro");
    expect(store.checkNicknameAvailable("míro")).toBe(false);
  });

  it("rejects claiming a nickname already owned by someone else", () => {
    expect(() => store.claimNickname("mock-legacy", "bob")).toThrow();
  });

  it("allows re-claiming your own current nickname with different casing", () => {
    store.claimNickname("mock-legacy", "Miro");
    expect(() =>
      store.claimNickname("mock-legacy", "míro", { previousNickname: "Miro" }),
    ).not.toThrow();
    expect(store.getUser("mock-legacy").nickname).toBe("míro");
  });

  it("frees the old reservation when changing to a genuinely different nickname", () => {
    store.claimNickname("mock-legacy", "Miro");
    store.claimNickname("mock-legacy", "Zuzka", { previousNickname: "Miro" });
    expect(store.checkNicknameAvailable("Miro")).toBe(true);
  });

  it("releaseNickname frees a reservation outright", () => {
    store.claimNickname("mock-legacy", "Miro");
    store.releaseNickname("Miro");
    expect(store.checkNicknameAvailable("Miro")).toBe(true);
  });

  it("fetchNicknames returns a uid -> nickname map, undefined for uids with none", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const legacy = store.findUserByEmail("legacy@example.com");
    expect(store.fetchNicknames([alice.uid, legacy.uid])).toEqual({
      [alice.uid]: "alice",
      [legacy.uid]: undefined,
    });
  });
});

describe("mockStore list sends", () => {
  it("only surfaces a pending send to its intended recipient", () => {
    const alice = store.findUserByEmail("alice@example.com");

    let bobSends;
    let aliceSends;
    store.subscribeToIncomingListSends("bob@example.com", (data) => {
      bobSends = data;
    });
    store.subscribeToIncomingListSends("alice@example.com", (data) => {
      aliceSends = data;
    });

    store.createListSend(alice.uid, "alice", "bob@example.com", "Chalupa", [
      { text: "Stan", categoryName: null },
    ]);

    expect(bobSends).toHaveLength(1);
    expect(bobSends[0]).toMatchObject({
      fromUid: alice.uid,
      fromNickname: "alice",
      toEmailKey: "bob@example.com",
      listName: "Chalupa",
      status: "pending",
    });
    expect(aliceSends).toHaveLength(0);
  });

  it("declineListSend flips the status and removes it from the pending subscription", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    let bobSends;
    store.subscribeToIncomingListSends(bob.uid, (data) => {
      bobSends = data;
    });
    const sendId = store.createListSend(
      alice.uid,
      "alice",
      bob.uid,
      "Chalupa",
      [],
    );

    store.declineListSend(sendId);

    expect(bobSends).toHaveLength(0);
  });

  it("acceptListSend creates an independent list with resolved categories and flips the send to accepted", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    let bobSends;
    let bobLists;
    store.subscribeToIncomingListSends(bob.uid, (data) => {
      bobSends = data;
    });
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });
    const sendId = store.createListSend(
      alice.uid,
      "alice",
      bob.uid,
      "Chalupa",
      [{ text: "Stan", categoryName: "Vybavenie" }],
    );

    const categoryId = store.createCategory("Vybavenie", bob.uid, false);
    const newListId = store.acceptListSend(
      sendId,
      [{ text: "Stan", categoryId }],
      bob.uid,
      "Chalupa",
      "chalupa",
    );

    expect(bobSends).toHaveLength(0);
    expect(bobLists[newListId]).toMatchObject({
      listName: "Chalupa",
      listSlug: "chalupa",
      ownerId: bob.uid,
      members: [bob.uid],
    });

    let newListItems;
    store.subscribeToItems(newListId, (data) => {
      newListItems = data;
    });
    const [item] = Object.values(newListItems);
    expect(item).toMatchObject({
      listItemText: "Stan",
      listItemDone: false,
      createdBy: bob.uid,
      categoryId,
    });
  });

  it("acceptListSend creates an uncategorized item when no categoryId is given", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    const sendId = store.createListSend(
      alice.uid,
      "alice",
      bob.uid,
      "Chalupa",
      [{ text: "Baterka", categoryName: null }],
    );
    const newListId = store.acceptListSend(
      sendId,
      [{ text: "Baterka", categoryId: null }],
      bob.uid,
      "Chalupa",
      "chalupa",
    );

    let newListItems;
    store.subscribeToItems(newListId, (data) => {
      newListItems = data;
    });
    const [item] = Object.values(newListItems);
    expect(item.categoryId).toBeUndefined();
  });
});

describe("mockStore listInvites", () => {
  function seedOwnedList(name, slug) {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, name, slug);
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === name,
    );
    return { alice, listId, getLists: () => aliceLists };
  }

  it("surfaces a pending invite to the addressed email, then acceptListInvite self-joins the list and clears it", () => {
    const { alice, listId, getLists } = seedOwnedList(
      "Zoznam na pozvanie",
      "zoznam-na-pozvanie",
    );

    const id = store.createListInvite(
      listId,
      "Nákup",
      alice.uid,
      "owner",
      "bob@example.com",
    );
    expect(id).toBe(`${listId}_bob@example.com`);

    let incoming;
    store.subscribeToIncomingListInvites("bob@example.com", (data) => {
      incoming = data;
    });
    expect(incoming).toHaveLength(1);
    expect(incoming[0]).toMatchObject({
      id,
      listId,
      status: "pending",
      toEmailKey: "bob@example.com",
    });

    store.acceptListInvite(id, listId, "bob-uid");

    expect(getLists()[listId].members).toContain("bob-uid");
    expect(getLists()[listId].sharedWith["bob-uid"]).toBe(true);
    expect(incoming).toEqual([]);
  });

  it("declineListInvite removes the invite from the incoming subscription", () => {
    const { alice, listId } = seedOwnedList("Zoznam odmietnutie", "zoznam-od");

    let incoming;
    store.subscribeToIncomingListInvites("bob@example.com", (data) => {
      incoming = data;
    });
    const id = store.createListInvite(
      listId,
      "Nákup",
      alice.uid,
      "owner",
      "bob@example.com",
    );
    expect(incoming).toHaveLength(1);

    store.declineListInvite(id);
    expect(incoming).toEqual([]);
  });

  it("re-inviting after a decline replaces the declined invite with a fresh pending one", () => {
    const { alice, listId } = seedOwnedList("Zoznam re-invite", "zoznam-ri");

    let incoming;
    store.subscribeToIncomingListInvites("bob@example.com", (data) => {
      incoming = data;
    });

    const id = store.createListInvite(
      listId,
      "Nákup",
      alice.uid,
      "owner",
      "bob@example.com",
    );
    store.declineListInvite(id);
    expect(incoming).toEqual([]);

    const reId = store.createListInvite(
      listId,
      "Nákup",
      alice.uid,
      "owner",
      "bob@example.com",
    );
    expect(reId).toBe(id);
    expect(incoming).toHaveLength(1);
    expect(incoming[0]).toMatchObject({ id, status: "pending" });
  });

  it("re-inviting while an invite is still pending keeps a single pending invite", () => {
    const { alice, listId } = seedOwnedList("Zoznam pending-noop", "zoznam-pn");

    const id = store.createListInvite(
      listId,
      "Nákup",
      alice.uid,
      "owner",
      "bob@example.com",
    );
    const again = store.createListInvite(
      listId,
      "Nákup",
      alice.uid,
      "owner",
      "bob@example.com",
    );
    expect(again).toBe(id);

    let incoming;
    store.subscribeToIncomingListInvites("bob@example.com", (data) => {
      incoming = data;
    });
    expect(incoming).toHaveLength(1);
    expect(incoming[0]).toMatchObject({ id, status: "pending" });
  });
});

describe("createListWithItems", () => {
  it("creates a new independent list with all items batched, preserving each item's done state and omitting categoryId when uncategorized", () => {
    const alice = store.findUserByEmail("alice@example.com");

    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });

    const listId = store.createListWithItems(
      alice.uid,
      "Obnovené",
      "obnovene",
      [
        { text: "Mlieko", categoryId: "cat-1", done: true },
        { text: "Chlieb", categoryId: null, done: false },
      ],
    );

    expect(aliceLists[listId]).toMatchObject({
      listName: "Obnovené",
      listSlug: "obnovene",
      ownerId: alice.uid,
      members: [alice.uid],
    });

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    const values = Object.values(items);
    expect(values).toHaveLength(2);
    expect(values[0]).toMatchObject({
      listItemText: "Mlieko",
      listItemDone: true,
      createdBy: alice.uid,
      categoryId: "cat-1",
    });
    expect(values[1]).toMatchObject({
      listItemText: "Chlieb",
      listItemDone: false,
      createdBy: alice.uid,
    });
    expect(values[1].categoryId).toBeUndefined();
  });
});

describe("mockStore counter lists", () => {
  function createCounterListFor(user, name = "Vitamíny") {
    let lists;
    store.subscribeToLists(user.uid, (data) => {
      lists = data;
    });
    store.createList(user.uid, name, "vitaminy", "counter");
    const [listId] = Object.entries(lists).find(([, l]) => l.listName === name);
    return { listId, getList: () => lists[listId] };
  }

  function watchItems(listId) {
    const ref = { current: {} };
    store.subscribeToItems(listId, (data) => {
      ref.current = data;
    });
    return ref;
  }

  it("stores listType only for counter lists", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const { getList } = createCounterListFor(alice);
    expect(getList().listType).toBe("counter");

    let lists;
    store.subscribeToLists(alice.uid, (data) => {
      lists = data;
    });
    store.createList(alice.uid, "Obyčajný", "obycajny");
    const shopping = Object.values(lists).find(
      (l) => l.listName === "Obyčajný",
    );
    expect(shopping).not.toHaveProperty("listType");
  });

  const DAY1 = "2026-11-28";
  const DAY2 = "2026-11-29";

  function counterItem(user) {
    const { listId } = createCounterListFor(user);
    const items = watchItems(listId);
    store.createCounterItem(listId, "Vitamín D", user.uid);
    const [itemId] = Object.keys(items.current);
    return { listId, itemId, items };
  }

  it("createCounterItem adds an item with an empty dose history", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const { listId } = createCounterListFor(alice);
    const items = watchItems(listId);

    store.createCounterItem(listId, "Vitamín D", alice.uid);

    expect(Object.values(items.current)).toEqual([
      expect.objectContaining({
        listItemText: "Vitamín D",
        listItemDone: false,
        createdBy: alice.uid,
        history: {},
      }),
    ]);
  });

  it("createCounterItem stores a category only when given one", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const { listId } = createCounterListFor(alice);
    const items = watchItems(listId);

    store.createCounterItem(listId, "Vitamín D", alice.uid, "cat-vitaminy");
    store.createCounterItem(listId, "Horčík", alice.uid);

    const byName = Object.fromEntries(
      Object.values(items.current).map((i) => [i.listItemText, i]),
    );
    expect(byName["Vitamín D"].categoryId).toBe("cat-vitaminy");
    expect(byName["Horčík"]).not.toHaveProperty("categoryId");
  });

  describe("updateCounterItem", () => {
    function setup() {
      const alice = store.findUserByEmail("alice@example.com");
      const { listId } = createCounterListFor(alice);
      const items = watchItems(listId);
      store.createCounterItem(listId, "Vitamín D", alice.uid, "cat-1");
      const [itemId] = Object.keys(items.current);
      store.adjustItemCount(listId, itemId, "2026-11-29", 4);
      return { listId, itemId, items };
    }

    it("renames without touching the category or the doses", () => {
      const { listId, itemId, items } = setup();

      store.updateCounterItem(listId, itemId, { listItemText: "Vitamín D3" });

      expect(items.current[itemId]).toMatchObject({
        listItemText: "Vitamín D3",
        categoryId: "cat-1",
        history: { "2026-11-29": 4 },
      });
    });

    it("changes the category without touching the name or the doses", () => {
      const { listId, itemId, items } = setup();

      store.updateCounterItem(listId, itemId, { categoryId: "cat-2" });

      expect(items.current[itemId]).toMatchObject({
        listItemText: "Vitamín D",
        categoryId: "cat-2",
        history: { "2026-11-29": 4 },
      });
    });

    it("clears the category by removing the field, like the real service", () => {
      const { listId, itemId, items } = setup();

      store.updateCounterItem(listId, itemId, { categoryId: null });

      expect(items.current[itemId]).not.toHaveProperty("categoryId");
      expect(items.current[itemId].listItemText).toBe("Vitamín D");
    });
  });

  it("adjustItemCount applies a relative delta to the given day and notifies subscribers", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const { listId, itemId, items } = counterItem(alice);

    store.adjustItemCount(listId, itemId, DAY2, 1);
    store.adjustItemCount(listId, itemId, DAY2, 1);
    store.adjustItemCount(listId, itemId, DAY2, -1);

    expect(items.current[itemId].history).toEqual({ [DAY2]: 1 });
  });

  it("each day is independent: a new day starts at 0 and earlier days are preserved", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const { listId, itemId, items } = counterItem(alice);

    store.adjustItemCount(listId, itemId, DAY1, 3);
    store.adjustItemCount(listId, itemId, DAY2, 1);

    expect(items.current[itemId].history).toEqual({ [DAY1]: 3, [DAY2]: 1 });
  });

  it("setItemDayCount overwrites only the given day", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const { listId, itemId, items } = counterItem(alice);
    store.adjustItemCount(listId, itemId, DAY1, 3);
    store.adjustItemCount(listId, itemId, DAY2, 5);

    store.setItemDayCount(listId, itemId, DAY2, 0);

    expect(items.current[itemId].history).toEqual({ [DAY1]: 3, [DAY2]: 0 });
  });

  it("resetItemCounts zeroes only the given items on only the given day", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const { listId } = createCounterListFor(alice);
    const items = watchItems(listId);
    ["Vitamín D", "Horčík", "Zinok"].forEach((name) =>
      store.createCounterItem(listId, name, alice.uid),
    );
    const [a, b, c] = Object.keys(items.current);
    store.adjustItemCount(listId, a, DAY2, 4);
    store.adjustItemCount(listId, a, DAY1, 7);
    store.adjustItemCount(listId, b, DAY2, 2);
    store.adjustItemCount(listId, c, DAY2, 9);

    store.resetItemCounts(listId, [a, b], DAY2);

    expect(items.current[a].history).toEqual({ [DAY1]: 7, [DAY2]: 0 });
    expect(items.current[b].history).toEqual({ [DAY2]: 0 });
    expect(items.current[c].history).toEqual({ [DAY2]: 9 });
  });

  it("createListWithItems restores a counter list's type and dose history, defaulting to an empty history", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let lists;
    store.subscribeToLists(alice.uid, (data) => {
      lists = data;
    });

    const listId = store.createListWithItems(
      alice.uid,
      "Obnovené vitamíny",
      "obnovene-vitaminy",
      [
        { text: "Vitamín D", done: false, history: { [DAY1]: 2, [DAY2]: 1 } },
        { text: "Horčík", done: false },
      ],
      "counter",
    );

    expect(lists[listId].listType).toBe("counter");
    const items = watchItems(listId);
    expect(Object.values(items.current).map((i) => i.history)).toEqual([
      { [DAY1]: 2, [DAY2]: 1 },
      {},
    ]);
  });
});
