import { doc, runTransaction, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type {
  ActivityHistory,
  ClassroomLearningData,
  LearningSessionRecord,
} from '../types';

const PROGRESS_PREFIXES = [
  'wanna_study_review_',
  'wanna_ch1_pretest_score_',
  'wanna_ch1_pretest_answers_',
  'wanna_ch1_pretest_max_score_',
  'wanna_ch1_pretest_skipped_',
  'wanna_ch1_step_2_completed_',
  'wanna_ch1_step_3_completed_',
  'wanna_ch1_step_4_completed_',
  'wanna_ch1_step_5_completed_',
  'wanna_ch1_posttest_completed_',
  'wanna_ch1_posttest_score_',
  'wanna_ch1_step_2_max_time_',
  'wanna_pretest_score_',
  'wanna_pretest_answers_',
  'wanna_ch2_pretest_score_',
  'wanna_ch2_pretest_answers_',
  'wanna_ch2_pretest_max_score_',
  'wanna_ch2_pretest_skipped_',
  'wanna_step_2_completed_',
  'wanna_step_2_score_',
  'wanna_ch2_rhythm_minigame_completed_',
  'wanna_ch2_rhythm_minigame_progress_',
  'wanna_step_3_completed_',
  'wanna_step_3_score_',
  'wanna_step_4_completed_',
  'wanna_step_4_score_',
  'wanna_step_5_completed_',
  'wanna_step_5_score_',
  'wanna_step_6_practice_completed_',
  'wanna_step_6_practice_score_',
  'wanna_step_7_practice_completed_',
  'wanna_step_7_practice_score_',
  'wanna_step_6_completed_',
  'wanna_step_6_score_',
  'wanna_ch2_step_2_max_time_',
  'wanna_ch3_pretest_score_',
  'wanna_ch3_pretest_answers_',
  'wanna_ch3_pretest_max_score_',
  'wanna_ch3_pretest_skipped_',
  'wanna_ch3_step_2_completed_',
  'wanna_ch3_step_2_score_',
  'wanna_ch3_step_2_max_time_',
  'wanna_ch3_minigame_completed_',
  'wanna_ch3_practice_7_score_',
  'wanna_ch3_practice_21_score_',
  'wanna_ch3_practice_49_score_',
  'wanna_ch3_practice_full_score_',
  'wanna_ch3_posttest_completed_',
  'wanna_ch3_posttest_theory_score_',
  'wanna_ch3_posttest_score_',
  'wanna_ch3_posttest_answers_',
  'wanna_ch3_exam_dance_score_',
  'wanna_ch3_completed_',
  'wanna_ch3_score_',
  'wanna_history_',
  'wanna_total_learning_seconds_',
  'wanna_session_count_',
  'wanna_last_session_started_at_',
  'wanna_last_session_seconds_',
  'wanna_last_activity_at_',
  'wanna_session_history_',
  'wanna_certificate_name_',
  'wanna_certificate_issued_at_',
];

const GLOBAL_KEYS = ['wanna_camera_resolution', 'wanna_font_size'];
const IMMUTABLE_PROGRESS_PREFIXES = [
  'wanna_certificate_name_',
  'wanna_certificate_issued_at_',
] as const;
const CLASSROOM_CONTEXT_PREFIX = 'wanna_classroom_context_';
const PROGRESS_CONTEXT_TOKEN_PREFIX = 'wanna_progress_context_token_';

interface ProgressContext {
  token: string;
  classroomCode: string;
}

function classroomContextKey(email: string): string {
  return `${CLASSROOM_CONTEXT_PREFIX}${email}`;
}

function progressContextTokenKey(email: string): string {
  return `${PROGRESS_CONTEXT_TOKEN_PREFIX}${email}`;
}

export function createProgressContextToken(): string {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('อุปกรณ์นี้ไม่รองรับการสร้างบริบทความก้าวหน้าอย่างปลอดภัย');
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

function normalizeProgressContext(value: unknown): ProgressContext | null {
  if (!value || typeof value !== 'object') return null;
  const context = value as Partial<ProgressContext>;
  if (
    typeof context.token !== 'string'
    || !/^[0-9a-f]{32}$/.test(context.token)
    || typeof context.classroomCode !== 'string'
    || (context.classroomCode !== '' && !/^[A-Za-z0-9]{6}$/.test(context.classroomCode))
  ) return null;
  return { token: context.token, classroomCode: context.classroomCode };
}

function readLocalProgressContext(email: string): ProgressContext | null {
  try {
    const token = localStorage.getItem(progressContextTokenKey(email));
    const classroomCode = localStorage.getItem(classroomContextKey(email)) ?? '';
    return normalizeProgressContext({ token, classroomCode });
  } catch {
    return null;
  }
}

export function setLocalProgressContext(email: string, context: ProgressContext): void {
  if (!email) return;
  try {
    localStorage.setItem(progressContextTokenKey(email), context.token);
    if (context.classroomCode) localStorage.setItem(classroomContextKey(email), context.classroomCode);
    else localStorage.removeItem(classroomContextKey(email));
  } catch {
    /* ignore storage access */
  }
}

function collectLocalProgress(email: string): Record<string, string> {
  const out: Record<string, string> = {};

  for (const prefix of PROGRESS_PREFIXES) {
    const key = `${prefix}${email}`;
    const val = localStorage.getItem(key);
    if (val !== null) out[key] = val;
  }

  for (const key of GLOBAL_KEYS) {
    const val = localStorage.getItem(key);
    if (val !== null) out[key] = val;
  }

  return out;
}

function normalizeProgressRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entryValue]) => (
      typeof entryValue === 'string' || typeof entryValue === 'number' || typeof entryValue === 'boolean'
        ? [[key, String(entryValue)] as [string, string]]
        : []
    )),
  );
}

