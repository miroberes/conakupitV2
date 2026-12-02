import { normalizeNicknameKey } from "../utils/nickname";
import { LIST_TYPE_COUNTER } from "../utils/listType";

let usersById;
let credentialsByEmail;
let nicknamesByKey;
let listsById;
let itemsByListId;
let catalogItems;
let catalogCategories;
let currentUser;
let idCounter;
let clock;
let listsTopic;
let itemsTopics;
let catalogTopic;
let catalogCategoriesTopic;
let authTopic;
let userProfileTopics;
let notesByItemKey; // Map<`${listId}:${itemId}`, Map<noteId, note>>
let notesTopics; // Map<`${listId}:${itemId}`, Topic>
let listSendsById;
let listSendsTopic;
let listInvitesById;
let listInvitesTopic;
let storeInitialized = false;

// Mock auth has no real backend session, so without this a full page
// reload (e.g. typing a URL directly) would silently log the user out —
// unlike real Firebase Auth, which persists sessions by default. Persist
// just the current user to sessionStorage (cleared when the tab closes,
// unlike localStorage) so a reload within the same tab keeps the session.
const SESSION_STORAGE_KEY = "conakupit.mockAuth.currentUser";

function persistSession(user) {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (user) {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // sessionStorage may be unavailable (private browsing, storage quota,
    // non-browser test environments); session persistence is a convenience
    // on top of the mock store, not a hard requirement.
  }
}

