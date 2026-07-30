import { beforeEach, describe, expect, it } from "vitest";
import * as store from "./mockStore";

beforeEach(() => {
  store.resetStore();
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

  it("seeds catalog items", () => {
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    expect(catalogItems.length).toBeGreaterThan(0);
    expect(catalogItems.some((item) => item.text === "Mlieko")).toBe(true);
  });

  it("seeds catalog items with alice as the creator", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    expect(catalogItems.every((item) => item.createdBy === alice.uid)).toBe(
      true,
    );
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

describe("mockStore lists and items", () => {
  it("creates a new list owned by the given user", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });

    store.createList(alice.uid, alice.email, "Nový zoznam");

    const created = Object.values(aliceLists).find(
      (l) => l.listName === "Nový zoznam",
    );
    expect(created).toBeDefined();
    expect(created.members).toEqual([alice.uid]);
  });

  it("hasItems reflects whether a list currently has items", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    const nakupId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Nákup",
    );
    expect(store.hasItems(nakupId)).toBe(true);

    store.createList(alice.uid, alice.email, "Prázdny zoznam");
    const emptyId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Prázdny zoznam",
    );
    expect(store.hasItems(emptyId)).toBe(false);
  });

  it("creates, updates, and deletes items on a list, in createdAt order", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Testovací zoznam");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Testovací zoznam",
    );

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });

    store.createItem(listId, "Prvá položka");
    store.createItem(listId, "Druhá položka");

    const orderedTexts = Object.values(items).map((i) => i.listItemText);
    expect(orderedTexts).toEqual(["Prvá položka", "Druhá položka"]);

    const [firstItemId] = Object.keys(items);
    store.updateItem(listId, firstItemId, { listItemDone: true });
    expect(items[firstItemId].listItemDone).toBe(true);

    store.deleteItem(listId, firstItemId);
    expect(items[firstItemId]).toBeUndefined();
  });

  it("deletes a list", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Na zmazanie");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Na zmazanie",
    );

    store.deleteList(listId);
    expect(aliceLists[listId]).toBeUndefined();
  });

  it("shares a list with another user and can remove that share", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Zdieľaný zoznam");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Zdieľaný zoznam",
    );

    let bobLists;
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });
    store.shareList(listId, bob.uid, bob.email);
    expect(bobLists[listId]).toBeDefined();
    expect(bobLists[listId].sharedWith[bob.uid]).toBe(bob.email);

    store.removeShare(listId, bob.uid);
    expect(bobLists[listId]).toBeUndefined();
  });
});

describe("mockStore catalog", () => {
  it("adds a new catalog item and notifies subscribers", () => {
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    const before = catalogItems.length;

    store.saveToCatalog(
      "Testovacia položka",
      "Testovacia kategória",
      "some-uid",
    );

    expect(catalogItems.length).toBe(before + 1);
    expect(
      catalogItems.some((item) => item.text === "Testovacia položka"),
    ).toBe(true);
  });
});

describe("mockStore catalog mutation and profile", () => {
  it("saveToCatalog records the given uid as createdBy", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });

    store.saveToCatalog("Banány", "Ovocie", alice.uid);

    const created = catalogItems.find((item) => item.text === "Banány");
    expect(created).toBeDefined();
    expect(created.createdBy).toBe(alice.uid);
  });

  it("updateCatalogItem merges the given fields", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    store.saveToCatalog("Banány", "Ovocie", alice.uid);
    const { id } = catalogItems.find((item) => item.text === "Banány");

    store.updateCatalogItem(id, {
      text: "Banán",
      category: "Ovocie a zelenina",
    });

    const updated = catalogItems.find((item) => item.id === id);
    expect(updated.text).toBe("Banán");
    expect(updated.category).toBe("Ovocie a zelenina");
    expect(updated.createdBy).toBe(alice.uid);
  });

  it("deleteCatalogItem removes the item", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    store.saveToCatalog("Banány", "Ovocie", alice.uid);
    const { id } = catalogItems.find((item) => item.text === "Banány");

    store.deleteCatalogItem(id);

    expect(catalogItems.find((item) => item.id === id)).toBeUndefined();
  });

  it("renameCategory updates the category on every given id, leaving others untouched", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    store.saveToCatalog("Banány", "Ovocie", alice.uid);
    store.saveToCatalog("Jablká", "Ovocie", alice.uid);
    store.saveToCatalog("Mrkva", "Zelenina", alice.uid);
    const banany = catalogItems.find((item) => item.text === "Banány");
    const jablka = catalogItems.find((item) => item.text === "Jablká");
    const mrkva = catalogItems.find((item) => item.text === "Mrkva");

    store.renameCategory([banany.id, jablka.id], "Ovocie a orechy");

    expect(catalogItems.find((item) => item.id === banany.id).category).toBe(
      "Ovocie a orechy",
    );
    expect(catalogItems.find((item) => item.id === jablka.id).category).toBe(
      "Ovocie a orechy",
    );
    expect(catalogItems.find((item) => item.id === mrkva.id).category).toBe(
      "Zelenina",
    );
  });

  it("subscribeToUserProfile yields the user's stored profile fields", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let profile;
    store.subscribeToUserProfile(alice.uid, (data) => {
      profile = data;
    });

    expect(profile).toEqual({ email: "alice@example.com" });
  });

  it("upsertUser merges the email without discarding other profile fields", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let profile;
    store.subscribeToUserProfile(alice.uid, (data) => {
      profile = data;
    });

    store.upsertUser(alice.uid, "alice+new@example.com");

    expect(profile).toEqual({ email: "alice+new@example.com" });
  });

  it("notifies subscribeToUserProfile subscribers when upsertUser runs again", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const seen = [];
    store.subscribeToUserProfile(alice.uid, (data) => seen.push(data));

    store.upsertUser(alice.uid, "alice+updated@example.com");

    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual({ email: "alice+updated@example.com" });
  });
});
