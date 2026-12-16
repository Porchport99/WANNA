import { lazy, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock3,
  Copy,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Palette,
  Pencil,
  Play,
  Plus,
  Route,
  Save,
  School,
  Settings,
  Sparkles,
  Trash2,
  User,
  UserPlus,
  UserRound,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type {
  ActivityHistory,
  Classroom,
  ClassroomLearningPlan,
  ClassroomMembership,
  UserSession,
} from '../types';
import type { CustomPose } from '../types/customPose';
import {
  DEFAULT_CLASSROOM_LEARNING_PLAN,
  createClassroom,
  deleteClassroom,
  deleteTeacherAccount,
  removeStudentFromClassroom,
  subscribeClassroomStudents,
  subscribeTeacherClassrooms,
  updateClassroom,
} from '../services/classroomService';
import {
  subscribeCustomPoses,
  togglePoseClassroomAssignment,
} from '../services/customPoseService';
import ProgressChart, { type ChapterProgressSummary } from './ProgressChart';
import WannaLogo from './WannaLogo';
import CustomPoseEditorModal from './CustomPoseEditorModal';
import CustomPoseListSection from './CustomPoseListSection';
import { CH1_PRE_TEST, CH2_PRE_TEST } from '../data/chapterQuizzes';
import { CH3_POST_TEST, CH3_PRE_TEST } from '../data/chapter3Curriculum';

const Step3LessonPractice = lazy(() => import('./Step3LessonPractice'));
const Step6PostTest = lazy(() => import('./Step6PostTest'));

interface TeacherDashboardProps {
  session: UserSession;
  onLogout: () => void;
}

type ChapterNumber = 1 | 2 | 3;
type ClassroomTab = 'overview' | 'path' | 'students' | 'customPoses';
type TeacherView =
  | { page: 'rooms' }
  | { page: 'customPoses' }
  | { page: 'classroom'; classroomId: string }
  | { page: 'student'; classroomId: string; studentId: string };

interface StageFlags {
  enabled: boolean;
  preTest: boolean;
  theory: boolean;
  practice: boolean;
  postTest: boolean;
  miniGame: boolean;
}

interface EditablePlan {
  order: ChapterNumber[];
  chapters: Record<ChapterNumber, StageFlags>;
}

interface RoomView {
  raw: Classroom;
  id: string;
  name: string;
  code: string;
  color: string;
  enrollmentOpen: boolean;
  studentCount: number;
  learningPlan: ClassroomLearningPlan;
  createdAt: unknown;
}

interface SessionView {
  id: string;
  startedAt: unknown;
  endedAt: unknown;
  durationSeconds: number;
}

interface StudentView {
  raw: ClassroomMembership;
  id: string;
  name: string;
  email: string;
  joinedAt: unknown;
  lastSeenAt: unknown;
  learningData: Record<string, unknown>;
  sessions: SessionView[];
}

interface AssessmentResultView {
  score: number | null;
  maxScore: number;
  details?: Array<{ label: string; value: number; maxScore: number }>;
}

interface ChapterAssessmentView {
  chapter: ChapterNumber;
  title: string;
  preTest: AssessmentResultView;
  postTest: AssessmentResultView;
}

interface RoomColor {
  value: string;
  label: string;
  card: string;
  icon: string;
  dot: string;
  button: string;
}

const ROOM_COLORS: RoomColor[] = [
  {
    value: '#C5A028',
    label: 'ทองอร่าม',
    card: 'border-wanna-gold/40 bg-gradient-to-br from-[#3b3012] via-[#1c1a13] to-[#111216]',
    icon: 'border-wanna-gold/30 bg-wanna-gold/10 text-wanna-gold',
    dot: 'bg-wanna-gold',
    button: 'border-wanna-gold/30 bg-wanna-gold/10 text-wanna-gold hover:bg-wanna-gold/20',
  },
  {
    value: '#2563EB',
    label: 'น้ำเงินไพลิน',
    card: 'border-blue-700 bg-gradient-to-br from-blue-950 via-[#121722] to-[#111216]',
    icon: 'border-blue-300/25 bg-blue-300/10 text-blue-200',
    dot: 'bg-blue-500',
    button: 'border-blue-300/25 bg-blue-300/10 text-blue-100 hover:bg-blue-300/20',
  },
  {
    value: '#059669',
    label: 'เขียวมรกต',
    card: 'border-emerald-700 bg-gradient-to-br from-emerald-950 via-[#121b17] to-[#111216]',
    icon: 'border-emerald-300/25 bg-emerald-300/10 text-emerald-200',
    dot: 'bg-emerald-400',
    button: 'border-emerald-300/25 bg-emerald-300/10 text-emerald-100 hover:bg-emerald-300/20',
  },
  {
    value: '#7C3AED',
    label: 'ม่วงอเมทิสต์',
    card: 'border-violet-700 bg-gradient-to-br from-violet-950 via-[#17141f] to-[#111216]',
    icon: 'border-violet-300/25 bg-violet-300/10 text-violet-200',
    dot: 'bg-violet-400',
    button: 'border-violet-300/25 bg-violet-300/10 text-violet-100 hover:bg-violet-300/20',
  },
  {
    value: '#DB2777',
    label: 'ชมพูกุหลาบ',
    card: 'border-rose-700 bg-gradient-to-br from-rose-950 via-[#1c1418] to-[#111216]',
    icon: 'border-rose-300/25 bg-rose-300/10 text-rose-200',
    dot: 'bg-rose-400',
    button: 'border-rose-300/25 bg-rose-300/10 text-rose-100 hover:bg-rose-300/20',
  },
  {
    value: '#D97706',
    label: 'ส้มปะการัง',
    card: 'border-orange-700 bg-gradient-to-br from-orange-950 via-[#1c1613] to-[#111216]',
    icon: 'border-orange-300/25 bg-orange-300/10 text-orange-200',
    dot: 'bg-orange-500',
    button: 'border-orange-300/25 bg-orange-300/10 text-orange-100 hover:bg-orange-300/20',
  },
  {
    value: '#0891B2',
    label: 'ฟ้าคราม',
    card: 'border-cyan-700 bg-gradient-to-br from-cyan-950 via-[#111a1d] to-[#111216]',
    icon: 'border-cyan-300/25 bg-cyan-300/10 text-cyan-200',
    dot: 'bg-cyan-500',
    button: 'border-cyan-300/25 bg-cyan-300/10 text-cyan-100 hover:bg-cyan-300/20',
  },
  {
    value: '#DC2626',
    label: 'แดงทับทิม',
    card: 'border-red-700 bg-gradient-to-br from-red-950 via-[#1d1314] to-[#111216]',
    icon: 'border-red-300/25 bg-red-300/10 text-red-200',
    dot: 'bg-red-500',
    button: 'border-red-300/25 bg-red-300/10 text-red-100 hover:bg-red-300/20',
  },
  {
    value: '#4F46E5',
    label: 'ครามอินทนิล',
    card: 'border-indigo-700 bg-gradient-to-br from-indigo-950 via-[#151522] to-[#111216]',
    icon: 'border-indigo-300/25 bg-indigo-300/10 text-indigo-200',
    dot: 'bg-indigo-500',
    button: 'border-indigo-300/25 bg-indigo-300/10 text-indigo-100 hover:bg-indigo-300/20',
  },
  {
    value: '#65A30D',
    label: 'เขียวใบตอง',
    card: 'border-lime-700 bg-gradient-to-br from-lime-950 via-[#171b12] to-[#111216]',
    icon: 'border-lime-300/25 bg-lime-300/10 text-lime-200',
    dot: 'bg-lime-500',
    button: 'border-lime-300/25 bg-lime-300/10 text-lime-100 hover:bg-lime-300/20',
  },
  {
    value: '#0D9488',
    label: 'เขียวหยก',
    card: 'border-teal-700 bg-gradient-to-br from-teal-950 via-[#111c1b] to-[#111216]',
    icon: 'border-teal-300/25 bg-teal-300/10 text-teal-200',
    dot: 'bg-teal-500',
    button: 'border-teal-300/25 bg-teal-300/10 text-teal-100 hover:bg-teal-300/20',
  },
  {
    value: '#9333EA',
    label: 'ม่วงกล้วยไม้',
    card: 'border-purple-700 bg-gradient-to-br from-purple-950 via-[#1a1420] to-[#111216]',
    icon: 'border-purple-300/25 bg-purple-300/10 text-purple-200',
    dot: 'bg-purple-500',
    button: 'border-purple-300/25 bg-purple-300/10 text-purple-100 hover:bg-purple-300/20',
  },
  {
    value: '#EA580C',
    label: 'ส้มชาด',
    card: 'border-orange-700 bg-gradient-to-br from-orange-950 via-[#20150f] to-[#111216]',
    icon: 'border-orange-400/25 bg-orange-400/10 text-orange-200',
    dot: 'bg-orange-600',
    button: 'border-orange-400/25 bg-orange-400/10 text-orange-100 hover:bg-orange-400/20',
  },
  {
    value: '#0284C7',
    label: 'ฟ้าน้ำทะเล',
    card: 'border-sky-700 bg-gradient-to-br from-sky-950 via-[#101a20] to-[#111216]',
    icon: 'border-sky-300/25 bg-sky-300/10 text-sky-200',
    dot: 'bg-sky-600',
    button: 'border-sky-300/25 bg-sky-300/10 text-sky-100 hover:bg-sky-300/20',
  },
  {
    value: '#16A34A',
    label: 'เขียวไผ่',
    card: 'border-green-700 bg-gradient-to-br from-green-950 via-[#121d16] to-[#111216]',
    icon: 'border-green-300/25 bg-green-300/10 text-green-200',
    dot: 'bg-green-600',
    button: 'border-green-300/25 bg-green-300/10 text-green-100 hover:bg-green-300/20',
  },
  {
    value: '#BE123C',
    label: 'แดงชบา',
    card: 'border-rose-700 bg-gradient-to-br from-rose-950 via-[#211316] to-[#111216]',
    icon: 'border-rose-400/25 bg-rose-400/10 text-rose-200',
    dot: 'bg-rose-700',
    button: 'border-rose-400/25 bg-rose-400/10 text-rose-100 hover:bg-rose-400/20',
  },
  {
    value: '#A16207',
    label: 'ทองสัมฤทธิ์',
    card: 'border-yellow-700 bg-gradient-to-br from-yellow-950 via-[#1e190f] to-[#111216]',
    icon: 'border-yellow-500/25 bg-yellow-500/10 text-yellow-200',
    dot: 'bg-yellow-700',
    button: 'border-yellow-500/25 bg-yellow-500/10 text-yellow-100 hover:bg-yellow-500/20',
  },
  {
    value: '#475569',
    label: 'เทาหมอก',
    card: 'border-slate-700 bg-gradient-to-br from-slate-900 via-[#16191d] to-[#111216]',
    icon: 'border-slate-300/25 bg-slate-300/10 text-slate-200',
    dot: 'bg-slate-500',
    button: 'border-slate-300/25 bg-slate-300/10 text-slate-100 hover:bg-slate-300/20',
  },
  {
    value: '#B45309',
    label: 'น้ำตาลอำพัน',
    card: 'border-amber-700 bg-gradient-to-br from-amber-950 via-[#20180f] to-[#111216]',
    icon: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
    dot: 'bg-amber-700',
    button: 'border-amber-500/25 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20',
  },
  {
    value: '#0369A1',
    label: 'น้ำเงินนที',
    card: 'border-sky-700 bg-gradient-to-br from-sky-950 via-[#101820] to-[#111216]',
    icon: 'border-sky-500/25 bg-sky-500/10 text-sky-200',
    dot: 'bg-sky-700',
    button: 'border-sky-500/25 bg-sky-500/10 text-sky-100 hover:bg-sky-500/20',
  },
];

const CHAPTER_META: Record<ChapterNumber, { title: string; shortTitle: string; accent: string }> = {
  1: {
    title: 'ทำความรู้จักนาฏศิลป์ไทยและท่าตั้งวง',
    shortTitle: 'ท่าตั้งวง',
    accent: 'from-[#281d3b] via-[#181724] to-[#111318] border-violet-700',
  },
  2: {
    title: 'ดนตรี จังหวะ และท่าทางการจีบ',
    shortTitle: 'ดนตรีและจีบ',
    accent: 'from-[#10303a] via-[#142229] to-[#111318] border-cyan-700',
  },
  3: {
    title: 'รำเพลงดวงจันทร์ขวัญฟ้า',
    shortTitle: 'รำประกอบเพลง',
    accent: 'from-[#382b11] via-[#211b14] to-[#111318] border-amber-700',
  },
};

const STAGE_OPTIONS: Array<{ key: keyof Omit<StageFlags, 'enabled'>; label: string; detail: string }> = [
  { key: 'preTest', label: 'แบบทดสอบก่อนเรียน', detail: 'สำรวจความรู้ก่อนเริ่มบท' },
  { key: 'theory', label: 'ภาคทฤษฎี', detail: 'คลิป บทเรียน และแบบฝึกหัดระหว่างเรียน' },
  { key: 'practice', label: 'ฝึกปฏิบัติ', detail: 'ฝึกท่ารำและรับผลประเมินจากระบบ' },
  { key: 'postTest', label: 'แบบทดสอบหลังเรียน', detail: 'ประเมินผลเมื่อเรียนจบบท' },
  { key: 'miniGame', label: 'มินิเกม', detail: 'กิจกรรมเสริมก่อนเข้าสู่ภาคปฏิบัติ' },
];

const CHAPTER_TITLES: Record<number, string> = {
  1: 'ท่าตั้งวง',
  2: 'ดนตรีและท่าจีบ',
  3: 'รำเพลงดวงจันทร์ขวัญฟ้า',
};

const SCORE_LABELS: Record<string, string> = {
  chapter1PreTest: 'ก่อนเรียนบทที่ 1',
  chapter2PreTest: 'ก่อนเรียนบทที่ 2',
  chapter3PreTest: 'ก่อนเรียนบทที่ 3',
  chapter1PostTest: 'หลังเรียนบทที่ 1',
  chapter2PostTest: 'หลังเรียนบทที่ 2',
  chapter3PostTest: 'หลังเรียนบทที่ 3',
  score: 'คะแนน',
  maxScore: 'คะแนนเต็ม',
  theoryScore: 'คะแนนทฤษฎี',
  danceScore: 'คะแนนปฏิบัติ',
  finalScore: 'คะแนนรวม',
  upJib: 'จีบหงาย',
  faceJib: 'จีบปรกหน้า',
  sideJib: 'จีบปรกข้าง',
  downJib: 'จีบคว่ำ',
  behindJib: 'จีบส่งหลัง',
  chapter3Dance7Seconds: 'รำช่วง 0–7 วินาที',
  chapter3Dance21Seconds: 'รำช่วง 0–21 วินาที',
  chapter3Dance49Seconds: 'รำช่วง 0–49 วินาที',
  chapter3DanceFullSong: 'รำเต็มเพลง',
  chapter1MaxSeconds: 'บทที่ 1',
  chapter2MaxSeconds: 'บทที่ 2',
  chapter3MaxSeconds: 'บทที่ 3',
  totalLearningSeconds: 'เวลาเรียนสะสมทั้งหมด',
  lastActivityAt: 'ใช้งานระบบล่าสุด',
  sessionCount: 'จำนวนครั้งที่เข้าเรียน',
  lastSessionSeconds: 'เวลาเรียนครั้งล่าสุด',
  lastSessionStartedAt: 'เริ่มเรียนครั้งล่าสุด',
};

const PRE_TEST_MAX_SCORES: Record<ChapterNumber, number> = {
  1: CH1_PRE_TEST.length,
  2: CH2_PRE_TEST.length,
  3: CH3_PRE_TEST.length,
};

const api = {
  subscribeRooms: subscribeTeacherClassrooms as unknown as (
    teacherId: string,
    onData: (rooms: Classroom[]) => void,
    onError?: (error: unknown) => void,
  ) => () => void,
  createRoom: createClassroom as unknown as (input: {
    teacherUid: string;
    teacherEmail: string;
    name: string;
    color?: string;
  }) => Promise<Classroom>,
  updateRoom: updateClassroom as unknown as (
    classroomId: string,
    updates: Partial<{
      name: string;
      color: string;
      learningPlan: ClassroomLearningPlan;
      enrollmentOpen: boolean;
    }>,
  ) => Promise<void>,
  deleteRoom: deleteClassroom as unknown as (classroomId: string) => Promise<void>,
  removeStudent: removeStudentFromClassroom as unknown as (
    classroomId: string,
    studentId: string,
  ) => Promise<void>,
  deleteTeacher: deleteTeacherAccount as unknown as (password: string) => Promise<void>,
};

function subscribeStudentsApi(
  teacherId: string,
  classroomCode: string,
  onData: (students: ClassroomMembership[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  if (subscribeClassroomStudents.length >= 4) {
    const subscribeWithTeacher = subscribeClassroomStudents as unknown as (
      ownerUid: string,
      code: string,
      next: (students: ClassroomMembership[]) => void,
      error?: (reason: unknown) => void,
    ) => () => void;
    return subscribeWithTeacher(teacherId, classroomCode, onData, onError);
  }
  const subscribeByCode = subscribeClassroomStudents as unknown as (
    code: string,
    next: (students: ClassroomMembership[]) => void,
    error?: (reason: unknown) => void,
  ) => () => void;
  return subscribeByCode(classroomCode, onData, onError);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function firstString(record: Record<string, unknown>, keys: string[], fallback = ''): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return fallback;
}

function firstNumber(record: Record<string, unknown>, keys: string[], fallback = 0): number {
  for (const key of keys) {
    const value = Number(record[key]);
    if (Number.isFinite(value)) return value;
  }
  return fallback;
}

function firstNullableNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (value === null || value === undefined || value === '') continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toMillis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 10_000_000_000 ? value * 1000 : value;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (value instanceof Date) return value.getTime();
  if (value && typeof value === 'object') {
    const timestamp = value as {
      toMillis?: () => number;
      toDate?: () => Date;
      seconds?: number;
      _seconds?: number;
    };
    if (typeof timestamp.toMillis === 'function') return timestamp.toMillis();
    if (typeof timestamp.toDate === 'function') return timestamp.toDate().getTime();
    const seconds = timestamp.seconds ?? timestamp._seconds;
    if (typeof seconds === 'number') return seconds * 1000;
  }
  return null;
}

function formatDateTime(value: unknown, fallback = 'ยังไม่มีข้อมูล'): string {
  const millis = toMillis(value);
  if (millis === null) return fallback;
  return new Date(millis).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDuration(secondsValue: unknown): string {
  const seconds = Math.max(0, Number(secondsValue) || 0);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours} ชม. ${minutes} นาที`;
  if (minutes > 0) return `${minutes} นาที`;
  return `${Math.round(seconds)} วินาที`;
}

function formatEngagementValue(key: string, value: unknown): string {
  if (key === 'sessionCount') return `${Math.max(0, Number(value) || 0)} ครั้ง`;
  if (key.toLowerCase().includes('seconds')) return formatDuration(value);
  if (key.toLowerCase().includes('at')) return formatDateTime(value);
  if (typeof value === 'boolean') return value ? 'ใช่' : 'ไม่ใช่';
  return String(value);
}

function getColor(value: string, index = 0): RoomColor {
  return ROOM_COLORS.find(color => color.value === value)
    ?? ROOM_COLORS[index % ROOM_COLORS.length];
}

function normalizeRoom(room: Classroom, index: number): RoomView {
  const record = asRecord(room);
  return {
    raw: room,
    id: firstString(record, ['code', 'id', 'classroomId']),
    name: firstString(record, ['name', 'title'], `ห้องเรียน ${index + 1}`),
    code: firstString(record, ['code', 'joinCode', 'classroomCode'], '------'),
    color: firstString(record, ['color', 'colorKey'], ROOM_COLORS[index % ROOM_COLORS.length].value),
    enrollmentOpen: record.enrollmentOpen !== false,
    studentCount: Math.max(0, firstNumber(record, ['studentCount', 'memberCount'], 0)),
    learningPlan: (record.learningPlan ?? record.plan ?? DEFAULT_CLASSROOM_LEARNING_PLAN) as ClassroomLearningPlan,
    createdAt: record.createdAt,
  };
}

function readLearningData(record: Record<string, unknown>): Record<string, unknown> {
  const candidates = [
    record.learningData,
    record.progressSnapshot,
    record.learningSnapshot,
    asRecord(record.progress).learningData,
  ];
  for (const candidate of candidates) {
    const normalized = asRecord(candidate);
    if (Object.keys(normalized).length > 0) return normalized;
  }
  return {};
}

function normalizeSessions(record: Record<string, unknown>, learningData: Record<string, unknown>): SessionView[] {
  const engagement = asRecord(learningData.engagement);
  const raw = Array.isArray(record.sessionHistory)
    ? record.sessionHistory
    : Array.isArray(record.sessions)
      ? record.sessions
      : Array.isArray(engagement.sessionHistory)
        ? engagement.sessionHistory
        : [];
  return raw.map((item, index) => {
    const session = asRecord(item);
    return {
      id: firstString(session, ['id', 'sessionId'], `session-${index}`),
      startedAt: session.startedAt ?? session.startTime ?? session.createdAt,
      endedAt: session.endedAt ?? session.endTime ?? session.lastActiveAt,
      durationSeconds: firstNumber(session, ['durationSeconds', 'seconds'], 0),
    };
  }).sort((a, b) => (toMillis(b.startedAt) ?? 0) - (toMillis(a.startedAt) ?? 0));
}

function normalizeStudent(student: ClassroomMembership, index: number): StudentView {
  const record = asRecord(student);
  const learningData = readLearningData(record);
  return {
    raw: student,
    id: student.studentUid,
    name: firstString(record, ['displayName', 'studentName', 'name'], `นักเรียน ${index + 1}`),
    email: firstString(record, ['email', 'studentEmail']),
    joinedAt: record.joinedAt ?? record.createdAt,
    lastSeenAt: record.lastSeenAt ?? record.lastActiveAt ?? asRecord(learningData.engagement).lastActivityAt,
    learningData,
    sessions: normalizeSessions(record, learningData),
  };
}

function defaultEditablePlan(): EditablePlan {
  return {
    order: [1, 2, 3],
    chapters: {
      1: { enabled: true, preTest: true, theory: true, practice: true, postTest: true, miniGame: false },
      2: { enabled: true, preTest: true, theory: true, practice: true, postTest: true, miniGame: true },
      3: { enabled: true, preTest: true, theory: true, practice: true, postTest: true, miniGame: true },
    },
  };
}

function normalizePlan(value: ClassroomLearningPlan): EditablePlan {
  const fallback = defaultEditablePlan();
  const plan = asRecord(value);
  const rawOrder = Array.isArray(plan.order)
    ? plan.order
    : Array.isArray(plan.chapterOrder)
      ? plan.chapterOrder
      : [];
  const order = rawOrder
    .map(item => Number(item))
    .filter((item): item is ChapterNumber => item === 1 || item === 2 || item === 3);
  const uniqueOrder = Array.from(new Set(order));
  ([1, 2, 3] as ChapterNumber[]).forEach(chapter => {
    if (!uniqueOrder.includes(chapter)) uniqueOrder.push(chapter);
  });

  const chapters = asRecord(plan.chapters);
  ([1, 2, 3] as ChapterNumber[]).forEach(chapter => {
    const config = asRecord(chapters[String(chapter)] ?? chapters[`chapter${chapter}`]);
    const stages = asRecord(config.stages);
    const readFlag = (key: keyof StageFlags) => {
      const direct = config[key];
      const nested = stages[key];
      if (typeof direct === 'boolean') return direct;
      if (typeof nested === 'boolean') return nested;
      return fallback.chapters[chapter][key];
    };
    fallback.chapters[chapter] = {
      enabled: readFlag('enabled'),
      preTest: readFlag('preTest'),
      theory: readFlag('theory'),
      practice: readFlag('practice'),
      postTest: readFlag('postTest'),
      miniGame: chapter === 1 ? false : readFlag('miniGame'),
    };
  });
  fallback.order = uniqueOrder;
  return fallback;
}

function serializePlan(plan: EditablePlan, template: ClassroomLearningPlan): ClassroomLearningPlan {
  const output = { ...asRecord(template) };
  if ('chapterOrder' in output && !('order' in output)) output.chapterOrder = [...plan.order];
  else output.order = [...plan.order];

  const chapters = { ...asRecord(output.chapters) };
  plan.order.forEach(chapter => {
    const directKey = Object.prototype.hasOwnProperty.call(chapters, String(chapter))
      ? String(chapter)
      : Object.prototype.hasOwnProperty.call(chapters, `chapter${chapter}`)
        ? `chapter${chapter}`
        : String(chapter);
    const config = { ...asRecord(chapters[directKey]) };
    const flags = { ...plan.chapters[chapter], miniGame: chapter === 1 ? false : plan.chapters[chapter].miniGame };
    if ('stages' in config) {
      config.enabled = flags.enabled;
      config.stages = { ...asRecord(config.stages), ...flags };
    } else {
      Object.assign(config, flags);
    }
    chapters[directKey] = config;
  });
  output.chapters = chapters;
  return output as unknown as ClassroomLearningPlan;
}

function getEngagement(student: StudentView): Record<string, unknown> {
  return asRecord(student.learningData.engagement);
}

function getHistory(student: StudentView): ActivityHistory[] {
  const history = student.learningData.activityHistory;
  if (!Array.isArray(history)) return [];
  return history.flatMap((item, index) => {
    const record = asRecord(item);
    const timestamp = firstNumber(record, ['timestamp'], 0);
    const type = record.type;
    if (!timestamp || (type !== 'theory' && type !== 'practice' && type !== 'quiz' && type !== 'test')) return [];
    return [{
      id: firstString(record, ['id'], `activity-${index}`),
      title: firstString(record, ['title'], 'กิจกรรมการเรียนรู้'),
      type,
      score: typeof record.score === 'number' ? record.score : undefined,
      maxScore: typeof record.maxScore === 'number' ? record.maxScore : undefined,
      timestamp,
      chapter: typeof record.chapter === 'number' ? record.chapter : undefined,
      stageId: typeof record.stageId === 'string' ? record.stageId : undefined,
      durationSeconds: typeof record.durationSeconds === 'number' ? record.durationSeconds : undefined,
      details: asRecord(record.details) as Record<string, string | number | boolean>,
    } satisfies ActivityHistory];
  }).sort((a, b) => b.timestamp - a.timestamp);
}

function getChapterRecords(student: StudentView): Array<{ number: ChapterNumber; data: Record<string, unknown> }> {
  const chapters = asRecord(student.learningData.chapters);
  return ([1, 2, 3] as ChapterNumber[]).map(number => ({
    number,
    data: asRecord(chapters[`chapter${number}`] ?? chapters[String(number)]),
  }));
}

function getAssessmentSummaries(student: StudentView): ChapterAssessmentView[] {
  const assessments = asRecord(student.learningData.assessments);
  const chapterRecords = new Map(getChapterRecords(student).map(item => [item.number, item.data]));

  return ([1, 2, 3] as ChapterNumber[]).map(chapter => {
    const preTest = asRecord(assessments[`chapter${chapter}PreTest`]);
    const postTest = asRecord(assessments[`chapter${chapter}PostTest`]);
    const chapterData = chapterRecords.get(chapter) ?? {};
    const storedPostScore = firstNullableNumber(
      postTest,
      chapter === 3 ? ['finalScore', 'score'] : ['score', 'finalScore'],
    ) ?? firstNullableNumber(chapterData, ['postTestScore']);
    // Chapter 2 used a 0–3 scale in early releases. Keep those existing
    // classroom records readable alongside the current 0–100 score format.
    const displayedPostScore = chapter === 2 && storedPostScore !== null && storedPostScore <= 3
      ? Math.round((storedPostScore / 3) * 100)
      : storedPostScore;

    const details = chapter === 3
      ? [
          { label: 'ภาคทฤษฎี', value: firstNullableNumber(postTest, ['theoryScore']), maxScore: CH3_POST_TEST.length },
          { label: 'ภาคปฏิบัติ', value: firstNullableNumber(postTest, ['danceScore']), maxScore: 100 },
        ].flatMap(item => item.value === null ? [] : [{ ...item, value: item.value }])
      : undefined;

    return {
      chapter,
      title: CHAPTER_TITLES[chapter],
      preTest: {
        score: firstNullableNumber(preTest, ['score']),
        maxScore: firstNullableNumber(preTest, ['maxScore']) ?? PRE_TEST_MAX_SCORES[chapter],
      },
      postTest: {
        score: displayedPostScore,
        maxScore: 100,
        details,
      },
    };
  });
}

const CLASSROOM_STAGE_KEYS: Record<ChapterNumber, Record<keyof Omit<StageFlags, 'enabled'>, string[]>> = {
  1: {
    preTest: ['preTest'],
    theory: ['lesson'],
    practice: ['upperWong', 'middleWong', 'lowerWong'],
    postTest: ['postTest'],
    miniGame: [],
  },
  2: {
    preTest: ['preTest'],
    theory: ['lesson'],
    practice: ['upJib', 'faceJib', 'sideJib', 'downJib', 'behindJib'],
    postTest: ['postTest'],
    miniGame: ['rhythmThreeLevel', 'rhythmTwoLevel', 'rhythmOneLevel'],
  },
  3: {
    preTest: ['preTest'],
    theory: ['lesson'],
    practice: ['practice7Seconds', 'practice21Seconds', 'practice49Seconds', 'practiceFullSong'],
    postTest: ['finalExam'],
    miniGame: ['sequenceMinigame'],
  },
};

function getConfiguredStageKeys(plan: ClassroomLearningPlan, chapter: ChapterNumber): string[] {
  const flags = normalizePlan(plan).chapters[chapter];
  if (!flags.enabled) return [];
  return (['preTest', 'theory', 'practice', 'postTest', 'miniGame'] as const)
    .flatMap(group => flags[group] ? CLASSROOM_STAGE_KEYS[chapter][group] : []);
}

function getConfiguredChapterProgress(
  student: StudentView,
  plan: ClassroomLearningPlan,
  chapter: ChapterNumber,
): { completed: number; total: number; passed: boolean; completedStageKeys: string[] } {
  const chapterData = getChapterRecords(student).find(item => item.number === chapter)?.data ?? {};
  const stages = asRecord(chapterData.stages);
  const configuredKeys = getConfiguredStageKeys(plan, chapter);
  const completedStageKeys = configuredKeys.filter(key => stages[key] === true);
  return {
    completed: completedStageKeys.length,
    total: configuredKeys.length,
    passed: configuredKeys.length > 0 && completedStageKeys.length === configuredKeys.length,
    completedStageKeys,
  };
}

function getCompletionPercent(student: StudentView, plan: ClassroomLearningPlan): number {
  const chapterProgress = ([1, 2, 3] as ChapterNumber[])
    .map(chapter => getConfiguredChapterProgress(student, plan, chapter));
  const totals = chapterProgress.reduce((sum, chapter) => sum + chapter.total, 0);
  const completed = chapterProgress.reduce((sum, chapter) => sum + chapter.completed, 0);
  return totals > 0 ? Math.round((completed / totals) * 100) : 0;
}

function getAverageScore(student: StudentView): number | null {
  const history = getHistory(student).filter(item => item.score !== undefined && item.maxScore && item.maxScore > 0);
  if (!history.length) return null;
  return Math.round(history.reduce((sum, item) => sum + (item.score! / item.maxScore!) * 100, 0) / history.length);
}

function getProgressSummaries(student: StudentView, plan: ClassroomLearningPlan): ChapterProgressSummary[] {
  const assessments = asRecord(student.learningData.assessments);
  const practiceScores = asRecord(student.learningData.practiceScores);
  return getChapterRecords(student).map(({ number, data }) => {
    const configured = getConfiguredChapterProgress(student, plan, number);
    const completedStageNames = configured.completedStageKeys.map(name => SCORE_LABELS[name] ?? name);
    const chapterAssessmentValues = Object.entries(assessments)
      .filter(([key]) => key.toLowerCase().includes(`chapter${number}`))
      .flatMap(([, value]) => Object.values(asRecord(value)))
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    const chapterPracticeValues = Object.entries(practiceScores)
      .filter(([key]) => number === 3 ? key.includes('chapter3') : number === 2 && !key.includes('chapter3'))
      .map(([, value]) => Number(value))
      .filter(value => Number.isFinite(value));
    return {
      chapter: number,
      title: CHAPTER_TITLES[number],
      completedStages: configured.completed,
      totalStages: configured.total,
      passed: configured.passed,
      postTestScore: typeof data.postTestScore === 'number' ? data.postTestScore : null,
      theoryScores: chapterAssessmentValues,
      practiceScores: chapterPracticeValues,
      completedStageNames,
    };
  });
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function ModalShell({ children, onClose, labelledBy }: { children: ReactNode; onClose: () => void; labelledBy: string }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onMouseDown={event => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        className="w-full"
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

function MetricCard({ icon, label, value, detail }: { icon: ReactNode; label: string; value: string; detail: string }) {
  return (
    <div className="wanna-glass-panel wanna-panel-highlight rounded-2xl p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-wanna-gold/20 bg-wanna-gold/10 text-wanna-gold">
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold text-neutral-500">{label}</p>
          <p className="mt-1 truncate font-formal text-xl font-bold text-neutral-100">{value}</p>
          <p className="mt-0.5 text-[10px] text-neutral-500">{detail}</p>
        </div>
      </div>
    </div>
  );
}

function AssessmentResultRow({
  label,
  result,
  enabled,
  isPostTest = false,
}: {
  label: string;
  result: AssessmentResultView;
  enabled: boolean;
  isPostTest?: boolean;
}) {
  const hasScore = result.score !== null;
  const passed = hasScore && result.score! >= result.maxScore * 0.5;
  const status = !enabled
    ? 'ไม่ได้เปิดในห้องนี้'
    : !hasScore
      ? 'ยังไม่มีข้อมูล'
      : isPostTest
        ? passed ? 'ผ่านเกณฑ์' : 'ยังไม่ผ่านเกณฑ์'
        : 'ทำแบบทดสอบแล้ว';
  const statusClass = !enabled || !hasScore
    ? 'border-neutral-700 bg-neutral-800 text-neutral-300'
    : !isPostTest || passed
      ? 'border-emerald-700 bg-emerald-950 text-emerald-200'
      : 'border-amber-700 bg-amber-950 text-amber-200';

  return (
    <div className="rounded-xl border border-neutral-700 bg-[#111318] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-neutral-100">{label}</h4>
        <span className={`rounded-full border px-2.5 py-1 text-[9px] font-bold ${statusClass}`}>{status}</span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] text-neutral-400">คะแนนที่ได้</p>
          <p className="mt-1 font-formal text-2xl font-bold text-white">{hasScore ? result.score : '—'}</p>
        </div>
        <div className="text-right">
          <p className="text-[10px] text-neutral-400">คะแนนเต็ม</p>
          <p className="mt-1 text-base font-bold text-neutral-200">{result.maxScore}</p>
        </div>
      </div>
      {result.details && result.details.length > 0 && (
        <div className="mt-3 grid gap-2 border-t border-neutral-700 pt-3 sm:grid-cols-2 md:grid-cols-1 2xl:grid-cols-2">
          {result.details.map(detail => (
            <div key={detail.label} className="flex items-center justify-between gap-2 rounded-lg bg-[#1a1c22] px-2.5 py-2 text-[10px]">
              <span className="text-neutral-400">{detail.label}</span>
              <strong className="text-neutral-100">{detail.value} / {detail.maxScore}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyRows({ text }: { text: string }) {
  return <p className="teacher-empty-state rounded-xl border border-dashed px-4 py-8 text-center text-xs">{text}</p>;
}

export default function TeacherDashboard({ session, onLogout }: TeacherDashboardProps) {
  const teacherId = session.uid ?? '';
  const teacherEmail = session.email ?? '';
  const [rooms, setRooms] = useState<Classroom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [view, setView] = useState<TeacherView>({ page: 'rooms' });
  const [classroomTab, setClassroomTab] = useState<ClassroomTab>('overview');
  const [students, setStudents] = useState<ClassroomMembership[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [isRoomEditorOpen, setIsRoomEditorOpen] = useState(false);
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [roomName, setRoomName] = useState('');
  const [roomColor, setRoomColor] = useState(ROOM_COLORS[0].value);
  const [roomFormError, setRoomFormError] = useState<string | null>(null);
  const [isSavingRoom, setIsSavingRoom] = useState(false);
  const [roomToDelete, setRoomToDelete] = useState<RoomView | null>(null);
  const [isDeletingRoom, setIsDeletingRoom] = useState(false);
  const [deleteRoomError, setDeleteRoomError] = useState<string | null>(null);
  const [studentToRemove, setStudentToRemove] = useState<StudentView | null>(null);
  const [isRemovingStudent, setIsRemovingStudent] = useState(false);
  const [removeStudentError, setRemoveStudentError] = useState<string | null>(null);
  const [isDeleteTeacherOpen, setIsDeleteTeacherOpen] = useState(false);
  const [teacherPassword, setTeacherPassword] = useState('');
  const [isDeletingTeacher, setIsDeletingTeacher] = useState(false);
  const [deleteTeacherError, setDeleteTeacherError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [updatingEnrollmentRoomId, setUpdatingEnrollmentRoomId] = useState<string | null>(null);
  const [enrollmentError, setEnrollmentError] = useState<string | null>(null);
  const [planDraft, setPlanDraft] = useState<EditablePlan>(() => normalizePlan(DEFAULT_CLASSROOM_LEARNING_PLAN));
  const [planDirty, setPlanDirty] = useState(false);
  const [isSavingPlan, setIsSavingPlan] = useState(false);
  const [planMessage, setPlanMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Custom Poses State
  const [customPoses, setCustomPoses] = useState<CustomPose[]>([]);
  const [isPoseEditorOpen, setIsPoseEditorOpen] = useState(false);
  const [editingPose, setEditingPose] = useState<CustomPose | null>(null);
  const [testingPose, setTestingPose] = useState<CustomPose | null>(null);
  const [testingExamPose, setTestingExamPose] = useState<CustomPose | null>(null);

  const roomViews = useMemo(() => rooms.map(normalizeRoom), [rooms]);
  const studentViews = useMemo(() => students.map(normalizeStudent), [students]);
  const selectedClassroomId = view.page === 'rooms' || view.page === 'customPoses' ? null : view.classroomId;
  const selectedRoom = roomViews.find(room => room.id === selectedClassroomId) ?? null;
  const selectedStudent = view.page === 'student'
    ? studentViews.find(student => student.id === view.studentId) ?? null
    : null;

  useEffect(() => {
    if (!teacherId) return undefined;
    const unsubscribe = subscribeCustomPoses(teacherId, nextPoses => {
      setCustomPoses(nextPoses);
    });
    return unsubscribe;
  }, [teacherId]);

  useEffect(() => {
    if (!teacherId) {
      setRoomsLoading(false);
      setRoomsError('ไม่พบข้อมูลบัญชีผู้สอน กรุณาเข้าสู่ระบบใหม่');
      return undefined;
    }
    setRoomsLoading(true);
    const unsubscribe = api.subscribeRooms(
      teacherId,
      nextRooms => {
        setRooms(nextRooms);
        setRoomsLoading(false);
        setRoomsError(null);
      },
      error => {
        setRoomsLoading(false);
        setRoomsError(errorMessage(error, 'ไม่สามารถโหลดห้องเรียนได้'));
      },
    );
    return unsubscribe;
  }, [teacherId]);

  useEffect(() => {
    if (!selectedClassroomId) {
      setStudents([]);
      return undefined;
    }
    setStudentsLoading(true);
    const unsubscribe = subscribeStudentsApi(
      teacherId,
      selectedClassroomId,
      nextStudents => {
        setStudents(nextStudents);
        setStudentsLoading(false);
        setStudentsError(null);
      },
      error => {
        setStudentsLoading(false);
        setStudentsError(errorMessage(error, 'ไม่สามารถโหลดรายชื่อนักเรียนได้'));
      },
    );
    return unsubscribe;
  }, [selectedClassroomId]);

  useEffect(() => {
    if (!selectedRoom || planDirty) return;
    setPlanDraft(normalizePlan(selectedRoom.learningPlan));
    setPlanMessage(null);
  }, [selectedRoom, planDirty]);

  useEffect(() => {
    if (selectedClassroomId && !roomsLoading && !selectedRoom) {
      setView({ page: 'rooms' });
      setClassroomTab('overview');
    }
  }, [roomsLoading, selectedClassroomId, selectedRoom]);

  const openCreateRoom = () => {
    if (roomViews.length >= 20) return;
    const unusedColor = ROOM_COLORS.find(color => !roomViews.some(room => room.color === color.value));
    setEditingRoomId(null);
    setRoomName('');
    setRoomColor((unusedColor ?? ROOM_COLORS[roomViews.length % ROOM_COLORS.length]).value);
    setRoomFormError(null);
    setIsRoomEditorOpen(true);
  };

  const openEditRoom = (room: RoomView) => {
    setEditingRoomId(room.id);
    setRoomName(room.name);
    setRoomColor(getColor(room.color).value);
    setRoomFormError(null);
    setIsRoomEditorOpen(true);
  };

  const handleRoomSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanName = roomName.trim();
    if (!cleanName) {
      setRoomFormError('กรุณาตั้งชื่อห้องเรียน');
      return;
    }
    if (!editingRoomId && roomViews.length >= 20) {
      setRoomFormError('บัญชีผู้สอนสร้างได้สูงสุด 20 ห้องเรียน');
      return;
    }
    setIsSavingRoom(true);
    setRoomFormError(null);
    try {
      if (editingRoomId) {
        await api.updateRoom(editingRoomId, { name: cleanName, color: roomColor });
      } else {
        await api.createRoom({
          teacherUid: teacherId,
          teacherEmail,
          name: cleanName,
        });
      }
      setIsRoomEditorOpen(false);
    } catch (error) {
      setRoomFormError(errorMessage(error, 'ไม่สามารถบันทึกห้องเรียนได้ กรุณาลองใหม่'));
    } finally {
      setIsSavingRoom(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!roomToDelete || isDeletingRoom) return;
    setIsDeletingRoom(true);
    setDeleteRoomError(null);
    try {
      await api.deleteRoom(roomToDelete.id);
      if (selectedClassroomId === roomToDelete.id) setView({ page: 'rooms' });
      setRoomToDelete(null);
    } catch (error) {
      setDeleteRoomError(errorMessage(error, 'ไม่สามารถลบห้องเรียนได้'));
    } finally {
      setIsDeletingRoom(false);
    }
  };

  const handleRemoveStudent = async () => {
    if (!selectedRoom || !studentToRemove || isRemovingStudent) return;
    setIsRemovingStudent(true);
    setRemoveStudentError(null);
    try {
      await api.removeStudent(selectedRoom.id, studentToRemove.raw.studentUid);
      if (view.page === 'student' && view.studentId === studentToRemove.id) {
        setView({ page: 'classroom', classroomId: selectedRoom.id });
        setClassroomTab('students');
      }
      setStudentToRemove(null);
    } catch (error) {
      setRemoveStudentError(errorMessage(error, 'ไม่สามารถนำนักเรียนออกจากห้องได้'));
    } finally {
      setIsRemovingStudent(false);
    }
  };

  const handleDeleteTeacher = async (event: FormEvent) => {
    event.preventDefault();
    if (!teacherPassword || isDeletingTeacher) return;
    setIsDeletingTeacher(true);
    setDeleteTeacherError(null);
    try {
      await api.deleteTeacher(teacherPassword);
      setIsDeleteTeacherOpen(false);
      onLogout();
    } catch (error) {
      setDeleteTeacherError(errorMessage(error, 'ไม่สามารถลบบัญชีผู้สอนได้'));
    } finally {
      setIsDeletingTeacher(false);
    }
  };

  const copyClassroomCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(current => current === code ? null : current), 1600);
    } catch {
      setCopiedCode(null);
    }
  };

  const toggleEnrollment = async (room: RoomView) => {
    if (updatingEnrollmentRoomId) return;
    setUpdatingEnrollmentRoomId(room.id);
    setEnrollmentError(null);
    try {
      await api.updateRoom(room.id, { enrollmentOpen: !room.enrollmentOpen });
    } catch (error) {
      setEnrollmentError(errorMessage(error, 'ไม่สามารถเปลี่ยนสถานะการรับนักเรียนได้ กรุณาลองใหม่'));
    } finally {
      setUpdatingEnrollmentRoomId(null);
    }
  };

  const moveChapter = (chapter: ChapterNumber, direction: -1 | 1) => {
    setPlanDraft(current => {
      const index = current.order.indexOf(chapter);
      const destination = index + direction;
      if (index < 0 || destination < 0 || destination >= current.order.length) return current;
      const order = [...current.order];
      [order[index], order[destination]] = [order[destination], order[index]];
      return { ...current, order };
    });
    setPlanDirty(true);
    setPlanMessage(null);
  };

  const updatePlanFlag = (chapter: ChapterNumber, key: keyof StageFlags, value: boolean) => {
    setPlanDraft(current => ({
      ...current,
      chapters: {
        ...current.chapters,
        [chapter]: {
          ...current.chapters[chapter],
          [key]: chapter === 1 && key === 'miniGame' ? false : value,
        },
      },
    }));
    setPlanDirty(true);
    setPlanMessage(null);
  };

  const saveLearningPlan = async () => {
    if (!selectedRoom || isSavingPlan) return;
    const enabledChapters = planDraft.order.filter(chapter => planDraft.chapters[chapter].enabled);
    if (enabledChapters.length === 0) {
      setPlanMessage({ tone: 'error', text: 'กรุณาเปิดอย่างน้อย 1 บทเรียนก่อนบันทึกเส้นทาง' });
      return;
    }
    const emptyChapter = enabledChapters.find(chapter => {
      const flags = planDraft.chapters[chapter];
      return !flags.preTest
        && !flags.theory
        && !flags.practice
        && !flags.postTest
        && (chapter === 1 || !flags.miniGame);
    });
    if (emptyChapter) {
      setPlanMessage({ tone: 'error', text: `บทที่ ${emptyChapter} ต้องเปิดอย่างน้อย 1 กิจกรรม` });
      return;
    }
    setIsSavingPlan(true);
    setPlanMessage(null);
    try {
      const learningPlan = serializePlan(planDraft, selectedRoom.learningPlan);
      await api.updateRoom(selectedRoom.id, { learningPlan });
      setPlanDirty(false);
      setPlanMessage({ tone: 'success', text: 'บันทึกเส้นทางการเรียนรู้แล้ว' });
    } catch (error) {
      setPlanMessage({ tone: 'error', text: errorMessage(error, 'ไม่สามารถบันทึกเส้นทางได้') });
    } finally {
      setIsSavingPlan(false);
    }
  };

  const goToRoom = (room: RoomView, tab: ClassroomTab = 'overview') => {
    setView({ page: 'classroom', classroomId: room.id });
    setClassroomTab(tab);
    setPlanDirty(false);
    setPlanMessage(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderRoomHome = () => (
    <motion.div
      key="teacher-room-home"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="space-y-7"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-wanna-gold">พื้นที่สำหรับผู้สอน</p>
          <h1 className="mt-2 font-formal text-2xl font-bold text-neutral-100 sm:text-3xl">ห้องเรียนของคุณ</h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-400">
            สร้างและจัดการห้องเรียน ตั้งเส้นทางการเรียนรู้ และติดตามพัฒนาการของนักเรียนได้จากที่เดียว
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateRoom}
          disabled={roomViews.length >= 20}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-wanna-gold px-5 text-xs font-bold text-neutral-950 shadow-lg shadow-wanna-gold/15 transition hover:bg-wanna-gold-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Plus size={17} /> สร้างห้องเรียนใหม่
        </button>
      </div>

      <div className="teacher-surface flex items-center justify-between rounded-xl border px-4 py-3 text-xs">
        <span className="text-neutral-400">สร้างแล้ว <strong className="text-neutral-100">{roomViews.length}</strong> จาก 20 ห้องเรียน</span>
        <span className={roomViews.length >= 20 ? 'font-bold text-orange-300' : 'text-neutral-500'}>
          {roomViews.length >= 20 ? 'ถึงจำนวนสูงสุดแล้ว' : `สร้างเพิ่มได้อีก ${20 - roomViews.length} ห้อง`}
        </span>
      </div>

      {enrollmentError && (
        <p className="rounded-xl border border-red-800 bg-red-950 px-4 py-3 text-xs text-red-200">{enrollmentError}</p>
      )}

      {roomsLoading ? (
        <div className="grid min-h-[360px] place-items-center">
          <div className="text-center">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-wanna-gold/25 border-t-wanna-gold" />
            <p className="mt-3 text-xs text-neutral-500">กำลังโหลดห้องเรียน...</p>
          </div>
        </div>
      ) : roomsError ? (
        <div className="rounded-2xl border border-red-900/40 bg-red-950/20 px-5 py-6 text-center text-sm text-red-300">{roomsError}</div>
      ) : roomViews.length === 0 ? (
        <div className="wanna-glass-panel wanna-panel-highlight mx-auto grid min-h-[460px] max-w-2xl place-items-center overflow-hidden rounded-[2rem] p-8 text-center sm:p-12">
          <div>
            <div className="mx-auto mb-5 flex h-40 items-end justify-center overflow-hidden">
              <img src="/study/emblem.svg" alt="น้องวันนาช่วยคุณครูสร้างห้องเรียน" className="h-full w-auto object-contain object-bottom" />
            </div>
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-wanna-gold/25 bg-wanna-gold/10 text-wanna-gold">
              <School size={24} />
            </span>
            <h2 className="mt-4 font-formal text-xl font-bold text-wanna-gold">ยังไม่มีห้องเรียน</h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-6 text-neutral-400">
              เริ่มต้นด้วยการตั้งชื่อห้อง ระบบจะสร้างรหัสเข้าร่วม 6 ตัวให้โดยอัตโนมัติ แล้วคุณครูจึงปรับเส้นทางบทเรียนได้ตามต้องการ
            </p>
            <button
              type="button"
              onClick={openCreateRoom}
              className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-wanna-gold px-6 text-xs font-bold text-neutral-950 hover:bg-wanna-gold-hover"
            >
              <Plus size={17} /> สร้างห้องเรียนแรก
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {roomViews.map((room, index) => {
            const color = getColor(room.color, index);
            return (
              <motion.article
                key={room.id}
                layout
                whileHover={{ y: -3 }}
                className={`teacher-room-card relative overflow-hidden rounded-2xl border p-5 shadow-xl shadow-black/20 ${color.card}`}
              >
                <div className="relative z-10">
                  <div className="flex items-start justify-between gap-3">
                    <button type="button" onClick={() => goToRoom(room)} className="min-w-0 flex-1 text-left">
                      <span className={`grid h-11 w-11 place-items-center rounded-xl border ${color.icon}`}><School size={21} /></span>
                      <h2 className="mt-4 line-clamp-2 font-formal text-lg font-bold text-neutral-100">{room.name}</h2>
                    </button>
                    <div className="flex shrink-0 gap-1">
                      <button type="button" onClick={() => openEditRoom(room)} aria-label={`แก้ไข ${room.name}`} className="rounded-lg p-2 text-neutral-500 transition hover:bg-white/5 hover:text-neutral-100"><Pencil size={15} /></button>
                      <button type="button" onClick={() => { setDeleteRoomError(null); setRoomToDelete(room); }} aria-label={`ลบ ${room.name}`} className="rounded-lg p-2 text-neutral-500 transition hover:bg-red-950/35 hover:text-red-300"><Trash2 size={15} /></button>
                    </div>
                  </div>

                  <button type="button" onClick={() => goToRoom(room)} className="mt-5 block w-full text-left">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                        <div className="flex items-center gap-1.5 text-[10px] text-neutral-500"><KeyRound size={12} /> รหัสเข้าห้อง</div>
                        <div className="mt-1 font-mono text-lg font-bold tracking-[0.16em] text-neutral-100">{room.code}</div>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                        <div className="flex items-center gap-1.5 text-[10px] text-neutral-500"><Users size={12} /> นักเรียน</div>
                        <div className="mt-1 text-lg font-bold text-neutral-100">{room.studentCount}<span className="text-xs font-normal text-neutral-500"> / 50 คน</span></div>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={room.enrollmentOpen}
                    aria-label={`${room.enrollmentOpen ? 'ปิด' : 'เปิด'}รับนักเรียนสำหรับห้อง ${room.name}`}
                    onClick={() => void toggleEnrollment(room)}
                    disabled={updatingEnrollmentRoomId !== null}
                    className={`mt-3 flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-wait disabled:opacity-60 ${room.enrollmentOpen ? 'border-emerald-700 bg-emerald-950 text-emerald-100 hover:bg-emerald-900' : 'border-amber-700 bg-amber-950 text-amber-100 hover:bg-amber-900'}`}
                  >
                    <span className="flex min-w-0 items-center gap-2 text-[10px] font-bold">
                      {room.enrollmentOpen ? <UserPlus size={14} /> : <UserX size={14} />}
                      {room.enrollmentOpen ? 'เปิดรับนักเรียนอยู่' : 'ปิดรับนักเรียนอยู่'}
                    </span>
                    <span className="shrink-0 text-[9px] opacity-80">
                      {updatingEnrollmentRoomId === room.id ? 'กำลังบันทึก...' : room.enrollmentOpen ? 'กดเพื่อปิด' : 'กดเพื่อเปิด'}
                    </span>
                  </button>

                  <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
                    <span className="flex min-w-0 items-center gap-2 text-[10px] text-neutral-500">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${color.dot}`} />
                      {formatDateTime(room.createdAt, 'พร้อมใช้งาน')}
                    </span>
                    <button type="button" onClick={() => goToRoom(room)} className={`shrink-0 rounded-lg border px-3 py-1.5 text-[10px] font-bold transition ${color.button}`}>
                      เปิดห้องเรียน
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      <section className="teacher-danger-surface rounded-2xl border p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-red-900/40 bg-red-950/25 text-red-400"><AlertTriangle size={17} /></span>
            <div>
              <h2 className="text-sm font-bold text-neutral-200">ปิดบัญชีผู้สอน</h2>
              <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">บัญชีผู้สอนไม่สามารถเปลี่ยนกลับเป็นบัญชีผู้เรียนได้ หากไม่ต้องการใช้งานต้องลบบัญชีเท่านั้น</p>
            </div>
          </div>
          <button type="button" onClick={() => { setTeacherPassword(''); setDeleteTeacherError(null); setIsDeleteTeacherOpen(true); }} className="h-10 shrink-0 rounded-xl border border-red-500/25 bg-red-600/10 px-4 text-xs font-bold text-red-300 transition hover:bg-red-600 hover:text-white">
            ลบบัญชีผู้สอน
          </button>
        </div>
      </section>
    </motion.div>
  );

  const renderOverview = (room: RoomView) => {
    const activeCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const activeStudents = studentViews.filter(student => (toMillis(student.lastSeenAt) ?? 0) >= activeCutoff).length;
    const averageCompletion = studentViews.length
      ? Math.round(studentViews.reduce((sum, student) => sum + getCompletionPercent(student, room.learningPlan), 0) / studentViews.length)
      : 0;
    const averageSeconds = studentViews.length
      ? studentViews.reduce((sum, student) => sum + firstNumber(getEngagement(student), ['totalLearningSeconds'], 0), 0) / studentViews.length
      : 0;
    const scoredStudents = studentViews.map(getAverageScore).filter((value): value is number => value !== null);
    const averageScore = scoredStudents.length
      ? Math.round(scoredStudents.reduce((sum, score) => sum + score, 0) / scoredStudents.length)
      : 0;
    const recentActivities = studentViews.flatMap(student => getHistory(student).map(activity => ({ student, activity })))
      .sort((a, b) => b.activity.timestamp - a.activity.timestamp)
      .slice(0, 8);

    return (
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard icon={<Users size={19} />} label="นักเรียนในห้อง" value={`${studentViews.length} / 50`} detail="จำนวนสมาชิกปัจจุบัน" />
          <MetricCard icon={<Activity size={19} />} label="เข้าเรียนใน 7 วัน" value={`${activeStudents} คน`} detail="อ้างอิงจากกิจกรรมล่าสุด" />
          <MetricCard icon={<Clock3 size={19} />} label="เวลาเรียนเฉลี่ย" value={formatDuration(averageSeconds)} detail="ค่าเฉลี่ยต่อคน" />
          <MetricCard icon={<Award size={19} />} label="คะแนนเฉลี่ย" value={scoredStudents.length ? `${averageScore}%` : '—'} detail={`ความคืบหน้าเฉลี่ย ${averageCompletion}%`} />
        </div>

        <section className="wanna-glass-panel wanna-panel-highlight rounded-2xl p-5">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-wanna-gold/10 text-wanna-gold"><BookOpen size={17} /></span>
            <div>
              <h2 className="font-formal text-base font-bold text-wanna-gold">ภาพรวมรายบท</h2>
              <p className="text-[10px] text-neutral-500">สัดส่วนความคืบหน้าเฉลี่ยของนักเรียนทั้งหมด</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {([1, 2, 3] as ChapterNumber[]).map(chapter => {
              const configuredStageCount = getConfiguredStageKeys(room.learningPlan, chapter).length;
              const percents = studentViews.map(student => {
                const progress = getConfiguredChapterProgress(student, room.learningPlan, chapter);
                return progress.total ? progress.completed / progress.total * 100 : 0;
              });
              const average = percents.length ? Math.round(percents.reduce((sum, value) => sum + value, 0) / percents.length) : 0;
              const passed = studentViews.filter(student => getConfiguredChapterProgress(student, room.learningPlan, chapter).passed).length;
              return (
                <article key={chapter} className={`rounded-xl border bg-gradient-to-br p-4 ${CHAPTER_META[chapter].accent}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-bold text-wanna-gold">บทที่ {chapter}</p>
                      <h3 className="mt-1 text-sm font-bold text-neutral-200">{CHAPTER_META[chapter].shortTitle}</h3>
                    </div>
                    <span className="text-lg font-bold text-neutral-100">{average}%</span>
                  </div>
                  <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-black/30"><div className="h-full rounded-full bg-wanna-gold" style={{ width: `${average}%` }} /></div>
                  <p className="mt-2 text-[10px] text-neutral-500">{configuredStageCount > 0 ? `เรียนผ่านแล้ว ${passed} จาก ${studentViews.length} คน` : 'ไม่ได้เปิดบทนี้ในเส้นทาง'}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="wanna-glass-panel wanna-panel-highlight rounded-2xl p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-wanna-gold/10 text-wanna-gold"><ClipboardList size={17} /></span>
              <div>
                <h2 className="font-formal text-base font-bold text-wanna-gold">กิจกรรมล่าสุด</h2>
                <p className="text-[10px] text-neutral-500">การเรียนและผลคะแนนล่าสุดในห้องนี้</p>
              </div>
            </div>
            <button type="button" onClick={() => setClassroomTab('students')} className="text-[10px] font-bold text-wanna-gold hover:text-wanna-gold-hover">ดูนักเรียนทั้งหมด</button>
          </div>
          <div className="mt-4 space-y-2">
            {studentsLoading ? <EmptyRows text="กำลังโหลดกิจกรรม..." /> : recentActivities.length === 0 ? <EmptyRows text="ยังไม่มีกิจกรรมการเรียนรู้ในห้องนี้" /> : recentActivities.map(({ student, activity }) => (
              <button key={`${student.id}-${activity.id}`} type="button" onClick={() => setView({ page: 'student', classroomId: room.id, studentId: student.id })} className="flex w-full flex-col gap-2 rounded-xl border border-neutral-700 bg-[#111318] p-3 text-left transition hover:border-wanna-gold/30 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-neutral-200">{student.name} · {activity.title}</p>
                  <p className="mt-1 text-[10px] text-neutral-500">{formatDateTime(activity.timestamp)}</p>
                </div>
                {activity.score !== undefined && <span className="shrink-0 rounded-lg border border-wanna-gold/20 bg-wanna-gold/10 px-3 py-1 text-[10px] font-bold text-wanna-gold">{activity.score}{activity.maxScore ? ` / ${activity.maxScore}` : ''}</span>}
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  };

  const renderPathEditor = (room: RoomView) => (
    <div className="space-y-5">
      <div className="teacher-surface flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-bold text-neutral-200">กำหนดเส้นทางการเรียนรู้ของห้องนี้</h2>
          <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">เปลี่ยนลำดับบทและเลือกกิจกรรมที่นักเรียนต้องเรียนได้รายบท การเปลี่ยนแปลงจะมีผลกับสมาชิกทุกคนในห้อง</p>
        </div>
        <button type="button" onClick={() => void saveLearningPlan()} disabled={!planDirty || isSavingPlan} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-wanna-gold px-4 text-xs font-bold text-neutral-950 transition hover:bg-wanna-gold-hover disabled:cursor-not-allowed disabled:opacity-45">
          <Save size={15} /> {isSavingPlan ? 'กำลังบันทึก...' : 'บันทึกเส้นทาง'}
        </button>
      </div>

      {planMessage && <p className={`rounded-xl border px-4 py-3 text-xs ${planMessage.tone === 'success' ? 'border-emerald-700/35 bg-emerald-950/25 text-emerald-300' : 'border-red-800/40 bg-red-950/25 text-red-300'}`}>{planMessage.text}</p>}

      <div className="space-y-4">
        {planDraft.order.map((chapter, index) => {
          const config = planDraft.chapters[chapter];
          return (
            <motion.section layout key={chapter} className={`teacher-chapter-card overflow-hidden rounded-2xl border bg-gradient-to-br ${CHAPTER_META[chapter].accent} ${config.enabled ? '' : 'teacher-chapter-disabled'}`}>
              <div className="flex flex-col gap-4 border-b border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-black/20 font-formal text-lg font-bold text-wanna-gold">{index + 1}</span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-wanna-gold">บทที่ {chapter}</p>
                    <h3 className="truncate text-sm font-bold text-neutral-100">{CHAPTER_META[chapter].title}</h3>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 sm:justify-end">
                  <div className="flex gap-1">
                    <button type="button" onClick={() => moveChapter(chapter, -1)} disabled={index === 0} aria-label={`เลื่อนบทที่ ${chapter} ขึ้น`} className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 bg-black/20 text-neutral-300 disabled:opacity-25"><ChevronUp size={16} /></button>
                    <button type="button" onClick={() => moveChapter(chapter, 1)} disabled={index === planDraft.order.length - 1} aria-label={`เลื่อนบทที่ ${chapter} ลง`} className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 bg-black/20 text-neutral-300 disabled:opacity-25"><ChevronDown size={16} /></button>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs font-bold text-neutral-200">
                    <input type="checkbox" checked={config.enabled} onChange={event => updatePlanFlag(chapter, 'enabled', event.target.checked)} className="h-4 w-4 accent-[#c5a028]" />
                    เปิดบทนี้
                  </label>
                </div>
              </div>
              <div className="grid gap-2 p-4 md:grid-cols-2 xl:grid-cols-5">
                {STAGE_OPTIONS.map(option => {
                  const unavailable = chapter === 1 && option.key === 'miniGame';
                  const checked = unavailable ? false : config[option.key];
                  return (
                    <label key={option.key} className={`teacher-stage-option rounded-xl border p-3 transition ${unavailable ? 'cursor-not-allowed border-neutral-700 bg-[#101216] text-neutral-500' : checked && config.enabled ? 'cursor-pointer border-wanna-gold/45 bg-[#302918]' : 'cursor-pointer border-neutral-700 bg-[#111318] hover:border-neutral-500'}`}>
                      <div className="flex items-start gap-2">
                        <input type="checkbox" checked={checked} disabled={unavailable || !config.enabled} onChange={event => updatePlanFlag(chapter, option.key, event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#c5a028]" />
                        <div>
                          <p className="text-[11px] font-bold text-neutral-200">{option.label}</p>
                          <p className="mt-1 text-[9px] leading-relaxed text-neutral-500">{unavailable ? 'บทนี้ไม่มีมินิเกม' : option.detail}</p>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </motion.section>
          );
        })}
      </div>
      <p className="text-center text-[10px] text-neutral-600">ห้องเรียน: {room.name} · การตั้งค่าจะถูกบันทึกเมื่อกดปุ่มด้านบน</p>
    </div>
  );

  const renderStudentRoster = (room: RoomView) => (
    <div className="teacher-surface space-y-4 rounded-2xl border p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-formal text-lg font-bold text-wanna-gold">รายชื่อนักเรียน</h2>
          <p className="mt-1 text-[10px] text-neutral-500">กดที่ชื่อเพื่อดูวันเข้าเรียน เวลา คะแนน และพัฒนาการเชิงลึก</p>
        </div>
        <span className="rounded-xl border border-wanna-gold/20 bg-wanna-gold/10 px-3 py-2 text-xs font-bold text-wanna-gold">{studentViews.length} / 50 คน</span>
      </div>

      {studentsError && <p className="rounded-xl border border-red-900/40 bg-red-950/20 px-4 py-3 text-xs text-red-300">{studentsError}</p>}
      <div className="space-y-2">
        {studentsLoading ? <EmptyRows text="กำลังโหลดรายชื่อนักเรียน..." /> : studentViews.length === 0 ? <EmptyRows text="ยังไม่มีนักเรียนเข้าร่วมห้องนี้ ส่งรหัสห้องให้นักเรียนเพื่อเริ่มต้น" /> : studentViews.map((student, index) => {
          const completion = getCompletionPercent(student, room.learningPlan);
          const lastSeen = toMillis(student.lastSeenAt);
          const isRecentlyActive = lastSeen !== null && lastSeen >= Date.now() - 7 * 24 * 60 * 60 * 1000;
          return (
            <button key={student.id} type="button" onClick={() => { setView({ page: 'student', classroomId: room.id, studentId: student.id }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="wanna-glass-panel flex w-full flex-col gap-3 rounded-xl p-4 text-left transition hover:border-wanna-gold/35 sm:flex-row sm:items-center">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-wanna-gold/20 bg-wanna-gold/10 text-xs font-bold text-wanna-gold">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-sm font-bold text-neutral-200">{student.name}</h3>
                  <span className={`rounded-full border px-2 py-0.5 text-[9px] ${isRecentlyActive ? 'border-emerald-700/35 bg-emerald-950/25 text-emerald-300' : 'border-neutral-700 bg-neutral-900 text-neutral-500'}`}>{isRecentlyActive ? 'ใช้งานล่าสุด' : 'ยังไม่มีกิจกรรมใหม่'}</span>
                </div>
                <p className="mt-1 truncate text-[10px] text-neutral-500">{student.email || `เข้าร่วม ${formatDateTime(student.joinedAt)}`}</p>
              </div>
              <div className="w-full shrink-0 sm:w-40">
                <div className="flex justify-between text-[9px] text-neutral-500"><span>ความคืบหน้า</span><span>{completion}%</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-800"><div className="h-full rounded-full bg-wanna-gold" style={{ width: `${completion}%` }} /></div>
              </div>
              <span className="shrink-0 text-[10px] font-bold text-wanna-gold">ดูรายละเอียด</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderClassroomCustomPoses = (room: RoomView) => {
    const handleToggle = async (pose: CustomPose) => {
      const isAssigned = pose.assignedClassroomCodes?.includes(room.code) ?? false;
      await togglePoseClassroomAssignment(teacherId, pose.id, room.code, !isAssigned);
    };

    return (
      <div className="space-y-5">
        <div className="teacher-surface flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-neutral-200">ท่ารำที่เปิดให้นักเรียนในห้อง “{room.name}”</h2>
            <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
              เลือกท่ารำที่คุณครูสร้างขึ้นเอง เพื่อให้นักเรียนในห้องนี้มองเห็นและฝึกปฏิบัติได้ในคลังคำศัพท์และเส้นทางการเรียนรู้
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingPose(null);
              setIsPoseEditorOpen(true);
            }}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-wanna-gold px-4 text-xs font-bold text-neutral-950 transition hover:bg-wanna-gold-hover"
          >
            <Plus size={15} /> สร้างท่ารำใหม่
          </button>
        </div>

        {customPoses.length === 0 ? (
          <div className="teacher-empty-state rounded-2xl border border-dashed p-8 text-center">
            <p className="text-xs text-neutral-400">คุณครูยังไม่ได้สร้างท่ารำของตนเอง</p>
            <button
              type="button"
              onClick={() => {
                setEditingPose(null);
                setIsPoseEditorOpen(true);
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-wanna-gold/15 px-3 py-1.5 text-xs font-bold text-wanna-gold hover:bg-wanna-gold/25"
            >
              <Plus size={14} /> สร้างท่ารำแรกตอนนี้
            </button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {customPoses.map((pose) => {
              const isAssigned = pose.assignedClassroomCodes?.includes(room.code) ?? false;
              const firstImg = pose.images?.[0] || '/refphoto/upjib.png';
              return (
                <div
                  key={pose.id}
                  className={`rounded-2xl border p-4 transition ${
                    isAssigned
                      ? 'border-wanna-gold/50 bg-[#242017]'
                      : 'border-neutral-800 bg-[#12141a]'
                  }`}
                >
                  <div className="flex gap-3">
                    <img
                      src={firstImg}
                      alt={pose.name}
                      className="w-16 h-20 rounded-xl object-cover bg-neutral-900 border border-white/10 shrink-0"
                    />
                    <div className="min-w-0 flex-1 flex flex-col justify-between">
                      <div>
                        <h3 className="font-formal text-sm font-bold text-neutral-100 truncate">{pose.name}</h3>
                        <p className="text-[10px] text-neutral-400 line-clamp-2 mt-0.5">
                          {pose.description || 'ไม่มีคำอธิบาย'}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-2">
                        <button
                          type="button"
                          onClick={() => setTestingPose(pose)}
                          className="text-[10px] font-bold text-wanna-gold hover:underline flex items-center gap-1"
                        >
                          <Play size={10} fill="currentColor" /> ทดสอบท่า
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggle(pose)}
                          className={`rounded-lg px-3 py-1 text-[10px] font-bold border transition ${
                            isAssigned
                              ? 'bg-wanna-gold text-neutral-950 border-wanna-gold'
                              : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700'
                          }`}
                        >
                          {isAssigned ? 'เปิดใช้งานอยู่' : 'กดเพื่อเปิดให้ห้องนี้'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderClassroomDetail = (room: RoomView) => {
    const color = getColor(room.color);
    const tabs: Array<{ id: ClassroomTab; label: string; icon: ReactNode }> = [
      { id: 'overview', label: 'ภาพรวม', icon: <LayoutDashboard size={15} /> },
      { id: 'path', label: 'เส้นทางการเรียนรู้', icon: <Route size={15} /> },
      { id: 'customPoses', label: 'ท่ารำของห้องเรียน', icon: <Sparkles size={15} /> },
      { id: 'students', label: 'นักเรียน', icon: <Users size={15} /> },
    ];
    return (
      <motion.div key={`classroom-${room.id}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-5">
        <button type="button" onClick={() => { setView({ page: 'rooms' }); setPlanDirty(false); }} className="inline-flex items-center gap-2 text-xs font-bold text-neutral-400 transition hover:text-wanna-gold"><ArrowLeft size={15} /> กลับไปห้องเรียนทั้งหมด</button>

        <section className={`teacher-room-card relative overflow-hidden rounded-2xl border p-5 ${color.card}`}>
          <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl border ${color.icon}`}><School size={23} /></span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-500">ห้องเรียน</p>
                <h1 className="mt-1 truncate font-formal text-xl font-bold text-neutral-100 sm:text-2xl">{room.name}</h1>
                <p className="mt-1 text-[10px] text-neutral-500">นักเรียน {studentViews.length} / 50 คน</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void copyClassroomCode(room.code)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-700 bg-[#111318] px-3 text-xs text-neutral-300">
                <KeyRound size={14} />
                <span className="font-mono font-bold tracking-[0.16em] text-neutral-100">{room.code}</span>
                {copiedCode === room.code ? <Check size={14} className="text-emerald-300" /> : <Copy size={14} className="text-neutral-500" />}
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={room.enrollmentOpen}
                onClick={() => void toggleEnrollment(room)}
                disabled={updatingEnrollmentRoomId !== null}
                className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-bold transition disabled:cursor-wait disabled:opacity-60 ${room.enrollmentOpen ? 'border-emerald-700 bg-emerald-950 text-emerald-100 hover:bg-emerald-900' : 'border-amber-700 bg-amber-950 text-amber-100 hover:bg-amber-900'}`}
              >
                {room.enrollmentOpen ? <UserPlus size={14} /> : <UserX size={14} />}
                {updatingEnrollmentRoomId === room.id ? 'กำลังบันทึก...' : room.enrollmentOpen ? 'เปิดรับอยู่ · กดเพื่อปิด' : 'ปิดรับอยู่ · กดเพื่อเปิด'}
              </button>
              <button type="button" onClick={() => openEditRoom(room)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-700 bg-[#111318] px-3 text-xs font-bold text-neutral-300 hover:text-white"><Pencil size={14} /> แก้ไขห้อง</button>
              <button type="button" onClick={() => { setDeleteRoomError(null); setRoomToDelete(room); }} className="grid h-10 w-10 place-items-center rounded-xl border border-red-500/20 bg-red-950/20 text-red-300" aria-label="ลบห้องเรียน"><Trash2 size={15} /></button>
            </div>
          </div>
        </section>

        {enrollmentError && (
          <p className="rounded-xl border border-red-800 bg-red-950 px-4 py-3 text-xs text-red-200">{enrollmentError}</p>
        )}

        <nav className="wanna-glass-panel scrollbar-none flex overflow-x-auto rounded-2xl p-1.5 whitespace-nowrap" aria-label="เมนูจัดการห้องเรียน">
          {tabs.map(tab => (
            <button key={tab.id} type="button" onClick={() => setClassroomTab(tab.id)} className={`flex items-center gap-2 rounded-xl border px-5 py-2.5 text-xs font-bold transition ${classroomTab === tab.id ? 'border-wanna-gold/35 bg-wanna-gold/12 text-wanna-gold' : 'border-transparent text-neutral-400 hover:bg-white/[0.035] hover:text-neutral-200'}`}>
              {tab.icon} {tab.label}{tab.id === 'students' && <span className="rounded-full bg-black/25 px-1.5 py-0.5 text-[9px]">{studentViews.length}</span>}
            </button>
          ))}
        </nav>

        <AnimatePresence mode="wait">
          <motion.div key={classroomTab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
            {classroomTab === 'overview' ? renderOverview(room) : classroomTab === 'path' ? renderPathEditor(room) : classroomTab === 'customPoses' ? renderClassroomCustomPoses(room) : renderStudentRoster(room)}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    );
  };

  const renderKeyValueSection = (title: string, icon: ReactNode, data: Record<string, unknown>, valueFormatter?: (key: string, value: unknown) => string) => {
    const entries = Object.entries(data).filter(([key, value]) => key !== 'answers' && value !== null && value !== undefined && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'));
    return (
      <section className="wanna-glass-panel wanna-panel-highlight rounded-2xl p-5">
        <h2 className="flex items-center gap-2 font-formal text-base font-bold text-wanna-gold">{icon}{title}</h2>
        <div className="mt-4 space-y-2">
          {entries.length === 0 ? <EmptyRows text="ยังไม่มีข้อมูลในหัวข้อนี้" /> : entries.map(([key, value]) => (
            <div key={key} className="flex items-center justify-between gap-3 rounded-xl border border-neutral-700 bg-[#111318] px-3 py-2.5 text-xs">
              <span className="text-neutral-400">{SCORE_LABELS[key] ?? key}</span>
              <strong className="text-neutral-100">{valueFormatter ? valueFormatter(key, value) : typeof value === 'boolean' ? (value ? 'ผ่านแล้ว' : 'ยังไม่ผ่าน') : String(value)}</strong>
            </div>
          ))}
        </div>
      </section>
    );
  };

  const renderStudentDetail = (room: RoomView, student: StudentView) => {
    const engagement = getEngagement(student);
    const history = getHistory(student);
    const chapters = getProgressSummaries(student, room.learningPlan);
    const practiceScores = asRecord(student.learningData.practiceScores);
    const watchTime = asRecord(student.learningData.lessonWatchTime);
    const totalLearningSeconds = firstNumber(engagement, ['totalLearningSeconds'], 0);
    const sessionCount = Math.max(student.sessions.length, firstNumber(engagement, ['sessionCount'], 0));
    const assessmentSummaries = getAssessmentSummaries(student);
    const classroomPlan = normalizePlan(room.learningPlan);

    return (
      <motion.div key={`student-${student.id}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-5">
        <button type="button" onClick={() => { setView({ page: 'classroom', classroomId: room.id }); setClassroomTab('students'); }} className="inline-flex items-center gap-2 text-xs font-bold text-neutral-400 transition hover:text-wanna-gold"><ArrowLeft size={15} /> กลับไปรายชื่อนักเรียน</button>

        <section className="wanna-glass-panel wanna-panel-highlight rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full border border-wanna-gold/25 bg-wanna-gold/10 text-wanna-gold"><UserRound size={25} /></span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-wanna-gold">นักเรียนใน {room.name}</p>
                <h1 className="mt-1 truncate font-formal text-xl font-bold text-neutral-100 sm:text-2xl">{student.name}</h1>
                {student.email && <p className="mt-1 truncate text-[10px] text-neutral-500">{student.email}</p>}
              </div>
            </div>
            <button type="button" onClick={() => { setRemoveStudentError(null); setStudentToRemove(student); }} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-red-950/20 px-4 text-xs font-bold text-red-300 transition hover:bg-red-600 hover:text-white"><Trash2 size={14} /> นำออกจากห้อง</button>
          </div>
        </section>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard icon={<CalendarDays size={19} />} label="วันที่เข้าร่วม" value={formatDateTime(student.joinedAt, 'ไม่พบข้อมูล')} detail="วันที่เริ่มอยู่ในห้องนี้" />
          <MetricCard icon={<Clock3 size={19} />} label="เวลาเรียนทั้งหมด" value={formatDuration(totalLearningSeconds)} detail={`${sessionCount} ครั้งที่เข้าเรียน`} />
          <MetricCard icon={<Activity size={19} />} label="ใช้งานล่าสุด" value={formatDateTime(student.lastSeenAt, 'ยังไม่มีกิจกรรม')} detail="เวลาที่ระบบบันทึกล่าสุด" />
          <MetricCard icon={<Award size={19} />} label="ความคืบหน้า" value={`${getCompletionPercent(student, room.learningPlan)}%`} detail={getAverageScore(student) === null ? 'ยังไม่มีคะแนน' : `คะแนนกิจกรรมเฉลี่ย ${getAverageScore(student)}%`} />
        </div>

        <section className="wanna-glass-panel wanna-panel-highlight rounded-2xl p-5">
          <h2 className="font-formal text-base font-bold text-wanna-gold">กราฟพัฒนาการ</h2>
          <p className="mt-1 text-[10px] text-neutral-500">สรุปคะแนนรายวัน ความสม่ำเสมอ และความคืบหน้ารายบท</p>
          <div className="mt-4"><ProgressChart history={history} chapters={chapters} /></div>
        </section>

        <section className="wanna-glass-panel wanna-panel-highlight rounded-2xl p-5">
          <h2 className="flex items-center gap-2 font-formal text-base font-bold text-wanna-gold"><BookOpen size={17} />ความคืบหน้ารายบทและรายด่าน</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {chapters.map(chapter => {
              const percent = Math.round(chapter.completedStages / Math.max(1, chapter.totalStages) * 100);
              const chapterEnabled = chapter.totalStages > 0;
              return (
                <article key={chapter.chapter} className={`rounded-xl border bg-gradient-to-br p-4 ${CHAPTER_META[chapter.chapter as ChapterNumber].accent}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="text-[10px] font-bold text-wanna-gold">บทที่ {chapter.chapter}</p><h3 className="mt-1 text-sm font-bold text-neutral-200">{chapter.title}</h3></div>
                    <span className={`rounded-md border px-2 py-1 text-[9px] font-bold ${chapter.passed ? 'border-emerald-700/40 bg-emerald-950/30 text-emerald-300' : 'border-neutral-700 bg-neutral-900/60 text-neutral-400'}`}>{!chapterEnabled ? 'ไม่ได้เปิด' : chapter.passed ? 'ผ่านแล้ว' : 'กำลังเรียน'}</span>
                  </div>
                  <div className="mt-4 flex justify-between text-[10px] text-neutral-400"><span>{chapter.completedStages}/{chapter.totalStages} ด่าน</span><span>{percent}%</span></div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/30"><div className="h-full bg-wanna-gold" style={{ width: `${percent}%` }} /></div>
                  <p className="mt-3 text-[10px] leading-relaxed text-neutral-500">{!chapterEnabled ? 'บทนี้ไม่อยู่ในเส้นทางของห้องเรียน' : chapter.completedStageNames.length ? `ผ่านแล้ว: ${chapter.completedStageNames.join(', ')}` : 'ยังไม่มีด่านที่ผ่าน'}</p>
                  {chapterEnabled && <p className="mt-2 text-xs text-neutral-300">คะแนนท้ายบท: <strong>{chapter.postTestScore ?? '—'}</strong></p>}
                </article>
              );
            })}
          </div>
        </section>

        <div className="grid gap-5 xl:grid-cols-2">
          <section className="wanna-glass-panel wanna-panel-highlight rounded-2xl p-5 xl:col-span-2">
            <h2 className="flex items-center gap-2 font-formal text-base font-bold text-wanna-gold"><Award size={17} />คะแนนแบบทดสอบ</h2>
            <p className="mt-1 text-[10px] leading-relaxed text-neutral-400">เรียงตามบทเรียน โดยแยกคะแนนก่อนเรียนและหลังเรียนให้ตรวจสอบได้ง่าย</p>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {assessmentSummaries.map(summary => {
                const chapterConfig = classroomPlan.chapters[summary.chapter];
                return (
                  <article key={summary.chapter} className="rounded-2xl border border-neutral-700 bg-[#17191e] p-3.5">
                    <div className="mb-3 border-b border-neutral-700 pb-3">
                      <p className="text-[10px] font-bold text-wanna-gold">บทที่ {summary.chapter}</p>
                      <h3 className="mt-1 text-sm font-bold text-neutral-100">{summary.title}</h3>
                    </div>
                    <div className="space-y-2.5">
                      <AssessmentResultRow label="แบบทดสอบก่อนเรียน" result={summary.preTest} enabled={chapterConfig.enabled && chapterConfig.preTest} />
                      <AssessmentResultRow label="แบบทดสอบหลังเรียน" result={summary.postTest} enabled={chapterConfig.enabled && chapterConfig.postTest} isPostTest />
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
          {renderKeyValueSection('คะแนนฝึกปฏิบัติ', <Activity size={17} />, practiceScores, (_key, value) => `${String(value)} คะแนน`)}
          {renderKeyValueSection('เวลารับชมบทเรียน', <Clock3 size={17} />, watchTime, (_key, value) => formatDuration(value))}
          {renderKeyValueSection('สถิติการใช้งาน', <Settings size={17} />, engagement, formatEngagementValue)}
        </div>

        <section className="wanna-glass-panel wanna-panel-highlight rounded-2xl p-5">
          <h2 className="flex items-center gap-2 font-formal text-base font-bold text-wanna-gold"><CalendarDays size={17} />ประวัติการเข้าเรียน</h2>
          <div className="mt-4 overflow-x-auto">
            {student.sessions.length === 0 ? <EmptyRows text="ยังไม่มีประวัติ session รายครั้ง ระบบจะแสดงเมื่อมีการบันทึกการเข้าเรียน" /> : (
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead><tr className="border-b border-neutral-800 text-[10px] text-neutral-500"><th className="px-3 py-2 font-medium">ครั้งที่</th><th className="px-3 py-2 font-medium">เวลาเข้า</th><th className="px-3 py-2 font-medium">เวลาออก</th><th className="px-3 py-2 font-medium">ระยะเวลา</th></tr></thead>
                <tbody>{student.sessions.map((item, index) => <tr key={item.id} className="border-b border-neutral-800/70 text-neutral-300"><td className="px-3 py-3">{student.sessions.length - index}</td><td className="px-3 py-3">{formatDateTime(item.startedAt)}</td><td className="px-3 py-3">{formatDateTime(item.endedAt, 'ยังไม่บันทึก')}</td><td className="px-3 py-3 font-bold text-neutral-100">{formatDuration(item.durationSeconds)}</td></tr>)}</tbody>
              </table>
            )}
          </div>
        </section>

        <section className="wanna-glass-panel wanna-panel-highlight rounded-2xl p-5">
          <h2 className="flex items-center gap-2 font-formal text-base font-bold text-wanna-gold"><ClipboardList size={17} />ประวัติกิจกรรมและคะแนน</h2>
          <div className="mt-4 max-h-[460px] space-y-2 overflow-y-auto pr-1">
            {history.length === 0 ? <EmptyRows text="ยังไม่มีกิจกรรมที่บันทึกไว้" /> : history.map(activity => (
              <article key={activity.id} className="rounded-xl border border-neutral-700 bg-[#111318] p-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div><h3 className="text-xs font-bold text-neutral-200">{activity.title}</h3><p className="mt-1 text-[10px] text-neutral-500">{formatDateTime(activity.timestamp)}{activity.durationSeconds ? ` · ${formatDuration(activity.durationSeconds)}` : ''}</p></div>
                  {activity.score !== undefined && <span className="shrink-0 rounded-lg border border-wanna-gold/20 bg-wanna-gold/10 px-3 py-1 text-[10px] font-bold text-wanna-gold">{activity.score}{activity.maxScore ? ` / ${activity.maxScore}` : ' คะแนน'}</span>}
                </div>
                {activity.details && Object.keys(activity.details).length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{Object.entries(activity.details).map(([key, value]) => <span key={key} className="rounded-md bg-neutral-900 px-2 py-1 text-[9px] text-neutral-500">{key}: {String(value)}</span>)}</div>}
              </article>
            ))}
          </div>
        </section>
      </motion.div>
    );
  };

  return (
    <div id="wanna-teacher-dashboard" className="relative min-h-screen overflow-hidden bg-[#090a0d] pb-12 font-sans text-neutral-200">
      <div className="relative z-10 h-1.5 w-full bg-[linear-gradient(90deg,rgba(197,160,40,0.35),#ebdb9f_24%,#c5a028_50%,#ebdb9f_76%,rgba(197,160,40,0.35))] shadow-[0_2px_18px_rgba(197,160,40,0.2)]" />

      <header className="sticky top-0 z-40 border-b border-wanna-gold/20 bg-[#101115] px-4 shadow-[0_12px_35px_rgba(0,0,0,0.35)] sm:px-6 lg:px-8">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-6">
            <button type="button" onClick={() => setView({ page: 'rooms' })} className="flex items-center gap-3 text-left">
              <WannaLogo size="sm" showText={false} />
              <p className="hidden sm:block whitespace-nowrap text-xs font-bold text-wanna-gold">สำหรับผู้สอน</p>
            </button>
            <div className="flex items-center gap-1 rounded-xl bg-neutral-900/80 p-1 border border-neutral-700/60">
              <button
                type="button"
                onClick={() => setView({ page: 'rooms' })}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  view.page === 'rooms'
                    ? 'bg-wanna-gold text-neutral-950 shadow'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <School size={14} /> <span className="hidden sm:inline">ห้องเรียน</span> ({roomViews.length})
              </button>
              <button
                type="button"
                onClick={() => setView({ page: 'customPoses' })}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  view.page === 'customPoses'
                    ? 'bg-wanna-gold text-neutral-950 shadow'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <Sparkles size={14} /> <span className="hidden sm:inline">ท่ารำที่สร้างเอง</span> ({customPoses.length})
              </button>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="hidden max-w-[220px] items-center gap-2 rounded-xl border border-wanna-gold/20 bg-[#181a1f] px-3 py-1.5 text-xs sm:flex">
              <span className="h-2 w-2 shrink-0 rounded-full bg-wanna-gold" />
              <User size={12} className="shrink-0 text-wanna-gold" />
              <span className="truncate text-neutral-300">{teacherEmail}</span>
            </div>
            <button type="button" onClick={() => { setTeacherPassword(''); setDeleteTeacherError(null); setIsDeleteTeacherOpen(true); }} aria-label="ลบบัญชีผู้สอน" className="grid h-9 w-9 place-items-center rounded-xl border border-neutral-700 bg-[#181a1f] text-neutral-400 transition hover:border-red-900/50 hover:bg-red-950 hover:text-red-300"><Trash2 size={14} /></button>
            <button type="button" onClick={onLogout} className="flex h-9 items-center gap-1.5 rounded-xl border border-neutral-700 bg-[#181a1f] px-3 text-xs text-neutral-300 transition hover:border-red-900/50 hover:bg-red-950 hover:text-red-300"><LogOut size={14} /><span className="hidden sm:inline">ออกจากระบบ</span></button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto mt-7 max-w-7xl px-4 sm:px-6 lg:px-8">
        <AnimatePresence mode="wait">
          {view.page === 'rooms'
            ? renderRoomHome()
            : view.page === 'customPoses'
              ? (
                <CustomPoseListSection
                  poses={customPoses}
                  rooms={rooms}
                  teacherUid={teacherId}
                  teacherEmail={teacherEmail}
                  onCreateNew={() => {
                    setEditingPose(null);
                    setIsPoseEditorOpen(true);
                  }}
                  onEdit={(pose) => {
                    setEditingPose(pose);
                    setIsPoseEditorOpen(true);
                  }}
                  onTestPractice={(pose) => {
                    setTestingPose(pose);
                  }}
                  onTestExam={(pose) => {
                    setTestingExamPose(pose);
                  }}
                  onPoseUpdated={() => {
                    // state auto synced
                  }}
                />
              )
            : !selectedRoom
              ? <motion.div key="missing-room" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-2xl border border-red-900/40 bg-red-950/20 p-6 text-center text-sm text-red-300">ไม่พบห้องเรียนนี้</motion.div>
              : view.page === 'student'
                ? selectedStudent
                  ? renderStudentDetail(selectedRoom, selectedStudent)
                  : <motion.div key="missing-student" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4 rounded-2xl border border-wanna-border bg-wanna-card p-6 text-center"><p className="text-sm text-neutral-400">ไม่พบข้อมูลนักเรียนคนนี้ หรือถูกนำออกจากห้องแล้ว</p><button type="button" onClick={() => { setView({ page: 'classroom', classroomId: selectedRoom.id }); setClassroomTab('students'); }} className="text-xs font-bold text-wanna-gold">กลับไปรายชื่อนักเรียน</button></motion.div>
                : renderClassroomDetail(selectedRoom)}
        </AnimatePresence>
      </main>

      <AnimatePresence>
        {isPoseEditorOpen && (
          <CustomPoseEditorModal
            teacherUid={teacherId}
            teacherEmail={teacherEmail}
            initialPose={editingPose}
            onClose={() => {
              setIsPoseEditorOpen(false);
              setEditingPose(null);
            }}
            onSaved={() => {
              setIsPoseEditorOpen(false);
              setEditingPose(null);
            }}
          />
        )}

        {testingPose && (
          <Step3LessonPractice
            customPose={testingPose}
            practiceMode="custom"
            alreadyCompleted={false}
            session={{ email: teacherEmail }}
            onComplete={() => {
              setTestingPose(null);
            }}
            onClose={() => setTestingPose(null)}
          />
        )}

        {testingExamPose && (
          <Step6PostTest
            practicalOnly
            theme="songkran"
            theoryQuestions={[]}
            practicalPoses={[{ name: testingExamPose.name, targetPose: 0 }]}
            practiceMode="custom"
            customPose={testingExamPose}
            unitNumber={0}
            unitLabel="จำลองการสอบท่าของคุณครู"
            practicalCountLabel="1 ท่าทาง"
            finalTitle="ทดสอบท่ารำเสร็จแล้ว"
            finalDescription="คุณครูได้ทดลองระบบตรวจจับ การให้คะแนน และคำแนะนำของท่ารำนี้เรียบร้อยแล้วค่ะ"
            session={{ email: teacherEmail }}
            onClose={() => setTestingExamPose(null)}
            onComplete={() => setTestingExamPose(null)}
          />
        )}

        {isRoomEditorOpen && (
          <ModalShell labelledBy="room-editor-title" onClose={() => !isSavingRoom && setIsRoomEditorOpen(false)}>
            <form onSubmit={event => void handleRoomSubmit(event)} className="mx-auto w-full max-w-lg rounded-2xl border border-wanna-gold/25 bg-wanna-card p-5 shadow-2xl sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div><p className="text-[10px] font-bold text-wanna-gold">จัดการห้องเรียน</p><h2 id="room-editor-title" className="mt-1 font-formal text-lg font-bold text-neutral-100">{editingRoomId ? 'แก้ไขห้องเรียน' : 'สร้างห้องเรียนใหม่'}</h2></div>
                <button type="button" onClick={() => setIsRoomEditorOpen(false)} disabled={isSavingRoom} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200" aria-label="ปิด"><X size={18} /></button>
              </div>
              <label htmlFor="teacher-room-name" className="mt-5 block text-xs font-bold text-neutral-300">ชื่อห้องเรียน</label>
              <input id="teacher-room-name" autoFocus maxLength={80} value={roomName} onChange={event => { setRoomName(event.target.value); setRoomFormError(null); }} disabled={isSavingRoom} placeholder="เช่น นาฏศิลป์ ม.2/1" className="mt-2 h-11 w-full rounded-xl border border-wanna-border bg-wanna-input px-3 text-sm text-neutral-100 outline-none focus:border-wanna-gold/60" />
              {editingRoomId ? (
                <fieldset className="mt-5">
                  <legend className="flex items-center gap-2 text-xs font-bold text-neutral-300"><Palette size={14} className="text-wanna-gold" />สีประจำห้อง</legend>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {ROOM_COLORS.map(color => (
                      <label key={color.value} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-[10px] font-bold transition ${roomColor === color.value ? 'border-wanna-gold bg-wanna-gold/10 text-neutral-100' : 'border-neutral-800 bg-neutral-950/35 text-neutral-400'}`}>
                        <input type="radio" name="room-color" value={color.value} checked={roomColor === color.value} onChange={() => setRoomColor(color.value)} className="sr-only" />
                        <span className={`h-3.5 w-3.5 rounded-full ${color.dot}`} />
                        {color.label}
                        {roomColor === color.value && <Check size={13} className="ml-auto text-wanna-gold" />}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : (
                <p className="mt-4 rounded-xl border border-wanna-gold/15 bg-wanna-gold/[0.05] px-3 py-2.5 text-[10px] leading-5 text-neutral-400">
                  ระบบจะเลือกสีเริ่มต้นที่แตกต่างจากห้องอื่นให้อัตโนมัติ และแก้สีภายหลังได้จากปุ่มแก้ไขห้องเรียน
                </p>
              )}
              {roomFormError && <p className="mt-4 rounded-xl border border-red-900/40 bg-red-950/25 px-3 py-2 text-xs text-red-300">{roomFormError}</p>}
              <div className="mt-6 grid grid-cols-2 gap-3"><button type="button" onClick={() => setIsRoomEditorOpen(false)} disabled={isSavingRoom} className="h-11 rounded-xl border border-wanna-border bg-wanna-input text-xs font-bold text-neutral-300">ยกเลิก</button><button type="submit" disabled={isSavingRoom || !roomName.trim()} className="h-11 rounded-xl bg-wanna-gold text-xs font-bold text-neutral-950 transition hover:bg-wanna-gold-hover disabled:opacity-45">{isSavingRoom ? 'กำลังบันทึก...' : editingRoomId ? 'บันทึกการแก้ไข' : 'สร้างห้องเรียน'}</button></div>
            </form>
          </ModalShell>
        )}

        {roomToDelete && (
          <ModalShell labelledBy="delete-room-title" onClose={() => !isDeletingRoom && setRoomToDelete(null)}>
            <div className="mx-auto w-full max-w-md rounded-2xl border border-red-900/45 bg-wanna-card p-6 shadow-2xl">
              <span className="grid h-11 w-11 place-items-center rounded-xl border border-red-900/40 bg-red-950/25 text-red-400"><AlertTriangle size={20} /></span>
              <h2 id="delete-room-title" className="mt-4 text-lg font-bold text-red-300">ลบห้อง “{roomToDelete.name}”?</h2>
              <p className="mt-2 text-xs leading-6 text-neutral-400">นักเรียนทั้ง {roomToDelete.studentCount} คนจะออกจากห้อง รหัส <strong className="font-mono text-neutral-200">{roomToDelete.code}</strong> จะใช้งานไม่ได้ และไม่สามารถย้อนกลับได้</p>
              {deleteRoomError && <p className="mt-4 rounded-xl border border-red-900/40 bg-red-950/25 px-3 py-2 text-xs text-red-300">{deleteRoomError}</p>}
              <div className="mt-6 grid grid-cols-2 gap-3"><button type="button" onClick={() => setRoomToDelete(null)} disabled={isDeletingRoom} className="h-11 rounded-xl border border-wanna-border bg-wanna-input text-xs font-bold text-neutral-300">ยกเลิก</button><button type="button" onClick={() => void handleDeleteRoom()} disabled={isDeletingRoom} className="h-11 rounded-xl bg-red-600 text-xs font-bold text-white disabled:opacity-45">{isDeletingRoom ? 'กำลังลบ...' : 'ยืนยันการลบ'}</button></div>
            </div>
          </ModalShell>
        )}

        {studentToRemove && (
          <ModalShell labelledBy="remove-student-title" onClose={() => !isRemovingStudent && setStudentToRemove(null)}>
            <div className="mx-auto w-full max-w-md rounded-2xl border border-red-900/45 bg-wanna-card p-6 shadow-2xl">
              <span className="grid h-11 w-11 place-items-center rounded-xl border border-red-900/40 bg-red-950/25 text-red-400"><UserRound size={20} /></span>
              <h2 id="remove-student-title" className="mt-4 text-lg font-bold text-red-300">นำ {studentToRemove.name} ออกจากห้อง?</h2>
              <p className="mt-2 text-xs leading-6 text-neutral-400">นักเรียนจะไม่อยู่ภายใต้เส้นทางของห้องนี้อีก และระบบฝั่งผู้เรียนจะคืนค่าเส้นทางเริ่มต้นตามเงื่อนไขการออกจากชั้นเรียน</p>
              {removeStudentError && <p className="mt-4 rounded-xl border border-red-900/40 bg-red-950/25 px-3 py-2 text-xs text-red-300">{removeStudentError}</p>}
              <div className="mt-6 grid grid-cols-2 gap-3"><button type="button" onClick={() => setStudentToRemove(null)} disabled={isRemovingStudent} className="h-11 rounded-xl border border-wanna-border bg-wanna-input text-xs font-bold text-neutral-300">ยกเลิก</button><button type="button" onClick={() => void handleRemoveStudent()} disabled={isRemovingStudent} className="h-11 rounded-xl bg-red-600 text-xs font-bold text-white disabled:opacity-45">{isRemovingStudent ? 'กำลังนำออก...' : 'นำออกจากห้อง'}</button></div>
            </div>
          </ModalShell>
        )}

        {isDeleteTeacherOpen && (
          <ModalShell labelledBy="delete-teacher-title" onClose={() => !isDeletingTeacher && setIsDeleteTeacherOpen(false)}>
            <form onSubmit={event => void handleDeleteTeacher(event)} className="mx-auto w-full max-w-md rounded-2xl border border-red-900/50 bg-wanna-card p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4"><div><h2 id="delete-teacher-title" className="text-lg font-bold text-red-300">ลบบัญชีผู้สอนถาวร</h2><p className="mt-1 text-xs leading-relaxed text-neutral-400">นี่เป็นวิธีเดียวในการปิดบัญชีผู้สอนและไม่สามารถย้อนกลับได้</p></div><button type="button" onClick={() => setIsDeleteTeacherOpen(false)} disabled={isDeletingTeacher} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200" aria-label="ปิด"><X size={18} /></button></div>
              <div className="mt-4 rounded-xl border border-red-900/35 bg-red-950/20 p-3 text-xs leading-6 text-red-200"><strong>ข้อมูลที่จะถูกลบ:</strong> บัญชี ห้องเรียนทั้งหมด รหัสเข้าห้อง และข้อมูลจัดการชั้นเรียน นักเรียนทุกคนจะออกจากห้องและกลับสู่เส้นทางเริ่มต้น</div>
              <label htmlFor="delete-teacher-password" className="mt-5 block text-xs font-bold text-neutral-300">รหัสผ่านปัจจุบันเพื่อยืนยัน</label>
              <input id="delete-teacher-password" type="password" autoComplete="current-password" value={teacherPassword} onChange={event => { setTeacherPassword(event.target.value); setDeleteTeacherError(null); }} disabled={isDeletingTeacher} className="mt-2 h-11 w-full rounded-xl border border-wanna-border bg-wanna-input px-3 text-sm text-neutral-100 outline-none focus:border-red-500/60" placeholder="กรอกรหัสผ่าน" />
              {deleteTeacherError && <p className="mt-3 rounded-xl border border-red-900/40 bg-red-950/25 px-3 py-2 text-xs text-red-300">{deleteTeacherError}</p>}
              <div className="mt-6 grid grid-cols-2 gap-3"><button type="button" onClick={() => setIsDeleteTeacherOpen(false)} disabled={isDeletingTeacher} className="h-11 rounded-xl border border-wanna-border bg-wanna-input text-xs font-bold text-neutral-300">ยกเลิก</button><button type="submit" disabled={isDeletingTeacher || !teacherPassword} className="h-11 rounded-xl bg-red-600 text-xs font-bold text-white disabled:opacity-45">{isDeletingTeacher ? 'กำลังลบบัญชี...' : 'ลบบัญชีถาวร'}</button></div>
            </form>
          </ModalShell>
        )}
      </AnimatePresence>
    </div>
  );
}