function normalizeSessionHistory(value: unknown): LearningSessionRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const record = item as Partial<LearningSessionRecord>;
    if (
      typeof record.id !== 'string'
      || record.id.length === 0
      || record.id.length > 80
      || !Number.isFinite(record.startedAt)
      || !Number.isFinite(record.lastActiveAt)
      || !Number.isFinite(record.durationSeconds)
    ) return [];
    return [{
      id: record.id,
      startedAt: Math.max(0, Math.floor(record.startedAt!)),
      lastActiveAt: Math.max(0, Math.floor(record.lastActiveAt!)),
      durationSeconds: Math.max(0, Math.min(86400, Math.floor(record.durationSeconds!))),
    }];
  }).slice(-50);
}

function normalizeActivityHistory(value: unknown): ActivityHistory[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const record = item as Partial<ActivityHistory>;
    if (
      typeof record.id !== 'string'
      || record.id.length === 0
      || record.id.length > 120
      || typeof record.title !== 'string'
      || !['theory', 'practice', 'quiz', 'test'].includes(record.type ?? '')
      || !Number.isFinite(record.timestamp)
    ) return [];
    return [{
      ...record,
      id: record.id,
      title: record.title,
      type: record.type!,
      timestamp: Math.max(0, Math.floor(record.timestamp!)),
    } as ActivityHistory];
  }).sort((a, b) => b.timestamp - a.timestamp).slice(0, 100);
}

function parseJsonRecord(value: string | undefined): Record<string, string> | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    );
  } catch {
    return null;
  }
}

function parseJsonArray(value: string | undefined): unknown[] | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function mergeSessionHistories(localValue: string | undefined, remoteValue: string | undefined): string | null {
  const local = parseJsonArray(localValue);
  const remote = parseJsonArray(remoteValue);
  if (!local && !remote) return null;

  const byId = new Map<string, LearningSessionRecord>();
  for (const session of [...normalizeSessionHistory(remote ?? []), ...normalizeSessionHistory(local ?? [])]) {
    const existing = byId.get(session.id);
    if (!existing) {
      byId.set(session.id, session);
      continue;
    }
    byId.set(session.id, {
      id: session.id,
      startedAt: Math.min(existing.startedAt, session.startedAt),
      lastActiveAt: Math.max(existing.lastActiveAt, session.lastActiveAt),
      durationSeconds: Math.max(existing.durationSeconds, session.durationSeconds),
    });
  }

  const merged = [...byId.values()]
    .sort((a, b) => a.lastActiveAt - b.lastActiveAt || a.startedAt - b.startedAt)
    .slice(-50);
  return JSON.stringify(merged);
}

function mergeActivityHistories(localValue: string | undefined, remoteValue: string | undefined): string | null {
  const local = parseJsonArray(localValue);
  const remote = parseJsonArray(remoteValue);
  if (!local && !remote) return null;

  const byId = new Map<string, ActivityHistory>();
  for (const activity of [...normalizeActivityHistory(remote ?? []), ...normalizeActivityHistory(local ?? [])]) {
    const existing = byId.get(activity.id);
    if (!existing) {
      byId.set(activity.id, activity);
      continue;
    }
    const newer = activity.timestamp >= existing.timestamp ? activity : existing;
    const older = newer === activity ? existing : activity;
    const scoreCandidates = [existing.score, activity.score].filter(Number.isFinite) as number[];
    const maxScoreCandidates = [existing.maxScore, activity.maxScore].filter(Number.isFinite) as number[];
    const durationCandidates = [existing.durationSeconds, activity.durationSeconds].filter(Number.isFinite) as number[];
    byId.set(activity.id, {
      ...older,
      ...newer,
      timestamp: Math.max(existing.timestamp, activity.timestamp),
      ...(scoreCandidates.length > 0 ? { score: Math.max(...scoreCandidates) } : {}),
      ...(maxScoreCandidates.length > 0 ? { maxScore: Math.max(...maxScoreCandidates) } : {}),
      ...(durationCandidates.length > 0 ? { durationSeconds: Math.max(...durationCandidates) } : {}),
      ...(existing.details || activity.details
        ? { details: { ...(older.details ?? {}), ...(newer.details ?? {}) } }
        : {}),
    });
  }

  const merged = [...byId.values()]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 100);
  return JSON.stringify(merged);
}

