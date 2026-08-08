#!/usr/bin/env node
// One-off ops script: wipes conakupit-v2's Firestore data (users, lists +
// items + notes, catalogItems, catalogCategories) and replays a snapshot
// produced by backup-firestore.mjs back in exactly as it was. This is a
// full wipe-then-replay, not a merge — a merge could leave behind
// migration-created documents that don't belong in a true rollback. See
// docs/superpowers/specs/2026-08-08-firestore-backup-restore-and-maintenance-mode-design.md.
//
// Requires Application Default Credentials for the conakupit-v2 project
// (e.g. `gcloud auth application-default login`, or
// GOOGLE_APPLICATION_CREDENTIALS pointing at a service account key).
//
// Run with:
//   npm run restore:firestore -- <snapshot-file> --yes conakupit-v2

import { readFile } from "node:fs/promises";
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  fromPlainJSON,
  validateSnapshotShape,
  parseRestoreArgs,
} from "./lib/firestoreSnapshot.mjs";

const PROJECT_ID = "conakupit-v2";
const FIRESTORE_BATCH_LIMIT = 500;

async function deleteRefsInChunks(db, refs) {
  for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = db.batch();
    refs
      .slice(i, i + FIRESTORE_BATCH_LIMIT)
      .forEach((ref) => batch.delete(ref));
    // eslint-disable-next-line no-await-in-loop
    await batch.commit();
  }
}

async function writeDocsInChunks(db, docs) {
  for (let i = 0; i < docs.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = db.batch();
    docs
      .slice(i, i + FIRESTORE_BATCH_LIMIT)
      .forEach(({ ref, data }) => batch.set(ref, data));
    // eslint-disable-next-line no-await-in-loop
    await batch.commit();
  }
}

async function gatherDeleteRefs(db) {
  const refs = [];

  const usersSnap = await db.collection("users").get();
  usersSnap.forEach((d) => refs.push(d.ref));

  const catalogItemsSnap = await db.collection("catalogItems").get();
  catalogItemsSnap.forEach((d) => refs.push(d.ref));

  const catalogCategoriesSnap = await db.collection("catalogCategories").get();
  catalogCategoriesSnap.forEach((d) => refs.push(d.ref));

  const listsSnap = await db.collection("lists").get();
  for (const listDoc of listsSnap.docs) {
    // eslint-disable-next-line no-await-in-loop
    const itemsSnap = await listDoc.ref.collection("items").get();
    for (const itemDoc of itemsSnap.docs) {
      // eslint-disable-next-line no-await-in-loop
      const notesSnap = await itemDoc.ref.collection("notes").get();
      notesSnap.forEach((noteDoc) => refs.push(noteDoc.ref));
      refs.push(itemDoc.ref);
    }
    refs.push(listDoc.ref);
  }

  return refs;
}

function buildWriteOps(db, snapshot) {
  const ops = [];

  Object.entries(snapshot.users).forEach(([uid, data]) => {
    ops.push({
      ref: db.collection("users").doc(uid),
      data: fromPlainJSON(data),
    });
  });

  Object.entries(snapshot.catalogItems).forEach(([id, data]) => {
    ops.push({
      ref: db.collection("catalogItems").doc(id),
      data: fromPlainJSON(data),
    });
  });

  Object.entries(snapshot.catalogCategories).forEach(([id, data]) => {
    ops.push({
      ref: db.collection("catalogCategories").doc(id),
      data: fromPlainJSON(data),
    });
  });

  Object.entries(snapshot.lists).forEach(([listId, listEntry]) => {
    const { items = {}, ...listData } = listEntry;
    const listRef = db.collection("lists").doc(listId);
    ops.push({ ref: listRef, data: fromPlainJSON(listData) });

    Object.entries(items).forEach(([itemId, itemEntry]) => {
      const { notes = {}, ...itemData } = itemEntry;
      const itemRef = listRef.collection("items").doc(itemId);
      ops.push({ ref: itemRef, data: fromPlainJSON(itemData) });

      Object.entries(notes).forEach(([noteId, noteData]) => {
        ops.push({
          ref: itemRef.collection("notes").doc(noteId),
          data: fromPlainJSON(noteData),
        });
      });
    });
  });

  return ops;
}

async function main() {
  const snapshotPath = parseRestoreArgs(process.argv.slice(2), PROJECT_ID);

  const raw = await readFile(snapshotPath, "utf8");
  const snapshot = JSON.parse(raw);
  validateSnapshotShape(snapshot);

  initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore();

  const writeOps = buildWriteOps(db, snapshot);
  if (writeOps.length === 0) {
    console.warn(
      "Warning: this snapshot contains 0 documents — restoring it will leave the database empty.",
    );
  }

  console.log(`Wiping ${PROJECT_ID}...`);
  const deleteRefs = await gatherDeleteRefs(db);
  await deleteRefsInChunks(db, deleteRefs);
  console.log(`Deleted ${deleteRefs.length} document(s).`);

  console.log(
    `Replaying snapshot from ${snapshotPath} (exported ${snapshot.exportedAt})...`,
  );
  await writeDocsInChunks(db, writeOps);
  console.log(`Restored ${writeOps.length} document(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
