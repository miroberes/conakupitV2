/**
 * Migrates data from the old Firebase Realtime Database (conakupit) to
 * the new Firestore (conakupit-v2).
 *
 * Usage:
 *   node scripts/migrate-rtdb-to-firestore.js <rtdb-backup.json> <service-account.json>
 *
 * Produce the backup with:
 *   firebase database:get / --project conakupit > rtdb_backup.json
 *
 * Get the service account from:
 *   Firebase Console → conakupit-v2 → Project Settings → Service Accounts → Generate new private key
 */

const fs = require('fs');
const admin = require('firebase-admin');

const [,, backupPath, serviceAccountPath] = process.argv;

if (!backupPath || !serviceAccountPath) {
  console.error('Usage: node scripts/migrate-rtdb-to-firestore.js <rtdb-backup.json> <service-account.json>');
  process.exit(1);
}

const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  projectId: 'conakupit-v2',
});

const db = admin.firestore();
const auth = admin.auth();

// Firestore batched writes are limited to 500 ops each
async function commitInBatches(ops) {
  const BATCH_SIZE = 400;
  for (let i = 0; i < ops.length; i += BATCH_SIZE) {
    const batch = db.batch();
    ops.slice(i, i + BATCH_SIZE).forEach(({ ref, data }) => batch.set(ref, data));
    await batch.commit();
    console.log(`  committed ${Math.min(i + BATCH_SIZE, ops.length)} / ${ops.length}`);
  }
}

async function resolveEmails(uids) {
  const emailMap = {};
  await Promise.all([...uids].map(async uid => {
    try {
      const user = await auth.getUser(uid);
      emailMap[uid] = user.email ?? '';
    } catch {
      console.warn(`  could not resolve email for uid ${uid}`);
      emailMap[uid] = '';
    }
  }));
  return emailMap;
}

async function migrate() {
  const { lists = {}, listItems = {}, users = {} } = backup;

  // 1. Resolve owner emails from Firebase Auth (RTDB had no users node)
  const ownerUids = new Set(Object.values(lists).map(l => l.userId));
  console.log(`\nResolving emails for ${ownerUids.size} users from Firebase Auth...`);
  const emailMap = await resolveEmails(ownerUids);
  Object.entries(emailMap).forEach(([uid, email]) => console.log(`  ${uid} → ${email}`));

  // 2. Users — write to Firestore users collection
  const allUids = new Set([...ownerUids, ...Object.keys(users)]);
  console.log(`\nWriting ${allUids.size} user docs...`);
  const userOps = [...allUids].map(uid => ({
    ref: db.collection('users').doc(uid),
    data: { email: emailMap[uid] ?? users[uid]?.email ?? '' },
  }));
  await commitInBatches(userOps);

  // 3. Lists
  console.log(`\nMigrating ${Object.keys(lists).length} lists...`);
  const listOps = Object.entries(lists).map(([listId, data]) => {
    const ownerId = data.userId;
    return {
      ref: db.collection('lists').doc(listId),
      data: {
        listName: data.listName,
        ownerId,
        ownerEmail: emailMap[ownerId] ?? '',
        members: [ownerId],
        sharedWith: {},
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      },
    };
  });
  await commitInBatches(listOps);

  // 4. Items — flat listItems → lists/{listId}/items/{itemId} subcollection
  console.log(`\nMigrating ${Object.keys(listItems).length} items...`);
  const itemOps = Object.entries(listItems).map(([itemId, data]) => ({
    ref: db.collection('lists').doc(data.listId).collection('items').doc(itemId),
    data: {
      listItemText: data.listItemText,
      listItemDone: data.listItemDone ?? false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    },
  }));
  await commitInBatches(itemOps);

  console.log('\nMigration complete.');
}

migrate().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