function restorePersistedSession() {
  try {
    if (typeof sessionStorage === "undefined") return;
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return;
    const persisted = JSON.parse(raw);
    if (persisted?.uid && usersById.has(persisted.uid)) {
      currentUser = { uid: persisted.uid, email: persisted.email };
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Corrupt or inaccessible storage — fall back to a logged-out session.
  }
}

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

function noteKey(listId, itemId) {
  return `${listId}:${itemId}`;
}

function getNotesTopic(listId, itemId) {
  const key = noteKey(listId, itemId);
  if (!notesTopics.has(key)) {
    notesTopics.set(key, createTopic());
  }
  return notesTopics.get(key);
}

function getUserProfileTopic(uid) {
  if (!userProfileTopics.has(uid)) {
    userProfileTopics.set(uid, createTopic());
  }
  return userProfileTopics.get(uid);
}

const CROSS_TAB_SYNC_CHANNEL_NAME = "conakupit.mockStore.userSync";
let userSyncChannel = null;

// The `MODE === "mock"` check is load-bearing for TEST ISOLATION, not just
// correctness: without it, this process-global BroadcastChannel would also
// activate during `vitest run`, where multiple test files can share a
// worker process, and would leak usersById writes between concurrently
// running, supposedly-independent test files. This only syncs usersById
// profile/nickname data — it deliberately does NOT sync nicknamesByKey (so
// in dev:mock, a nickname claimed in one tab can transiently still show as
// "available" in another tab until that tab's own claim/check happens) or
// any list/item/note/catalog state. It's scoped narrowly to what the
// nickname-adoption e2e coverage needs, not a general cross-tab sync
// mechanism.
function crossTabSyncEnabled() {
  return (
    typeof BroadcastChannel !== "undefined" && import.meta.env.MODE === "mock"
  );
}

function getUserSyncChannel() {
  if (!crossTabSyncEnabled()) return null;
  if (!userSyncChannel) {
    userSyncChannel = new BroadcastChannel(CROSS_TAB_SYNC_CHANNEL_NAME);
    userSyncChannel.onmessage = (event) => {
      ensureStore();
      const { uid, profile } = event.data;
      usersById.set(uid, profile);
      getUserProfileTopic(uid).publish();
    };
  }
  return userSyncChannel;
}

function broadcastUserProfile(uid) {
  const channel = getUserSyncChannel();
  if (!channel) return;
  channel.postMessage({ uid, profile: usersById.get(uid) });
}

function seed() {
  const aliceUid = "mock-alice";
  const bobUid = "mock-bob";
  const adminUid = "mock-admin";
  usersById.set(aliceUid, { email: "alice@example.com", nickname: "alice" });
  usersById.set(bobUid, { email: "bob@example.com", nickname: "bob" });
  usersById.set(adminUid, {
    email: "admin@example.com",
    role: "admin",
    nickname: "admin",
  });
  nicknamesByKey.set("alice", aliceUid);
  nicknamesByKey.set("bob", bobUid);
  nicknamesByKey.set("admin", adminUid);
  credentialsByEmail.set("alice@example.com", {
    uid: aliceUid,
    password: "Alice1234",
  });
  credentialsByEmail.set("bob@example.com", {
    uid: bobUid,
    password: "Bob12345",
  });
  credentialsByEmail.set("admin@example.com", {
    uid: adminUid,
    password: "Admin1234",
  });

  // Represents an account created before this feature shipped: has
  // credentials and a users/ doc, but no nickname yet — exercises the
  // login-gate flow under dev:mock/Playwright without a real Firestore
  // project.
  const legacyUid = "mock-legacy";
  usersById.set(legacyUid, { email: "legacy@example.com" });
  credentialsByEmail.set("legacy@example.com", {
    uid: legacyUid,
    password: "Legacy1234",
  });

  const nakupId = nextId();
  listsById.set(nakupId, {
    listName: "Nákup",
    listSlug: "nakup",
    ownerId: aliceUid,
    members: [aliceUid, bobUid, adminUid],
    sharedWith: {
      [bobUid]: true,
      [adminUid]: true,
    },
    createdAt: nextCreatedAt(),
  });
  const nakupItems = new Map();
  nakupItems.set(nextId(), {
    listItemText: "Mlieko",
    listItemDone: true,
    createdAt: nextCreatedAt(),
  });
  const chliebId = nextId();
  nakupItems.set(chliebId, {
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
    listSlug: "drogeria",
    ownerId: bobUid,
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

  const darcekyId = nextId();
  listsById.set(darcekyId, {
    listName: "Darčeky",
    listSlug: "darceky",
    ownerId: aliceUid,
    members: [aliceUid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  });
  const darcekyItems = new Map();
  darcekyItems.set(nextId(), {
    listItemText: "Sviečka",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  itemsByListId.set(darcekyId, darcekyItems);

  const mliecneId = nextId();
  catalogCategories.set(mliecneId, {
    name: "Mliečne",
    createdBy: aliceUid,
    isSystem: false,
    createdAt: nextCreatedAt(),
  });
  const pekarenId = nextId();
  catalogCategories.set(pekarenId, {
    name: "Pekáreň",
    createdBy: aliceUid,
    isSystem: false,
    createdAt: nextCreatedAt(),
  });
  nakupItems.set(chliebId, {
    ...nakupItems.get(chliebId),
    categoryId: pekarenId,
  });
  const drogeriaCategoryId = nextId();
  catalogCategories.set(drogeriaCategoryId, {
    name: "Drogéria",
    createdBy: aliceUid,
    isSystem: false,
    createdAt: nextCreatedAt(),
  });
  const ineId = nextId();
  catalogCategories.set(ineId, {
    name: "Iné",
    createdBy: bobUid,
    isSystem: false,
    createdAt: nextCreatedAt(),
  });
  const novinkyId = nextId();
  catalogCategories.set(novinkyId, {
    name: "Novinky",
    createdBy: adminUid,
    isSystem: true,
    createdAt: nextCreatedAt(),
  });

  [
    ["Mlieko", mliecneId, aliceUid],
    ["Maslo", mliecneId, aliceUid],
    ["Chlieb", pekarenId, aliceUid],
    ["Zubná pasta", drogeriaCategoryId, aliceUid],
    ["Sviečka", ineId, bobUid],
  ].forEach(([text, categoryId, createdBy]) => {
    catalogItems.set(nextId(), {
      text,
      categoryId,
      createdAt: nextCreatedAt(),
      createdBy,
    });
  });
}

export function resetStore() {
  usersById = new Map();
  credentialsByEmail = new Map();
  nicknamesByKey = new Map();
  listsById = new Map();
  itemsByListId = new Map();
  catalogItems = new Map();
  catalogCategories = new Map();
  currentUser = null;
  idCounter = 0;
  clock = 0;
  listsTopic = createTopic();
  itemsTopics = new Map();
  catalogTopic = createTopic();
  catalogCategoriesTopic = createTopic();
  authTopic = createTopic();
  userProfileTopics = new Map();
  notesByItemKey = new Map();
  notesTopics = new Map();
  listSendsById = new Map();
  listSendsTopic = createTopic();
  listInvitesById = new Map();
  listInvitesTopic = createTopic();

  seed();
  storeInitialized = true;
}

function ensureStore() {
  if (!storeInitialized) {
    resetStore();
    // Only restore a persisted session on this lazy first-touch init path —
    // not from resetStore() itself, which callers (notably the test suite's
    // beforeEach) rely on for a clean, logged-out slate every time.
    restorePersistedSession();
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
    const error = new Error("Nesprávny e-mail alebo heslo.");
    error.code = "auth/invalid-credential";
    throw error;
  }
  currentUser = { uid: entry.uid, email };
  persistSession(currentUser);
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
  persistSession(currentUser);
  authTopic.publish();
  return currentUser;
}

export function logoutCurrentUser() {
  ensureStore();
  currentUser = null;
  persistSession(null);
  authTopic.publish();
}

export function upsertUser(uid, email) {
  ensureStore();
  usersById.set(uid, { ...usersById.get(uid), email });
  getUserProfileTopic(uid).publish();
  broadcastUserProfile(uid);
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

export function checkNicknameAvailable(nickname) {
  ensureStore();
  return !nicknamesByKey.has(normalizeNicknameKey(nickname));
}

export function claimNickname(uid, nickname, { email, previousNickname } = {}) {
  ensureStore();
  const key = normalizeNicknameKey(nickname);
  const previousKey = previousNickname
    ? normalizeNicknameKey(previousNickname)
    : null;
  if (previousKey !== key) {
    const owner = nicknamesByKey.get(key);
    if (owner && owner !== uid) {
      const err = new Error("Nickname already taken");
      err.code = "nickname/taken";
      throw err;
    }
    if (previousKey) nicknamesByKey.delete(previousKey);
    nicknamesByKey.set(key, uid);
  }
  const fields = { nickname };
  if (email) fields.email = email;
  usersById.set(uid, { ...usersById.get(uid), ...fields });
  getUserProfileTopic(uid).publish();
  broadcastUserProfile(uid);
}

export function releaseNickname(nickname) {
  ensureStore();
  nicknamesByKey.delete(normalizeNicknameKey(nickname));
}

export function fetchNicknames(uids) {
  ensureStore();
  return Object.fromEntries(
    uids.map((uid) => [uid, usersById.get(uid)?.nickname]),
  );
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

export function createList(uid, name, listSlug, listType) {
  ensureStore();
  const id = nextId();
  const fields = {
    listName: name,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  };
  if (listType === LIST_TYPE_COUNTER) fields.listType = LIST_TYPE_COUNTER;
  listsById.set(id, fields);
  itemsByListId.set(id, new Map());
  listsTopic.publish();
}

export function updateListName(listId, name, listSlug, notesEnabled) {
  ensureStore();
  const list = listsById.get(listId);
  const next = { ...list, listName: name, listSlug };
  if (notesEnabled === false) {
    next.notesEnabled = false;
  } else {
    delete next.notesEnabled;
  }
  listsById.set(listId, next);
  listsTopic.publish();
}

export function deleteList(listId) {
  ensureStore();
  const items = itemsByListId.get(listId);
  if (items) {
    [...items.keys()].forEach((itemId) => {
      const key = noteKey(listId, itemId);
      notesByItemKey.delete(key);
      notesTopics.delete(key);
    });
  }
  listsById.delete(listId);
  itemsByListId.delete(listId);
  itemsTopics.delete(listId);
  for (const [id, inv] of listInvitesById) {
    if (inv.listId === listId) listInvitesById.delete(id);
  }
  listInvitesTopic.publish();
  listsTopic.publish();
}

// Test-seeding helper only — the app shares via listInvites now (no direct
// member write). Kept for mockStore tests, like findUserByEmail.
export function shareList(listId, inviteeUid) {
  ensureStore();
  const list = listsById.get(listId);
  listsById.set(listId, {
    ...list,
    members: [...new Set([...list.members, inviteeUid])],
    sharedWith: { ...list.sharedWith, [inviteeUid]: true },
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

export function createItem(listId, text, createdBy, categoryId) {
  ensureStore();
  const fields = {
    listItemText: text,
    listItemDone: false,
    createdAt: nextCreatedAt(),
    createdBy,
  };
  if (categoryId) fields.categoryId = categoryId;
  itemsByListId.get(listId).set(nextId(), fields);
  getItemsTopic(listId).publish();
}

export function createCounterItem(listId, text, createdBy, categoryId) {
  ensureStore();
  const fields = {
    listItemText: text,
    listItemDone: false,
    createdAt: nextCreatedAt(),
    createdBy,
    history: {},
  };
  if (categoryId) fields.categoryId = categoryId;
  itemsByListId.get(listId).set(nextId(), fields);
  getItemsTopic(listId).publish();
}

export function updateCounterItem(listId, itemId, fields) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = { ...items.get(itemId) };
  if ("listItemText" in fields) item.listItemText = fields.listItemText;
  if ("categoryId" in fields) {
    if (fields.categoryId) item.categoryId = fields.categoryId;
    else delete item.categoryId;
  }
  items.set(itemId, item);
  getItemsTopic(listId).publish();
}

function writeDayCount(items, itemId, dateKey, compute) {
  const item = items.get(itemId);
  const history = item.history ?? {};
  items.set(itemId, {
    ...item,
    history: { ...history, [dateKey]: compute(history[dateKey] ?? 0) },
  });
}

export function adjustItemCount(listId, itemId, dateKey, delta) {
  ensureStore();
  writeDayCount(
    itemsByListId.get(listId),
    itemId,
    dateKey,
    (current) => current + delta,
  );
  getItemsTopic(listId).publish();
}

export function setItemDayCount(listId, itemId, dateKey, count) {
  ensureStore();
  writeDayCount(itemsByListId.get(listId), itemId, dateKey, () => count);
  getItemsTopic(listId).publish();
}

export function resetItemCounts(listId, itemIds, dateKey) {
  ensureStore();
  const items = itemsByListId.get(listId);
  itemIds.forEach((itemId) => writeDayCount(items, itemId, dateKey, () => 0));
  getItemsTopic(listId).publish();
}

export function updateItem(listId, itemId, fields) {
  ensureStore();
  const items = itemsByListId.get(listId);
  items.set(itemId, { ...items.get(itemId), ...fields });
  getItemsTopic(listId).publish();
}

export function markItemDone(listId, itemId, uid, nickname) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  items.set(itemId, {
    ...item,
    listItemDone: true,
    doneBy: [...(item.doneBy || []), { uid, nickname, at: Date.now() }],
  });
  getItemsTopic(listId).publish();
}

export function markItemUndone(listId, itemId, uid, nickname) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  items.set(itemId, {
    ...item,
    listItemDone: false,
    undoneBy: [...(item.undoneBy || []), { uid, nickname, at: Date.now() }],
  });
  getItemsTopic(listId).publish();
}

export function deleteItem(listId, itemId) {
  ensureStore();
  itemsByListId.get(listId).delete(itemId);
  const key = noteKey(listId, itemId);
  notesByItemKey.delete(key);
  if (notesTopics.has(key)) {
    getNotesTopic(listId, itemId).publish();
    notesTopics.delete(key);
  }
  getItemsTopic(listId).publish();
}

export function subscribeToNotes(listId, itemId, onNext) {
  ensureStore();
  return getNotesTopic(listId, itemId).subscribe(() => {
    const notes = notesByItemKey.get(noteKey(listId, itemId)) ?? new Map();
    const data = {};
    [...notes.entries()]
      .sort((a, b) => a[1].createdAt - b[1].createdAt)
      .forEach(([id, note]) => {
        data[id] = note;
      });
    onNext(data);
  });
}

export function createNote(listId, itemId, noteText, uid, nickname) {
  ensureStore();
  const list = listsById.get(listId);
  const item = itemsByListId.get(listId).get(itemId);
  if (list.notesEnabled === false || item.notesEnabled === false) {
    throw new Error("Poznámky sú pre túto položku alebo zoznam vypnuté.");
  }
  const key = noteKey(listId, itemId);
  if (!notesByItemKey.has(key)) notesByItemKey.set(key, new Map());
  notesByItemKey.get(key).set(nextId(), {
    noteText,
    createdBy: uid,
    createdByNickname: nickname,
    createdAt: nextCreatedAt(),
  });
  getNotesTopic(listId, itemId).publish();

  const items = itemsByListId.get(listId);
  const stampedAt = nextCreatedAt();
  items.set(itemId, {
    ...item,
    lastNoteAt: stampedAt,
    notesViewedBy: { ...(item.notesViewedBy || {}), [uid]: stampedAt },
  });
  getItemsTopic(listId).publish();
}

export function deleteNote(listId, itemId, noteId) {
  ensureStore();
  notesByItemKey.get(noteKey(listId, itemId))?.delete(noteId);
  getNotesTopic(listId, itemId).publish();
}

export function markNotesViewed(listId, itemId, uid) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  items.set(itemId, {
    ...item,
    notesViewedBy: { ...(item.notesViewedBy || {}), [uid]: nextCreatedAt() },
  });
  getItemsTopic(listId).publish();
}

export function markNotesUnread(listId, itemId, uid) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  const notesViewedBy = { ...(item.notesViewedBy || {}) };
  delete notesViewedBy[uid];
  items.set(itemId, { ...item, notesViewedBy });
  getItemsTopic(listId).publish();
}

// ---- Catalog ----

function getListMateUids(uid) {
  const mates = new Set();
  listsById.forEach((listData) => {
    if (listData.members.includes(uid)) {
      listData.members.forEach((memberUid) => {
        if (memberUid !== uid) mates.add(memberUid);
      });
    }
  });
  return mates;
}

export function subscribeToCatalog(categoryIds, onNext) {
  ensureStore();
  if (categoryIds.length === 0) {
    onNext([]);
    return () => {};
  }
  return catalogTopic.subscribe(() => {
    onNext(
      [...catalogItems.entries()]
        .filter(([, item]) => categoryIds.includes(item.categoryId))
        .map(([id, item]) => ({ id, ...item })),
    );
  });
}

export function subscribeToCategories(uid, onNext) {
  ensureStore();
  const emit = () => {
    const mateUids = getListMateUids(uid);
    onNext(
      [...catalogCategories.entries()]
        .filter(
          ([, category]) =>
            category.createdBy === uid ||
            category.isSystem ||
            mateUids.has(category.createdBy),
        )
        .map(([id, category]) => ({ id, ...category })),
    );
  };
  const unsubCategories = catalogCategoriesTopic.subscribe(emit);
  const unsubLists = listsTopic.subscribe(emit);
  return () => {
    unsubCategories();
    unsubLists();
  };
}

export function createCategory(name, createdBy, isSystem) {
  ensureStore();
  const id = nextId();
  catalogCategories.set(id, {
    name,
    createdBy,
    isSystem,
    createdAt: nextCreatedAt(),
  });
  catalogCategoriesTopic.publish();
  return id;
}

export function renameCategory(categoryId, newName) {
  ensureStore();
  catalogCategories.set(categoryId, {
    ...catalogCategories.get(categoryId),
    name: newName,
  });
  catalogCategoriesTopic.publish();
}

export function deleteCategory(categoryId, itemIds) {
  ensureStore();
  itemIds.forEach((id) => catalogItems.delete(id));
  catalogCategories.delete(categoryId);
  catalogTopic.publish();
  catalogCategoriesTopic.publish();
}

export function getAccountOwnershipManifest(uid) {
  ensureStore();
  const ownedLists = [];
  const memberOnlyLists = [];
  listsById.forEach((listData, id) => {
    if (!listData.members.includes(uid)) return;
    const entry = { id, listName: listData.listName };
    if (listData.ownerId === uid) {
      ownedLists.push(entry);
    } else {
      memberOnlyLists.push(entry);
    }
  });

  const ownCategories = [];
  catalogCategories.forEach((category, id) => {
    if (category.createdBy === uid && !category.isSystem) {
      ownCategories.push({ id, name: category.name });
    }
  });

  return { ownedLists, memberOnlyLists, ownCategories };
}

export function deleteOwnCategory(categoryId) {
  ensureStore();
  const itemIds = [...catalogItems.entries()]
    .filter(([, item]) => item.categoryId === categoryId)
    .map(([id]) => id);
  itemIds.forEach((id) => catalogItems.delete(id));
  catalogCategories.delete(categoryId);
  catalogTopic.publish();
  catalogCategoriesTopic.publish();
}

export function deleteUserProfile(uid) {
  ensureStore();
  usersById.delete(uid);
  getUserProfileTopic(uid).publish();
}

export function markAccountDeletionRequested(uid) {
  ensureStore();
  usersById.set(uid, {
    ...usersById.get(uid),
    accountDeletionRequestedAt: nextCreatedAt(),
  });
  getUserProfileTopic(uid).publish();
}

export function cancelAccountDeletion(uid) {
  ensureStore();
  const profile = usersById.get(uid);
  if (!profile) return;
  const nextProfile = { ...profile };
  delete nextProfile.accountDeletionRequestedAt;
  usersById.set(uid, nextProfile);
  getUserProfileTopic(uid).publish();
}

export function markAccountDataDeleted(uid) {
  ensureStore();
  usersById.set(uid, {
    accountDeletionRequestedAt: nextCreatedAt(),
    allDataDeleted: true,
    dataDeletedAt: nextCreatedAt(),
  });
  getUserProfileTopic(uid).publish();
}

export function reauthenticateCurrentUser(email, password) {
  ensureStore();
  const entry = credentialsByEmail.get(email);
  if (!entry || entry.password !== password) {
    const error = new Error("Nesprávny e-mail alebo heslo.");
    error.code = "auth/invalid-credential";
    throw error;
  }
}

export function deleteCurrentUserAccount() {
  ensureStore();
  if (currentUser) {
    credentialsByEmail.delete(currentUser.email);
  }
  currentUser = null;
  persistSession(null);
  authTopic.publish();
}

export function saveToCatalog(text, categoryId, uid) {
  ensureStore();
  catalogItems.set(nextId(), {
    text,
    categoryId,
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

export function deleteCatalogItem(id) {
  ensureStore();
  catalogItems.delete(id);
  catalogTopic.publish();
}

// ---- List sends ----

export function subscribeToIncomingListSends(emailKey, onNext) {
  ensureStore();
  return listSendsTopic.subscribe(() => {
    const data = [...listSendsById.entries()]
      .filter(
        ([, send]) => send.toEmailKey === emailKey && send.status === "pending",
      )
      .sort((a, b) => a[1].createdAt - b[1].createdAt)
      .map(([id, send]) => ({ id, ...send }));
    onNext(data);
  });
}

export function createListSend(
  fromUid,
  fromNickname,
  toEmailKey,
  listName,
  items,
) {
  ensureStore();
  const id = nextId();
  listSendsById.set(id, {
    fromUid,
    fromNickname,
    toEmailKey,
    listName,
    items,
    status: "pending",
    createdAt: nextCreatedAt(),
    respondedAt: null,
  });
  listSendsTopic.publish();
  return id;
}

export function declineListSend(sendId) {
  ensureStore();
  listSendsById.set(sendId, {
    ...listSendsById.get(sendId),
    status: "declined",
    respondedAt: nextCreatedAt(),
  });
  listSendsTopic.publish();
}

export function acceptListSend(sendId, resolvedItems, uid, listName, listSlug) {
  ensureStore();
  const listId = nextId();
  listsById.set(listId, {
    listName,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  });

  const items = new Map();
  resolvedItems.forEach(({ text, categoryId }) => {
    const fields = {
      listItemText: text,
      listItemDone: false,
      createdAt: nextCreatedAt(),
      createdBy: uid,
    };
    if (categoryId) fields.categoryId = categoryId;
    items.set(nextId(), fields);
  });
  itemsByListId.set(listId, items);

  listSendsById.set(sendId, {
    ...listSendsById.get(sendId),
    status: "accepted",
    respondedAt: nextCreatedAt(),
  });

  listsTopic.publish();
  listSendsTopic.publish();
  return listId;
}

// ---- List invites ----

export function createListInvite(
  listId,
  listName,
  fromUid,
  fromNickname,
  toEmailKey,
) {
  ensureStore();
  const id = `${listId}_${toEmailKey}`;
  const existing = listInvitesById.get(id);
  // Mirrors listInvites.real: a still-pending invite is left untouched; a
  // declined/accepted one is replaced with a fresh pending invite.
  if (existing && existing.status === "pending") return id;
  listInvitesById.set(id, {
    id,
    listId,
    listName,
    fromUid,
    fromNickname,
    toEmailKey,
    status: "pending",
    createdAt: Date.now(),
    respondedAt: null,
  });
  listInvitesTopic.publish();
  return id;
}

export function subscribeToIncomingListInvites(emailKey, onNext) {
  ensureStore();
  return listInvitesTopic.subscribe(() => {
    onNext(
      [...listInvitesById.values()]
        .filter((i) => i.toEmailKey === emailKey && i.status === "pending")
        .sort((a, b) => a.createdAt - b.createdAt),
    );
  });
}

export function acceptListInvite(id, listId, uid) {
  ensureStore();
  const list = listsById.get(listId);
  if (list && !list.members.includes(uid)) {
    listsById.set(listId, {
      ...list,
      members: [...list.members, uid],
      sharedWith: { ...list.sharedWith, [uid]: true },
    });
    listsTopic.publish();
  }
  listInvitesById.set(id, {
    ...listInvitesById.get(id),
    status: "accepted",
    respondedAt: Date.now(),
  });
  listInvitesTopic.publish();
}

export function declineListInvite(id) {
  ensureStore();
  listInvitesById.set(id, {
    ...listInvitesById.get(id),
    status: "declined",
    respondedAt: Date.now(),
  });
  listInvitesTopic.publish();
}

export function createListWithItems(uid, listName, listSlug, items, listType) {
  ensureStore();
  const listId = nextId();
  const isCounter = listType === LIST_TYPE_COUNTER;
  const listFields = {
    listName,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  };
  if (isCounter) listFields.listType = LIST_TYPE_COUNTER;
  listsById.set(listId, listFields);

  const storedItems = new Map();
  items.forEach(({ text, categoryId, done, history }) => {
    const fields = {
      listItemText: text,
      listItemDone: done,
      createdAt: nextCreatedAt(),
      createdBy: uid,
    };
    if (categoryId) fields.categoryId = categoryId;
    if (isCounter) fields.history = history ?? {};
    storedItems.set(nextId(), fields);
  });
  itemsByListId.set(listId, storedItems);

  listsTopic.publish();
  return listId;
}
