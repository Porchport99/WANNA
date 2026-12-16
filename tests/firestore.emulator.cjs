// Run only via the local Firebase emulator with --project demo-wanna.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { initializeApp, deleteApp } = require('firebase/app');
const {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  collection,
  getDoc,
  setDoc,
  updateDoc,
  getDocs,
  deleteDoc,
  serverTimestamp,
  setLogLevel,
} = require('firebase/firestore');

assert.equal(
  process.env.FIRESTORE_EMULATOR_HOST,
  '127.0.0.1:8080',
  'Run via firebase emulators:exec --only firestore --project demo-wanna',
);
setLogLevel('error');
const apps = [];
function client(uid) {
  const app = initializeApp({ projectId: 'demo-wanna' }, randomUUID());
  apps.push(app);
  const db = getFirestore(app);
  const token = uid ? { sub: uid, email: uid + '@example.invalid' } : undefined;
  connectFirestoreEmulator(db, '127.0.0.1', 8080, { mockUserToken: token });
  return db;
}
const id = 'reader-' + randomUUID();
const email = id + '@example.invalid';
const learner = client(id),
  peer = client('peer'),
  guest = client();
const ref = doc(learner, 'users', id);
const denied = (promise) => assert.rejects(promise, { code: 'permission-denied' });
const activity = {
  id: 'trial',
  title: 'Study',
  type: 'quiz',
  email,
  timestamp: 1000,
  score: 7,
  maxScore: 10,
  recordedAt: serverTimestamp(),
};

after(async () => {
  await Promise.all(apps.map(deleteApp));
});

test('an owner can create and update a learner record with server time', async () => {
  await setDoc(ref, {
    email,
    provider: 'password',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await updateDoc(ref, { progress: { lesson: 1 }, updatedAt: serverTimestamp() });
  assert.equal((await getDoc(ref)).data().progress.lesson, 1);
});
test('anonymous and other accounts cannot read, edit, delete or list records', async () => {
  for (const db of [guest, peer]) {
    const other = doc(db, 'users', id);
    await denied(getDoc(other));
    await denied(setDoc(other, { email, updatedAt: serverTimestamp() }));
    await denied(deleteDoc(other));
    await denied(getDocs(collection(db, 'users')));
  }
  await denied(getDocs(collection(learner, 'users')));
});
test('client cannot grant roles or change identity', async () => {
  await denied(updateDoc(ref, { email: 'other@example.invalid', updatedAt: serverTimestamp() }));
  await denied(updateDoc(ref, { admin: true, updatedAt: serverTimestamp() }));
  await denied(updateDoc(ref, { updatedAt: new Date(0) }));
  for (const route of [
    'developerAccess/' + email,
    'teacherAccounts/' + id,
    'classroomMemberships/' + id,
    'classrooms/ABCDEF',
    'customPoses/private',
    'partyRooms/ABCDEF',
    'partyRooms/ABCDEF/signals/one',
  ]) {
    await denied(setDoc(doc(learner, route), { email }));
  }
  await denied(getDocs(collection(learner, 'customPoses')));
  await denied(getDoc(doc(peer, 'teacherAccounts', id)));
});
test('activities are scoped to their owner and validated', async () => {
  const path = 'users/' + id + '/activities/trial';
  await setDoc(doc(learner, path), activity);
  assert.equal((await getDoc(doc(learner, path))).data().score, 7);
  await denied(getDoc(doc(peer, path)));
  await denied(getDocs(collection(peer, 'users/' + id + '/activities')));
  await denied(setDoc(doc(learner, path), { ...activity, score: 11 }));
  await denied(setDoc(doc(learner, path), { ...activity, id: 'mismatch' }));
  await denied(setDoc(doc(learner, path), { ...activity, photo: 'test' }));
  await deleteDoc(doc(learner, path));
  await deleteDoc(ref);
});