const ANSWER_SCORE_PREFIXES: Record<string, string[]> = {
  wanna_ch1_pretest_answers_: ['wanna_ch1_pretest_score_'],
  wanna_ch2_pretest_answers_: ['wanna_ch2_pretest_score_', 'wanna_pretest_score_'],
  wanna_pretest_answers_: ['wanna_ch2_pretest_score_', 'wanna_pretest_score_'],
  wanna_ch3_pretest_answers_: ['wanna_ch3_pretest_score_'],
  wanna_ch3_posttest_answers_: ['wanna_ch3_posttest_theory_score_'],
};

function highestScore(progress: Record<string, string>, email: string, prefixes: string[]): number {
  return prefixes.reduce((highest, prefix) => {
    const value = Number(progress[`${prefix}${email}`]);
    return Number.isFinite(value) ? Math.max(highest, value) : highest;
  }, Number.NEGATIVE_INFINITY);
}

/**
 * Merge two snapshots without allowing an older tab/device to undo achieved progress.
 * Firestore transactions provide the compare-and-swap retry; this function makes the
 * payload itself monotonic when that retry observes a newer remote snapshot.
 */
function mergeProgressRecords(
  email: string,
  localInput: Record<string, string>,
  remoteInput: Record<string, string>,
): Record<string, string> {
  const local = normalizeProgressRecord(localInput);
  const remote = normalizeProgressRecord(remoteInput);
  const merged: Record<string, string> = {};
  const prefixesByKey = new Map(PROGRESS_PREFIXES.map(prefix => [`${prefix}${email}`, prefix]));

  for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const localValue = local[key];
    const remoteValue = remote[key];
    if (localValue === undefined) {
      merged[key] = remoteValue;
      continue;
    }
    if (remoteValue === undefined) {
      merged[key] = localValue;
      continue;
    }

    const prefix = prefixesByKey.get(key);
    if (prefix && IMMUTABLE_PROGRESS_PREFIXES.includes(prefix as typeof IMMUTABLE_PROGRESS_PREFIXES[number])) {
      // The first value committed to Firestore wins across tabs and devices.
      merged[key] = remoteValue.trim() ? remoteValue : localValue;
      continue;
    }
    if (prefix === 'wanna_session_history_') {
      merged[key] = mergeSessionHistories(localValue, remoteValue) ?? localValue;
      continue;
    }
    if (prefix === 'wanna_history_') {
      merged[key] = mergeActivityHistories(localValue, remoteValue) ?? localValue;
      continue;
    }
    if (prefix && ANSWER_SCORE_PREFIXES[prefix]) {
      const localAnswers = parseJsonRecord(localValue);
      const remoteAnswers = parseJsonRecord(remoteValue);
      if (!localAnswers && !remoteAnswers) {
        merged[key] = localValue;
        continue;
      }
      const scorePrefixes = ANSWER_SCORE_PREFIXES[prefix];
      const preferLocal = highestScore(local, email, scorePrefixes) >= highestScore(remote, email, scorePrefixes);
      merged[key] = JSON.stringify(preferLocal
        ? { ...(remoteAnswers ?? {}), ...(localAnswers ?? {}) }
        : { ...(localAnswers ?? {}), ...(remoteAnswers ?? {}) });
      continue;
    }
    if (prefix?.includes('_completed_') || prefix?.includes('_skipped_')) {
      merged[key] = String(localValue === 'true' || remoteValue === 'true');
      continue;
    }
    if (prefix) {
      const localNumber = Number(localValue);
      const remoteNumber = Number(remoteValue);
      if (Number.isFinite(localNumber) || Number.isFinite(remoteNumber)) {
        merged[key] = String(Math.max(
          Number.isFinite(localNumber) ? localNumber : Number.NEGATIVE_INFINITY,
          Number.isFinite(remoteNumber) ? remoteNumber : Number.NEGATIVE_INFINITY,
        ));
        continue;
      }
    }

    // Local values are the freshest source during both hydration and an explicit flush.
    merged[key] = localValue;
  }

  const sessionHistoryKey = `wanna_session_history_${email}`;
  const sessions = normalizeSessionHistory(parseJsonArray(merged[sessionHistoryKey]) ?? []);
  if (sessions.length > 0) {
    merged[sessionHistoryKey] = JSON.stringify(sessions);
    const latestSession = sessions.reduce((latest, session) => (
      session.startedAt > latest.startedAt ? session : latest
    ));
    const sumSessionSeconds = sessions.reduce((total, session) => total + session.durationSeconds, 0);
    const keepAtLeast = (prefix: string, value: number) => {
      const key = `${prefix}${email}`;
      const current = Number(merged[key]);
      merged[key] = String(Math.max(Number.isFinite(current) ? current : 0, value));
    };
    keepAtLeast('wanna_total_learning_seconds_', sumSessionSeconds);
    keepAtLeast('wanna_session_count_', sessions.length);
    keepAtLeast('wanna_last_session_started_at_', latestSession.startedAt);
    keepAtLeast('wanna_last_activity_at_', latestSession.lastActiveAt);
    merged[`wanna_last_session_seconds_${email}`] = String(latestSession.durationSeconds);
  }

  return merged;
}

