import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { collection, doc, getDoc, getDocs, writeBatch } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { UserSession } from '../types';

function mapFirebaseError(code: string): string {
  switch (code) {
    case 'auth/invalid-email':
      return 'รูปแบบอีเมลไม่ถูกต้อง';
    case 'auth/user-disabled':
      return 'บัญชีนี้ถูกปิดใช้งาน';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
    case 'auth/email-already-in-use':
      return 'อีเมลนี้ถูกใช้งานแล้ว';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return 'รหัสผ่านต้องมีความยาวอย่างน้อย 10 ตัวอักษรและเป็นไปตามนโยบายของระบบ';
    case 'auth/too-many-requests':
      return 'ลองใหม่อีกครั้งในภายหลัง';
    default:
      return 'เกิดข้อผิดพลาด กรุณาลองใหม่';
  }
}

export function userToSession(user: User): UserSession {
  return {
    uid: user.uid,
    email: user.email,
    isGuest: false,
    loginTime: new Date().toLocaleTimeString('th-TH'),
  };
}

export async function registerWithEmail(email: string, password: string): Promise<UserSession> {
  try {
    const cleanEmail = email.trim();
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    // The auth listener initializes the user record in the first progress transaction.
    return userToSession(cred.user);
  } catch (err: unknown) {
    const code = (err as { code?: string }).code ?? '';
    throw new Error(mapFirebaseError(code));
  }
}

export async function loginWithEmail(email: string, password: string): Promise<UserSession> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    // The auth listener initializes the user record in the first progress transaction.
    return userToSession(cred.user);
  } catch (err: unknown) {
    const code = (err as { code?: string }).code ?? '';
    throw new Error(mapFirebaseError(code));
  }
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

export async function requestPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim();
  if (!cleanEmail) throw new Error('กรุณากรอกอีเมลที่ใช้สมัครสมาชิก');

  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (err: unknown) {
    const code = (err as { code?: string }).code ?? '';
    if (code === 'auth/user-not-found') return;
    throw new Error(mapFirebaseError(code));
  }
}

export async function reauthenticateCurrentUser(password: string): Promise<User> {
  const user = auth.currentUser;
  if (!user?.email) throw new Error('ไม่พบบัญชีที่กำลังเข้าสู่ระบบ');
  if (!password) throw new Error('กรุณากรอกรหัสผ่านเพื่อยืนยัน');

  try {
    const credential = EmailAuthProvider.credential(user.email, password);
    await reauthenticateWithCredential(user, credential);
    return user;
  } catch (err: unknown) {
    const code = (err as { code?: string }).code ?? '';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      throw new Error('รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่');
    }
    throw new Error(err instanceof Error ? err.message : mapFirebaseError(code));
  }
}

/**
 * Deletes the signed-in Firebase account after the caller has completed any
 * feature-specific cleanup and recently reauthenticated the user.
 */
export async function deleteCurrentAccountAfterReauthentication(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('ไม่พบบัญชีที่กำลังเข้าสู่ระบบ');

  try {

    const activities = await getDocs(collection(db, 'users', user.uid, 'activities'));
    const refs = activities.docs.map(snapshot => snapshot.ref);
    for (let offset = 0; offset < refs.length; offset += 400) {
      const batch = writeBatch(db);
      refs.slice(offset, offset + 400).forEach(ref => batch.delete(ref));
      await batch.commit();
    }

    const userBatch = writeBatch(db);
    userBatch.delete(doc(db, 'users', user.uid));
    await userBatch.commit();
    await deleteUser(user);
  } catch (err: unknown) {
    const code = (err as { code?: string }).code ?? '';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      throw new Error('รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่');
    }
    if (code === 'auth/requires-recent-login') {
      throw new Error('กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่ก่อนลบบัญชี');
    }
    throw new Error(err instanceof Error ? err.message : mapFirebaseError(code));
  }
}

export async function deleteCurrentAccount(password: string): Promise<void> {
  const user = await reauthenticateCurrentUser(password);
  const teacherAccount = await getDoc(doc(db, 'teacherAccounts', user.uid));
  if (teacherAccount.exists()) {
    throw new Error('กรุณาลบบัญชีผ่านหน้าบัญชีผู้สอน เพื่อปิดห้องเรียนและนำผู้เรียนออกอย่างถูกต้อง');
  }

  const membership = await getDoc(doc(db, 'classroomMemberships', user.uid));
  if (membership.exists()) {
    const data = membership.data();
    const batch = writeBatch(db);
    if (typeof data.classroomCode === 'string' && typeof data.memberSlotId === 'string') {
      batch.delete(doc(db, 'classrooms', data.classroomCode, 'memberSlots', data.memberSlotId));
    }
    batch.delete(membership.ref);
    await batch.commit();
  }
  await deleteCurrentAccountAfterReauthentication();
}
