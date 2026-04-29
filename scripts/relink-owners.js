/**
 * Resolves old Auth UIDs → emails → new Auth UIDs, then updates
 * migrated Firestore lists to use the correct conakupit-v2 UIDs.
 *
 * Usage:
 *   node scripts/relink-owners.js sa-old.json sa.json
 */

const fs = require('fs');
const admin = require('firebase-admin');

const [,, oldSaPath, newSaPath] = process.argv;

if (!oldSaPath || !newSaPath) {
  console.error('Usage: node scripts/relink-owners.js <sa-old.json> <sa-new.json>');
  process.exit(1);
}

const oldApp = admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(fs.readFileSync(oldSaPath, 'utf8'))),
}, 'old');

const newApp = admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(fs.readFileSync(newSaPath, 'utf8'))),
  projectId: 'conakupit-v2',
}, 'new');

const oldAuth = oldApp.auth();
const newAuth = newApp.auth();
const db = newApp.firestore();

async function relink() {
  // 1. Get all distinct old UIDs from migrated lists
  const listsSnap = await db.collection('lists').get();
  const oldUids = new Set(listsSnap.docs.map(d => d.data().ownerId));
  console.log(`\nFound ${oldUids.size} distinct owner UIDs in Firestore:`, [...oldUids]);

  // 2. Look up email for each old UID in conakupit Auth
  console.log('\nLooking up emails in old project Auth...');
  const oldUidToEmail = {};
  await Promise.all([...oldUids].map(async uid => {
    try {
      const user = await oldAuth.getUser(uid);
      oldUidToEmail[uid] = user.email;
      console.log(`  ${uid} → ${user.email}`);
    } catch {
      console.warn(`  ${uid} → NOT FOUND in old Auth`);
    }
  }));

  // 3. Look up new UID for each email in conakupit-v2 Auth
  console.log('\nLooking up UIDs in new project Auth...');
  const oldUidToNewUid = {};
  await Promise.all(Object.entries(oldUidToEmail).map(async ([oldUid, email]) => {
    try {
      const user = await newAuth.getUserByEmail(email);
      oldUidToNewUid[oldUid] = user.uid;
      console.log(`  ${email}: ${oldUid} → ${user.uid}`);
    } catch {
      console.warn(`  ${email}: no account in conakupit-v2 yet — skipping`);
    }
  }));

  if (Object.keys(oldUidToNewUid).length === 0) {
    console.log('\nNo matching accounts found in conakupit-v2. Have the users logged in yet?');
    process.exit(0);
  }

  // 4. Update lists
  console.log('\nUpdating lists...');
  const BATCH_SIZE = 400;
  const listsToUpdate = listsSnap.docs.filter(d => oldUidToNewUid[d.data().ownerId]);
  console.log(`  ${listsToUpdate.length} lists to update`);

  for (let i = 0; i < listsToUpdate.length; i += BATCH_SIZE) {
    const batch = db.batch();
    listsToUpdate.slice(i, i + BATCH_SIZE).forEach(doc => {
      const oldUid = doc.data().ownerId;
      const newUid = oldUidToNewUid[oldUid];
      const email = oldUidToEmail[oldUid];
      batch.update(doc.ref, {
        ownerId: newUid,
        ownerEmail: email,
        members: [newUid],
      });
    });
    await batch.commit();
    console.log(`  committed ${Math.min(i + BATCH_SIZE, listsToUpdate.length)} / ${listsToUpdate.length}`);
  }

  // 5. Update user docs
  console.log('\nUpdating user docs...');
  const userBatch = db.batch();
  for (const [oldUid, newUid] of Object.entries(oldUidToNewUid)) {
    const email = oldUidToEmail[oldUid];
    // Write under new UID, remove old UID doc
    userBatch.set(db.collection('users').doc(newUid), { email });
    userBatch.delete(db.collection('users').doc(oldUid));
  }
  await userBatch.commit();

  console.log('\nRelink complete.');
  console.log('\nSummary:');
  for (const [oldUid, newUid] of Object.entries(oldUidToNewUid)) {
    console.log(`  ${oldUidToEmail[oldUid]}: ${oldUid} → ${newUid}`);
  }
}

relink().catch(err => {
  console.error('Relink failed:', err);
  process.exit(1);
});