export function buildLearningData(email: string, progress: Record<string, string>): ClassroomLearningData {
  const read = (prefix: string) => progress[`${prefix}${email}`];
  const readBoolean = (prefix: string) => read(prefix) === 'true';
  const readNumber = (prefix: string) => {
    const value = Number(read(prefix));
    return Number.isFinite(value) ? value : null;
  };
  const readJson = <T,>(prefix: string, fallback: T): T => {
    try {
      const value = read(prefix);
      return value ? JSON.parse(value) as T : fallback;
    } catch {
      return fallback;
    }
  };
  const chapter2PreTestScore = readNumber('wanna_ch2_pretest_score_') ?? readNumber('wanna_pretest_score_');
  const chapter2PreTestAnswers = readJson<Record<string, string>>(
    read('wanna_ch2_pretest_answers_') ? 'wanna_ch2_pretest_answers_' : 'wanna_pretest_answers_',
    {},
  );
  const chapter2RhythmProgress = Math.max(0, Math.floor(readNumber('wanna_ch2_rhythm_minigame_progress_') ?? 0));
  const chapter2RhythmComplete = readBoolean('wanna_ch2_rhythm_minigame_completed_')
    || readBoolean('wanna_step_3_completed_');
  const sessionHistory = normalizeSessionHistory(
    readJson<LearningSessionRecord[]>('wanna_session_history_', []),
  );

  const chapter1Stages = {
    preTest: readNumber('wanna_ch1_pretest_score_') !== null,
    lesson: readBoolean('wanna_ch1_step_2_completed_'),
    upperWong: readBoolean('wanna_ch1_step_3_completed_'),
    middleWong: readBoolean('wanna_ch1_step_4_completed_'),
    lowerWong: readBoolean('wanna_ch1_step_5_completed_'),
    postTest: readBoolean('wanna_ch1_posttest_completed_'),
  };
  const chapter2Stages = {
    preTest: chapter2PreTestScore !== null,
    lesson: readBoolean('wanna_step_2_completed_'),
    rhythmThreeLevel: chapter2RhythmComplete || chapter2RhythmProgress >= 1,
    rhythmTwoLevel: chapter2RhythmComplete || chapter2RhythmProgress >= 2,
    rhythmOneLevel: chapter2RhythmComplete || chapter2RhythmProgress >= 3,
    upJib: readBoolean('wanna_step_3_completed_'),
    faceJib: readBoolean('wanna_step_4_completed_'),
    sideJib: readBoolean('wanna_step_5_completed_'),
    downJib: readBoolean('wanna_step_6_practice_completed_'),
    behindJib: readBoolean('wanna_step_7_practice_completed_'),
    postTest: readBoolean('wanna_step_6_completed_'),
  };
  const chapter3Stages = {
    preTest: readNumber('wanna_ch3_pretest_score_') !== null,
    lesson: readBoolean('wanna_ch3_step_2_completed_'),
    sequenceMinigame: readBoolean('wanna_ch3_minigame_completed_'),
    practice7Seconds: (readNumber('wanna_ch3_practice_7_score_') ?? 0) >= 50,
    practice21Seconds: (readNumber('wanna_ch3_practice_21_score_') ?? 0) >= 50,
    practice49Seconds: (readNumber('wanna_ch3_practice_49_score_') ?? 0) >= 50,
    practiceFullSong: (readNumber('wanna_ch3_practice_full_score_') ?? 0) >= 50,
    finalExam: readBoolean('wanna_ch3_completed_') || readBoolean('wanna_ch3_posttest_completed_'),
  };
  const countPassed = (stages: Record<string, boolean>) => Object.values(stages).filter(Boolean).length;

  return {
    schemaVersion: 5,
    chapters: {
      chapter1: {
        passed: chapter1Stages.postTest,
        completedStages: countPassed(chapter1Stages),
        totalStages: Object.keys(chapter1Stages).length,
        stages: chapter1Stages,
        postTestScore: readNumber('wanna_ch1_posttest_score_'),
      },
      chapter2: {
        passed: chapter2Stages.postTest,
        completedStages: countPassed(chapter2Stages),
        totalStages: Object.keys(chapter2Stages).length,
        stages: chapter2Stages,
        postTestScore: readNumber('wanna_step_6_score_'),
      },
      chapter3: {
        passed: chapter3Stages.finalExam,
        completedStages: countPassed(chapter3Stages),
        totalStages: Object.keys(chapter3Stages).length,
        stages: chapter3Stages,
        postTestScore: readNumber('wanna_ch3_posttest_score_') ?? readNumber('wanna_ch3_score_'),
        danceScore: readNumber('wanna_ch3_exam_dance_score_'),
      },
    },
    assessments: {
      chapter1PreTest: {
        score: readNumber('wanna_ch1_pretest_score_'),
        maxScore: readNumber('wanna_ch1_pretest_max_score_'),
        answers: readJson<Record<string, string>>('wanna_ch1_pretest_answers_', {}),
      },
      chapter2PreTest: {
        score: chapter2PreTestScore,
        maxScore: readNumber('wanna_ch2_pretest_max_score_'),
        answers: chapter2PreTestAnswers,
      },
      chapter3PreTest: {
        score: readNumber('wanna_ch3_pretest_score_'),
        maxScore: readNumber('wanna_ch3_pretest_max_score_'),
        answers: readJson<Record<string, string>>('wanna_ch3_pretest_answers_', {}),
      },
      chapter1PostTest: { score: readNumber('wanna_ch1_posttest_score_') },
      chapter2PostTest: { score: readNumber('wanna_step_6_score_') },
      chapter3PostTest: {
        theoryScore: readNumber('wanna_ch3_posttest_theory_score_'),
        danceScore: readNumber('wanna_ch3_exam_dance_score_'),
        finalScore: readNumber('wanna_ch3_posttest_score_') ?? readNumber('wanna_ch3_score_'),
        answers: readJson<Record<string, string>>('wanna_ch3_posttest_answers_', {}),
      },
    },
    practiceScores: {
      upJib: readNumber('wanna_step_3_score_'),
      faceJib: readNumber('wanna_step_4_score_'),
      sideJib: readNumber('wanna_step_5_score_'),
      downJib: readNumber('wanna_step_6_practice_score_'),
      behindJib: readNumber('wanna_step_7_practice_score_'),
      chapter3Dance7Seconds: readNumber('wanna_ch3_practice_7_score_'),
      chapter3Dance21Seconds: readNumber('wanna_ch3_practice_21_score_'),
      chapter3Dance49Seconds: readNumber('wanna_ch3_practice_49_score_'),
      chapter3DanceFullSong: readNumber('wanna_ch3_practice_full_score_'),
    },
    lessonWatchTime: {
      chapter1MaxSeconds: readNumber('wanna_ch1_step_2_max_time_'),
      chapter2MaxSeconds: readNumber('wanna_ch2_step_2_max_time_'),
      chapter3MaxSeconds: readNumber('wanna_ch3_step_2_max_time_'),
    },
    activityHistory: readJson<ActivityHistory[]>('wanna_history_', []),
    engagement: {
      totalLearningSeconds: readNumber('wanna_total_learning_seconds_') ?? 0,
      sessionCount: readNumber('wanna_session_count_') ?? 0,
      lastSessionStartedAt: readNumber('wanna_last_session_started_at_'),
      lastSessionSeconds: readNumber('wanna_last_session_seconds_') ?? 0,
      lastActivityAt: readNumber('wanna_last_activity_at_'),
      sessionHistory,
    },
    settings: {
      cameraResolution: progress.wanna_camera_resolution ?? '720p',
      fontSize: progress.wanna_font_size ?? 'normal',
    },
  };
}

