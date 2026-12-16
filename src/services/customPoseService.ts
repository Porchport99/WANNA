import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  where,
  type DocumentSnapshot,
  type FirestoreError,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { CustomPose } from '../types/customPose';

const STORAGE_KEY_PREFIX = 'wanna_custom_poses_';
const DB_NAME = 'wanna_custom_poses_db';
const DB_VERSION = 1;
const STORE_NAME = 'custom_poses';
const MAX_FIRESTORE_PAYLOAD_BYTES = 900_000;

type CustomPoseListener = (poses: CustomPose[]) => void;
const listeners = new Set<CustomPoseListener>();
const inMemoryTeacherCache = new Map<string, CustomPose[]>();

function getStorageKey(teacherUid: string): string {
  return `${STORAGE_KEY_PREFIX}${teacherUid}`;
}

function notifyListeners(poses: CustomPose[]) {
  listeners.forEach((listener) => {
    try {
      listener(poses);
    } catch (error) {
      console.error('Error in custom pose listener:', error);
    }
  });
}

function timestampToMillis(value: unknown): number {
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const toMillis = (value as { toMillis?: unknown }).toMillis;
    if (typeof toMillis === 'function') return Number(toMillis.call(value)) || Date.now();
  }
  return typeof value === 'number' && Number.isFinite(value) ? value : Date.now();
}

function mapCustomPose(snapshot: DocumentSnapshot): CustomPose | null {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  if (!data || typeof data.teacherUid !== 'string' || typeof data.name !== 'string') return null;

  return {
    id: snapshot.id,
    teacherUid: data.teacherUid,
    teacherEmail: typeof data.teacherEmail === 'string' ? data.teacherEmail : '',
    name: data.name,
    description: typeof data.description === 'string' ? data.description : '',
    images: Array.isArray(data.images) ? data.images.filter((item): item is string => typeof item === 'string') : [],
    leftHandJeeb: data.leftHandJeeb === true,
    rightHandJeeb: data.rightHandJeeb === true,
    references: Array.isArray(data.references) ? data.references as CustomPose['references'] : [],
    trainedModel: data.trainedModel && typeof data.trainedModel === 'object'
      ? data.trainedModel as CustomPose['trainedModel']
      : undefined,
    toleranceDegrees: typeof data.toleranceDegrees === 'number' ? data.toleranceDegrees : 8,
    coverImageIndex: typeof data.coverImageIndex === 'number' ? data.coverImageIndex : 0,
    assignedClassroomCodes: Array.isArray(data.assignedClassroomCodes)
      ? data.assignedClassroomCodes.filter((item): item is string => typeof item === 'string')
      : [],
    createdAt: timestampToMillis(data.createdAt),
    updatedAt: timestampToMillis(data.updatedAt),
  };
}

function toFirestorePayload(pose: CustomPose): Record<string, unknown> {
  return {
    id: pose.id,
    teacherUid: pose.teacherUid,
    teacherEmail: pose.teacherEmail,
    name: pose.name,
    description: pose.description,
    images: pose.images,
    leftHandJeeb: pose.leftHandJeeb,
    rightHandJeeb: pose.rightHandJeeb,
    references: pose.references,
    ...(pose.trainedModel ? { trainedModel: pose.trainedModel } : {}),
    toleranceDegrees: pose.toleranceDegrees,
    coverImageIndex: pose.coverImageIndex ?? 0,
    assignedClassroomCodes: pose.assignedClassroomCodes ?? [],
    createdAt: pose.createdAt,
    updatedAt: pose.updatedAt,
  };
}

function assertCurrentTeacher(teacherUid: string) {
  if (!auth.currentUser?.uid || auth.currentUser.uid !== teacherUid) {
    throw new Error('กรุณาเข้าสู่ระบบด้วยบัญชีผู้สอนเจ้าของท่ารำก่อนดำเนินการ');
  }
}

function assertFirestorePayloadSize(pose: CustomPose) {
  const bytes = new TextEncoder().encode(JSON.stringify(toFirestorePayload(pose))).byteLength;
  if (bytes > MAX_FIRESTORE_PAYLOAD_BYTES) {
    throw new Error('ข้อมูลท่ารำมีขนาดใหญ่เกินไป กรุณาลดจำนวนภาพตัวอย่างหรือใช้ภาพที่มีขนาดเล็กลง');
  }
}

function openIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not supported'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const dbInstance = request.result;
      if (!dbInstance.objectStoreNames.contains(STORE_NAME)) {
        dbInstance.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveToIndexedDB(pose: CustomPose): Promise<void> {
  try {
    const dbInstance = await openIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(pose);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    dbInstance.close();
  } catch (error) {
    console.warn('IndexedDB save warning:', error);
  }
}

async function deleteFromIndexedDB(poseId: string): Promise<void> {
  try {
    const dbInstance = await openIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(poseId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    dbInstance.close();
  } catch (error) {
    console.warn('IndexedDB delete warning:', error);
  }
}

async function loadAllFromIndexedDB(): Promise<CustomPose[]> {
  try {
    const dbInstance = await openIndexedDB();
    const poses = await new Promise<CustomPose[]>((resolve, reject) => {
      const tx = dbInstance.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result as CustomPose[]);
      request.onerror = () => reject(request.error);
    });
    dbInstance.close();
    return poses;
  } catch {
    return [];
  }
}

function persistLocalSnapshot(teacherUid: string, poses: CustomPose[]) {
  inMemoryTeacherCache.set(teacherUid, poses);
  try {
    localStorage.setItem(getStorageKey(teacherUid), JSON.stringify(poses));
  } catch {
    try {
      const lightList = poses.map((pose) => ({
        ...pose,
        images: pose.images.map((image) => image.length > 20_000 ? image.slice(0, 20_000) : image),
      }));
      localStorage.setItem(getStorageKey(teacherUid), JSON.stringify(lightList));
    } catch {
      console.warn('LocalStorage full; custom pose remains available in IndexedDB.');
    }
  }
  poses.forEach((pose) => void saveToIndexedDB(pose));
  notifyListeners(poses);
}

if (typeof window !== 'undefined') {
  void loadAllFromIndexedDB().then((allPoses) => {
    const byTeacher = new Map<string, CustomPose[]>();
    allPoses.forEach((pose) => {
      if (!pose.teacherUid) return;
      const list = byTeacher.get(pose.teacherUid) ?? [];
      list.push(pose);
      byTeacher.set(pose.teacherUid, list);
    });
    byTeacher.forEach((poses, teacherUid) => {
      if (!inMemoryTeacherCache.has(teacherUid)) persistLocalSnapshot(teacherUid, poses);
    });
  });
}

export function getTeacherCustomPoses(teacherUid: string): CustomPose[] {
  if (!teacherUid) return [];
  if (inMemoryTeacherCache.has(teacherUid)) return inMemoryTeacherCache.get(teacherUid) ?? [];
  try {
    const raw = localStorage.getItem(getStorageKey(teacherUid));
    if (raw) {
      const poses = JSON.parse(raw) as CustomPose[];
      inMemoryTeacherCache.set(teacherUid, poses);
      return poses;
    }
  } catch (error) {
    console.error('Failed to load teacher custom poses from localStorage:', error);
  }
  return [];
}

export async function saveCustomPose(pose: CustomPose): Promise<CustomPose> {
  assertCurrentTeacher(pose.teacherUid);
  if (!pose.id || !pose.name.trim() || pose.images.length === 0 || pose.references.length === 0) {
    throw new Error('ข้อมูลท่ารำไม่สมบูรณ์');
  }

  const updatedPose: CustomPose = {
    ...pose,
    name: pose.name.trim(),
    description: pose.description.trim(),
    assignedClassroomCodes: Array.from(new Set(pose.assignedClassroomCodes ?? [])),
    updatedAt: Date.now(),
  };
  assertFirestorePayloadSize(updatedPose);
  await setDoc(doc(db, 'customPoses', updatedPose.id), toFirestorePayload(updatedPose));

  const existing = getTeacherCustomPoses(updatedPose.teacherUid);
  const index = existing.findIndex((item) => item.id === updatedPose.id);
  const next = [...existing];
  if (index >= 0) next[index] = updatedPose;
  else next.unshift(updatedPose);
  persistLocalSnapshot(updatedPose.teacherUid, next);
  return updatedPose;
}

export async function deleteCustomPose(teacherUid: string, poseId: string): Promise<void> {
  assertCurrentTeacher(teacherUid);
  await deleteDoc(doc(db, 'customPoses', poseId));
  const next = getTeacherCustomPoses(teacherUid).filter((pose) => pose.id !== poseId);
  await deleteFromIndexedDB(poseId);
  persistLocalSnapshot(teacherUid, next);
}

export async function togglePoseClassroomAssignment(
  teacherUid: string,
  poseId: string,
  classroomCode: string,
  assign: boolean,
): Promise<CustomPose | null> {
  const target = getTeacherCustomPoses(teacherUid).find((pose) => pose.id === poseId);
  if (!target) return null;
  const codes = new Set(target.assignedClassroomCodes ?? []);
  if (assign) codes.add(classroomCode);
  else codes.delete(classroomCode);
  return saveCustomPose({ ...target, assignedClassroomCodes: Array.from(codes) });
}

export function getClassroomCustomPoses(classroomCode: string): CustomPose[] {
  if (!classroomCode) return [];
  const assigned: CustomPose[] = [];
  inMemoryTeacherCache.forEach((poses) => {
    poses.forEach((pose) => {
      if (pose.assignedClassroomCodes?.includes(classroomCode) && !assigned.some((item) => item.id === pose.id)) {
        assigned.push(pose);
      }
    });
  });
  return assigned;
}

function handleFirestoreError(error: FirestoreError, onError?: (error: Error) => void) {
  onError?.(new Error(`ไม่สามารถโหลดคลังท่ารำจากระบบกลางได้ (${error.code})`));
}

async function migrateLocalPoses(teacherUid: string, localPoses: CustomPose[]) {
  for (const pose of localPoses) {
    if (pose.teacherUid !== teacherUid) continue;
    try {
      assertFirestorePayloadSize(pose);
      await setDoc(doc(db, 'customPoses', pose.id), toFirestorePayload(pose));
    } catch (error) {
      console.warn('Could not migrate local custom pose to Firestore:', error);
    }
  }
}

export function subscribeCustomPoses(
  teacherUid: string,
  callback: CustomPoseListener,
  onError?: (error: Error) => void,
): Unsubscribe {
  const localPoses = getTeacherCustomPoses(teacherUid);
  callback(localPoses);
  const posesQuery = query(collection(db, 'customPoses'), where('teacherUid', '==', teacherUid));
  return onSnapshot(
    posesQuery,
    (snapshot) => {
      const serverPoses = snapshot.docs
        .map(mapCustomPose)
        .filter((pose): pose is CustomPose => Boolean(pose))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      // Migrate poses created by the previous local-only version once, before
      // the teacher has any cloud documents.
      if (serverPoses.length === 0 && localPoses.length > 0) {
        persistLocalSnapshot(teacherUid, localPoses);
        callback(localPoses);
        void migrateLocalPoses(teacherUid, localPoses);
        return;
      }
      persistLocalSnapshot(teacherUid, serverPoses);
      callback(serverPoses);
    },
    (error) => {
      handleFirestoreError(error, onError);
      callback(getTeacherCustomPoses(teacherUid));
    },
  );
}

export function subscribeClassroomCustomPoses(
  classroomCode: string,
  callback: CustomPoseListener,
  onError?: (error: Error) => void,
): Unsubscribe {
  if (!classroomCode) {
    callback([]);
    return () => {};
  }
  const posesQuery = query(
    collection(db, 'customPoses'),
    where('assignedClassroomCodes', 'array-contains', classroomCode),
  );
  return onSnapshot(
    posesQuery,
    (snapshot) => {
      const poses = snapshot.docs
        .map(mapCustomPose)
        .filter((pose): pose is CustomPose => Boolean(pose))
        .sort((a, b) => a.name.localeCompare(b.name, 'th'));
      callback(poses);
    },
    (error) => {
      handleFirestoreError(error, onError);
      callback(getClassroomCustomPoses(classroomCode));
    },
  );
}

export function subscribeCustomPosesLocally(callback: CustomPoseListener): () => void {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
