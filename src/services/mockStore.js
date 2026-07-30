let usersById;
let credentialsByEmail;
let listsById;
let itemsByListId;
let catalogItems;
let currentUser;
let idCounter;
let clock;
let listsTopic;
let itemsTopics;
let catalogTopic;
let authTopic;
let userProfileTopics;
let storeInitialized = false;

function nextId() {
  idCounter += 1;
  return `mock-${idCounter}`;
}

function nextCreatedAt() {
  clock += 1;
  return clock;
}

function createTopic() {
  const subscribers = new Set();
  return {
    subscribe(callback) {
      subscribers.add(callback);
      callback();
      return () => subscribers.delete(callback);
    },
    publish() {
      subscribers.forEach((callback) => callback());
    },
  };
}

function getItemsTopic(listId) {
  if (!itemsTopics.has(listId)) {
    itemsTopics.set(listId, createTopic());
  }
  return itemsTopics.get(listId);
}

function getUserProfileTopic(uid) {
  if (!userProfileTopics.has(uid)) {
    userProfileTopics.set(uid, createTopic());
  }
  return userProfileTopics.get(uid);
}

function seed() {
  const aliceUid = "mock-alice";
  const bobUid = "mock-bob";
  usersById.set(aliceUid, { email: "alice@example.com" });
  usersById.set(bobUid, { email: "bob@example.com" });
  credentialsByEmail.set("alice@example.com", {
    uid: aliceUid,
    password: "Alice1234",
  });
  credentialsByEmail.set("bob@example.com", {
    uid: bobUid,
    password: "Bob12345",
  });

  const nakupId = nextId();
  listsById.set(nakupId, {
    listName: "Nákup",
    ownerId: aliceUid,
    ownerEmail: "alice@example.com",
    members: [aliceUid, bobUid],
    sharedWith: { [bobUid]: "bob@example.com" },
    createdAt: nextCreatedAt(),
  });
  const nakupItems = new Map();
  nakupItems.set(nextId(), {
    listItemText: "Mlieko",
    listItemDone: true,
    createdAt: nextCreatedAt(),
  });
  nakupItems.set(nextId(), {
    listItemText: "Chlieb",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  nakupItems.set(nextId(), {
    listItemText: "Vajcia",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  itemsByListId.set(nakupId, nakupItems);

  const drogeriaId = nextId();
  listsById.set(drogeriaId, {
    listName: "Drogéria",
    ownerId: bobUid,
    ownerEmail: "bob@example.com",
    members: [bobUid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  });
  const drogeriaItems = new Map();
  drogeriaItems.set(nextId(), {
    listItemText: "Zubná pasta",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  drogeriaItems.set(nextId(), {
    listItemText: "Šampón",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  itemsByListId.set(drogeriaId, drogeriaItems);

  [
    ["Mlieko", "Mliečne"],
    ["Chlieb", "Pekáreň"],
    ["Maslo", "Mliečne"],
    ["Zubná pasta", "Drogéria"],
  ].forEach(([text, category]) => {
    catalogItems.set(nextId(), {
      text,
      category,
      createdAt: nextCreatedAt(),
      createdBy: aliceUid,
    });
  });
}

export function resetStore() {
  usersById = new Map();
  credentialsByEmail = new Map();
  listsById = new Map();
  itemsByListId = new Map();
  catalogItems = new Map();
  currentUser = null;
  idCounter = 0;
  clock = 0;
  listsTopic = createTopic();
  itemsTopics = new Map();
  catalogTopic = createTopic();
  authTopic = createTopic();
  userProfileTopics = new Map();

  seed();
  storeInitialized = true;
}

function ensureStore() {
  if (!storeInitialized) {
    resetStore();
  }
}

// ---- Auth ----

export function getCurrentUser() {
  ensureStore();
  return currentUser;
}

export function subscribeToAuthState(onChange) {
  ensureStore();
  return authTopic.subscribe(() => onChange(currentUser));
}

export function loginWithCredentials(email, password) {
  ensureStore();
  const entry = credentialsByEmail.get(email);
  if (!entry || entry.password !== password) {
    throw new Error("Nesprávny e-mail alebo heslo.");
  }
  currentUser = { uid: entry.uid, email };
  authTopic.publish();
  return currentUser;
}

export function signupWithCredentials(email, password) {
  ensureStore();
  if (credentialsByEmail.has(email)) {
    throw new Error("Tento e-mail je už zaregistrovaný.");
  }
  const uid = nextId();
  credentialsByEmail.set(email, { uid, password });
  usersById.set(uid, { email });
  currentUser = { uid, email };
  authTopic.publish();
  return currentUser;
}

export function logoutCurrentUser() {
  ensureStore();
  currentUser = null;
  authTopic.publish();
}

export function upsertUser(uid, email) {
  ensureStore();
  usersById.set(uid, { ...usersById.get(uid), email });
  getUserProfileTopic(uid).publish();
}

export function subscribeToUserProfile(uid, onNext) {
  ensureStore();
  return getUserProfileTopic(uid).subscribe(() => {
    onNext(usersById.get(uid) ?? null);
  });
}

export function getUser(uid) {
  ensureStore();
  return usersById.get(uid) ?? null;
}

export function findUserByEmail(email) {
  ensureStore();
  const entry = credentialsByEmail.get(email);
  if (!entry) return null;
  return { uid: entry.uid, email };
}

// ---- Lists ----

export function subscribeToLists(uid, onNext) {
  ensureStore();
  return listsTopic.subscribe(() => {
    const data = {};
    listsById.forEach((listData, id) => {
      if (listData.members.includes(uid)) {
        data[id] = listData;
      }
    });
    onNext(data);
  });
}

export function createList(uid, ownerEmail, name) {
  ensureStore();
  const id = nextId();
  listsById.set(id, {
    listName: name,
    ownerId: uid,
    ownerEmail,
    members: [uid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  });
  itemsByListId.set(id, new Map());
  listsTopic.publish();
}

export function updateListName(listId, name) {
  ensureStore();
  listsById.set(listId, { ...listsById.get(listId), listName: name });
  listsTopic.publish();
}

export function hasItems(listId) {
  ensureStore();
  const items = itemsByListId.get(listId);
  return !!items && items.size > 0;
}

export function deleteList(listId) {
  ensureStore();
  listsById.delete(listId);
  itemsByListId.delete(listId);
  itemsTopics.delete(listId);
  listsTopic.publish();
}

export function shareList(listId, inviteeUid, inviteeEmail) {
  ensureStore();
  const list = listsById.get(listId);
  listsById.set(listId, {
    ...list,
    members: [...new Set([...list.members, inviteeUid])],
    sharedWith: { ...list.sharedWith, [inviteeUid]: inviteeEmail },
  });
  listsTopic.publish();
}

export function removeShare(listId, uid) {
  ensureStore();
  const list = listsById.get(listId);
  const sharedWith = { ...list.sharedWith };
  delete sharedWith[uid];
  listsById.set(listId, {
    ...list,
    members: list.members.filter((memberUid) => memberUid !== uid),
    sharedWith,
  });
  listsTopic.publish();
}

// ---- Items ----

export function subscribeToItems(listId, onNext) {
  ensureStore();
  return getItemsTopic(listId).subscribe(() => {
    const items = itemsByListId.get(listId) ?? new Map();
    const data = {};
    [...items.entries()]
      .sort((a, b) => a[1].createdAt - b[1].createdAt)
      .forEach(([id, item]) => {
        data[id] = item;
      });
    onNext(data);
  });
}

export function createItem(listId, text) {
  ensureStore();
  itemsByListId.get(listId).set(nextId(), {
    listItemText: text,
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  getItemsTopic(listId).publish();
}

export function updateItem(listId, itemId, fields) {
  ensureStore();
  const items = itemsByListId.get(listId);
  items.set(itemId, { ...items.get(itemId), ...fields });
  getItemsTopic(listId).publish();
}

export function deleteItem(listId, itemId) {
  ensureStore();
  itemsByListId.get(listId).delete(itemId);
  getItemsTopic(listId).publish();
}

// ---- Catalog ----

export function subscribeToCatalog(onNext) {
  ensureStore();
  return catalogTopic.subscribe(() => {
    onNext([...catalogItems.entries()].map(([id, item]) => ({ id, ...item })));
  });
}

export function saveToCatalog(text, category, uid) {
  ensureStore();
  catalogItems.set(nextId(), {
    text,
    category,
    createdAt: nextCreatedAt(),
    createdBy: uid,
  });
  catalogTopic.publish();
}

export function updateCatalogItem(id, fields) {
  ensureStore();
  catalogItems.set(id, { ...catalogItems.get(id), ...fields });
  catalogTopic.publish();
}

export function renameCategory(ids, newCategory) {
  ensureStore();
  ids.forEach((id) => {
    catalogItems.set(id, { ...catalogItems.get(id), category: newCategory });
  });
  catalogTopic.publish();
}

export function deleteCatalogItem(id) {
  ensureStore();
  catalogItems.delete(id);
  catalogTopic.publish();
}