export function createEmptyLearningData(email: string): ClassroomLearningData {
  return buildLearningData(email, {});
}

async function mirrorLearningDataToMembership(
  uid: string,
  classroomCode: string,
  progressContextToken: string,
): Promise<void> {
  if (!classroomCode) return;
  const membershipRef = doc(db, 'classroomMemberships', uid);
  const userRef = doc(db, 'users', uid);
  await runTransaction(db, async transaction => {
    const membershipSnap = await transaction.get(membershipRef);
    const userSnap = await transaction.get(userRef);
    const userContext = userSnap.exists()
      ? normalizeProgressContext(userSnap.data().progressContext)
      : null;
    if (
      !membershipSnap.exists()
      || !userSnap.exists()
      || membershipSnap.data().status !== 'active'
      || membershipSnap.data().classroomCode !== classroomCode
      || membershipSnap.data().progressContextToken !== progressContextToken
      || !userContext
      || userContext.token !== progressContextToken
      || userContext.classroomCode !== classroomCode
    ) return;
    const learningData = userSnap.data().learningData as ClassroomLearningData;
    transaction.update(membershipRef, {
      learningData,
      sessionHistory: learningData.engagement.sessionHistory.slice(-50),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}

function applyProgressToLocal(data: Record<string, string>) {
  for (const [key, value] of Object.entries(data)) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore quota */
    }
  }
}

export function clearLocalProgress(email: string): void {
  if (!email) return;

  for (const prefix of PROGRESS_PREFIXES) {
    try {
      localStorage.removeItem(`${prefix}${email}`);
    } catch {
      /* ignore storage access */
    }
  }

  try {
    localStorage.removeItem(classroomContextKey(email));
    localStorage.removeItem(progressContextTokenKey(email));

    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.endsWith(`_${email}`) || key.endsWith(email))) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    /* ignore storage access */
  }
}

