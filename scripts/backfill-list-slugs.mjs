#!/usr/bin/env node
// One-time migration: backfills the listSlug field for every existing
// `lists/{listId}` document that doesn't have one yet. Safe to re-run —
// any list that already has a listSlug is left untouched.
//
// Requires Application Default Credentials for the conakupit-v2 project
// (e.g. `gcloud auth application-default login`, or
// GOOGLE_APPLICATION_CREDENTIALS pointing at a service account key).
//
// Run with: npm run migrate:list-slugs

import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { slugify } from "../src/utils/slug.js";

const PROJECT_ID = "conakupit-v2";

async function main() {
  initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore();

  const snapshot = await db.collection("lists").get();

  const byOwner = new Map();
  const takenByOwner = new Map(); // ownerId -> Set<existing slug>
  let alreadyMigrated = 0;
  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    if (data.listSlug) {
      alreadyMigrated += 1;
      if (!takenByOwner.has(data.ownerId))
        takenByOwner.set(data.ownerId, new Set());
      takenByOwner.get(data.ownerId).add(data.listSlug);
      return;
    }
    const list = { id: docSnap.id, ...data };
    if (!byOwner.has(list.ownerId)) byOwner.set(list.ownerId, []);
    byOwner.get(list.ownerId).push(list);
  });

  const writes = [];
  byOwner.forEach((ownerLists, ownerId) => {
    ownerLists.sort((a, b) => {
      const aTime = a.createdAt?.toMillis?.() ?? 0;
      const bTime = b.createdAt?.toMillis?.() ?? 0;
      return aTime - bTime;
    });

    const usedSlugs = new Set(takenByOwner.get(ownerId) ?? []);
    ownerLists.forEach((list) => {
      const base = slugify(list.listName);
      let candidate = base;
      let suffix = 2;
      while (usedSlugs.has(candidate)) {
        candidate = `${base}-${suffix}`;
        suffix += 1;
      }
      usedSlugs.add(candidate);
      writes.push({
        id: list.id,
        ownerId,
        name: list.listName,
        listSlug: candidate,
      });
    });
  });

  for (const write of writes) {
    // eslint-disable-next-line no-await-in-loop
    await db
      .collection("lists")
      .doc(write.id)
      .update({ listSlug: write.listSlug });
    console.log(
      `updated ${write.id} (owner ${write.ownerId}): "${write.name}" -> ${write.listSlug}`,
    );
  }

  console.log(
    `\nDone. Updated ${writes.length} list(s), skipped ${alreadyMigrated} already-migrated list(s).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
