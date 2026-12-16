export type AppScreen = 'login' | 'register' | 'dashboard';

export interface UserSession {
  uid: string | null;
  email: string | null;
  isGuest: boolean;
  loginTime?: string;
}

export interface ThaiDanceCourse {
  id: string;
  title: string;
  thaiTitle: string;
  level: 'พื้นฐาน' | 'กลาง' | 'สูง';
  duration: string;
  description: string;
  iconName: string;
}

export type ActivityHistory = {
  id: string;
  title: string;
  type: 'theory' | 'practice' | 'quiz' | 'test';
  score?: number;
  maxScore?: number;
  timestamp: number;
  chapter?: number;
  stageId?: string;
  durationSeconds?: number;
  details?: Record<string, string | number | boolean>;
};

export type ClassroomChapterNumber = 1 | 2 | 3;

export interface ClassroomChapterPlan {
  enabled: boolean;
  preTest: boolean;
  theory: boolean;
  practice: boolean;
  postTest: boolean;
  miniGame: boolean;
}

export interface ClassroomLearningPlan {
  chapterOrder: ClassroomChapterNumber[];
  chapters: {
    '1': ClassroomChapterPlan;
    '2': ClassroomChapterPlan;
    '3': ClassroomChapterPlan;
  };
}

export interface LearningSessionRecord {
  id: string;
  startedAt: number;
  lastActiveAt: number;
  durationSeconds: number;
}

export interface ClassroomLearningData {
  schemaVersion: number;
  chapters: Record<string, unknown>;
  assessments: Record<string, unknown>;
  practiceScores: Record<string, number | null>;
  lessonWatchTime: Record<string, number | null>;
  activityHistory: ActivityHistory[];
  engagement: {
    totalLearningSeconds: number;
    sessionCount: number;
    lastSessionStartedAt: number | null;
    lastSessionSeconds: number;
    lastActivityAt: number | null;
    sessionHistory: LearningSessionRecord[];
  };
  settings: {
    cameraResolution: string;
    fontSize: string;
  };
}

export interface TeacherAccount {
  uid: string;
  email: string;
  displayName: string;
  status: 'active' | 'deleting' | 'deleted';
  createdAt: number | null;
  updatedAt: number | null;
  deletedAt?: number | null;
}

export type ClassroomStatus = 'active' | 'deleting' | 'deleted';

export interface Classroom {
  code: string;
  teacherUid: string;
  teacherEmail: string;
  teacherDisplayName: string;
  slotId: string;
  name: string;
  color: string;
  status: ClassroomStatus;
  enrollmentOpen: boolean;
  memberCount: number;
  learningPlan: ClassroomLearningPlan;
  createdAt: number | null;
  updatedAt: number | null;
  deletedAt?: number | null;
}

export type ClassroomMembershipStatus = 'active' | 'removed';
export type ClassroomRemovalReason = 'teacher-removed' | 'classroom-deleted' | 'teacher-account-deleted';

export interface ClassroomMembership {
  studentUid: string;
  studentEmail: string;
  classroomCode: string;
  teacherUid: string;
  memberSlotId: string;
  progressContextToken: string;
  displayName: string;
  status: ClassroomMembershipStatus;
  resetRequired: boolean;
  learningData: ClassroomLearningData;
  sessionHistory: LearningSessionRecord[];
  joinedAt: number | null;
  lastSeenAt: number | null;
  updatedAt: number | null;
  removedAt?: number | null;
  removalReason?: ClassroomRemovalReason;
}