export async function hydrateProgress(
  uid: string,
  email: string,
  expectedClassroomCode: string | null = null,
): Promise<void> {
  if (!uid || !email) return;

  const ref = doc(db, 'users', uid);
  const expectedCode = expectedClassroomCode ?? '';
  const localContext = readLocalProgressContext(email);
  const localProgress = collectLocalProgress(email);
  const candidateContext: ProgressContext = {
    token: createProgressContextToken(),
    classroomCode: expectedCode,
  };
  let committedContext = candidateContext;
  let committedProgress: Record<string, string> = {};

  await runTransaction(db, async transaction => {
    const snap = await transaction.get(ref);
    const remoteContext = snap.exists()
      ? normalizeProgressContext(snap.data().progressContext)
      : null;
    if (remoteContext && remoteContext.classroomCode !== expectedCode) {
      throw new Error('บริบทความก้าวหน้าไม่ตรงกับชั้นเรียนปัจจุบัน กรุณาลองโหลดบัญชีใหม่');
    }

    const context = remoteContext ?? candidateContext;
    const legacyClassroomContext = expectedCode !== '' && !remoteContext;
    const legacyPersonalContext = expectedCode === '' && !remoteContext && !localContext;
    const localContextMatches = Boolean(
      localContext
      && localContext.token === context.token
      && localContext.classroomCode === context.classroomCode,
    );
    const safeLocalProgress = legacyClassroomContext || (!legacyPersonalContext && !localContextMatches)
      ? {}
      : localProgress;
    const remoteProgress = snap.exists() && !legacyClassroomContext
      ? normalizeProgressRecord(snap.data().progress)
      : {};
    const merged = mergeProgressRecords(email, safeLocalProgress, remoteProgress);
    const learningData = buildLearningData(email, merged);

    committedContext = context;
    committedProgress = merged;
    transaction.set(ref, {
      email,
      progress: merged,
      learningData,
      progressContext: context,
      updatedAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
      ...(!snap.exists() ? { createdAt: serverTimestamp(), provider: 'password' } : {}),
    }, { merge: true });
  });

  clearLocalProgress(email);
  applyProgressToLocal(committedProgress);
  setLocalProgressContext(email, committedContext);
  await mirrorLearningDataToMembership(
    uid,
    expectedCode,
    committedContext.token,
  ).catch(() => {});
}

export async function flushProgress(
  uid: string,
  email: string,
  expectedClassroomCode: string | null = null,
  expectedContextToken?: string,
): Promise<void> {
  if (!uid || !email) return;
  const expectedCode = expectedClassroomCode ?? '';
  const localContext = readLocalProgressContext(email);
  const contextToken = expectedContextToken ?? localContext?.token;
  if (!contextToken || !localContext || localContext.classroomCode !== expectedCode) return;
  const progress = collectLocalProgress(email);
  const userRef = doc(db, 'users', uid);
  let persisted = false;
  let committedProgress = progress;
  await runTransaction(db, async transaction => {
    persisted = false;
    const userSnap = await transaction.get(userRef);
    if (!userSnap.exists()) return;
    const remoteContext = normalizeProgressContext(userSnap.data().progressContext);
    if (
      !remoteContext
      || remoteContext.token !== contextToken
      || remoteContext.classroomCode !== expectedCode
    ) return;
    const merged = mergeProgressRecords(
      email,
      progress,
      normalizeProgressRecord(userSnap.data().progress),
    );
    const learningData = buildLearningData(email, merged);
    transaction.update(userRef, {
      email,
      progress: merged,
      learningData,
      updatedAt: serverTimestamp(),
    });
    committedProgress = merged;
    persisted = true;
  });
  if (persisted) {
    const currentContext = readLocalProgressContext(email);
    if (currentContext?.token === contextToken && currentContext.classroomCode === expectedCode) {
      applyProgressToLocal(committedProgress);
    }
    await mirrorLearningDataToMembership(uid, expectedCode, contextToken).catch(() => {});
  }
}

