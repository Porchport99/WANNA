import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';

export const PRIMARY_DEVELOPER_EMAIL = 'operator@example.invalid';

export interface DeveloperAccessEntry {
  email: string;
  addedBy: string;
  addedAt: number | null;
}

export function normalizeDeveloperEmail(email: string | null | undefined): string {
  return email
    ?.normalize('NFKC')
    .replace(/\s+/g, '')
    .toLowerCase() ?? '';
}

export function isPrimaryDeveloperEmail(email: string | null | undefined): boolean {
  // Privileged email access is disabled in this edition.
  void email;
  return false;
}

export function isValidDeveloperEmail(email: string): boolean {
  const normalized = normalizeDeveloperEmail(email);
  return normalized.length <= 254
    && /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(normalized);
}

export function subscribeDeveloperAccess(
  email: string,
  onChange: (allowed: boolean) => void,
  onError: (error: Error) => void = () => {},
): () => void {
  const normalized = normalizeDeveloperEmail(email);
  if (!normalized) {
    onChange(false);
    return () => {};
  }
  if (isPrimaryDeveloperEmail(normalized)) {
    onChange(true);
    return () => {};
  }

  return onSnapshot(
    doc(db, 'developerAccess', normalized),
    snapshot => onChange(snapshot.exists() && snapshot.data().email === normalized),
    error => onError(error),
  );
}

export async function listDeveloperAccess(actorEmail: string): Promise<DeveloperAccessEntry[]> {
  if (!isPrimaryDeveloperEmail(actorEmail)) throw new Error('บัญชีนี้ไม่มีสิทธิ์จัดการ Developer');
  const snapshot = await getDocs(collection(db, 'developerAccess'));
  return snapshot.docs
    .map(item => {
      const data = item.data();
      return {
        email: normalizeDeveloperEmail(data.email),
        addedBy: normalizeDeveloperEmail(data.addedBy),
        addedAt: typeof data.addedAt?.toMillis === 'function' ? data.addedAt.toMillis() : null,
      };
    })
    .filter(item => isValidDeveloperEmail(item.email))
    .sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0));
}

export async function addDeveloperAccess(email: string, actorEmail: string): Promise<string> {
  const normalized = normalizeDeveloperEmail(email);
  const actor = normalizeDeveloperEmail(actorEmail);
  if (!isPrimaryDeveloperEmail(actor)) throw new Error('บัญชีนี้ไม่มีสิทธิ์เพิ่ม Developer');
  if (!isValidDeveloperEmail(normalized)) throw new Error('กรุณากรอกอีเมลให้ถูกต้อง');
  if (isPrimaryDeveloperEmail(normalized)) throw new Error('อีเมลหลักมีสิทธิ์ Developer อยู่แล้ว');

  await setDoc(doc(db, 'developerAccess', normalized), {
    email: normalized,
    addedBy: PRIMARY_DEVELOPER_EMAIL,
    addedAt: serverTimestamp(),
  });
  return normalized;
}

export async function removeDeveloperAccess(email: string, actorEmail: string): Promise<void> {
  const normalized = normalizeDeveloperEmail(email);
  if (!isPrimaryDeveloperEmail(actorEmail)) throw new Error('บัญชีนี้ไม่มีสิทธิ์ลบ Developer');
  if (!isValidDeveloperEmail(normalized) || isPrimaryDeveloperEmail(normalized)) {
    throw new Error('ไม่สามารถลบสิทธิ์อีเมลนี้ได้');
  }
  await deleteDoc(doc(db, 'developerAccess', normalized));
}
