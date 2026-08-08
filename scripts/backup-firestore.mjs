#!/usr/bin/env node
// One-off ops script: snapshots every document in conakupit-v2's Firestore
// (users, lists + items + notes, catalogItems, catalogCategories) to a
// single timestamped JSON file under backups/. No automated test coverage —
// matches the backfill-list-slugs.mjs precedent, since this needs a live
// Firestore project to do anything meaningful. The pure data-shaping
// helpers it uses live in scripts/lib/firestoreSnapshot.mjs and are
// unit-tested there instead.
//
// Requires Application Default Credentials for the conakupit-v2 project
// (e.g. `gcloud auth application-default login`, or
// GOOGLE_APPLICATION_CREDENTIALS pointing at a service account key).
//
// Run with: npm run backup:firestore

import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { toPlainJSON, toFilenameTimestamp } from "./lib/firestoreSnapshot.mjs";

const PROJECT_ID = "conakupit-v2";
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKUPS_DIR = path.join(SCRIPT_DIR, "..", "backups");

async function collectionToObject(collectionRef) {
  const snapshot = await collectionRef.get();
  const result = {};
  snapshot.forEach((docSnap) => {
    result[docSnap.id] = toPlainJSON(docSnap.data());
  });
  return result;
}

async function listsToObject(db) {
  const listsSnap = await db.collection("lists").get();
  const lists = {};

  for (const listDoc of listsSnap.docs) {
    // eslint-disable-next-line no-await-in-loop
    const itemsSnap = await listDoc.ref.collection("items").get();
    const items = {};

    for (const itemDoc of itemsSnap.docs) {
      // eslint-disable-next-line no-await-in-loop
      const notesSnap = await itemDoc.ref.collection("notes").get();
      const notes = {};
      notesSnap.forEach((noteDoc) => {
        notes[noteDoc.id] = toPlainJSON(noteDoc.data());
      });
      items[itemDoc.id] = { ...toPlainJSON(itemDoc.data()), notes };
    }

    lists[listDoc.id] = { ...toPlainJSON(listDoc.data()), items };
  }

  return lists;
}

async function main() {
  initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore();

  const users = await collectionToObject(db.collection("users"));
  const catalogItems = await collectionToObject(
    db.collection("catalogItems"),
  );
  const catalogCategories = await collectionToObject(
    db.collection("catalogCategories"),
  );
  const lists = await listsToObject(db);

  const snapshot = {
    exportedAt: new Date().toISOString(),
    users,
    lists,
    catalogItems,
    catalogCategories,
  };

  await mkdir(BACKUPS_DIR, { recursive: true });
  const finalName = `firestore-backup-${toFilenameTimestamp(snapshot.exportedAt)}.json`;
  const finalPath = path.join(BACKUPS_DIR, finalName);
  const tempPath = `${finalPath}.tmp`;

  await writeFile(tempPath, JSON.stringify(snapshot, null, 2));
  await rename(tempPath, finalPath);

  console.log(`Backup written to ${finalPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