export async function replaceProgress(
  uid: string,
  email: string,
  nextProgress: Record<string, string>,
  expectedClassroomCode: string | null = null,
): Promise<void> {
  if (!uid || !email) return;
  const expectedCode = expectedClassroomCode ?? '';
  const localContext = readLocalProgressContext(email);
  if (!localContext || localContext.classroomCode !== expectedCode) {
    throw new Error('บริบทความก้าวหน้าไม่ตรงกับบัญชีปัจจุบัน กรุณาโหลดหน้าใหม่');
  }

  const allowedKeys = new Set([
    ...PROGRESS_PREFIXES.map(prefix => `${prefix}${email}`),
    ...GLOBAL_KEYS,
  ]);
  const requestedProgress = Object.fromEntries(
    Object.entries(nextProgress)
      .filter(([key, value]) => allowedKeys.has(key) && typeof value === 'string')
      .slice(0, 64),
  );
  const localProgress = collectLocalProgress(email);
  const immutableProgress = Object.fromEntries(Object.entries(localProgress).filter(([key]) => (
    IMMUTABLE_PROGRESS_PREFIXES.some(prefix => key === `${prefix}${email}`)
  )));
  const progress = { ...requestedProgress, ...immutableProgress };
  const learningData = buildLearningData(email, progress);
  const userRef = doc(db, 'users', uid);

  await runTransaction(db, async transaction => {
    const userSnap = await transaction.get(userRef);
    if (!userSnap.exists()) throw new Error('ไม่พบข้อมูลบัญชีสำหรับสร้างโปรไฟล์จำลอง');
    const remoteContext = normalizeProgressContext(userSnap.data().progressContext);
    if (
      !remoteContext
      || remoteContext.token !== localContext.token
      || remoteContext.classroomCode !== expectedCode
    ) {
      throw new Error('ข้อมูลบัญชีมีการเปลี่ยนแปลง กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง');
    }
    transaction.update(userRef, {
      email,
      progress,
      learningData,
      updatedAt: serverTimestamp(),
    });
  });

  clearLocalProgress(email);
  applyProgressToLocal(progress);
  await mirrorLearningDataToMembership(uid, expectedCode, localContext.token).catch(() => {});
}

export async function resetProgress(uid: string, email: string): Promise<void> {
  if (!uid || !email) return;
  const currentProgress = collectLocalProgress(email);
  const immutableProgress = Object.fromEntries(Object.entries(currentProgress).filter(([key]) => (
    IMMUTABLE_PROGRESS_PREFIXES.some(prefix => key === `${prefix}${email}`)
  )));
  clearLocalProgress(email);
  applyProgressToLocal(immutableProgress);
  const context: ProgressContext = {
    token: createProgressContextToken(),
    classroomCode: '',
  };
  setLocalProgressContext(email, context);
  const learningData = buildLearningData(email, immutableProgress);
  await setDoc(
    doc(db, 'users', uid),
    {
      email,
      progress: immutableProgress,
      learningData,
      progressContext: context,
      progressResetAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

export interface CertificateIdentity {
  name: string;
  issuedAt: number;
}

export async function claimCertificateIdentity(
  uid: string,
  email: string,
  requestedName: string,
): Promise<CertificateIdentity> {
  if (!uid || !email) throw new Error('กรุณาเข้าสู่ระบบก่อนยืนยันชื่อเกียรติบัตร');
  const normalizedName = requestedName.trim().replace(/\s+/g, ' ');
  if (!normalizedName) throw new Error('กรุณากรอกชื่อผู้เรียน');

  const nameKey = `wanna_certificate_name_${email}`;
  const issuedAtKey = `wanna_certificate_issued_at_${email}`;
  const userRef = doc(db, 'users', uid);
  let identity: CertificateIdentity | null = null;

  await runTransaction(db, async transaction => {
    const userSnap = await transaction.get(userRef);
    if (!userSnap.exists()) throw new Error('ไม่พบบัญชีผู้เรียน');
    const remoteProgress = normalizeProgressRecord(userSnap.data().progress);
    const existingName = remoteProgress[nameKey]?.trim();
    const existingIssuedAt = Number(remoteProgress[issuedAtKey]);
    if (existingName) {
      identity = {
        name: existingName,
        issuedAt: Number.isFinite(existingIssuedAt) && existingIssuedAt > 0 ? existingIssuedAt : Date.now(),
      };
      return;
    }

    const issuedAt = Date.now();
    const localProgress = collectLocalProgress(email);
    const merged = mergeProgressRecords(email, localProgress, remoteProgress);
    merged[nameKey] = normalizedName;
    merged[issuedAtKey] = String(issuedAt);
    if (Object.keys(merged).length > 64) throw new Error('ข้อมูลความก้าวหน้าเต็ม กรุณาติดต่อผู้ดูแลระบบ');
    transaction.update(userRef, {
      email,
      progress: merged,
      learningData: buildLearningData(email, merged),
      updatedAt: serverTimestamp(),
    });
    identity = { name: normalizedName, issuedAt };
  });

  const committedIdentity = identity as CertificateIdentity | null;
  if (!committedIdentity) throw new Error('ไม่สามารถยืนยันชื่อเกียรติบัตรได้');
  localStorage.setItem(nameKey, committedIdentity.name);
  localStorage.setItem(issuedAtKey, String(committedIdentity.issuedAt));
  return committedIdentity;
}

export function startProgressAutoSync(
  uid: string,
  email: string,
  expectedClassroomCode: string | null = null,
  intervalMs = 60000,
): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastSnapshot = '';
  let lastActiveTick = Date.now();
  let sessionSeconds = 0;
  const totalKey = `wanna_total_learning_seconds_${email}`;
  const sessionCountKey = `wanna_session_count_${email}`;
  const sessionStartedKey = `wanna_last_session_started_at_${email}`;
  const sessionSecondsKey = `wanna_last_session_seconds_${email}`;
  const lastActivityKey = `wanna_last_activity_at_${email}`;
  const sessionHistoryKey = `wanna_session_history_${email}`;
  const sessionStartedAt = Date.now();
  let sessionLastActiveAt = sessionStartedAt;
  const randomPart = typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
    ? crypto.getRandomValues(new Uint32Array(1))[0].toString(36)
    : Math.floor(Math.random() * 0xFFFFFFFF).toString(36);
  const sessionId = `${sessionStartedAt.toString(36)}-${randomPart}`;
  const contextToken = readLocalProgressContext(email)?.token;

  const upsertSessionHistory = (lastActiveAt: number) => {
    try {
      const parsed = JSON.parse(localStorage.getItem(sessionHistoryKey) ?? '[]') as unknown;
      const history = normalizeSessionHistory(parsed);
      const next: LearningSessionRecord = {
        id: sessionId,
        startedAt: sessionStartedAt,
        lastActiveAt,
        durationSeconds: sessionSeconds,
      };
      const existingIndex = history.findIndex(item => item.id === sessionId);
      if (existingIndex >= 0) history[existingIndex] = next;
      else history.push(next);
      localStorage.setItem(sessionHistoryKey, JSON.stringify(history.slice(-50)));
    } catch {
      /* ignore storage access */
    }
  };

  try {
    const previousSessions = Number(localStorage.getItem(sessionCountKey) ?? 0);
    localStorage.setItem(sessionCountKey, String(Number.isFinite(previousSessions) ? previousSessions + 1 : 1));
    localStorage.setItem(sessionStartedKey, String(Date.now()));
    localStorage.setItem(sessionSecondsKey, '0');
    localStorage.setItem(lastActivityKey, String(Date.now()));
    upsertSessionHistory(sessionStartedAt);
  } catch {
    /* ignore storage access */
  }

  const updateLearningClock = () => {
    const now = Date.now();
    if (!contextToken || readLocalProgressContext(email)?.token !== contextToken) {
      lastActiveTick = now;
      return;
    }
    if (document.visibilityState === 'visible') {
      const elapsed = Math.max(0, Math.floor((now - lastActiveTick) / 1000));
      if (elapsed > 0) {
        sessionSeconds += elapsed;
        sessionLastActiveAt = now;
        try {
          const previousTotal = Number(localStorage.getItem(totalKey) ?? 0);
          localStorage.setItem(totalKey, String((Number.isFinite(previousTotal) ? previousTotal : 0) + elapsed));
          localStorage.setItem(sessionSecondsKey, String(sessionSeconds));
          localStorage.setItem(lastActivityKey, String(now));
          upsertSessionHistory(now);
        } catch {
          /* ignore storage access */
        }
      }
    }
    lastActiveTick = now;
  };

  const tick = () => {
    if (!contextToken || readLocalProgressContext(email)?.token !== contextToken) return;
    updateLearningClock();
    upsertSessionHistory(sessionLastActiveAt);
    const progress = collectLocalProgress(email);
    const snapshot = JSON.stringify(progress);
    if (snapshot === lastSnapshot) return;
    lastSnapshot = snapshot;
    if (contextToken) flushProgress(uid, email, expectedClassroomCode, contextToken).catch(() => {});
  };

  tick();
  timer = setInterval(tick, intervalMs);
  window.addEventListener('beforeunload', tick);
  document.addEventListener('visibilitychange', updateLearningClock);

  return () => {
    if (timer) clearInterval(timer);
    window.removeEventListener('beforeunload', tick);
    document.removeEventListener('visibilitychange', updateLearningClock);
    tick();
  };
}

export async function recordActivity(uid: string | null, email: string | null, activity: ActivityHistory): Promise<void> {
  if (!uid || !email) return;
  const context = readLocalProgressContext(email);
  await setDoc(
    doc(db, 'users', uid, 'activities', activity.id),
    {
      ...Object.fromEntries(Object.entries(activity).filter(([, value]) => value !== undefined)),
      email,
      recordedAt: serverTimestamp(),
    },
    { merge: true },
  );
  // Save the score as soon as the activity completes. The periodic sync still
  // covers an interrupted write and time spent between activities.
  if (context) await flushProgress(uid, email, context.classroomCode, context.token);
}

export function parseLearningHistory(email: string): ActivityHistory[] {
  try {
    const raw = localStorage.getItem(`wanna_history_${email}`);
    if (!raw) return [];
    return JSON.parse(raw) as ActivityHistory[];
  } catch {
    return [];
  }
}
