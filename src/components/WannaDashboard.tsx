import { lazy } from 'react';
import { hasVision, predictionPath } from '../lib/study';
import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useRef } from 'react';
import {
  LogOut,
  Sparkles,
  BookOpen,
  Award,
  User,
  Layers,
  CheckCircle,
  HelpCircle,
  Lock,
  X,
  AlertCircle,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  Settings,
  TrendingUp,
  ClipboardList,
  Type,
} from 'lucide-react';
import {
  type ActivityHistory,
  type Classroom,
  type ClassroomChapterNumber,
  type ClassroomMembership,
  type TeacherAccount,
  type UserSession,
} from '../types';
import type { CustomPose } from '../types/customPose';
import { subscribeClassroomCustomPoses } from '../services/customPoseService';
import PreTestQuiz from './PreTestQuiz';
import ProgressChart, { type ChapterProgressSummary } from './ProgressChart';
import WannaLogo from './WannaLogo';
import ThemeBackdrop from './ThemeBackdrop';
import DeveloperDashboard, {
  consumeDeveloperSettingsReturn,
} from './DeveloperDashboard';
import { clearLocalProgress, recordActivity } from '../services/progressService';
import { loadPreTestResult, savePreTestResult } from '../services/assessmentService';
import {
  deleteCurrentAccountAfterReauthentication,
  reauthenticateCurrentUser,
} from '../services/authService';
import { leaveClassroom } from '../services/classroomService';
import {
  type AnswerKey,
  type QuizQuestion,
  CH1_PRE_TEST as CH1_PRE_TEST_ALL,
  CH1_LESSON_QUESTIONS as CH1_LESSON_QUESTIONS_ALL,
  CH1_POST_TEST as CH1_POST_TEST_ALL,
  CH2_PRE_TEST as CH2_PRE_TEST_ALL,
  CH2_LESSON_QUESTIONS as CH2_LESSON_QUESTIONS_ALL,
  CH2_POST_TEST as CH2_POST_TEST_ALL,
} from '../data/chapterQuizzes';
import {
  CH3_PRE_TEST,
  CH3_LESSON_QUESTIONS,
  CH3_POST_TEST,
} from '../data/chapter3Curriculum';
import {
  CHAPTER_1_LESSON_VIDEO_URL,
  CHAPTER_2_LESSON_VIDEO_URL,
  CHAPTER_3_LESSON_VIDEO_URL,
  TEACHER_VIDEO_URL,
} from '../lib/media';
import {
  classroomChapterIsComplete,
  enabledClassroomChapters,
  filterClassroomSteps,
  resolveSequentialClassroomPath,
} from '../utils/classroomLearningPath';

const Step3LessonPractice = lazy(() => import('./Step3LessonPractice'));
const Step6PostTest = lazy(() => import('./Step6PostTest'));
const Chapter3DancePractice = lazy(() => import('./Chapter3DancePractice'));
const Chapter3SequenceMiniGame = lazy(() => import('./Chapter3SequenceMiniGame'));
const Chapter2RhythmMiniGame = lazy(() => import('./Chapter2RhythmMiniGame'));
const MiniGameHub = lazy(() => import('./MiniGameHub'));
const PartyMode = lazy(() => import('./party/PartyMode'));
const CertificateCenter = lazy(() => import('./CertificateCenter'));
const ActivityHistoryModal = lazy(() => import('./ActivityHistoryModal'));
const PreTestReviewModal = lazy(() => import('./PreTestReviewModal'));
const PreTestSummaryModal = lazy(() => import('./PreTestSummaryModal'));
const Step2LessonQuiz = lazy(() => import('./Step2LessonQuiz'));

// The original banks are intact. Photo questions stay out of the public study view.
const textOnly = <T extends { options: { image?: string }[] }>(items: T[]) =>
  items.filter(question => question.options.every(option => !option.image));
const CH1_PRE_TEST = textOnly(CH1_PRE_TEST_ALL);
const CH1_POST_TEST = textOnly(CH1_POST_TEST_ALL);
const CH1_LESSON_QUESTIONS = textOnly(CH1_LESSON_QUESTIONS_ALL);
const CH2_PRE_TEST = textOnly(CH2_PRE_TEST_ALL);
const CH2_POST_TEST = textOnly(CH2_POST_TEST_ALL);
const CH2_LESSON_QUESTIONS = textOnly(CH2_LESSON_QUESTIONS_ALL);

const upjibImg = '/refphoto/upjib.png';
const facejibImg = '/refphoto/facejib.png';
const sidejibImg = '/refphoto/sidejib.png';
const downjibImg = '/refphoto/downjib.png';
const behindjibImg = '/refphoto/behindjib.png';

const upperwongImg = '/refphoto/upperwong.png';
const middlewongImg = '/refphoto/middlewong.png';
const bottomwongImg = '/refphoto/bottomwong.png';

const wannaTeachImg = '/study/emblem.svg';
const wannaDanceImg = '/study/emblem.svg';
const wannaClabImg = '/study/emblem.svg';
const pathStageLockedImg = '/study/lock.svg';
const pathStageLearningImg = '/study/book.svg';
const pathStageCompleteImg = '/study/check.svg';

type Chapter3PracticeKey = '7' | '21' | '49' | 'full';
type FontSizePreference = 'small' | 'normal' | 'large' | 'xlarge';

const FONT_SIZE_OPTIONS: Array<{ value: FontSizePreference; label: string; detail: string }> = [
  { value: 'small', label: 'เล็ก', detail: 'กระชับ' },
  { value: 'normal', label: 'ธรรมดา', detail: 'มาตรฐาน' },
  { value: 'large', label: 'ใหญ่', detail: 'อ่านง่าย' },
  { value: 'xlarge', label: 'ใหญ่พิเศษ', detail: 'ชัดที่สุด' },
];

const DEVELOPER_DISPLAY_STORAGE_PREFIX = 'wanna_developer_display_';
const DEVELOPER_LOGO_TOGGLE_CLICK_COUNT = 10;
const DEVELOPER_LOGO_CLICK_GAP_MS = 1500;
const PATH_STAGE_SPACING = 440;
const PATH_STAGE_Y = [220, 268, 218, 276, 220, 263, 222];

interface Chapter3PracticeStage {
  key: Chapter3PracticeKey;
  title: string;
  description: string;
  durationSeconds?: number;
}

const CHAPTER3_PRACTICE_STAGES: Chapter3PracticeStage[] = [
  { key: '7', title: 'ฝึกรำช่วงที่ 1', description: 'ฝึกท่ารำช่วง 0-7 วินาทีแรก', durationSeconds: 7 },
  { key: '21', title: 'ฝึกรำช่วงที่ 2', description: 'ฝึกต่อเนื่องตั้งแต่ 0-21 วินาที', durationSeconds: 21 },
  { key: '49', title: 'ฝึกรำช่วงที่ 3', description: 'ฝึกต่อเนื่องตั้งแต่ 0-49 วินาที', durationSeconds: 49 },
  { key: 'full', title: 'ฝึกรำช่วงที่ 4', description: 'ฝึกรำต่อเนื่องตั้งแต่ต้นจนจบเพลง' },
];

const scoreToPercent = (score: number, total: number) =>
  total > 0 ? Math.round((score / total) * 100) : 0;



interface WannaDashboardProps {
  session: UserSession;
  developerAccess?: boolean;
  onLogout: () => void;
  classroom?: Classroom | null;
  classroomMembership?: ClassroomMembership | null;
  onLearningContextChanged?: () => void;
  onConvertedToTeacher?: (account: TeacherAccount) => void;
  onDeveloperProgressChanged?: () => void;
}

interface Gesture {
  id: string;
  name: string;
  category: 'ตั้งวง' | 'จีบ' | 'เพลง' | 'ท่าของคุณครู';
  instructions: string[];
  meaning: string;
  image?: string;
  video?: string;
  practiceMode?: 'wong' | 'jib' | 'custom';
  targetPose?: number;
  customPose?: CustomPose;
}

export default function WannaDashboard({
  session,
  developerAccess = false,
  onLogout,
  classroom = null,
  classroomMembership = null,
  onDeveloperProgressChanged = () => {},
}: WannaDashboardProps) {
  const userEmail = session.email ?? '';
  const developerAccount = developerAccess;
  const developerDisplayStorageKey = `${DEVELOPER_DISPLAY_STORAGE_PREFIX}${userEmail.trim().toLowerCase()}`;
  const [developerDisplayVisible, setDeveloperDisplayVisible] = useState(() => {
    if (!developerAccount) return false;
    try {
      return localStorage.getItem(developerDisplayStorageKey) !== 'hidden';
    } catch {
      return true;
    }
  });
  const developerLogoSequenceRef = useRef({ count: 0, lastClickedAt: 0 });
  const pathScrollRef = useRef<HTMLDivElement | null>(null);
  const pathScrollAnimationRef = useRef<number | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'progress' | 'gestures' | 'minigames' | 'settings'>(() => (
    developerAccount && consumeDeveloperSettingsReturn(userEmail) ? 'settings' : 'overview'
  ));
  const [isDeleteAccountOpen, setIsDeleteAccountOpen] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const [cameraResolution, setCameraResolution] = useState(() => {
    try {
      return localStorage.getItem('wanna_camera_resolution') === '480p' ? '480p' : '720p';
    } catch {
      return '720p';
    }
  });
  const [activeUnit, setActiveUnit] = useState<1 | 2 | 3>(1);
  const [selectedGesture, setSelectedGesture] = useState<number>(0);
  const [glossaryAction, setGlossaryAction] = useState<{ gesture: Gesture; mode: 'practice' | 'test' } | null>(null);
  const [isGlossaryDanceOpen, setIsGlossaryDanceOpen] = useState(false);
  const [glossaryRhythmLevel, setGlossaryRhythmLevel] = useState<0 | 1 | 2 | null>(null);
  const [isGlossarySequenceOpen, setIsGlossarySequenceOpen] = useState(false);
  const [isPartyModeOpen, setIsPartyModeOpen] = useState(false);

  // Chapter 1 States
  const [ch1PreTestScore, setCh1PreTestScore] = useState<number | null>(() => {
    return loadPreTestResult(1, userEmail).score;
  });
  const [fontSize, setFontSize] = useState<FontSizePreference>(() => {
    try {
      const saved = localStorage.getItem('wanna_font_size');
      return saved === 'small' || saved === 'large' || saved === 'xlarge' ? saved : 'normal';
    } catch {
      return 'normal';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.wannaFontSize = fontSize;
    try { localStorage.setItem('wanna_font_size', fontSize); } catch {}
  }, [fontSize]);

  const handleDeveloperLogoClick = () => {
    if (!developerAccount) return;

    const now = Date.now();
    const sequence = developerLogoSequenceRef.current;
    sequence.count = now - sequence.lastClickedAt <= DEVELOPER_LOGO_CLICK_GAP_MS
      ? sequence.count + 1
      : 1;
    sequence.lastClickedAt = now;

    if (sequence.count < DEVELOPER_LOGO_TOGGLE_CLICK_COUNT) return;

    sequence.count = 0;
    sequence.lastClickedAt = 0;
    setDeveloperDisplayVisible((isVisible) => {
      const nextVisible = !isVisible;
      try {
        localStorage.setItem(developerDisplayStorageKey, nextVisible ? 'visible' : 'hidden');
      } catch {}
      return nextVisible;
    });
  };

  const [preTestSummaryModal, setPreTestSummaryModal] = useState<{
    isOpen: boolean;
    chapterNumber: 1 | 2 | 3;
    questions: QuizQuestion[];
    answers: Record<number, AnswerKey>;
    score: number;
    maxScore: number;
    wasSkipped?: boolean;
  } | null>(null);

  const [ch1UserAnswers, setCh1UserAnswers] = useState<Record<number, AnswerKey> | null>(() => {
    return loadPreTestResult(1, userEmail).answers;
  });
  const [ch1PreTestMaxScore, setCh1PreTestMaxScore] = useState(() =>
    loadPreTestResult(1, userEmail).maxScore ?? CH1_PRE_TEST.length
  );
  const [isCh1PreTestSkipped, setIsCh1PreTestSkipped] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch1_pretest_skipped_${session.email}`) === 'true';
    } catch { return false; }
  });
  const [isCh2PreTestSkipped, setIsCh2PreTestSkipped] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch2_pretest_skipped_${session.email}`) === 'true';
    } catch { return false; }
  });
  const [isCh3PreTestSkipped, setIsCh3PreTestSkipped] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch3_pretest_skipped_${session.email}`) === 'true';
    } catch { return false; }
  });
  const [isCh1QuizOpen, setIsCh1QuizOpen] = useState(false);
  const [showCh1ReviewModal, setShowCh1ReviewModal] = useState(false);
  const [isCh1Step2Open, setIsCh1Step2Open] = useState(false);
  const [isCh1Step2Completed, setIsCh1Step2Completed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch1_step_2_completed_${session.email}`) === 'true';
    } catch { return false; }
  });
  const [isCh1Step3Open, setIsCh1Step3Open] = useState(false);
  const [isCh1Step3Completed, setIsCh1Step3Completed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch1_step_3_completed_${session.email}`) === 'true';
    } catch { return false; }
  });
  const [isCh1Step4Open, setIsCh1Step4Open] = useState(false);
  const [isCh1Step4Completed, setIsCh1Step4Completed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch1_step_4_completed_${session.email}`) === 'true';
    } catch { return false; }
  });
  const [isCh1Step5Open, setIsCh1Step5Open] = useState(false);
  const [isCh1Step5Completed, setIsCh1Step5Completed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch1_step_5_completed_${session.email}`) === 'true';
    } catch { return false; }
  });
  const [isCh1PostTestOpen, setIsCh1PostTestOpen] = useState(false);
  const [isCh1PostTestCompleted, setIsCh1PostTestCompleted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch1_posttest_completed_${session.email}`) === 'true';
    } catch { return false; }
  });

  // Chapter 2 Pre-test States
  const [preTestScore, setPreTestScore] = useState<number | null>(() => {
    return loadPreTestResult(2, userEmail).score;
  });
  const [userAnswers, setUserAnswers] = useState<Record<number, AnswerKey> | null>(() => {
    return loadPreTestResult(2, userEmail).answers;
  });
  const [preTestMaxScore, setPreTestMaxScore] = useState(() =>
    loadPreTestResult(2, userEmail).maxScore ?? CH2_PRE_TEST.length
  );
  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [lockedNodeMessage, setLockedNodeMessage] = useState<string | null>(null);

  // Step 2 (Lesson & Quiz) States
  const [isStep2Open, setIsStep2Open] = useState(false);
  const [isStep2Completed, setIsStep2Completed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_2_completed_${session.email}`);
      return saved === 'true';
    } catch {
      return false;
    }
  });
  const [step2HighScore, setStep2HighScore] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_2_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch {
      return null;
    }
  });

  // Chapter 2 rhythm mini-game (between theory and the first practical stage)
  const [activeCh2RhythmLevel, setActiveCh2RhythmLevel] = useState<0 | 1 | 2 | null>(null);
  const [isCh2RhythmGameCompleted, setIsCh2RhythmGameCompleted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch2_rhythm_minigame_completed_${session.email}`) === 'true'
        || localStorage.getItem(`wanna_step_3_completed_${session.email}`) === 'true'
        || Number(localStorage.getItem(`wanna_ch2_rhythm_minigame_progress_${session.email}`)) >= 3;
    } catch {
      return false;
    }
  });
  const [ch2RhythmGameProgress, setCh2RhythmGameProgress] = useState<number>(() => {
    try {
      const legacyPracticeCompleted = localStorage.getItem(`wanna_step_3_completed_${session.email}`) === 'true';
      const gameCompleted = localStorage.getItem(`wanna_ch2_rhythm_minigame_completed_${session.email}`) === 'true';
      if (legacyPracticeCompleted || gameCompleted) return 3;
      const saved = Number(localStorage.getItem(`wanna_ch2_rhythm_minigame_progress_${session.email}`));
      return Number.isFinite(saved) ? Math.max(0, Math.min(3, Math.floor(saved))) : 0;
    } catch {
      return 0;
    }
  });

  // Step 3 (AI Practice) States
  const [isStep3Open, setIsStep3Open] = useState(false);
  const [isStep3Completed, setIsStep3Completed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_3_completed_${session.email}`);
      return saved === 'true';
    } catch {
      return false;
    }
  });
  const [step3Score, setStep3Score] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_3_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch {
      return null;
    }
  });

  // Existing learners who already reached practice keep their unlocked path.
  useEffect(() => {
    if (!isStep3Completed) return;
    setIsCh2RhythmGameCompleted(true);
    setCh2RhythmGameProgress(3);
    try {
      localStorage.setItem(`wanna_ch2_rhythm_minigame_completed_${session.email}`, 'true');
      localStorage.setItem(`wanna_ch2_rhythm_minigame_progress_${session.email}`, '3');
    } catch {}
  }, [isStep3Completed, session.email]);

  // Step 4 States
  const [isStep4Open, setIsStep4Open] = useState(false);
  const [isStep4Completed, setIsStep4Completed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_4_completed_${session.email}`);
      return saved === 'true';
    } catch { return false; }
  });
  const [step4Score, setStep4Score] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_4_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch { return null; }
  });

  // Step 5 States
  const [isStep5Open, setIsStep5Open] = useState(false);
  const [isStep5Completed, setIsStep5Completed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_5_completed_${session.email}`);
      return saved === 'true';
    } catch { return false; }
  });
  const [step5Score, setStep5Score] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_5_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch { return null; }
  });

  // Step 6 Practice States
  const [isStep6PracticeOpen, setIsStep6PracticeOpen] = useState(false);
  const [isStep6PracticeCompleted, setIsStep6PracticeCompleted] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_6_practice_completed_${session.email}`);
      return saved === 'true';
    } catch { return false; }
  });
  const [step6PracticeScore, setStep6PracticeScore] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_6_practice_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch { return null; }
  });

  // Step 7 Practice States
  const [isStep7PracticeOpen, setIsStep7PracticeOpen] = useState(false);
  const [isStep7PracticeCompleted, setIsStep7PracticeCompleted] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_7_practice_completed_${session.email}`);
      return saved === 'true';
    } catch { return false; }
  });
  const [step7PracticeScore, setStep7PracticeScore] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_7_practice_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch { return null; }
  });

  // Step 6 (Post-test) States
  const [isStep6Open, setIsStep6Open] = useState(false);
  const [isStep6Completed, setIsStep6Completed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_6_completed_${session.email}`);
      return saved === 'true';
    } catch { return false; }
  });
  const [step6Score, setStep6Score] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_step_6_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch { return null; }
  });

  // Chapter 3 curriculum states
  const [isCh3PreTestOpen, setIsCh3PreTestOpen] = useState(false);
  const [showCh3ReviewModal, setShowCh3ReviewModal] = useState(false);
  const [ch3PreTestScore, setCh3PreTestScore] = useState<number | null>(() => {
    return loadPreTestResult(3, userEmail).score;
  });
  const [ch3UserAnswers, setCh3UserAnswers] = useState<Record<number, AnswerKey> | null>(() => {
    return loadPreTestResult(3, userEmail).answers;
  });
  const [ch3PreTestMaxScore, setCh3PreTestMaxScore] = useState(() =>
    loadPreTestResult(3, userEmail).maxScore ?? CH3_PRE_TEST.length
  );
  const [isCh3LessonOpen, setIsCh3LessonOpen] = useState(false);
  const [isCh3LessonCompleted, setIsCh3LessonCompleted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch3_step_2_completed_${session.email}`) === 'true';
    } catch { return false; }
  });
  const [isCh3MinigameOpen, setIsCh3MinigameOpen] = useState(false);
  const [isCh3MinigameCompleted, setIsCh3MinigameCompleted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`wanna_ch3_minigame_completed_${session.email}`) === 'true';
    } catch { return false; }
  });
  const [ch3LessonScore, setCh3LessonScore] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_ch3_step_2_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch { return null; }
  });
  const [ch3PracticeScores, setCh3PracticeScores] = useState<Record<Chapter3PracticeKey, number | null>>(() => {
    const readScore = (key: Chapter3PracticeKey) => {
      try {
        const saved = localStorage.getItem(`wanna_ch3_practice_${key}_score_${session.email}`);
        return saved ? parseInt(saved, 10) : null;
      } catch { return null; }
    };
    return { '7': readScore('7'), '21': readScore('21'), '49': readScore('49'), full: readScore('full') };
  });
  const [activeCh3Practice, setActiveCh3Practice] = useState<Chapter3PracticeStage | null>(null);
  const [isCh3PostTestOpen, setIsCh3PostTestOpen] = useState(false);
  const [ch3PostTestTheoryScore, setCh3PostTestTheoryScore] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_ch3_posttest_theory_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch { return null; }
  });
  const [pendingCh3Theory, setPendingCh3Theory] = useState<{
    score: number;
    answers: Record<number, 'ก' | 'ข' | 'ค' | 'ง'>;
  } | null>(null);
  const [isChapter3Open, setIsChapter3Open] = useState(false);
  const [isChapter3Completed, setIsChapter3Completed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`wanna_ch3_completed_${session.email}`);
      return saved === 'true';
    } catch { return false; }
  });
  const [ch1PostTestScore, setCh1PostTestScore] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_ch1_posttest_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch { return null; }
  });
  const [chapter3Score, setChapter3Score] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(`wanna_ch3_posttest_score_${session.email}`)
        ?? localStorage.getItem(`wanna_ch3_score_${session.email}`);
      return saved ? parseInt(saved, 10) : null;
    } catch { return null; }
  });

  // History State
  const [learningHistory, setLearningHistory] = useState<ActivityHistory[]>(() => {
    try {
      const saved = localStorage.getItem(`wanna_history_${session.email}`);
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [selectedHistoryActivity, setSelectedHistoryActivity] = useState<ActivityHistory | null>(null);

  const logHistory = (title: string, type: 'theory' | 'practice' | 'quiz' | 'test', score?: number, maxScore?: number) => {
    const newEntry: ActivityHistory = {
      id: Math.random().toString(36).substr(2, 9),
      title, type, score, maxScore,
      timestamp: Date.now(),
      chapter: title.includes('บทที่ 1') ? 1 : title.includes('บทที่ 2') ? 2 : title.includes('บทที่ 3') ? 3 : undefined,
    };
    void recordActivity(session.uid, session.email, newEntry).catch(() => {});
    setLearningHistory(prev => {
      const updated = [newEntry, ...prev].slice(0, 50);
      try { localStorage.setItem(`wanna_history_${session.email}`, JSON.stringify(updated)); } catch {}
      return updated;
    });
  };

  const handleDeleteAccount = async () => {
    if (isDeletingAccount) return;
    setDeleteAccountError(null);
    setIsDeletingAccount(true);
    try {
      await reauthenticateCurrentUser(deletePassword);
      if (classroomMembership?.status === 'active') {
        await leaveClassroom(classroomMembership.studentUid);
      }
      await deleteCurrentAccountAfterReauthentication();
      clearLocalProgress(userEmail);
      setIsCh1PreTestSkipped(false);
      setIsCh2PreTestSkipped(false);
      setIsCh3PreTestSkipped(false);
      setIsDeleteAccountOpen(false);
    } catch (error) {
      setDeleteAccountError(error instanceof Error ? error.message : 'ไม่สามารถลบบัญชีได้ กรุณาลองใหม่');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  // ── Dynamic Wanna Message ─────────────────────────────────────────────────

  const [wannaMsgIdx, setWannaMsgIdx] = useState(0);

  // Compute progress-based message list
  type WannaState = { img: string; alt: string; messages: string[] };

  const hasPassedCh3Practice = (key: Chapter3PracticeKey) => (ch3PracticeScores[key] ?? 0) >= 50;
  const hasCompletedRhythm3Chan = isCh2RhythmGameCompleted || ch2RhythmGameProgress >= 1;
  const hasCompletedRhythm2Chan = isCh2RhythmGameCompleted || ch2RhythmGameProgress >= 2;
  const hasCompletedRhythm1Chan = isCh2RhythmGameCompleted || ch2RhythmGameProgress >= 3;
  const classroomLearningPlanActive = Boolean(
    classroom
    && classroomMembership?.status === 'active'
    && classroom.status === 'active',
  );

  const completedSteps = activeUnit === 1
    ? [ch1PreTestScore !== null, isCh1Step2Completed, isCh1Step3Completed, isCh1Step4Completed, isCh1Step5Completed, isCh1PostTestCompleted].filter(Boolean).length
    : activeUnit === 2
    ? [preTestScore !== null, isStep2Completed, hasCompletedRhythm3Chan, hasCompletedRhythm2Chan, hasCompletedRhythm1Chan, isStep3Completed, isStep4Completed, isStep5Completed, isStep6PracticeCompleted, isStep7PracticeCompleted, isStep6Completed].filter(Boolean).length
    : [
        ch3PreTestScore !== null,
        isCh3LessonCompleted,
        isCh3MinigameCompleted,
        hasPassedCh3Practice('7'),
        hasPassedCh3Practice('21'),
        hasPassedCh3Practice('49'),
        hasPassedCh3Practice('full'),
        isChapter3Completed,
      ].filter(Boolean).length;

  function getWannaState(): WannaState {
    if (classroomLearningPlanActive && classroom) {
      const chapterPlan = classroom.learningPlan.chapters[String(activeUnit) as '1' | '2' | '3'];
      const groupCompletion = activeUnit === 1
        ? {
            preTest: ch1PreTestScore !== null,
            theory: isCh1Step2Completed,
            practice: isCh1Step3Completed && isCh1Step4Completed && isCh1Step5Completed,
            postTest: isCh1PostTestCompleted,
            miniGame: true,
          }
        : activeUnit === 2
          ? {
              preTest: preTestScore !== null,
              theory: isStep2Completed,
              practice: isStep3Completed && isStep4Completed && isStep5Completed && isStep6PracticeCompleted && isStep7PracticeCompleted,
              postTest: isStep6Completed,
              miniGame: hasCompletedRhythm3Chan && hasCompletedRhythm2Chan && hasCompletedRhythm1Chan,
            }
          : {
              preTest: ch3PreTestScore !== null,
              theory: isCh3LessonCompleted,
              practice: hasPassedCh3Practice('7') && hasPassedCh3Practice('21') && hasPassedCh3Practice('49') && hasPassedCh3Practice('full'),
              postTest: isChapter3Completed,
              miniGame: isCh3MinigameCompleted,
            };
      const configuredGroups = (['preTest', 'theory', 'practice', 'postTest', 'miniGame'] as const)
        .filter(group => chapterPlan[group]);
      const configuredChapterComplete = configuredGroups.length > 0
        && configuredGroups.every(group => groupCompletion[group]);
      return configuredChapterComplete
        ? {
            img: wannaClabImg,
            alt: 'น้องวันนาปรบมือ',
            messages: [`ผ่านกิจกรรมบทที่ ${activeUnit} ตามเส้นทางของห้องเรียนครบแล้วค่ะ เลือกบทถัดไปที่ปลดล็อกเพื่อเรียนต่อได้เลย`],
          }
        : {
            img: chapterPlan.practice || chapterPlan.miniGame ? wannaDanceImg : wannaTeachImg,
            alt: 'น้องวันนาแนะนำเส้นทางชั้นเรียน',
            messages: [`คุณครูกำหนดเส้นทางบทที่ ${activeUnit} ไว้แล้วค่ะ กดด่านแรกที่ยังไม่ผ่านและเรียนตามลำดับได้เลย`],
          };
    }

    if (activeUnit === 1) {
      if (ch1PreTestScore === null) return {
        img: wannaTeachImg, alt: 'น้องวันนาสอน',
        messages: [
'ยินดีต้อนรับสู่บทที่ 1 ค่ะ! กดด่านแรกเพื่อทำแบบทดสอบก่อนเรียนเรื่องตั้งวงเลยนะคะ ',
'สวัสดีค่ะ! มาเริ่มเรียนรู้ท่าตั้งวงพื้นฐานกันก่อนนะคะ กดปุ่มสีทองด่านที่ 1 ได้เลยค่ะ!',
        ]
      };
      if (!isCh1Step2Completed) return {
        img: wannaTeachImg, alt: 'น้องวันนาสอน',
        messages: [`ได้ ${ch1PreTestScore}/${ch1PreTestMaxScore} คะแนนแล้วค่ะ! ไปเรียนบทเรียนและแบบทดสอบด่านที่ 2 ต่อได้เลยนะคะ `]
      };
      if (!isCh1Step3Completed) return {
        img: wannaDanceImg, alt: 'น้องวันนารำ',
        messages: ['เรียนจบด่านความรู้แล้วค่ะ ตอนนี้มาฝึกท่าตั้งวงบนกับ AI กันเลยนะคะ! ']
      };
      if (!isCh1Step4Completed) return {
        img: wannaClabImg, alt: 'น้องวันนาปรบมือ',
        messages: ['ผ่านตั้งวงบนแล้วค่ะ! มาฝึกตั้งวงกลางต่อในด่านถัดไปกันเลยนะคะ ']
      };
      if (!isCh1Step5Completed) return {
        img: wannaClabImg, alt: 'น้องวันนาปรบมือ',
        messages: ['เก่งมากค่ะ! เหลือตั้งวงล่างอีกด่านเดียวก่อนสอบหลังเรียนบทที่ 1 ค่ะ ']
      };
      if (!isCh1PostTestCompleted) return {
        img: wannaDanceImg, alt: 'น้องวันนารำ',
        messages: ['ฝึกครบทุกท่าแล้วค่ะ! ไปทำแบบทดสอบหลังเรียนบทที่ 1 เพื่อปลดล็อกบทที่ 2 กันเลยนะคะ ']
      };
      return {
        img: wannaDanceImg, alt: 'น้องวันนารำ',
        messages: ['ยอดเยี่ยมมากค่ะ! ผ่านบทที่ 1 แล้ว กดปุ่ม "บทที่ 2 • ดนตรีและจีบ" เพื่อเรียนต่อได้เลยค่ะ! ']
      };
    }

    if (activeUnit === 3) {
      if (!isStep6Completed) return {
        img: wannaTeachImg, alt: 'น้องวันนาสอน',
        messages: ['บทที่ 3 จะปลดล็อกเมื่อคุณผ่านบทที่ 2 ครบทุกด่านก่อนนะคะ ']
      };
      if (ch3PreTestScore === null) return {
        img: wannaTeachImg, alt: 'น้องวันนาสอน',
        messages: ['เริ่มบทที่ 3 ด้วยแบบทดสอบก่อนเรียน เพื่อสำรวจความรู้เรื่องเพลงและท่ารำกันก่อนนะคะ']
      };
      if (!isCh3LessonCompleted) return {
        img: wannaTeachImg, alt: 'น้องวันนาสอน',
        messages: [`ทำแบบทดสอบก่อนเรียนได้ ${ch3PreTestScore}/${ch3PreTestMaxScore} คะแนนแล้วค่ะ ไปชมคลิปและทำกิจกรรมระหว่างเรียนต่อได้เลย`]
      };
      if (!isCh3MinigameCompleted) return {
        img: wannaDanceImg, alt: 'น้องวันนารำ',
        messages: ['เรียนรู้ครบแล้วค่ะ มาทบทวนลำดับท่ารำด้วยมินิเกมก่อนเริ่มฝึกรำช่วงแรกกันนะคะ']
      };
      if (!hasPassedCh3Practice('7')) return {
        img: wannaDanceImg, alt: 'น้องวันนารำ',
        messages: ['มาลองสังเกตครู ทดลองรำหน้ากล้อง แล้วฝึกช่วง 7 วินาทีแรกให้ได้อย่างน้อย 50 คะแนนกันค่ะ']
      };
      if (!hasPassedCh3Practice('21')) return {
        img: wannaDanceImg, alt: 'น้องวันนารำ',
        messages: ['ผ่านช่วงแรกแล้วค่ะ ด่านถัดไปจะฝึกรำต่อเนื่องตั้งแต่ต้นจนถึงวินาทีที่ 21']
      };
      if (!hasPassedCh3Practice('49')) return {
        img: wannaDanceImg, alt: 'น้องวันนารำ',
        messages: ['จังหวะเริ่มต่อเนื่องดีแล้วค่ะ ต่อไปฝึกรำตั้งแต่ต้นจนถึงวินาทีที่ 49 กันนะคะ']
      };
      if (!hasPassedCh3Practice('full')) return {
        img: wannaDanceImg, alt: 'น้องวันนารำ',
        messages: ['ใกล้ถึงด่านสอบแล้วค่ะ ฝึกรำเต็มเพลงอีกหนึ่งครั้งให้ผ่าน 50 คะแนนก่อนนะคะ']
      };
      if (!isChapter3Completed) return {
        img: wannaTeachImg, alt: 'น้องวันนาสอน',
        messages: ['ฝึกครบทุกช่วงแล้วค่ะ พร้อมทำแบบทดสอบท้ายบทและสอบรำเต็มเพลงได้เลย']
      };
      return {
        img: wannaClabImg, alt: 'น้องวันนาปรบมือ',
        messages: [`เยี่ยมมากค่ะ! คุณผ่านบทที่ 3 แล้ว คะแนนล่าสุดคือ ${chapter3Score ?? 0}/100 คะแนน`]
      };
    }

    if (!isCh1PostTestCompleted) return {
      img: wannaTeachImg, alt: 'น้องวันนาสอน',
      messages: ['บทที่ 2 จะปลดล็อกเมื่อคุณผ่านแบบทดสอบหลังเรียนของบทที่ 1 ก่อนนะคะ ']
    };

    // Chapter 2 messages
    if (preTestScore === null) return {
      img: wannaTeachImg, alt: 'น้องวันนาสอน',
      messages: [
'ยินดีต้อนรับสู่บทที่ 2 ค่ะ! กดด่านแรกเพื่อทำแบบทดสอบก่อนเรียนเรื่องดนตรีและจังหวะเลยนะคะ ',
'สวัสดีค่ะ! มาเรียนรู้ดนตรี จังหวะ และท่าจีบกันนะคะ เริ่มจากแบบทดสอบก่อนเรียนได้เลยค่ะ!',
      ]
    };
    if (!isStep2Completed) {
      const score = preTestScore ?? 0;
      const scoreRatio = preTestMaxScore > 0 ? score / preTestMaxScore : 0;
      if (scoreRatio >= 0.8) return {
        img: wannaDanceImg, alt: 'น้องวันนารำ',
        messages: [
          `เยี่ยมมากเลยค่ะ! ได้ ${score}/${preTestMaxScore} คะแนน แสดงว่ามีพื้นฐานดีมากเลย ไปต่อด่านที่ 2 ได้เลยค่ะ! `,
          `โอ้โห ${score} คะแนน! เก่งมากเลยนะคะ น้องวันนาประทับใจมากเลยค่ะ ไปเรียนด่านที่ 2 ต่อกันเลยค่ะ `,
          `คะแนน ${score}/${preTestMaxScore} สูงมากเลยค่ะ! คุณมีความรู้พื้นฐานนาฏศิลป์ไทยที่ดีมาก ไปต่อได้เลยนะคะ `,
        ]
      };
      if (scoreRatio >= 0.5) return {
        img: wannaTeachImg, alt: 'น้องวันนาสอน',
        messages: [
          `ได้ ${score}/${preTestMaxScore} คะแนน ดีนะคะ! ไปเรียนรู้เพิ่มเติมในด่านที่ 2 กันต่อเลยค่ะ สู้ๆ นะคะ `,
          `${score} คะแนนถือว่าผ่านฉลุยค่ะ! ลุยด่านที่ 2 เรื่องดนตรีและจังหวะต่อไปเลยนะคะ `,
          `ยินดีด้วยค่ะ! ${score}/${preTestMaxScore} คะแนน พร้อมก้าวต่อไปสู่บทเรียนถัดไปแล้วค่ะ! กดด่านที่ 2 ได้เลยค่ะ`,
        ]
      };
      return {
        img: wannaTeachImg, alt: 'น้องวันนาสอน',
        messages: [
          `${score}/${preTestMaxScore} คะแนน ไม่เป็นไรนะคะ ลองเรียนรู้ในด่านที่ 2 เพื่อเพิ่มพูนความรู้ได้เลยค่ะ `,
          `แม้จะได้ ${score} คะแนน แต่ก็ยังดีนะคะ! ไปเรียนด่านที่ 2 เพิ่มเติมก่อนเลยค่ะ น้องวันนาเชื่อใจค่ะ `,
          `สู้ต่อไปนะคะ! ${score}/${preTestMaxScore} นะคะ ยังไปต่อได้ค่ะ ด่านที่ 2 จะช่วยเสริมความรู้ให้มากขึ้นค่ะ `,
        ]
      };
    }
    // ผ่านด่านทฤษฎีแล้ว
    if (!hasCompletedRhythm3Chan) return {
      img: wannaDanceImg, alt: 'น้องวันนารำตามจังหวะ',
      messages: [
        'เรียนภาคทฤษฎีจบแล้วค่ะ! เริ่มมินิเกม "1 2 ฉิ่ง!" ด่าน 3 ชั้น โดยตบมือหรือกดให้ตรงคำว่า ฉิ่ง และ ฉับ กันนะคะ',
      ]
    };
    if (!hasCompletedRhythm2Chan) return {
      img: wannaClabImg, alt: 'น้องวันนาปรบมือ',
      messages: ['ผ่านมินิเกม "1 2 ฉิ่ง!" ด่าน 3 ชั้นแล้วค่ะ ต่อไปลองด่าน 2 ชั้นที่เร็วขึ้นอีกนิดกันนะคะ']
    };
    if (!hasCompletedRhythm1Chan) return {
      img: wannaClabImg, alt: 'น้องวันนาปรบมือ',
      messages: ['ผ่านสองด่านแล้วค่ะ เหลือมินิเกม "1 2 ฉิ่ง!" ด่านชั้นเดียวอีกด่านเดียวก่อนเริ่มฝึกท่าจีบค่ะ']
    };
    // ผ่านมินิเกม "1 2 ฉิ่ง!" ครบทั้งสามด่านแล้ว
    if (!isStep3Completed) return {
      img: wannaDanceImg, alt: 'น้องวันนารำ',
      messages: [
'ผ่านมินิเกม "1 2 ฉิ่ง!" ครบทั้ง 3 ระดับแล้วค่ะ ตอนนี้มาฝึกจีบหงายกับ AI กันเลยนะคะ! กล้องพร้อมไหมคะ? ',
'น้องวันนารอคุณฝึกท่ารำอยู่นะคะ! ด่านที่ 3 เราใช้ AI ช่วยตรวจท่าให้เลยค่ะ ลองได้เลย! ',
'เยี่ยมมากค่ะที่ผ่านด่านความรู้! ตอนนี้ถึงเวลาฝึกท่าจริงๆ กับ AI ในด่านที่ 3 แล้วค่ะ ',
'สนุกไหมคะ? ถึงเวลาฝึกกล้ามเนื้อและท่าทางจริงๆ แล้วค่ะ! ด่านที่ 3 รอคุณอยู่นะคะ ',
      ]
    };
    if (!isStep4Completed) return {
      img: wannaClabImg, alt: 'น้องวันนาปรบมือ',
      messages: [
        'ผ่านจีบหงายแล้วค่ะ! ตอนนี้มาฝึกจีบปรกหน้ากันต่อเลยนะคะ มือต้องอยู่ระดับเดียวกับหน้า และยืนหันข้างให้กล้องเห็นครึ่งตัวด้วยนะคะ',
        'เก่งมากเลยนะคะ! จีบหงายผ่านแล้ว ไปท้าทายจีบปรกหน้าในด่านถัดไปกันค่ะ',
'น้องวันนาดีใจมากเลยค่ะที่คุณผ่านด่าน 3 ได้! มาฝึกตั้งวงกลางต่อกันเลยนะคะ ',
'คุณทำได้ดีมากค่ะ! ตั้งวงบนสวยงามมาก ตอนนี้มาฝึกวงกลางระดับอกกันด่านที่ 4 ได้เลยค่ะ',
      ]
    };
    if (!isStep5Completed) return {
      img: wannaClabImg, alt: 'น้องวันนาปรบมือ',
      messages: [
'เก่งมากค่ะ! จีบปรกหน้าผ่านแล้ว ใกล้ถึงเส้นชัยแล้วค่ะ! มาฝึกจีบข้างต่อกันเลย! ',
'ยอดเยี่ยมมากค่ะ! คุณเหลือแค่ด่านวงล่างอีกด่านเดียวแล้วค่ะ สู้ๆ! น้องวันนาเชียร์อยู่นะคะ ',
'สองด่านผ่านแล้วค่ะ เหลือวงล่างด่านเดียว! มาทำให้ครบทั้ง 3 วงกันนะคะ ',
'ก้าวเดินต่อไปเลยค่ะ! ด่านวงล่างรอคุณอยู่ ฝึกให้ครบแล้วคุณจะรำท่าพื้นฐานได้ครบสมบูรณ์ค่ะ ⭐',
      ]
    };
    // ผ่านทุกด่านปฏิบัติแล้ว
    return {
      img: wannaDanceImg, alt: 'น้องวันนารำ',
      messages: [
'ยอดเยี่ยมมากค่ะ! คุณผ่านการฝึกท่าจีบครบทุกด่านแล้ว! ไปทำแบบทดสอบหลังเรียนบทที่ 2 กันเลยนะคะ ',
'เก่งมากเลยค่ะ! ผ่านครบทุกท่าแล้ว ตอนนี้รอสอบหลังเรียนในด่านสุดท้ายได้เลยนะคะ ',
'น้องวันนาขอแสดงความยินดีด้วยค่ะ! ฝึกท่ารำครบทุกด่านแล้ว มาพิสูจน์ตัวเองในด่านสุดท้ายกันเลย! ',
'วิเศษมากเลยค่ะ! คุณเป็นสาวกนาฏศิลป์ไทยตัวน้อยแล้วค่ะ อย่าลืมฝึกซ้ำบ่อยๆ นะคะ ',
'ทุกท่าสำเร็จแล้วค่ะ! น้องวันนาดีใจมากๆ เลย คุณเรียนรู้ได้เร็วและตั้งใจมากนะคะ ',
      ]
    };
  }

  const wannaState = classroomLearningPlanActive ? getWannaState() : {
    img: wannaTeachImg,
    alt: '',
    messages: [
      'เลือกทำแบบทดสอบและแบบฝึกหัดของบทใดก็ได้ คะแนนทบทวนท้ายบทครอบคลุมเฉพาะทฤษฎี',
      hasVision ? 'การประเมินท่ารำอาจคลาดเคลื่อน ลองตรวจท่าพร้อมครูอีกครั้ง' : 'ความคืบหน้านับเฉพาะกิจกรรมข้อความเมื่อยังไม่ได้ติดตั้งโมเดลกล้อง',
      'ดูวิธีจัดท่าในคลังคำศัพท์ แล้วสังเกตตำแหน่งมือ ข้อมือ และข้อศอกทีละส่วน',
    ],
  };

  useEffect(() => {
    if (wannaState.messages.length <= 1) return;
    const timer = setInterval(() => {
      setWannaMsgIdx(i => (i + 1) % wannaState.messages.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [completedSteps, wannaState.messages.length]);

  const currentMsg = wannaState.messages[wannaMsgIdx % wannaState.messages.length];
  const activePreTestScore = activeUnit === 1
    ? ch1PreTestScore
    : activeUnit === 2
      ? preTestScore
      : ch3PreTestScore;
  const activePreTestMaxScore = activeUnit === 1
    ? ch1PreTestMaxScore
    : activeUnit === 2
      ? preTestMaxScore
      : ch3PreTestMaxScore;

  const activeClassroomCode = classroomMembership?.status === 'active' ? classroomMembership.classroomCode : null;
  const [classroomCustomPoses, setClassroomCustomPoses] = useState<CustomPose[]>([]);

  useEffect(() => {
    if (!activeClassroomCode) {
      setClassroomCustomPoses([]);
      return;
    }
    const unsubscribe = subscribeClassroomCustomPoses(activeClassroomCode, (poses) => {
      setClassroomCustomPoses(poses);
    });
    return () => unsubscribe();
  }, [activeClassroomCode]);

  const baseGestures: Gesture[] = [
    {
      id: 'upper-wong',
      name: 'ตั้งวงบน',
      category: 'ตั้งวง',
      instructions: ['ยกแขนขึ้นด้านข้างลำตัว', 'งอศอกให้แขนโค้ง ไม่เหยียดตรง', 'แบฝ่ามือและตั้งปลายนิ้วขึ้น', 'นิ้วทั้งสี่เรียงชิด หลบนิ้วหัวแม่มือ', 'หักข้อมือเข้าหาท้องแขน', 'ปลายนิ้วอยู่เหนือศีรษะหรือระดับแง่ศีรษะ', 'เปิดศอกและกดไหล่ลง'],
      meaning: 'เป็นพื้นฐานของการใช้แขน ช่วยสร้างเส้นโค้งที่สูง สง่า และอ่อนช้อย ใช้สื่อถึงความสูงส่ง ท้องฟ้า หรือดวงจันทร์',
      image: upperwongImg,
      practiceMode: 'wong',
      targetPose: 0,
    },
    {
      id: 'middle-wong',
      name: 'ตั้งวงกลาง',
      category: 'ตั้งวง',
      instructions: ['ยกแขนออกด้านข้างและงอศอกเป็นเส้นโค้ง', 'ตั้งฝ่ามือและเรียงนิ้วทั้งสี่ให้ชิด', 'หลบนิ้วหัวแม่มือและหักข้อมือเข้าหาท้องแขน', 'ปลายนิ้วอยู่ระดับไหล่หรืออกส่วนบน', 'ให้ศอกต่ำกว่าข้อมือเล็กน้อย', 'กดไหล่ เปิดอก และไม่กางแขนจนตึง'],
      meaning: 'เป็นระดับวงที่ใช้บ่อยในการเชื่อมท่ารำ ช่วยให้แขนดูกลมกลืน สมดุล และเหมาะกับการสื่อความหมายทั่วไป',
      image: middlewongImg,
      practiceMode: 'wong',
      targetPose: 1,
    },
    {
      id: 'lower-wong',
      name: 'ตั้งวงล่าง',
      category: 'ตั้งวง',
      instructions: ['วางแขนข้างลำตัวหรือนำมาด้านหน้าเล็กน้อย', 'งอศอกให้แขนโค้งและไม่แนบลำตัว', 'ตั้งฝ่ามือและหักข้อมือเข้าหาท้องแขน', 'ปลายนิ้วอยู่ระดับเอวหรือชายพก', 'เปิดศอกเล็กน้อย ไม่หนีบลำตัว', 'เรียงนิ้วทั้งสี่ให้ชิดและกดไหล่ลง'],
      meaning: 'ช่วยถ่วงสมดุลกับมืออีกข้างที่อยู่สูง ใช้เชื่อมท่ารำและให้ความรู้สึกสุภาพ อ่อนโยน และเรียบร้อย',
      image: bottomwongImg,
      practiceMode: 'wong',
      targetPose: 2,
    },
    {
      id: 'up-jib',
      name: 'จีบหงาย',
      category: 'จีบ',
      instructions: ['จรดนิ้วหัวแม่มือกับนิ้วชี้เป็นวงจีบ', 'เหยียดนิ้วที่เหลือและเรียงลดหลั่นกัน', 'หงายฝ่ามือขึ้นให้ส่วนจีบอยู่ด้านบน', 'หักข้อมือเล็กน้อยเพื่อให้เห็นเส้นนิ้ว', 'เปิดศอกและกดไหล่ ไม่หนีบแขนติดลำตัว'],
      meaning: 'เป็นท่าจีบพื้นฐานสำหรับเริ่มต้น เชื่อม และเปลี่ยนท่า ให้ความรู้สึกอ่อนหวาน เปิดเผย และนุ่มนวล',
      image: upjibImg,
      practiceMode: 'jib',
      targetPose: 0,
    },
    {
      id: 'down-jib',
      name: 'จีบคว่ำ',
      category: 'จีบ',
      instructions: ['จัดนิ้วเป็นวงจีบ', 'คว่ำฝ่ามือลงให้ส่วนจีบชี้ด้านล่าง', 'เหยียดนิ้วที่เหลือเฉียงลงอย่างเป็นระเบียบ', 'หักข้อมือโดยไม่กดจนแข็ง', 'งอศอกพองามและรักษาแนวแขนให้โค้ง', 'กดไหล่และไม่ยื่นศอกสูงเกินไป'],
      meaning: 'ใช้เปลี่ยนทิศทางของมือและเชื่อมท่า ทำให้การรำต่อเนื่องและอาจสื่อถึงการวาง การโปรย หรือการเคลื่อนลง',
      image: downjibImg,
      practiceMode: 'jib',
      targetPose: 3,
    },
    {
      id: 'face-jib',
      name: 'จีบปรกหน้า',
      category: 'จีบ',
      instructions: ['จัดนิ้วเป็นวงจีบ', 'ยกแขนขึ้นด้านหน้าใบหน้า', 'หันส่วนจีบเข้าหาใบหน้าเล็กน้อย', 'ปลายนิ้วอยู่ระดับหน้าผากหรือคิ้ว', 'งอศอกออกด้านข้างโดยไม่บังใบหน้า', 'กดไหล่และเปิดคางให้เห็นใบหน้าชัด'],
      meaning: 'ใช้เน้นความงามของใบหน้าและกรอบศีรษะ อาจสื่อถึงการป้องบัง ความเขินอาย หรือการชื่นชม',
      image: facejibImg,
      practiceMode: 'jib',
      targetPose: 1,
    },
    {
      id: 'behind-jib',
      name: 'จีบส่งหลัง',
      category: 'จีบ',
      instructions: ['จัดนิ้วเป็นวงจีบ', 'ส่งแขนไปด้านหลังจากหัวไหล่', 'พลิกข้อมือให้วงจีบหันไปตามแบบท่า', 'เหยียดศอกเกือบตึงแต่ไม่ล็อกแขน', 'เว้นแขนจากลำตัว ไม่แนบสะโพก', 'เปิดอก กดไหล่ และไม่บิดลำตัวตามแขนมากเกินไป'],
      meaning: 'ช่วยเปิดแนวลำตัวให้ท่าดูทอดยาว มีพื้นที่ และสง่างาม ใช้ร่วมกับการเอียงตัว ก้าวเท้า หรือหันหน้า',
      image: behindjibImg,
      practiceMode: 'jib',
      targetPose: 4,
    },
    {
      id: 'side-jib',
      name: 'จีบปรกข้าง',
      category: 'จีบ',
      instructions: ['จัดนิ้วเป็นวงจีบ', 'ยกแขนขึ้นด้านข้างศีรษะ', 'งอศอกให้แขนเป็นเส้นโค้ง', 'วางมือใกล้ขมับโดยไม่แนบศีรษะ', 'หันส่วนจีบเข้าหาศีรษะเล็กน้อย', 'เอียงศีรษะรับวงแขนและกดไหล่ลง'],
      meaning: 'สร้างกรอบด้านข้างของใบหน้า ทำให้ท่ารำมีมิติและอ่อนช้อย มักใช้คู่กับการเอียงศีรษะ',
      image: sidejibImg,
      practiceMode: 'jib',
      targetPose: 2,
    },
    {
      id: 'moon-dance',
      name: 'รำเพลงดวงจันทร์ขวัญฟ้า',
      category: 'เพลง',
      instructions: ['ผู้หญิงใช้ท่าช้างประสานงา ยกแขนทั้งสองด้านหน้าและประสานแนวมือ', 'ผู้ชายใช้ท่าจันทร์ทรงกลดแปลง วางวงแขนโค้งรอบศีรษะ', 'กดไหล่ เปิดอก และรักษาลำตัวตั้งตรง', 'เอียงศีรษะตามทิศมือและจังหวะ', 'ก้าวเท้าตามจังหวะรำวงอย่างสม่ำเสมอ', 'รักษาระยะและความพร้อมเพรียงกับคู่รำ'],
      meaning: 'เพลงเปรียบดวงจันทร์กับความงามบนท้องฟ้าและคนรักในหัวใจ พร้อมสื่อถึงความรักชาติ ความผูกพัน และเอกลักษณ์ของรำวงมาตรฐาน',
      video: TEACHER_VIDEO_URL,
    },
  ];

  const customGestures: Gesture[] = classroomCustomPoses.map((cp) => ({
    id: `custom-${cp.id}`,
    name: cp.name,
    category: 'ท่าของคุณครู',
    instructions: [
      cp.description || 'ฝึกปฏิบัติตามภาพต้นแบบของคุณครู',
      `มือซ้ายของภาพ: ${cp.leftHandJeeb ? 'จีบ' : 'แบมือ / เรียงนิ้วชิด'}`,
      `มือขวาของภาพ: ${cp.rightHandJeeb ? 'จีบ' : 'แบมือ / เรียงนิ้วชิด'}`,
    ],
    meaning: cp.description || 'ท่ารำพิเศษที่คุณครูประจำวิชากำหนดให้ฝึกปฏิบัติในห้องเรียนนี้',
    image: cp.images?.[0] || '/refphoto/upjib.png',
    practiceMode: 'custom',
    targetPose: 0,
    customPose: cp,
  }));

  const gestures: Gesture[] = [...baseGestures, ...customGestures];

  const isChapter2Unlocked = !classroomLearningPlanActive || isCh1PostTestCompleted;
  const isChapter3Unlocked = !classroomLearningPlanActive || isStep6Completed;

  const ch1PathSteps = [
    {
      id: 'ch1-step-1',
      title: 'แบบทดสอบก่อนเรียน',
      description: 'วัดความรู้พื้นฐานเรื่องนาฏศิลป์ไทยและท่าตั้งวง',
      type: 'quiz' as const,
      isCompleted: ch1PreTestScore !== null || isCh1PreTestSkipped,
      isUnlocked: true,
    },
    {
      id: 'ch1-step-2',
      title: 'บทเรียนและแบบทดสอบ',
      description: 'เรียนรู้ประวัตินาฏศิลป์ไทยและความหมายของท่าตั้งวง',
      type: 'lesson' as const,
      isCompleted: isCh1Step2Completed,
      isUnlocked: ch1PreTestScore !== null || isCh1PreTestSkipped,
    },
    {
      id: 'ch1-step-3',
      title: 'ฝึกปฏิบัติตั้งวงบนร่วมกับ AI',
      description: 'ฝึกตั้งวงบนในระดับหางคิ้ว',
      type: 'practice' as const,
      isCompleted: isCh1Step3Completed,
      isUnlocked: isCh1Step2Completed,
    },
    {
      id: 'ch1-step-4',
      title: 'ฝึกปฏิบัติตั้งวงกลางร่วมกับ AI',
      description: 'ฝึกตั้งวงกลางในระดับอก-ไหล่',
      type: 'practice' as const,
      isCompleted: isCh1Step4Completed,
      isUnlocked: isCh1Step3Completed,
    },
    {
      id: 'ch1-step-5',
      title: 'ฝึกปฏิบัติตั้งวงล่างร่วมกับ AI',
      description: 'ฝึกตั้งวงล่างในระดับเอวหรือสะโพก',
      type: 'practice' as const,
      isCompleted: isCh1Step5Completed,
      isUnlocked: isCh1Step4Completed,
    },
    {
      id: 'ch1-step-6',
      title: 'แบบทดสอบหลังเรียนประจำบท',
      description: 'ประเมินความเข้าใจเรื่องนาฏศิลป์ไทยและท่าตั้งวง',
      type: 'exam' as const,
      isCompleted: isCh1PostTestCompleted,
      isUnlocked: isCh1Step5Completed,
    },
  ];

  const ch2PathSteps = [
    {
      id: 'step-1',
      title: 'แบบทดสอบก่อนเรียน',
      description: 'วัดความรู้เรื่องดนตรี จังหวะ และหน้าทับก่อนเริ่มบทที่ 2',
      type: 'quiz' as const,
      isCompleted: preTestScore !== null || isCh2PreTestSkipped,
      isUnlocked: isChapter2Unlocked,
    },
    {
      id: 'step-2',
      title: 'บทเรียนและแบบทดสอบ',
      description: 'เรียนรู้ดนตรี จังหวะ หน้าทับ และท่าทางการจีบ',
      type: 'lesson' as const,
      isCompleted: isStep2Completed,
      isUnlocked: isChapter2Unlocked && (preTestScore !== null || isCh2PreTestSkipped),
    },
    {
      id: 'step-rhythm-3-chan',
      title: 'มินิเกม "1 2 ฉิ่ง!"',
      description: 'ฝึกจับจังหวะ 3 ชั้นให้ผ่านครบ 5 รอบ',
      type: 'practice' as const,
      isCompleted: hasCompletedRhythm3Chan,
      isUnlocked: isStep2Completed,
    },
    {
      id: 'step-rhythm-2-chan',
      title: 'มินิเกม "1 2 ฉิ่ง!"',
      description: 'ฝึกจับจังหวะ 2 ชั้นให้ผ่านครบ 5 รอบ',
      type: 'practice' as const,
      isCompleted: hasCompletedRhythm2Chan,
      isUnlocked: hasCompletedRhythm3Chan,
    },
    {
      id: 'step-rhythm-1-chan',
      title: 'มินิเกม "1 2 ฉิ่ง!"',
      description: 'ฝึกจับจังหวะชั้นเดียวให้ผ่านครบ 5 รอบ',
      type: 'practice' as const,
      isCompleted: hasCompletedRhythm1Chan,
      isUnlocked: hasCompletedRhythm2Chan,
    },
    {
      id: 'step-3',
      title: 'ฝึกปฏิบัติจีบหงายร่วมกับ AI',
      description: 'ฝึกจีบหงายโดยใช้กล้องและระบบตรวจท่าทาง',
      type: 'practice' as const,
      isCompleted: isStep3Completed,
      isUnlocked: hasCompletedRhythm1Chan || isStep3Completed,
    },
    {
      id: 'step-4',
      title: 'ฝึกปฏิบัติจีบปรกหน้าร่วมกับ AI',
      description: 'ฝึกจีบปรกหน้า ยืนหันข้าง มืออยู่ระดับใบหน้า',
      type: 'practice' as const,
      isCompleted: isStep4Completed,
      isUnlocked: isStep3Completed,
    },
    {
      id: 'step-5',
      title: 'ฝึกปฏิบัติจีบข้างร่วมกับ AI',
      description: 'ฝึกจีบข้างโดยให้มืออยู่ในแนวระดับหัว',
      type: 'practice' as const,
      isCompleted: isStep5Completed,
      isUnlocked: isStep4Completed,
    },
    {
      id: 'step-6',
      title: 'ฝึกปฏิบัติจีบคว่ำร่วมกับ AI',
      description: 'ฝึกจีบคว่ำ ฝ่ามือคว่ำลง จัดนิ้วเป็นรูปจีบ',
      type: 'practice' as const,
      isCompleted: isStep6PracticeCompleted,
      isUnlocked: isStep5Completed,
    },
    {
      id: 'step-7',
      title: 'ฝึกปฏิบัติจีบหลังร่วมกับ AI',
      description: 'ฝึกจีบส่งหลัง โดยเบี่ยงแขนและมือไปด้านหลังในระยะพอดี',
      type: 'practice' as const,
      isCompleted: isStep7PracticeCompleted,
      isUnlocked: isStep6PracticeCompleted,
    },
    {
      id: 'step-8',
      title: 'แบบทดสอบหลังเรียนประจำบท',
      description: 'ประเมินความเข้าใจเรื่องดนตรี จังหวะ และท่าทางการจีบ',
      type: 'exam' as const,
      isCompleted: isStep6Completed,
      isUnlocked: isStep7PracticeCompleted,
    },
  ];

  const ch3PathSteps = [
    {
      id: 'ch3-step-1',
      title: 'แบบทดสอบก่อนเรียน',
      description: 'สำรวจความรู้เรื่องเพลงดวงจันทร์ขวัญฟ้าและการรำวงมาตรฐาน',
      type: 'quiz' as const,
      isCompleted: ch3PreTestScore !== null || isCh3PreTestSkipped,
      isUnlocked: isChapter3Unlocked,
    },
    {
      id: 'ch3-step-2',
      title: 'คลิปเรียนรู้และกิจกรรมระหว่างเรียน',
      description: 'ชมการรำต้นแบบให้จบ แล้วตอบคำถามทบทวนความเข้าใจ',
      type: 'lesson' as const,
      isCompleted: isCh3LessonCompleted,
      isUnlocked: isChapter3Unlocked && (ch3PreTestScore !== null || isCh3PreTestSkipped),
    },
    {
      id: 'ch3-step-minigame',
      title: 'มินิเกม "เรียงงงๆ จงถูกต้อง!"',
      description: 'เลือกเล่นด้วยร่างกายหรือเมาส์ แล้วเรียงท่ารำให้ถูกต้องตามลำดับ',
      type: 'practice' as const,
      isCompleted: isCh3MinigameCompleted,
      isUnlocked: isCh3LessonCompleted,
    },
    {
      id: 'ch3-step-3',
      title: 'ฝึกรำช่วงที่ 1: 0-7 วินาที',
      description: 'สังเกตครู ทดลองรำหน้ากล้อง และทำคะแนนอย่างน้อย 50 คะแนน',
      type: 'practice' as const,
      isCompleted: hasPassedCh3Practice('7'),
      isUnlocked: isCh3MinigameCompleted,
    },
    {
      id: 'ch3-step-4',
      title: 'ฝึกรำช่วงที่ 2: 0-21 วินาที',
      description: 'ฝึกรำต่อเนื่องจากต้นเพลง และทำคะแนนอย่างน้อย 50 คะแนน',
      type: 'practice' as const,
      isCompleted: hasPassedCh3Practice('21'),
      isUnlocked: hasPassedCh3Practice('7'),
    },
    {
      id: 'ch3-step-5',
      title: 'ฝึกรำช่วงที่ 3: 0-49 วินาที',
      description: 'ฝึกรักษาท่าทางและจังหวะในช่วงที่ยาวขึ้นให้ต่อเนื่อง',
      type: 'practice' as const,
      isCompleted: hasPassedCh3Practice('49'),
      isUnlocked: hasPassedCh3Practice('21'),
    },
    {
      id: 'ch3-step-6',
      title: 'ฝึกรำช่วงที่ 4: เต็มเพลง',
      description: 'ฝึกรำตั้งแต่ต้นจนจบเพลงก่อนเข้าสู่ด่านทดสอบ',
      type: 'practice' as const,
      isCompleted: hasPassedCh3Practice('full'),
      isUnlocked: hasPassedCh3Practice('49'),
    },
    {
      id: 'ch3-step-7',
      title: 'ด่านทดสอบท้ายบท',
      description: 'ทำแบบทดสอบความรู้และสอบรำเต็มเพลงเพื่อสรุปผลบทที่ 3',
      type: 'exam' as const,
      isCompleted: isChapter3Completed,
      isUnlocked: hasPassedCh3Practice('full'),
    },
  ];

  const hasActiveClassroomPlan = classroomLearningPlanActive;
  const classroomChapterOrder: ClassroomChapterNumber[] = hasActiveClassroomPlan && classroom
    ? enabledClassroomChapters(classroom.learningPlan)
    : [1, 2, 3];
  const classroomFilteredPaths = hasActiveClassroomPlan && classroom
    ? {
        1: filterClassroomSteps(classroom.learningPlan, 1, ch1PathSteps),
        2: filterClassroomSteps(classroom.learningPlan, 2, ch2PathSteps),
        3: filterClassroomSteps(classroom.learningPlan, 3, ch3PathSteps),
      }
    : { 1: ch1PathSteps, 2: ch2PathSteps, 3: ch3PathSteps };
  const classroomChapterCompleted: Record<ClassroomChapterNumber, boolean> = {
    1: classroomChapterIsComplete(classroomFilteredPaths[1]),
    2: classroomChapterIsComplete(classroomFilteredPaths[2]),
    3: classroomChapterIsComplete(classroomFilteredPaths[3]),
  };
  const classroomChapterUnlocked = (chapter: ClassroomChapterNumber) => {
    if (!hasActiveClassroomPlan) {
      if (chapter === 1) return true;
      if (chapter === 2) return isChapter2Unlocked;
      return isChapter3Unlocked;
    }
    const index = classroomChapterOrder.indexOf(chapter);
    return index >= 0
      && classroomChapterOrder.slice(0, index).every((previous) => classroomChapterCompleted[previous]);
  };
  const effectivePaths = hasActiveClassroomPlan
    ? {
        1: resolveSequentialClassroomPath(classroomFilteredPaths[1], classroomChapterUnlocked(1)),
        2: resolveSequentialClassroomPath(classroomFilteredPaths[2], classroomChapterUnlocked(2)),
        3: resolveSequentialClassroomPath(classroomFilteredPaths[3], classroomChapterUnlocked(3)),
      }
    : { 1: ch1PathSteps, 2: ch2PathSteps, 3: ch3PathSteps };
  // Preserve the map and the assessment components, without marking omitted
  // media stages as passed or mixing theory results with practical assessments.
  const [theoryReview, setTheoryReview] = useState(false);
  const [reviewScores, setReviewScores] = useState<Partial<Record<ClassroomChapterNumber, number>>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`wanna_study_review_${userEmail}`) ?? '{}');
      return Object.fromEntries(Object.entries(saved).filter(([key, value]) =>
        ['1', '2', '3'].includes(key) && typeof value === 'number' && value >= 0 && value <= 100,
      ));
    } catch { return {}; }
  });
  const studySteps = (unit: ClassroomChapterNumber) => effectivePaths[unit]
    .filter(step => !step.id.includes('rhythm') && (unit !== 3 || step.type !== 'practice'))
    .map(step => ({
      ...step,
      isUnlocked: true,
      ...step.type === 'practice' && !hasVision && { description: 'ดูวิธีติดตั้งโมเดลสำหรับฝึกด้วยกล้อง' },
      ...step.type === 'lesson' && {
        title: 'แบบฝึกหัดระหว่างเรียน',
        description: 'ทบทวนด้วยคำถามและคำอธิบายทีละข้อ',
      },
      ...step.type === 'exam' && {
        isCompleted: reviewScores[unit] != null,
        title: 'ทบทวนท้ายบท',
        description: 'เฉพาะภาคทฤษฎี ไม่ออกใบรับรอง',
      },
    }));
  const pathSteps = studySteps(activeUnit);
  const nextLearningStepIndex = pathSteps.findIndex(step => step.isUnlocked && !step.isCompleted);
  const latestCompletedStepIndex = pathSteps.reduce(
    (latestIndex, step, index) => step.isCompleted ? index : latestIndex,
    0,
  );
  const focusedPathStepIndex = nextLearningStepIndex >= 0
    ? nextLearningStepIndex
    : Math.min(latestCompletedStepIndex, Math.max(0, pathSteps.length - 1));
  const pathCanvasWidth = `calc(100vw + ${Math.max(0, pathSteps.length - 1) * PATH_STAGE_SPACING}px)`;
  const pathStateSignature = pathSteps
    .map(step => `${step.id}:${step.isUnlocked ? 1 : 0}:${step.isCompleted ? 1 : 0}`)
    .join('|');
  const firstUnlockedClassroomChapter = hasActiveClassroomPlan
    ? classroomChapterOrder.find(chapter => classroomChapterUnlocked(chapter))
    : undefined;
  const activeClassroomChapterUnlocked = hasActiveClassroomPlan
    ? classroomChapterUnlocked(activeUnit)
    : true;

  useEffect(() => {
    if (
      hasActiveClassroomPlan
      && (!classroomChapterOrder.includes(activeUnit) || !activeClassroomChapterUnlocked)
    ) {
      setActiveUnit(firstUnlockedClassroomChapter ?? classroomChapterOrder[0] ?? 1);
    } else if (!hasActiveClassroomPlan && !classroomChapterOrder.includes(activeUnit)) {
      setActiveUnit(1);
    }
  }, [
    activeClassroomChapterUnlocked,
    activeUnit,
    classroomChapterOrder.join(','),
    classroom?.code,
    firstUnlockedClassroomChapter,
    hasActiveClassroomPlan,
  ]);

  useEffect(() => {
    if (activeTab !== 'overview' || pathSteps.length === 0) return;

    const scrollArea = pathScrollRef.current;
    if (!scrollArea) return;

    const frameId = window.requestAnimationFrame(() => {
      scrollArea.scrollTo({
        left: focusedPathStepIndex * PATH_STAGE_SPACING,
        behavior: 'auto',
      });
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [activeTab, activeUnit, focusedPathStepIndex, pathStateSignature]);

  useEffect(() => () => {
    if (pathScrollAnimationRef.current !== null) {
      window.cancelAnimationFrame(pathScrollAnimationRef.current);
    }
  }, []);

  const scrollLearningPath = (direction: -1 | 1) => {
    const scrollArea = pathScrollRef.current;
    if (!scrollArea) return;

    if (pathScrollAnimationRef.current !== null) {
      window.cancelAnimationFrame(pathScrollAnimationRef.current);
    }

    const startLeft = scrollArea.scrollLeft;
    const maxLeft = Math.max(0, scrollArea.scrollWidth - scrollArea.clientWidth);
    const currentStageIndex = Math.round(startLeft / PATH_STAGE_SPACING);
    const targetStageIndex = Math.max(0, Math.min(pathSteps.length - 1, currentStageIndex + direction));
    const targetLeft = Math.max(0, Math.min(maxLeft, targetStageIndex * PATH_STAGE_SPACING));

    if (Math.abs(targetLeft - startLeft) < 1) {
      scrollArea.scrollLeft = targetLeft;
      return;
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      scrollArea.scrollLeft = targetLeft;
      return;
    }
    const duration = 630;
    const startedAt = window.performance.now();
    const animateScroll = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const easedProgress = progress < 0.5
        ? 4 * Math.pow(progress, 3)
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      scrollArea.scrollLeft = startLeft + (targetLeft - startLeft) * easedProgress;

      if (progress < 1) {
        pathScrollAnimationRef.current = window.requestAnimationFrame(animateScroll);
      } else {
        pathScrollAnimationRef.current = null;
      }
    };

    pathScrollAnimationRef.current = window.requestAnimationFrame(animateScroll);
  };

  const moveToNextAvailableChapter = (current: ClassroomChapterNumber) => {
    if (hasActiveClassroomPlan) {
      const currentIndex = classroomChapterOrder.indexOf(current);
      const next = classroomChapterOrder[currentIndex + 1];
      if (next) setActiveUnit(next);
      return;
    }
    if (current < 3) setActiveUnit((current + 1) as ClassroomChapterNumber);
  };

  const unitMeta = activeUnit === 1
    ? {
        unitNumber: 1,
        title: 'ทำความรู้จักนาฏศิลป์ไทยและท่าทางการตั้งวง',
        description: 'ปูพื้นฐานประวัติศาสตร์นาฏศิลป์ วรรณคดี และท่าร่ายรำระดับเริ่มต้น',
      }
    : activeUnit === 2
    ? {
        unitNumber: 2,
        title: 'ดนตรีและจังหวะในนาฏศิลป์ไทยและท่าทางการจีบ',
        description: 'เรียนรู้ดนตรี จังหวะ หน้าทับ และฝึกท่าจีบพื้นฐานทั้ง 5 แบบ',
      }
    : {
        unitNumber: 3,
        title: 'การรำประกอบเพลงดวงจันทร์ขวัญฟ้า',
        description: 'ศึกษาท่ารำประกอบเพลงและฝึกตอบคำถาม ชุดนี้ไม่รวมวิดีโอและการประเมินทั้งเพลง',
      };


  const handleNodeClick = (step: typeof pathSteps[0]) => {
    if (step.type === 'exam') {
      setTheoryReview(true);
      return;
    }
    if (!step.isUnlocked) {
      if (hasActiveClassroomPlan) {
        setLockedNodeMessage(`ด่าน "${step.title}" จะเปิดเมื่อผ่านด่านหรือบทก่อนหน้าตามเส้นทางที่คุณครูกำหนดค่ะ`);
      } else if (activeUnit === 2 && !isChapter2Unlocked) {
        setLockedNodeMessage('บทที่ 2 ยังถูกล็อกอยู่ค่ะ กรุณาผ่านแบบทดสอบหลังเรียนของบทที่ 1 ให้สำเร็จก่อนนะคะ');
      } else if (activeUnit === 3 && !isChapter3Unlocked) {
        setLockedNodeMessage('บทที่ 3 ยังถูกล็อกอยู่ค่ะ กรุณาผ่านบทที่ 2 ให้ครบทุกด่านก่อนนะคะ');
      } else {
        setLockedNodeMessage(`ด่าน "${step.title}" ยังถูกล็อกอยู่ค่ะ กรุณาผ่านด่านก่อนหน้าให้สำเร็จก่อนค่ะ`);
      }
      return;
    }

    if (activeUnit === 1) {
      if (step.id === 'ch1-step-1') {
        if (isCh1PreTestSkipped) {
          setLockedNodeMessage('คุณได้เลือกข้ามแบบทดสอบก่อนเรียนของบทที่ 1 ไปแล้วค่ะ');
          return;
        }
        if (ch1PreTestScore !== null) {
          setPreTestSummaryModal({
            isOpen: true,
            chapterNumber: 1,
            questions: CH1_PRE_TEST,
            answers: ch1UserAnswers ?? {},
            score: ch1PreTestScore,
            maxScore: ch1PreTestMaxScore,
          });
        } else {
          setIsCh1QuizOpen(true);
        }
      } else if (step.id === 'ch1-step-2') setIsCh1Step2Open(true);
      else if (step.id === 'ch1-step-3') setIsCh1Step3Open(true);
      else if (step.id === 'ch1-step-4') setIsCh1Step4Open(true);
      else if (step.id === 'ch1-step-5') setIsCh1Step5Open(true);
      else if (step.id === 'ch1-step-6') setIsCh1PostTestOpen(true);
      return;
    }

    if (activeUnit === 3) {
      if (step.id === 'ch3-step-1') {
        if (isCh3PreTestSkipped) {
          setLockedNodeMessage('คุณได้เลือกข้ามแบบทดสอบก่อนเรียนของบทที่ 3 ไปแล้วค่ะ');
          return;
        }
        if (ch3PreTestScore !== null) {
          setPreTestSummaryModal({
            isOpen: true,
            chapterNumber: 3,
            questions: CH3_PRE_TEST,
            answers: ch3UserAnswers ?? {},
            score: ch3PreTestScore,
            maxScore: ch3PreTestMaxScore,
          });
        } else {
          setIsCh3PreTestOpen(true);
        }
      }
      else if (step.id === 'ch3-step-2') setIsCh3LessonOpen(true);
      else if (step.id === 'ch3-step-minigame') setIsCh3MinigameOpen(true);
      else if (step.id === 'ch3-step-3') setActiveCh3Practice(CHAPTER3_PRACTICE_STAGES[0]);
      else if (step.id === 'ch3-step-4') setActiveCh3Practice(CHAPTER3_PRACTICE_STAGES[1]);
      else if (step.id === 'ch3-step-5') setActiveCh3Practice(CHAPTER3_PRACTICE_STAGES[2]);
      else if (step.id === 'ch3-step-6') setActiveCh3Practice(CHAPTER3_PRACTICE_STAGES[3]);
      else if (step.id === 'ch3-step-7') setIsCh3PostTestOpen(true);
      return;
    }

    if (step.id === 'step-1') {
      if (isCh2PreTestSkipped) {
        setLockedNodeMessage('คุณได้เลือกข้ามแบบทดสอบก่อนเรียนของบทที่ 2 ไปแล้วค่ะ');
        return;
      }
      if (preTestScore !== null) {
        setPreTestSummaryModal({
          isOpen: true,
          chapterNumber: 2,
          questions: CH2_PRE_TEST,
          answers: userAnswers ?? {},
          score: preTestScore,
          maxScore: preTestMaxScore,
        });
      } else {
        setIsQuizOpen(true);
      }
    } else if (step.id === 'step-2') setIsStep2Open(true);
    else if (step.id === 'step-rhythm-3-chan') setActiveCh2RhythmLevel(0);
    else if (step.id === 'step-rhythm-2-chan') setActiveCh2RhythmLevel(1);
    else if (step.id === 'step-rhythm-1-chan') setActiveCh2RhythmLevel(2);
    else if (step.id === 'step-3') setIsStep3Open(true);
    else if (step.id === 'step-4') setIsStep4Open(true);
    else if (step.id === 'step-5') setIsStep5Open(true);
    else if (step.id === 'step-6') setIsStep6PracticeOpen(true);
    else if (step.id === 'step-7') setIsStep7PracticeOpen(true);
    else if (step.id === 'step-8') setIsStep6Open(true);
  };

  const handleCh1QuizComplete = (score: number, answers: Record<number, AnswerKey>) => {
    logHistory('บทที่ 1: แบบทดสอบก่อนเรียน', 'quiz', score, CH1_PRE_TEST.length);
    setCh1PreTestScore(score);
    setCh1UserAnswers(answers);
    setCh1PreTestMaxScore(CH1_PRE_TEST.length);
    try {
      savePreTestResult(1, userEmail, score, answers, CH1_PRE_TEST.length);
    } catch {}
    setIsCh1QuizOpen(false);
    setPreTestSummaryModal({
      isOpen: true,
      chapterNumber: 1,
      questions: CH1_PRE_TEST,
      answers,
      score,
      maxScore: CH1_PRE_TEST.length,
    });
  };

  const handleCh1QuizSkip = () => {
    setIsCh1PreTestSkipped(true);
    try {
      localStorage.setItem(`wanna_ch1_pretest_skipped_${session.email}`, 'true');
    } catch {}
    setIsCh1QuizOpen(false);
  };

  const handleQuizComplete = (score: number, answers: Record<number, AnswerKey>) => {
    logHistory('บทที่ 2: แบบทดสอบก่อนเรียน', 'quiz', score, CH2_PRE_TEST.length);
    setPreTestScore(score);
    setUserAnswers(answers);
    setPreTestMaxScore(CH2_PRE_TEST.length);
    try {
      savePreTestResult(2, userEmail, score, answers, CH2_PRE_TEST.length);
    } catch {}
    setIsQuizOpen(false);
    setPreTestSummaryModal({
      isOpen: true,
      chapterNumber: 2,
      questions: CH2_PRE_TEST,
      answers,
      score,
      maxScore: CH2_PRE_TEST.length,
    });
  };

  const handleQuizSkip = () => {
    setIsCh2PreTestSkipped(true);
    try {
      localStorage.setItem(`wanna_ch2_pretest_skipped_${session.email}`, 'true');
    } catch {}
    setIsQuizOpen(false);
  };

  const handleCh3PreTestComplete = (score: number, answers: Record<number, AnswerKey>) => {
    setCh3PreTestScore(score);
    setCh3UserAnswers(answers);
    setCh3PreTestMaxScore(CH3_PRE_TEST.length);
    logHistory('บทที่ 3: แบบทดสอบก่อนเรียน', 'quiz', score, CH3_PRE_TEST.length);
    try {
      savePreTestResult(3, userEmail, score, answers, CH3_PRE_TEST.length);
    } catch {}
    setIsCh3PreTestOpen(false);
    setPreTestSummaryModal({
      isOpen: true,
      chapterNumber: 3,
      questions: CH3_PRE_TEST,
      answers,
      score,
      maxScore: CH3_PRE_TEST.length,
    });
  };

  const handleCh3PreTestSkip = () => {
    setIsCh3PreTestSkipped(true);
    try {
      localStorage.setItem(`wanna_ch3_pretest_skipped_${session.email}`, 'true');
    } catch {}
    setIsCh3PreTestOpen(false);
  };

  const handleCh3PracticeComplete = (stage: Chapter3PracticeStage, score: number) => {
    const bestScore = Math.max(ch3PracticeScores[stage.key] ?? 0, score);
    setCh3PracticeScores((previous) => ({ ...previous, [stage.key]: bestScore }));
    logHistory(`บทที่ 3: ${stage.title}`, 'practice', score, 100);
    try {
      localStorage.setItem(`wanna_ch3_practice_${stage.key}_score_${session.email}`, bestScore.toString());
    } catch {}
    setActiveCh3Practice(null);
  };

  const handleCh3MinigameComplete = () => {
    setIsCh3MinigameCompleted(true);
    logHistory('บทที่ 3: มินิเกม "เรียงงงๆ จงถูกต้อง!"', 'practice', 100, 100);
    try {
      localStorage.setItem(`wanna_ch3_minigame_completed_${session.email}`, 'true');
    } catch {}
  };

  const handleCh2RhythmLevelComplete = (levelIndex: 0 | 1 | 2) => {
    const nextProgress = Math.max(ch2RhythmGameProgress, levelIndex + 1);
    const levelNames = ['"1 2 ฉิ่ง!" · 3 ชั้น', '"1 2 ฉิ่ง!" · 2 ชั้น', '"1 2 ฉิ่ง!" · ชั้นเดียว'];
    if (ch2RhythmGameProgress < levelIndex + 1) {
      logHistory(`บทที่ 2: มินิเกม${levelNames[levelIndex]}`, 'practice', 100, 100);
    }
    setCh2RhythmGameProgress(nextProgress);
    if (nextProgress >= 3) setIsCh2RhythmGameCompleted(true);
    try {
      localStorage.setItem(`wanna_ch2_rhythm_minigame_progress_${session.email}`, nextProgress.toString());
      if (nextProgress >= 3) {
        localStorage.setItem(`wanna_ch2_rhythm_minigame_completed_${session.email}`, 'true');
      }
    } catch {}
  };

  const handleCh3TheoryComplete = (
    score: number,
    answers: Record<number, 'ก' | 'ข' | 'ค' | 'ง'>,
  ) => {
    setCh3PostTestTheoryScore(score);
    setPendingCh3Theory({ score, answers });
    try {
      localStorage.setItem(`wanna_ch3_posttest_theory_score_${session.email}`, score.toString());
      localStorage.setItem(`wanna_ch3_posttest_answers_${session.email}`, JSON.stringify(answers));
    } catch {}
    setIsCh3PostTestOpen(false);
    setIsChapter3Open(true);
  };

  const handleCh3FinalDanceComplete = (danceScore: number) => {
    const theoryScore = pendingCh3Theory?.score ?? ch3PostTestTheoryScore ?? 0;
    const finalScore = Math.round(scoreToPercent(theoryScore, CH3_POST_TEST.length) * 0.4 + (danceScore * 0.6));
    const bestScore = Math.max(chapter3Score ?? 0, finalScore);
    const hasPassed = isChapter3Completed || finalScore >= 50;

    setChapter3Score(bestScore);
    setIsChapter3Completed(hasPassed);
    logHistory('บทที่ 3: แบบทดสอบท้ายบทและสอบรำเต็มเพลง', 'test', finalScore, 100);
    try {
      localStorage.setItem(`wanna_ch3_posttest_score_${session.email}`, bestScore.toString());
      localStorage.setItem(`wanna_ch3_score_${session.email}`, bestScore.toString());
      localStorage.setItem(`wanna_ch3_exam_dance_score_${session.email}`, danceScore.toString());
      localStorage.setItem(`wanna_ch3_posttest_completed_${session.email}`, hasPassed.toString());
      localStorage.setItem(`wanna_ch3_completed_${session.email}`, hasPassed.toString());
    } catch {}
    setPendingCh3Theory(null);
    setIsChapter3Open(false);
  };

  const normalizedChapter2PostScore = step6Score !== null && step6Score <= 3
    ? Math.round((step6Score / 3) * 100)
    : step6Score;
  const defaultChapterProgress: ChapterProgressSummary[] = [
    {
      chapter: 1,
      title: 'พื้นฐานและท่าตั้งวง',
      completedStages: [ch1PreTestScore !== null, isCh1Step2Completed, isCh1Step3Completed, isCh1Step4Completed, isCh1Step5Completed, isCh1PostTestCompleted].filter(Boolean).length,
      totalStages: 6,
      passed: isCh1PostTestCompleted,
      postTestScore: ch1PostTestScore,
      theoryScores: [ch1PreTestScore === null ? null : scoreToPercent(ch1PreTestScore, ch1PreTestMaxScore), isCh1Step2Completed ? 100 : null].filter((value): value is number => value !== null),
      practiceScores: [isCh1Step3Completed ? 100 : null, isCh1Step4Completed ? 100 : null, isCh1Step5Completed ? 100 : null].filter((value): value is number => value !== null),
      completedStageNames: [
        ch1PreTestScore !== null ? 'ก่อนเรียน' : null,
        isCh1Step2Completed ? 'บทเรียนทฤษฎี' : null,
        isCh1Step3Completed ? 'ตั้งวงบน' : null,
        isCh1Step4Completed ? 'ตั้งวงกลาง' : null,
        isCh1Step5Completed ? 'ตั้งวงล่าง' : null,
        isCh1PostTestCompleted ? 'สอบท้ายบท' : null,
      ].filter((value): value is string => value !== null),
    },
    {
      chapter: 2,
      title: 'ดนตรี จังหวะ และท่าจีบ',
      completedStages: [preTestScore !== null, isStep2Completed, hasCompletedRhythm3Chan, hasCompletedRhythm2Chan, hasCompletedRhythm1Chan, isStep3Completed, isStep4Completed, isStep5Completed, isStep6PracticeCompleted, isStep7PracticeCompleted, isStep6Completed].filter(Boolean).length,
      totalStages: 11,
      passed: isStep6Completed,
      postTestScore: normalizedChapter2PostScore,
      theoryScores: [
        preTestScore === null ? null : scoreToPercent(preTestScore, preTestMaxScore),
        step2HighScore === null ? null : scoreToPercent(step2HighScore, CH2_LESSON_QUESTIONS.length),
      ].filter((value): value is number => value !== null),
      practiceScores: [
        hasCompletedRhythm3Chan ? 100 : null,
        hasCompletedRhythm2Chan ? 100 : null,
        hasCompletedRhythm1Chan ? 100 : null,
        step3Score,
        step4Score,
        step5Score,
        step6PracticeScore,
        step7PracticeScore,
      ]
        .filter((value): value is number => value !== null)
        .map(value => value <= 3 ? Math.round((value / 3) * 100) : value),
      completedStageNames: [
        preTestScore !== null ? 'ก่อนเรียน' : null,
        isStep2Completed ? 'บทเรียนทฤษฎี' : null,
        hasCompletedRhythm3Chan ? 'มินิเกม "1 2 ฉิ่ง!" · 3 ชั้น' : null,
        hasCompletedRhythm2Chan ? 'มินิเกม "1 2 ฉิ่ง!" · 2 ชั้น' : null,
        hasCompletedRhythm1Chan ? 'มินิเกม "1 2 ฉิ่ง!" · ชั้นเดียว' : null,
        isStep3Completed ? 'จีบหงาย' : null,
        isStep4Completed ? 'จีบปรกหน้า' : null,
        isStep5Completed ? 'จีบปรกข้าง' : null,
        isStep6PracticeCompleted ? 'จีบคว่ำ' : null,
        isStep7PracticeCompleted ? 'จีบส่งหลัง' : null,
        isStep6Completed ? 'สอบท้ายบท' : null,
      ].filter((value): value is string => value !== null),
    },
    {
      chapter: 3,
      title: 'รำเพลงดวงจันทร์ขวัญฟ้า',
      completedStages: [
        ch3PreTestScore !== null,
        isCh3LessonCompleted,
        isCh3MinigameCompleted,
        hasPassedCh3Practice('7'),
        hasPassedCh3Practice('21'),
        hasPassedCh3Practice('49'),
        hasPassedCh3Practice('full'),
        isChapter3Completed,
      ].filter(Boolean).length,
      totalStages: 8,
      passed: isChapter3Completed,
      postTestScore: chapter3Score,
      theoryScores: [
        ch3PreTestScore === null ? null : scoreToPercent(ch3PreTestScore, ch3PreTestMaxScore),
        ch3LessonScore === null ? null : scoreToPercent(ch3LessonScore, CH3_LESSON_QUESTIONS.length),
        ch3PostTestTheoryScore === null ? null : scoreToPercent(ch3PostTestTheoryScore, CH3_POST_TEST.length),
      ].filter((value): value is number => value !== null),
      practiceScores: Object.values(ch3PracticeScores).filter((value): value is number => value !== null),
      completedStageNames: [
        ch3PreTestScore !== null ? 'ก่อนเรียน' : null,
        isCh3LessonCompleted ? 'คลิปและกิจกรรม' : null,
        isCh3MinigameCompleted ? 'มินิเกม "เรียงงงๆ จงถูกต้อง!"' : null,
        hasPassedCh3Practice('7') ? 'ฝึก 0-7 วินาที' : null,
        hasPassedCh3Practice('21') ? 'ฝึก 0-21 วินาที' : null,
        hasPassedCh3Practice('49') ? 'ฝึก 0-49 วินาที' : null,
        hasPassedCh3Practice('full') ? 'ฝึกเต็มเพลง' : null,
        isChapter3Completed ? 'สอบท้ายบท' : null,
      ].filter((value): value is string => value !== null),
    },
  ];
  const chapterProgress: ChapterProgressSummary[] = hasActiveClassroomPlan && classroom
    ? defaultChapterProgress
        .filter(summary => classroom.learningPlan.chapters[String(summary.chapter) as '1' | '2' | '3'].enabled)
        .map(summary => {
          const chapter = summary.chapter as ClassroomChapterNumber;
          const steps = classroomFilteredPaths[chapter];
          const chapterPlan = classroom.learningPlan.chapters[String(chapter) as '1' | '2' | '3'];
          return {
            ...summary,
            completedStages: steps.filter(step => step.isCompleted).length,
            totalStages: steps.length,
            passed: steps.length > 0 && steps.every(step => step.isCompleted),
            postTestScore: chapterPlan.postTest ? summary.postTestScore : null,
            completedStageNames: steps.filter(step => step.isCompleted).map(step => step.title),
          };
        })
    : defaultChapterProgress.map(summary => {
        const unit = summary.chapter as ClassroomChapterNumber;
        const steps = studySteps(unit).filter(step => hasVision || step.type !== 'practice');
        const done = steps.filter(step => step.isCompleted &&
          (step.type !== 'quiz' || [ch1PreTestScore, preTestScore, ch3PreTestScore][unit - 1] != null));
        const lesson = learningHistory.find(item => item.chapter === unit && item.type === 'theory');
        const theoryScores = unit === 1
          ? [
              ch1PreTestScore == null ? null : scoreToPercent(ch1PreTestScore, ch1PreTestMaxScore),
              lesson?.score == null || !lesson.maxScore ? null : scoreToPercent(lesson.score, lesson.maxScore),
            ].filter((score): score is number => score !== null)
          : summary.theoryScores;
        return {
          ...summary,
          theoryScores,
          completedStages: done.length,
          totalStages: steps.length,
          completedStageNames: done.map(step => step.title),
          passed: done.length === steps.length,
          postTestScore: reviewScores[unit] ?? null,
        };
      });
  const selectedGestureItem = gestures[selectedGesture] ?? gestures[0];

  return (
    <div
      id="wanna-dashboard-root" data-edition="study"
      data-developer-account={developerAccount ? 'true' : undefined}
      className="relative min-h-screen overflow-hidden bg-[#10152a] pb-12 font-sans text-neutral-200"
    >
      <ThemeBackdrop theme={activeUnit === 1 ? 'loykratong' : activeUnit === 2 ? 'songkran' : 'mixed'} dim="soft" />

      {/* Decorative Thai Pattern Vector Border (Simulated via CSS) */}
      <div className="relative z-10 h-1.5 w-full bg-[linear-gradient(90deg,rgba(197,160,40,0.35),#ebdb9f_24%,#c5a028_50%,#ebdb9f_76%,rgba(197,160,40,0.35))] shadow-[0_2px_18px_rgba(197,160,40,0.2)]" />

      {/* Header Bar */}
      <header id="wanna-header" className="sticky top-0 z-40 border-b border-wanna-gold/15 bg-[#101115]/88 px-4 shadow-[0_12px_35px_rgba(0,0,0,0.2)] backdrop-blur-xl sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between h-16">
          <button
            type="button"
            onClick={() => {
              if (developerAccount) handleDeveloperLogoClick();
              else setActiveTab('overview');
            }}
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wanna-gold/70"
            aria-label="WANNA"
          >
            <WannaLogo size="sm" showText={false} />
          </button>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 rounded-xl border border-wanna-gold/15 bg-black/30 px-3 py-1.5 text-xs shadow-inner">
              <div className="w-2 h-2 rounded-full bg-wanna-gold animate-pulse" />
              <User size={12} className="text-wanna-gold" />
              <span className="text-neutral-300 font-medium truncate max-w-[120px] sm:max-w-[200px]">
                {session.isGuest ? 'ชุดศึกษา · ในเครื่อง' : 'Emulator'}
              </span>
              {developerAccount && developerDisplayVisible && (
                <span className="hidden rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-emerald-300 sm:inline-flex">
                  Developer
                </span>
              )}
            </div>

            <button
              id="dashboard-logout-btn"
              onClick={onLogout}
              aria-label={session.isGuest ? 'ล้างผลการฝึกในเครื่อง' : 'ออกจากระบบ'}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-1.5 text-xs text-neutral-400 transition-all duration-300 hover:border-red-900/50 hover:bg-red-950/20 hover:text-red-400"
            >
              {!session.isGuest && <LogOut size={14} />}
              <span>{session.isGuest ? 'ล้างผล' : 'ออกจากระบบ'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="relative z-10 mx-auto mt-8 w-full px-4 sm:px-6 lg:px-8">


        <details className="study-notice">
          <summary>เกี่ยวกับชุดศึกษา · เก็บผลในเครื่อง · การตรวจท่ารำอาจคลาดเคลื่อน</summary>
          <p>เปิดดูบทเรียนทั้งสามได้อิสระ แบบทดสอบใช้คำถามข้อความเท่านั้น ไม่มีภาพผู้สาธิต เพลง วิดีโอ หรือข้อมูลผู้ทดลอง</p>
          <p>การฝึกใช้กล้องเมื่อเลือกเริ่มเท่านั้น {predictionPath
            ? 'ส่งค่าตำแหน่งและมุมไปยัง Flask บนเครื่องนี้'
            : 'ประมวลผลการเคลื่อนไหวในเบราว์เซอร์'} ใช้ผลเป็นแนวทางและสอบถามครูเมื่อไม่แน่ใจ</p>
          <p>{session.isGuest ? 'เบราว์เซอร์เก็บคำตอบ คะแนนและประวัติ เลือกล้างผลก่อนส่งเครื่องให้ผู้อื่น' : 'โหมดทดสอบเชื่อมกับ Firebase Emulator ในเครื่อง ใช้ข้อมูลสมมติเท่านั้น'}</p>
          <p>โค้ดต้นฉบับใช้ GNU AGPL-3.0-only ดู LICENSE และ README ในชุดซอร์สที่ได้รับ</p>
          <p>ผู้พัฒนาร่วม · ณัฐภัทร ขันแก้วน่าน · ชิษณุพงศ์ โรจนเสาวภาคย์ · ธีทัต ธรรมาธิติกุล</p>
          <p>ครูผู้สอนนาฏศิลป์ไทยเป็นผู้แนะนำด้านเนื้อหา การตรวจท่ารำยังไม่แม่นยำทั้งหมด</p>
          <p>โครงการ วันนา : สื่อการสอนการร่ายรำนาฏศิลป์ผ่านเทคโนโลยีการตรวจจับการเคลื่อนไหวด้วยปัญญาประดิษฐ์ ได้รับทุนอุดหนุนการทำกิจกรรมส่งเสริมและสนับสนุนการวิจัยและนวัตกรรมจากสำนักงานการวิจัยแห่งชาติ และสำนักงานพัฒนาวิทยาศาสตร์และเทคโนโลยีแห่งชาติ</p>
          <p lang="en">This research and innovation activity is funded by National Research Council of Thailand (NRCT) and National Science and Technology Development Agency (NSTDA).</p>
        </details>

        {/* Tab Navigation */}
        <div id="dashboard-tabs" className="wanna-glass-panel scrollbar-none mb-8 flex overflow-x-auto rounded-2xl p-1.5 whitespace-nowrap">
          <button
            onClick={() => setActiveTab('overview')}
            className={`flex items-center gap-2 rounded-xl border px-6 py-3 text-sm font-medium transition-all duration-300 ${
              activeTab === 'overview'
                ? 'border-wanna-gold/35 bg-wanna-gold/12 text-wanna-gold shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
                : 'border-transparent text-neutral-400 hover:bg-white/[0.035] hover:text-neutral-200'
            }`}
          >
            <Layers size={16} />
            <span>เส้นทางการเรียนรู้</span>
          </button>
          <button
            onClick={() => setActiveTab('progress')}
            className={`flex items-center gap-2 rounded-xl border px-6 py-3 text-sm font-medium transition-all duration-300 ${
              activeTab === 'progress'
                ? 'border-wanna-gold/35 bg-wanna-gold/12 text-wanna-gold shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
                : 'border-transparent text-neutral-400 hover:bg-white/[0.035] hover:text-neutral-200'
            }`}
          >
            <TrendingUp size={16} />
            <span>ความคืบหน้า</span>
          </button>
          <button
            onClick={() => setActiveTab('gestures')}
            className={`flex items-center gap-2 rounded-xl border px-6 py-3 text-sm font-medium transition-all duration-300 ${
              activeTab === 'gestures'
                ? 'border-wanna-gold/35 bg-wanna-gold/12 text-wanna-gold shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
                : 'border-transparent text-neutral-400 hover:bg-white/[0.035] hover:text-neutral-200'
            }`}
          >
            <BookOpen size={16} />
            <span>คลังคำศัพท์ท่ารำไทย</span>
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`flex items-center gap-2 rounded-xl border px-6 py-3 text-sm font-medium transition-all duration-300 ${
              activeTab === 'settings'
                ? 'border-wanna-gold/35 bg-wanna-gold/12 text-wanna-gold shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
                : 'border-transparent text-neutral-400 hover:bg-white/[0.035] hover:text-neutral-200'
            }`}
          >
            <Settings size={16} />
            <span>{developerAccount && developerDisplayVisible ? 'การตั้งค่า · Developer' : 'การตั้งค่า'}</span>
          </button>
        </div>

        {/* Tab Content */}
        <AnimatePresence mode="wait">
          {(activeTab === 'overview' || activeTab === 'progress') && (
            <motion.div
              key={activeTab === 'overview' ? 'overview-tab' : 'progress-tab'}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="w-full"
            >
              {/* Left & Middle Column: Interactive Learning Path Map (Snake Style) */}
              <div className={activeTab === 'overview' ? 'w-full space-y-6' : 'hidden'} style={{ minWidth: 0 }}>

                {hasActiveClassroomPlan && classroom && (
                  <div className="wanna-glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/25 px-4 py-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-300">กำลังเรียนในชั้นเรียน</p>
                      <p className="mt-1 font-formal text-base font-bold text-neutral-100">{classroom.name}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-right">
                      <p className="font-mono text-sm font-black tracking-[0.14em] text-wanna-gold">{classroom.code}</p>
                      <p className="mt-0.5 text-[10px] text-neutral-400">เส้นทางกำหนดโดย {classroom.teacherDisplayName}</p>
                    </div>
                  </div>
                )}

                {/* Unit Switcher */}
                <div className="study-units wanna-glass-panel flex gap-2 overflow-x-auto rounded-2xl p-1.5">
                  {classroomChapterOrder.map((chapter, index) => {
                    const unlocked = classroomChapterUnlocked(chapter);
                    const completed = chapterProgress.find(item => item.chapter === chapter)?.passed;
                    const shortTitle = chapter === 1 ? 'ตั้งวง' : chapter === 2 ? 'ดนตรีและจีบ' : 'รำประกอบเพลง';
                    return (
                      <button
                        key={chapter}
                        type="button"
                        onClick={() => {
                          if (unlocked) setActiveUnit(chapter);
                          else setLockedNodeMessage(
                            hasActiveClassroomPlan
                              ? 'บทนี้จะเปิดเมื่อผ่านบทก่อนหน้าตามลำดับที่คุณครูกำหนดค่ะ'
                              : chapter === 2
                                ? 'บทที่ 2 จะปลดล็อกเมื่อผ่านแบบทดสอบหลังเรียนของบทที่ 1 ค่ะ'
                                : 'บทที่ 3 จะปลดล็อกเมื่อผ่านบทที่ 2 ครบทุกด่านค่ะ',
                          );
                        }}
                        className={`flex min-w-[150px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold transition-all ${
                          activeUnit === chapter
                            ? 'border-wanna-gold bg-wanna-gold/10 text-wanna-gold'
                            : unlocked
                              ? 'border-wanna-border bg-wanna-input text-neutral-400 hover:text-neutral-200'
                              : 'cursor-not-allowed border-neutral-800 bg-neutral-900/50 text-neutral-600'
                        }`}
                      >
                        {!unlocked && <Lock size={12} />}
                        <span>{hasActiveClassroomPlan ? `ลำดับ ${index + 1} · ` : ''}บทที่ {chapter} • {shortTitle}</span>
                        {completed && <CheckCircle size={12} />}
                      </button>
                    );
                  })}
                </div>

                {/* Unit header */}
                <div
                  className="wanna-unit-header relative overflow-hidden rounded-3xl border border-white/20 p-6 text-neutral-950 shadow-[0_22px_55px_rgba(0,0,0,0.28)] ring-1 ring-black/10"
                  style={{
                    background: activeUnit === 1
                      ? 'linear-gradient(110deg, #51408a 0%, #c5a028 100%)'
                      : activeUnit === 2
                        ? 'linear-gradient(110deg, #44b8d8 0%, #ffd45c 52%, #4f63a8 100%)'
                        : 'linear-gradient(110deg, #51408a 0%, #c5a028 48%, #44b8d8 100%)',
                  }}
                >
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.15),transparent_60%)] pointer-events-none" />
                  <div className="flex justify-between items-center relative z-10">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-[#0F0F0F] opacity-80 mb-1">
                        หน่วยการเรียนรู้ที่ {unitMeta.unitNumber}
                      </p>
                      <h2 className="font-formal text-lg sm:text-2xl font-bold leading-tight">
                        {unitMeta.title}
                      </h2>
                      <p className="text-xs font-medium text-[#0F0F0F] opacity-90 mt-1 leading-relaxed">
                        {unitMeta.description}
                      </p>

                    </div>
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-neutral-950/10 p-3.5 text-neutral-950 shadow-inner sm:h-20 sm:w-20">
                      <BookMarked size={28} strokeWidth={2} />
                    </div>
                  </div>
                </div>

                {/* Classroom Custom Poses Section */}
                {classroomCustomPoses.length > 0 && (
                  <div className="wanna-glass-panel rounded-3xl border border-wanna-gold/25 bg-gradient-to-br from-wanna-card via-[#16171d] to-wanna-card p-6 shadow-xl space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-wanna-border pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-wanna-gold/15 text-wanna-gold">
                            <Sparkles size={14} />
                          </span>
                          <h3 className="font-formal text-base font-bold text-neutral-100 sm:text-lg">
                            ท่ารำที่คุณครูมอบหมายในห้องเรียน
                          </h3>
                        </div>
                        <p className="mt-1 text-xs text-neutral-400">
                          ฝึกปฏิบัติและสอบเก็บคะแนนท่ารำพิเศษที่คุณครูประจำวิชากำหนด
                        </p>
                      </div>
                      <span className="self-start sm:self-auto rounded-full border border-wanna-gold/30 bg-wanna-gold/10 px-3 py-1 text-[11px] font-bold text-wanna-gold">
                        {classroomCustomPoses.length} ท่ารำ
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {classroomCustomPoses.map((pose) => {
                        const gestureItem: Gesture = {
                          id: `custom-${pose.id}`,
                          name: pose.name,
                          category: 'ท่าของคุณครู',
                          instructions: [
                            pose.description || 'ฝึกปฏิบัติตามภาพต้นแบบของคุณครู',
                            `มือซ้าย: ${pose.leftHandJeeb ? 'จีบ' : 'แบมือนิ้วชิด'}`,
                            `มือขวา: ${pose.rightHandJeeb ? 'จีบ' : 'แบมือนิ้วชิด'}`,
                          ],
                          meaning: pose.description || 'ท่ารำพิเศษที่คุณครูกำหนด',
                          image: pose.images?.[0] || '/refphoto/upjib.png',
                          practiceMode: 'custom',
                          targetPose: 0,
                          customPose: pose,
                        };

                        return (
                          <div
                            key={pose.id}
                            className="flex flex-col justify-between rounded-2xl border border-neutral-800 bg-black/40 p-4 transition hover:border-wanna-gold/40 hover:bg-black/60 shadow-inner"
                          >
                            <div className="flex gap-3">
                              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-neutral-900 border border-neutral-800">
                                <img
                                  src={pose.images?.[0] || '/refphoto/upjib.png'}
                                  alt={pose.name}
                                  className="h-full w-full object-cover"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <span className="text-[10px] font-bold text-wanna-gold">ท่าของคุณครู</span>
                                <h4 className="truncate font-formal text-sm font-bold text-neutral-100">
                                  {pose.name}
                                </h4>
                                <p className="line-clamp-2 mt-0.5 text-[11px] text-neutral-400 leading-relaxed">
                                  {pose.description || 'ฝึกและสอบท่ารำตามแบบของคุณครู'}
                                </p>
                              </div>
                            </div>

                            <div className="mt-4 grid grid-cols-2 gap-2 pt-3 border-t border-white/5">
                              <button
                                type="button"
                                onClick={() => setGlossaryAction({ gesture: gestureItem, mode: 'practice' })}
                                className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold transition"
                              >
                                <Sparkles size={13} className="text-wanna-gold" /> ฝึกท่า
                              </button>
                              <button
                                type="button"
                                onClick={() => setGlossaryAction({ gesture: gestureItem, mode: 'test' })}
                                className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-wanna-gold hover:bg-wanna-gold-hover text-neutral-950 text-xs font-bold transition shadow-md shadow-wanna-gold/10"
                              >
                                <Award size={13} /> เข้าสอบ
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Full-width horizontal learning path. Only this stage strip scrolls. */}
                <section className="relative left-1/2 w-screen -translate-x-1/2 py-1">
                  <div
                    ref={pathScrollRef}
                    className="wanna-horizontal-path__scroll relative z-10 w-full overflow-x-auto overflow-y-hidden overscroll-x-contain px-0 pb-5 pt-5"
                    role="region"
                    aria-label={`เส้นทางการเรียนรู้บทที่ ${activeUnit} แบบเลื่อนซ้ายขวา`}
                    tabIndex={0}
                  >
                    <div className="relative h-[475px]" style={{ width: pathCanvasWidth }}>
                      <div className="wanna-path-bottom-floral absolute inset-x-0 bottom-0 z-0 h-52" aria-hidden="true" />
                      {pathSteps.slice(0, -1).map((step, idx) => {
                        const startX = idx * PATH_STAGE_SPACING;
                        const startY = PATH_STAGE_Y[idx % PATH_STAGE_Y.length];
                        const endX = (idx + 1) * PATH_STAGE_SPACING;
                        const endY = PATH_STAGE_Y[(idx + 1) % PATH_STAGE_Y.length];
                        const distance = Math.hypot(endX - startX, endY - startY);
                        const angle = Math.atan2(endY - startY, endX - startX) * (180 / Math.PI);

                        return (
                          <div
                            key={`trail-${step.id}`}
                            className="wanna-horizontal-path__trail absolute z-0 h-2 origin-left rounded-full"
                            style={{
                              left: `calc(50vw + ${startX}px)`,
                              top: startY,
                              width: distance,
                              transform: `rotate(${angle}deg)`,
                            }}
                            aria-hidden="true"
                          />
                        );
                      })}

                      {pathSteps.map((step, idx) => {
                        const stageX = idx * PATH_STAGE_SPACING;
                        const stageY = PATH_STAGE_Y[idx % PATH_STAGE_Y.length];
                        const isCurrentStep = idx === focusedPathStepIndex && step.isUnlocked && !step.isCompleted;

                        return (
                          <div
                            key={step.id}
                            className="absolute z-10 flex w-[300px] -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center"
                            style={{ left: `calc(50vw + ${stageX}px)`, top: stageY }}
                          >
                            <div className="relative">
                              {isCurrentStep && (
                                <div className="absolute -top-14 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-xl border border-[#f3cd5f] bg-wanna-gold px-4 py-1.5 text-xs font-black text-neutral-950 shadow-[0_8px_20px_rgba(197,160,40,0.24)]">
                                  เริ่มด่านนี้
                                  <div className="absolute -bottom-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-wanna-gold" />
                                </div>
                              )}

                              {isCurrentStep && (
                                <div className="absolute -inset-5 rounded-full border-2 border-wanna-gold/45 shadow-[0_0_0_10px_rgba(197,160,40,0.08)]" />
                              )}

                              <button
                                type="button"
                                onClick={() => handleNodeClick(step)}
                                aria-label={`${idx + 1}. ${step.title}${step.isCompleted ? ' ผ่านแล้ว' : step.isUnlocked ? ' พร้อมเรียน' : ' ยังไม่ปลดล็อก'}`}
                                className={`wanna-path-node relative flex h-40 w-40 items-center justify-center rounded-full border-[6px] transition-all duration-300 sm:h-48 sm:w-48 ${
                                  step.isCompleted
                                    ? 'wanna-path-node--complete border-[#f5d979] bg-[linear-gradient(145deg,#ffe797,#d7aa2d)] text-[#4b3500] shadow-[0_16px_34px_rgba(188,143,24,0.22),inset_0_2px_0_rgba(255,255,255,0.72)] hover:scale-[1.04] active:scale-95'
                                    : step.isUnlocked
                                      ? 'wanna-path-node--unlocked border-wanna-gold bg-[linear-gradient(145deg,#2b2a25,#111216)] text-wanna-gold shadow-[0_16px_34px_rgba(0,0,0,0.28),inset_0_2px_0_rgba(255,255,255,0.08)] hover:scale-[1.04] active:scale-95'
                                      : 'wanna-path-node--locked cursor-not-allowed border-neutral-700 bg-[linear-gradient(145deg,#24262c,#131419)] text-neutral-500 shadow-inner'
                                }`}
                              >
                                {step.isCompleted ? (
                                  <img
                                    src={pathStageCompleteImg}
                                    alt=""
                                    aria-hidden="true"
                                    className="h-20 w-20 object-contain brightness-0 opacity-75 sm:h-24 sm:w-24"
                                  />
                                ) : step.isUnlocked ? (
                                  step.type === 'quiz' ? (
                                    <HelpCircle size={56} className="stroke-[2.4]" />
                                  ) : step.type === 'practice' ? (
                                    <Sparkles size={56} className="stroke-[2.4]" />
                                  ) : step.type === 'exam' ? (
                                    <Award size={56} className="stroke-[2.4]" />
                                  ) : (
                                    <img
                                      src={pathStageLearningImg}
                                      alt=""
                                      aria-hidden="true"
                                      className="h-20 w-20 object-contain sm:h-24 sm:w-24"
                                    />
                                  )
                                ) : (
                                  <img
                                    src={pathStageLockedImg}
                                    alt=""
                                    aria-hidden="true"
                                    className="h-16 w-16 object-contain sm:h-20 sm:w-20"
                                  />
                                )}
                              </button>
                            </div>

                            <div className="mt-5 max-w-[270px] rounded-2xl bg-white/5 px-3 py-2 backdrop-blur-sm">
                              <p className="text-sm font-black leading-snug !text-white sm:text-base">
                                {idx + 1}. {step.title}
                              </p>
                              <p className="mt-1.5 text-[11px] leading-relaxed !text-white/90 sm:text-xs">
                                {step.description}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => scrollLearningPath(-1)}
                    aria-label="เลื่อนดูด่านก่อนหน้า"
                    className="absolute left-3 top-1/2 z-20 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full border border-white/25 bg-[#111827]/90 text-white shadow-[0_10px_26px_rgba(0,0,0,0.34)] backdrop-blur-md transition hover:border-wanna-gold hover:bg-wanna-gold hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wanna-gold sm:left-5 sm:h-14 sm:w-14"
                  >
                    <ChevronLeft size={27} strokeWidth={2.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollLearningPath(1)}
                    aria-label="เลื่อนดูด่านถัดไป"
                    className="absolute right-3 top-1/2 z-20 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full border border-white/25 bg-[#111827]/90 text-white shadow-[0_10px_26px_rgba(0,0,0,0.34)] backdrop-blur-md transition hover:border-wanna-gold hover:bg-wanna-gold hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wanna-gold sm:right-5 sm:h-14 sm:w-14"
                  >
                    <ChevronRight size={27} strokeWidth={2.5} />
                  </button>

                </section>

              </div>

              {/* Dedicated progress page: full-width space for coaching, scores, charts, and history. */}
              <div className={activeTab === 'progress' ? 'grid w-full grid-cols-1 gap-6 lg:grid-cols-2' : 'hidden'} style={{ minWidth: 0, maxWidth: '100%', overflow: 'hidden' }}>
                <div className="lg:col-span-2">
                  <h2 className="font-formal text-2xl font-bold text-neutral-100 sm:text-3xl">ความคืบหน้าการเรียนของคุณ</h2>
                  <p className="mt-2 max-w-2xl text-xs leading-6 text-neutral-400">ติดตามคำแนะนำ คะแนน การพัฒนา และประวัติการเรียนได้จากหน้านี้</p>
                </div>

                {/* Cute Mascot "Nong Wanna" Coach Card */}
                <div className="wanna-glass-panel wanna-panel-highlight gold-glow relative overflow-hidden rounded-3xl p-6">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-[radial-gradient(circle_at_top_right,rgba(197,160,40,0.08),transparent_70%)] pointer-events-none" />

                  <div className="flex flex-col items-center text-center">

                    {/* Real Image Mascot Card "น้องวันนา" */}
                    <div className="mb-4 flex h-44 w-full items-end justify-center overflow-hidden sm:h-52">
                      <img src={wannaState.img} alt="" className="h-full w-auto max-w-full object-contain object-bottom" />
                    </div>

                    <h3 className="font-formal text-base font-bold text-wanna-gold">น้องวันนา</h3>
                    <p className="text-[10px] text-neutral-500 font-medium">ครูผู้ฝึกสอนนาฏศิลป์เสมือนจริงของคุณ</p>

                    {/* Speech Bubble */}
                    <div className="mt-4 p-4 rounded-xl bg-wanna-input border border-wanna-border text-xs text-neutral-300 text-left relative leading-relaxed">
                      <div className="absolute top-[-6px] left-1/2 -translate-x-1/2 w-3 h-3 bg-wanna-input border-l border-t border-wanna-border rotate-45" />
                      <span>{currentMsg}</span>
                    </div>

                  </div>
                </div>

                {/* Score Panel (If completed) */}
                {activePreTestScore !== null && (
                  <div className="p-6 rounded-2xl border border-emerald-900/40 bg-emerald-950/10 relative">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-8 h-8 rounded-full bg-emerald-950/50 border border-emerald-900/50 flex items-center justify-center text-emerald-400">
                        <CheckCircle size={16} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-neutral-200 leading-tight">ผลแบบทดสอบก่อนเรียน</h4>
                        <p className="text-[10px] text-emerald-400 font-medium">บทที่ {activeUnit} • บันทึกคะแนนแล้ว</p>
                      </div>
                    </div>

                    <div className="bg-neutral-950/30 rounded-xl p-4 border border-wanna-border flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-neutral-400 block mb-1">คะแนนที่คุณทำได้</span>
                        <span className="text-2xl font-formal font-bold text-wanna-gold">{activePreTestScore}</span>
                        <span className="text-xs text-neutral-400 font-mono"> / {activePreTestMaxScore} คะแนน</span>
                      </div>
                      <button
                        onClick={() => {
                          if (activeUnit === 1) {
                            setPreTestSummaryModal({
                              isOpen: true,
                              chapterNumber: 1,
                              questions: CH1_PRE_TEST,
                              answers: ch1UserAnswers ?? {},
                              score: ch1PreTestScore ?? 0,
                              maxScore: ch1PreTestMaxScore,
                            });
                          } else if (activeUnit === 2) {
                            setPreTestSummaryModal({
                              isOpen: true,
                              chapterNumber: 2,
                              questions: CH2_PRE_TEST,
                              answers: userAnswers ?? {},
                              score: preTestScore ?? 0,
                              maxScore: preTestMaxScore,
                            });
                          } else {
                            setPreTestSummaryModal({
                              isOpen: true,
                              chapterNumber: 3,
                              questions: CH3_PRE_TEST,
                              answers: ch3UserAnswers ?? {},
                              score: ch3PreTestScore ?? 0,
                              maxScore: ch3PreTestMaxScore,
                            });
                          }
                        }}
                        className="px-3.5 py-1.5 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0F0F0F] font-bold rounded-lg text-xs transition-all active:scale-95"
                      >
                        ดูผลการประเมิน
                      </button>
                    </div>
                  </div>
                )}

                {activeUnit === 3 && chapter3Score !== null && (
                  <div className="p-6 rounded-2xl border border-emerald-900/40 bg-emerald-950/10 relative">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-8 h-8 rounded-full bg-emerald-950/50 border border-emerald-900/50 flex items-center justify-center text-emerald-400">
                        <Award size={16} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-neutral-200 leading-tight">ผลการทดสอบบทที่ 3</h4>
                        <p className="text-[10px] text-emerald-400 font-medium">
                          {isChapter3Completed ? 'ผ่านด่านแล้ว' : 'ยังไม่ผ่านบททดสอบ'}
                        </p>
                      </div>
                    </div>

                    <div className="bg-neutral-950/30 rounded-xl p-4 border border-wanna-border flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-neutral-400 block mb-1">คะแนนล่าสุด</span>
                        <span className="text-2xl font-formal font-bold text-wanna-gold">{chapter3Score}</span>
                        <span className="text-xs text-neutral-400 font-mono"> / 100 คะแนน</span>
                      </div>
                      <button
                        onClick={() => setIsChapter3Open(true)}
                        className="px-3.5 py-1.5 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0F0F0F] font-bold rounded-lg text-xs transition-all active:scale-95"
                      >
                        ฝึกอีกครั้ง
                      </button>
                    </div>
                  </div>
                )}

                {/* Progress Graph Box */}
                <div className="wanna-glass-panel wanna-panel-highlight wanna-progress-chart wanna-progress-pattern relative overflow-hidden rounded-3xl p-6 lg:col-span-2" style={{ minWidth: 0, maxWidth: '100%' }}>
                  <h3 className="font-formal text-lg font-bold text-wanna-gold mb-4 flex items-center gap-2">
                    <span className="w-8 h-8 rounded-full bg-wanna-gold/10 flex items-center justify-center text-wanna-gold">
                      <TrendingUp size={16} />
                    </span>
                    กราฟพัฒนาการ
                  </h3>
                  <ProgressChart history={learningHistory} chapters={chapterProgress} />
                </div>

                {/* History Detail Box */}
                <div className="wanna-glass-panel wanna-panel-highlight wanna-progress-pattern relative overflow-hidden rounded-3xl p-6 lg:col-span-2">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h3 className="font-formal flex items-center gap-2 text-lg font-bold text-wanna-gold">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-wanna-gold/10 text-wanna-gold">
                        <ClipboardList size={16} />
                      </span>
                      ประวัติการเรียนทั้งหมด
                    </h3>
                    {learningHistory.length > 10 && (
                      <button
                        type="button"
                        onClick={() => setShowAllHistory(current => !current)}
                        className="shrink-0 rounded-lg border border-wanna-gold/20 bg-wanna-gold/[0.06] px-3 py-1.5 text-[10px] font-bold text-wanna-gold transition hover:bg-wanna-gold/10"
                      >
                        {showAllHistory ? 'แสดง 10 รายการล่าสุด' : `ดูทั้งหมด ${learningHistory.length} รายการ`}
                      </button>
                    )}
                  </div>
                  <div className={`${showAllHistory ? 'max-h-[560px]' : 'max-h-[300px]'} space-y-3 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-wanna-gold/20`}>
                    {learningHistory.length === 0 ? (
                      <p className="text-xs text-neutral-500 text-center py-8">ยังไม่มีประวัติการเรียนรู้</p>
                    ) : (
                      (showAllHistory ? learningHistory : learningHistory.slice(0, 10)).map(item => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedHistoryActivity(item)}
                          className="flex w-full flex-col gap-1.5 rounded-xl border border-neutral-800 bg-neutral-900/50 p-3 text-left transition hover:border-wanna-gold/25 hover:bg-neutral-900/80"
                        >
                          <div className="flex justify-between items-start">
                            <span className="text-xs font-bold text-neutral-200">{item.title}</span>
                            <span className="text-[10px] text-neutral-500">
                              {new Date(item.timestamp).toLocaleDateString('th-TH', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}{' '}
                              {new Date(item.timestamp).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`text-[9px] px-2 py-0.5 rounded-full ${
                              item.type === 'practice' ? 'bg-purple-950/40 text-purple-400 border border-purple-500/30' :
                              item.type === 'theory' ? 'bg-blue-950/40 text-blue-400 border border-blue-500/30' :
'bg-rose-950/40 text-rose-400 border border-rose-500/30'
                            }`}>
                              {item.type === 'practice' ? 'ปฏิบัติ' : item.type === 'theory' ? 'ทฤษฎี' : 'ทดสอบ'}
                            </span>
                            {item.score !== undefined && (
                              <span className="text-[10px] text-wanna-gold font-medium">
                                คะแนน: {item.score}{item.maxScore ? `/${item.maxScore}` : ''}
                              </span>
                            )}
                            {item.durationSeconds !== undefined && item.durationSeconds > 0 && (
                              <span className="text-[10px] text-neutral-500">
                                เวลาเรียน {Math.floor(item.durationSeconds / 60)} นาที {item.durationSeconds % 60} วินาที
                              </span>
                            )}
                            <span className="ml-auto text-[9px] font-bold text-neutral-600">กดดูรายละเอียด</span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>

              </div>
            </motion.div>
          )}

          {activeTab === 'gestures' && (
            <motion.div
              key="gestures-tab"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="wanna-category-gestures space-y-6"
            >
              <div className="mx-auto mb-6 max-w-2xl text-center">
                <h2 className="font-formal text-2xl font-bold text-cyan-200 sm:text-3xl">คลังคำศัพท์ท่ารำไทย</h2>
                <p className="mt-2 text-sm leading-relaxed text-neutral-300 sm:text-base">เลือกอ่านวิธีจัดท่าและความหมาย ฝึกท่าพื้นฐานด้วยกล้องได้เมื่อติดตั้งโมเดลในเครื่อง</p>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
                <nav className="max-h-[720px] space-y-2 overflow-y-auto pr-1" aria-label="รายการท่ารำ">
                  {gestures.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedGesture(index)}
                      className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition ${selectedGesture === index ? 'border-cyan-300/70 bg-cyan-300/10 text-cyan-50' : 'border-wanna-border bg-wanna-card/85 text-neutral-400 hover:border-cyan-300/35 hover:text-cyan-100'}`}
                    >
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md bg-neutral-950">
                        <div className="grid h-full w-full place-items-center bg-[#372354] font-serif text-xl text-amber-200" aria-hidden="true">
                          {String(index + 1).padStart(2, '0')}
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-bold text-cyan-300">{item.category}</span>
                        <div className="truncate text-base font-bold">{item.name}</div>
                      </div>

                    </button>
                  ))}
                </nav>

                <section className="overflow-hidden rounded-lg border border-cyan-300/20 bg-wanna-card/95 shadow-xl">
                  <div className="grid min-h-[610px] md:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.2fr)]">
                    <div className="relative min-h-56 overflow-hidden bg-[#1c1230]">
                      <div className="study-plate">
                        <img src="/study/emblem.svg" alt="" />
                        <span>{selectedGestureItem.name}</span>
                      </div>
                      <span className="absolute left-3 top-3 rounded-md border border-cyan-300/30 bg-black/70 px-2.5 py-1.5 text-xs font-bold text-cyan-200">{selectedGestureItem.category}</span>
                    </div>

                    <div className="wanna-pattern-surface flex min-w-0 flex-col p-5 sm:p-6">
                      <div className="border-b border-wanna-border pb-4">
                        <h3 className="font-formal text-3xl font-bold text-neutral-100">{selectedGestureItem.name}</h3>
                        <p className="mt-2 text-base leading-relaxed text-neutral-300">{selectedGestureItem.meaning}</p>
                      </div>

                      <div className="min-h-0 flex-1 py-4">
                        <h4 className="mb-4 flex items-center gap-2 text-base font-bold text-cyan-200"><BookOpen size={18} /> วิธีจัดท่า</h4>
                        <ol className="space-y-2.5">
                          {selectedGestureItem.instructions.map((instruction, index) => (
                            <li key={`${selectedGestureItem.id}-${index}`} className="flex gap-3 text-sm leading-relaxed text-neutral-200 sm:text-base">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cyan-300/15 text-xs font-bold text-cyan-200">{index + 1}</span>
                              <span>{instruction}</span>
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-wanna-border pt-4">
                        {selectedGestureItem.category === 'เพลง' ? (
                          <p className="col-span-2 text-sm text-neutral-300">การรำประกอบเพลงต้องใช้เพลงและข้อมูลอ้างอิงที่ไม่ได้เผยแพร่ในชุดนี้</p>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setGlossaryAction({ gesture: selectedGestureItem, mode: 'practice' })}
                            className="wanna-button-practice col-span-2 flex h-12 items-center justify-center gap-2 rounded-lg bg-emerald-400 text-sm font-bold text-[#062f22] transition hover:bg-emerald-300"
                          >
                            <Sparkles size={15} /> {hasVision ? 'เตรียมฝึกท่ารำ' : 'วิธีเปิดใช้การฝึกด้วยกล้อง'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            </motion.div>
          )}

          {activeTab === 'minigames' && (
            <MiniGameHub
              onOpenRhythm={setGlossaryRhythmLevel}
              onOpenSequence={() => setIsGlossarySequenceOpen(true)}
              onOpenParty={() => setIsPartyModeOpen(true)}
            />
          )}

          {activeTab === 'settings' && (
            <motion.div
              key="settings-tab"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="max-w-xl mx-auto space-y-6"
            >
              <div className="text-center mb-8">
                <h2 className="font-formal text-xl sm:text-2xl font-bold text-wanna-gold">การตั้งค่าระบบ</h2>
                <p className="text-xs text-neutral-400 mt-1">
                  ปรับขนาดตัวอักษรและความละเอียดของกล้องให้เหมาะกับคุณ
                </p>
              </div>

              {developerAccount && developerDisplayVisible && (
                <DeveloperDashboard
                  session={session}
                  developerAccess={developerAccount}
                  classroomCode={classroomMembership?.status === 'active' ? classroomMembership.classroomCode : null}
                  onProgressChanged={onDeveloperProgressChanged}
                />
              )}

              {!session.isGuest && !hasActiveClassroomPlan
                && isCh1PostTestCompleted
                && isStep6Completed
                && isChapter3Completed
                && ch1PostTestScore !== null
                && normalizedChapter2PostScore !== null
                && chapter3Score !== null && (
                  <CertificateCenter
                    uid={session.uid}
                    email={session.email}
                    chapterScores={[
                      { chapter: 1, title: 'พื้นฐานและท่าตั้งวง', score: ch1PostTestScore },
                      { chapter: 2, title: 'ดนตรี จังหวะ และท่าจีบ', score: normalizedChapter2PostScore },
                      { chapter: 3, title: 'รำเพลงดวงจันทร์ขวัญฟ้า', score: chapter3Score },
                    ]}
                    onRetake={(chapter) => {
                      setActiveUnit(chapter);
                      if (chapter === 1) setIsCh1PostTestOpen(true);
                      else if (chapter === 2) setIsStep6Open(true);
                      else setIsCh3PostTestOpen(true);
                    }}
                  />
                )}

              {/* Camera Resolution Setting */}
              <div className="p-6 rounded-2xl border border-wanna-border bg-wanna-card space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-wanna-gold/10 border border-wanna-gold/20 flex items-center justify-center text-wanna-gold">
                    <Settings size={16} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-neutral-200">ความละเอียดกล้อง</h4>
                    <p className="text-[10px] text-neutral-500">เลือกคุณภาพกล้องสำหรับการประเมินท่ารำ</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: '480p', label: '480p', detail: 'ประหยัดทรัพยากร' },
                    { value: '720p', label: '720p', detail: 'ภาพคมชัดกว่า' },
                  ].map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => {
                        setCameraResolution(item.value);
                        try { localStorage.setItem('wanna_camera_resolution', item.value); } catch {}
                      }}
                      className={`rounded-xl border px-3 py-3 text-left transition-all ${
                        cameraResolution === item.value
                          ? 'bg-wanna-gold text-neutral-950 border-wanna-gold'
                          : 'bg-wanna-input text-neutral-400 border-wanna-border hover:border-wanna-gold hover:text-wanna-gold'
                      }`}
                    >
                      <span className="block text-sm font-bold">{item.label}</span>
                      <span className={`mt-0.5 block text-[10px] ${cameraResolution === item.value ? 'text-neutral-800' : 'text-neutral-500'}`}>{item.detail}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Font Size Setting */}
              <div className="p-6 rounded-2xl border border-wanna-border bg-wanna-card space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-wanna-gold/10 border border-wanna-gold/20 flex items-center justify-center text-wanna-gold">
                    <Type size={16} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-neutral-200">ขนาดตัวอักษร</h4>
                    <p className="text-[10px] text-neutral-500">ปรับขนาดข้อความทั้งระบบให้เหมาะกับการอ่าน</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {FONT_SIZE_OPTIONS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={fontSize === item.value}
                      onClick={() => setFontSize(item.value)}
                      className={`rounded-xl border px-3 py-3 text-left transition-all ${
                        fontSize === item.value
                          ? 'bg-wanna-gold text-neutral-950 border-wanna-gold'
                          : 'bg-wanna-input text-neutral-400 border-wanna-border hover:border-wanna-gold hover:text-wanna-gold'
                      }`}
                    >
                      <span className="block text-sm font-bold">{item.label}</span>
                      <span className={`mt-0.5 block text-[10px] ${fontSize === item.value ? 'text-neutral-800' : 'text-neutral-500'}`}>{item.detail}</span>
                    </button>
                  ))}
                </div>
              </div>

              {!session.isGuest && <>
              {/* Delete Account Setting */}
              <div className="p-6 rounded-2xl border border-red-900/30 bg-wanna-card space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-red-950/20 border border-red-900/30 flex items-center justify-center text-red-400">
                    <AlertCircle size={16} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-neutral-200">ลบบัญชีผู้เรียน</h4>
                    <p className="text-[10px] text-neutral-500">ลบบัญชีเข้าสู่ระบบ คะแนน ประวัติ และข้อมูลการเรียนจาก Firebase อย่างถาวร</p>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeletePassword('');
                      setDeleteAccountError(null);
                      setIsDeleteAccountOpen(true);
                    }}
                    className="w-full py-3 bg-red-600/10 hover:bg-red-600 border border-red-500/20 hover:border-red-600 text-red-400 hover:text-white text-xs font-bold rounded-xl transition-all shadow-sm active:scale-95 flex items-center justify-center gap-2 disabled:opacity-60 disabled:pointer-events-none"
                  >
                    ลบบัญชี
                  </button>
                </div>
              </div>
              </>}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <AnimatePresence>
        {isDeleteAccountOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          >
            <motion.form
              initial={{ scale: 0.96, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 12 }}
              onSubmit={(event) => {
                event.preventDefault();
                void handleDeleteAccount();
              }}
              className="w-full max-w-md rounded-2xl border border-red-900/45 bg-wanna-card p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-red-300">ยืนยันการลบบัญชี</h2>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-400">การลบจะนำบัญชี คะแนน ประวัติ เวลาเรียน และคำตอบทั้งหมดออกอย่างถาวร</p>
                </div>
                <button
                  type="button"
                  aria-label="ปิดหน้าต่างลบบัญชี"
                  onClick={() => setIsDeleteAccountOpen(false)}
                  className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200"
                >
                  <X size={18} />
                </button>
              </div>

              <label htmlFor="delete-account-password" className="mt-5 block text-xs font-bold text-neutral-300">รหัสผ่านปัจจุบัน</label>
              <input
                id="delete-account-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(event) => {
                  setDeletePassword(event.target.value);
                  setDeleteAccountError(null);
                }}
                className="mt-2 h-11 w-full rounded-lg border border-wanna-border bg-wanna-input px-3 text-sm text-neutral-100 outline-none focus:border-red-500/60"
                placeholder="กรอกรหัสผ่านเพื่อยืนยัน"
                disabled={isDeletingAccount}
              />

              {deleteAccountError && (
                <p className="mt-3 rounded-lg border border-red-900/40 bg-red-950/25 px-3 py-2 text-xs text-red-300">{deleteAccountError}</p>
              )}

              <div className="mt-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setIsDeleteAccountOpen(false)}
                  disabled={isDeletingAccount}
                  className="h-11 rounded-lg border border-wanna-border bg-wanna-input text-xs font-bold text-neutral-300"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isDeletingAccount || !deletePassword}
                  className="h-11 rounded-lg bg-red-600 text-xs font-bold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isDeletingAccount ? 'กำลังลบบัญชี...' : 'ลบบัญชีถาวร'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {glossaryAction?.mode === 'practice' && glossaryAction.gesture.practiceMode && (
        <Step3LessonPractice
          theme={glossaryAction.gesture.category === 'ตั้งวง' ? 'loykratong' : 'songkran'}
          practiceMode={glossaryAction.gesture.practiceMode}
          targetPose={glossaryAction.gesture.targetPose ?? 0}
          poseName={glossaryAction.gesture.name}
          refImage={glossaryAction.gesture.image}
          customPose={glossaryAction.gesture.customPose}
          stepId={`glossary-${glossaryAction.gesture.id}`}
          alreadyCompleted={false}
          session={session}
          onClose={() => setGlossaryAction(null)}
          onComplete={() => setGlossaryAction(null)}
        />
      )}

      {glossaryAction?.mode === 'test' && glossaryAction.gesture.practiceMode && glossaryAction.gesture.practiceMode !== 'custom' && (
        <Step6PostTest
          practicalOnly
          theme={glossaryAction.gesture.category === 'ตั้งวง' ? 'loykratong' : 'songkran'}
          theoryQuestions={[]}
          practicalPoses={[{ name: glossaryAction.gesture.name, targetPose: glossaryAction.gesture.targetPose ?? 0 }]}
          practiceMode={glossaryAction.gesture.practiceMode}
          unitNumber={0}
          unitLabel="พื้นที่ทดสอบอิสระ"
          practicalCountLabel="1 ท่าทาง"
          finalTitle="ทดสอบท่ารำเสร็จแล้ว"
          finalDescription="ผลครั้งนี้ใช้สำหรับฝึกส่วนตัวและจะไม่เปลี่ยนความคืบหน้าในบทเรียน"
          onClose={() => setGlossaryAction(null)}
          onComplete={() => setGlossaryAction(null)}
        />
      )}

      {glossaryAction?.mode === 'test'
        && glossaryAction.gesture.practiceMode === 'custom'
        && glossaryAction.gesture.customPose
        && (
          <Step6PostTest
            practicalOnly
            theme="songkran"
            theoryQuestions={[]}
            practicalPoses={[{ name: glossaryAction.gesture.name, targetPose: 0 }]}
            practiceMode="custom"
            customPose={glossaryAction.gesture.customPose}
            unitNumber={0}
            unitLabel="พื้นที่ทดสอบท่าของคุณครู"
            practicalCountLabel="1 ท่าทาง"
            finalTitle="ทดสอบท่ารำของคุณครูเสร็จแล้ว"
            finalDescription="ระบบได้ประเมินทักษะ ให้คะแนน และบันทึกประวัติการสอบของคุณเรียบร้อยแล้วค่ะ"
            session={session}
            onClose={() => setGlossaryAction(null)}
            onComplete={() => setGlossaryAction(null)}
          />
        )}

      {isGlossaryDanceOpen && (
        <Chapter3DancePractice
          variant="practice"
          stageTitle="พื้นที่ฝึกรำเพลงดวงจันทร์ขวัญฟ้า"
          onClose={() => setIsGlossaryDanceOpen(false)}
          onComplete={() => setIsGlossaryDanceOpen(false)}
        />
      )}

      {glossaryRhythmLevel !== null && (
        <Chapter2RhythmMiniGame
          levelIndex={glossaryRhythmLevel}
          onComplete={() => {}}
          onClose={() => setGlossaryRhythmLevel(null)}
        />
      )}

      {isGlossarySequenceOpen && (
        <Chapter3SequenceMiniGame
          onComplete={() => {}}
          onClose={() => setIsGlossarySequenceOpen(false)}
        />
      )}

      {isPartyModeOpen && (
        <PartyMode
          session={session}
          onClose={() => setIsPartyModeOpen(false)}
        />
      )}

      {theoryReview && (
        <PreTestQuiz
          questions={activeUnit === 1 ? CH1_POST_TEST : activeUnit === 2 ? CH2_POST_TEST : CH3_POST_TEST}
          chapterLabel={`บทที่ ${activeUnit}`}
          topicLabel={unitMeta.title}
          title="ทบทวนท้ายบท · ภาคทฤษฎี"
          instantFeedback
          allowSkip={false}
          onClose={() => setTheoryReview(false)}
          onComplete={score => {
            const total = [CH1_POST_TEST, CH2_POST_TEST, CH3_POST_TEST][activeUnit - 1].length;
            const nextScores = { ...reviewScores, [activeUnit]: scoreToPercent(score, total) };
            setReviewScores(nextScores);
            try { localStorage.setItem(`wanna_study_review_${userEmail}`, JSON.stringify(nextScores)); } catch {}
            logHistory(`บทที่ ${activeUnit}: ทบทวนภาคทฤษฎี`, 'test', score, total);
            setTheoryReview(false);
            setLockedNodeMessage(`คะแนนทบทวน ${score} จาก ${total} ข้อ ผลนี้ไม่รวมภาคปฏิบัติ`);
          }}
        />
      )}

      {/* CHAPTER 1 QUIZ */}
      {isCh1QuizOpen && (
        <PreTestQuiz
          theme="loykratong"
          questions={CH1_PRE_TEST}
          chapterLabel="บทที่ 1"
          topicLabel="ทำความรู้จักนาฏศิลป์ไทยและท่าทางการตั้งวง"
          onComplete={handleCh1QuizComplete}
          onSkip={handleCh1QuizSkip}
          onClose={() => setIsCh1QuizOpen(false)}
        />
      )}

      {/* CHAPTER 2 QUIZ */}
      {isQuizOpen && (
        <PreTestQuiz
          theme="songkran"
          questions={CH2_PRE_TEST}
          chapterLabel="บทที่ 2"
          topicLabel="ดนตรีและจังหวะในนาฏศิลป์ไทยและท่าทางการจีบ"
          onComplete={handleQuizComplete}
          onSkip={handleQuizSkip}
          onClose={() => setIsQuizOpen(false)}
        />
      )}

      {/* CHAPTER 1 LESSON */}
      {isCh1Step2Open && (
        <Step2LessonQuiz
          theme="loykratong"
          questions={CH1_LESSON_QUESTIONS}
          title="บทที่ 1: ความรู้พื้นฐานนาฏศิลป์ไทย"
          subtitle="ประวัติ ความหมาย และท่าตั้งวง"
          videoDescription="กรุณาศึกษาเนื้อหาประวัติความเป็นมาและสุนทรียะนาฏศิลป์เบื้องต้นให้จบก่อนปลดล็อกแบบทดสอบ"
          videoSrc={CHAPTER_1_LESSON_VIDEO_URL}
          quizSubjectLabel="วิชาประวัตินาฏศิลป์ไทย"
          resultTitle="การเรียนรู้บทที่ 1 สำเร็จแล้ว!"
          resultDescription='คุณได้ศึกษาและผ่านแบบทดสอบเรื่อง "ความหมายและที่มาของนาฏศิลป์ไทย" จนครบถ้วนแล้วค่ะ!'
          unlockMessage="ด่านฝึกตั้งวงบนได้รับการปลดล็อกแล้ว ไปฝึกปฏิบัติกับ AI ต่อได้เลยค่ะ!"
          videoStorageKey={`wanna_ch1_step_2_max_time_${session.email}`}
          alreadyCompleted={isCh1Step2Completed}
          onComplete={(score) => {
            setIsCh1Step2Completed(true);
            logHistory('บทที่ 1: ทฤษฎีนาฏศิลป์', 'theory', score, CH1_LESSON_QUESTIONS.length);
            try {
              localStorage.setItem(`wanna_ch1_step_2_completed_${session.email}`, 'true');
            } catch {}
          }}
          onClose={() => setIsCh1Step2Open(false)}
        />
      )}

      {/* CHAPTER 2 LESSON */}
      {isStep2Open && (
        <Step2LessonQuiz
          theme="songkran"
          questions={CH2_LESSON_QUESTIONS}
          title="บทที่ 2: ดนตรีและจังหวะในนาฏศิลป์ไทย"
          subtitle="ดนตรี จังหวะ หน้าทับ และท่าทางการจีบ"
          videoDescription="กรุณาศึกษาเนื้อหาดนตรี จังหวะ และหลักฟังก่อนทำทีหลังให้จบก่อนปลดล็อกแบบทดสอบ"
          videoSrc={CHAPTER_2_LESSON_VIDEO_URL}
          quizSubjectLabel="วิชาดนตรีและจังหวะในนาฏศิลป์ไทย"
          resultTitle="การเรียนรู้บทที่ 2 สำเร็จแล้ว!"
          resultDescription='คุณได้ศึกษาและผ่านแบบทดสอบเรื่อง "ดนตรีและจังหวะในนาฏศิลป์ไทย" จนครบถ้วนแล้วค่ะ!'
          unlockMessage={'มินิเกม "1 2 ฉิ่ง!" ได้รับการปลดล็อกแล้ว ไปฝึกจับจังหวะด่านแรกก่อนเริ่มภาคปฏิบัติได้เลยค่ะ!'}
          videoStorageKey={`wanna_ch2_step_2_max_time_${session.email}`}
          alreadyCompleted={isStep2Completed}
          onComplete={(score) => {
            setIsStep2Completed(true);
            logHistory('บทที่ 2: ทฤษฎีดนตรีและจังหวะ', 'theory', score, CH2_LESSON_QUESTIONS.length);
            setStep2HighScore(score);
            try {
              localStorage.setItem(`wanna_step_2_completed_${session.email}`, 'true');
              localStorage.setItem(`wanna_step_2_score_${session.email}`, score.toString());
            } catch (e) {
              console.error('Failed to save step 2 progress', e);
            }
          }}
          onClose={() => setIsStep2Open(false)}
        />
      )}

      {/* CHAPTER 1 PRACTICE - ตั้งวง */}
      {isCh1Step3Open && (
        <Step3LessonPractice
          theme="loykratong"
          practiceMode="wong"
          targetPose={0}
          poseName="ตั้งวงบน"
          refImage={upperwongImg}
          stepId="ch1-step-3"
          alreadyCompleted={isCh1Step3Completed}
          session={session}
          onClose={() => setIsCh1Step3Open(false)}
          onComplete={(stars) => {
            logHistory('บทที่ 1: ฝึกตั้งวงบน', 'practice', stars, 3);
            if (stars === 3) {
              setIsCh1Step3Completed(true);
              try { localStorage.setItem(`wanna_ch1_step_3_completed_${session.email}`, 'true'); } catch {}
            }
          }}
        />
      )}
      {isCh1Step4Open && (
        <Step3LessonPractice
          theme="loykratong"
          practiceMode="wong"
          targetPose={1}
          poseName="ตั้งวงกลาง"
          refImage={middlewongImg}
          stepId="ch1-step-4"
          alreadyCompleted={isCh1Step4Completed}
          session={session}
          onClose={() => setIsCh1Step4Open(false)}
          onComplete={(stars) => {
            logHistory('บทที่ 1: ฝึกตั้งวงกลาง', 'practice', stars, 3);
            if (stars === 3) {
              setIsCh1Step4Completed(true);
              try { localStorage.setItem(`wanna_ch1_step_4_completed_${session.email}`, 'true'); } catch {}
            }
          }}
        />
      )}
      {isCh1Step5Open && (
        <Step3LessonPractice
          theme="loykratong"
          practiceMode="wong"
          targetPose={2}
          poseName="ตั้งวงล่าง"
          refImage={bottomwongImg}
          stepId="ch1-step-5"
          alreadyCompleted={isCh1Step5Completed}
          session={session}
          onClose={() => setIsCh1Step5Open(false)}
          onComplete={(stars) => {
            logHistory('บทที่ 1: ฝึกตั้งวงล่าง', 'practice', stars, 3);
            if (stars === 3) {
              setIsCh1Step5Completed(true);
              try { localStorage.setItem(`wanna_ch1_step_5_completed_${session.email}`, 'true'); } catch {}
            }
          }}
        />
      )}

      {isCh1PostTestOpen && (
        <Step6PostTest
          theme="loykratong"
          theoryQuestions={CH1_POST_TEST}
          practicalPoses={[
            { name: 'ตั้งวงบน', targetPose: 0 },
            { name: 'ตั้งวงกลาง', targetPose: 1 },
            { name: 'ตั้งวงล่าง', targetPose: 2 },
          ]}
          practiceMode="wong"
          unitNumber={1}
          unitLabel="ด่านสุดท้ายประจำบทที่ 1"
          practicalCountLabel="3 ท่าทาง"
          finalTitle="จบบทเรียนบทที่ 1 สมบูรณ์แล้ว!"
          finalDescription="ขอแสดงความยินดีด้วยค่ะ! คุณผ่านทั้งแบบทดสอบภาคทฤษฎีและภาคปฏิบัติท่าตั้งวงครบแล้ว บทที่ 2 ได้รับการปลดล็อกแล้วค่ะ!"
          onClose={() => setIsCh1PostTestOpen(false)}
          onComplete={(score) => {
            const bestScore = Math.max(ch1PostTestScore ?? 0, score);
            setIsCh1PostTestCompleted(true);
            setCh1PostTestScore(bestScore);
            moveToNextAvailableChapter(1);
            logHistory('บทที่ 1: แบบทดสอบหลังเรียน', 'test', score, 100);
            try {
              localStorage.setItem(`wanna_ch1_posttest_completed_${session.email}`, 'true');
              localStorage.setItem(`wanna_ch1_posttest_score_${session.email}`, bestScore.toString());
            } catch {}
            setIsCh1PostTestOpen(false);
          }}
        />
      )}

      {/* CHAPTER 2 RHYTHM MINI-GAME */}
      {activeCh2RhythmLevel !== null && (
        <Chapter2RhythmMiniGame
          levelIndex={activeCh2RhythmLevel}
          onComplete={() => handleCh2RhythmLevelComplete(activeCh2RhythmLevel)}
          onClose={() => setActiveCh2RhythmLevel(null)}
        />
      )}

      {/* CHAPTER 2 JIB PRACTICE */}
      {isStep3Open && (
        <Step3LessonPractice
          theme="songkran"
          practiceMode="jib"
          targetPose={0}
          poseName="จีบหงาย"
          refImage={upjibImg}
          stepId="step-3"
          alreadyCompleted={isStep3Completed}
          session={session}
          onClose={() => setIsStep3Open(false)}
          onComplete={(stars) => {
            setStep3Score(stars);
            logHistory('บทที่ 2: ฝึกจีบหงาย', 'practice', stars, 3);
            if (stars === 3) {
              setIsStep3Completed(true);
              try {
                localStorage.setItem(`wanna_step_3_completed_${session.email}`, 'true');
                localStorage.setItem(`wanna_step_3_score_${session.email}`, stars.toString());
              } catch {}
            }
          }}
        />
      )}

      {isStep4Open && (
        <Step3LessonPractice
          theme="songkran"
          practiceMode="jib"
          targetPose={1}
          poseName="จีบปรกหน้า"
          refImage={facejibImg}
          stepId="step-4"
          alreadyCompleted={isStep4Completed}
          session={session}
          onClose={() => setIsStep4Open(false)}
          onComplete={(stars) => {
            setStep4Score(stars);
            logHistory('บทที่ 2: ฝึกจีบปรกหน้า', 'practice', stars, 3);
            if (stars === 3) {
              setIsStep4Completed(true);
              try {
                localStorage.setItem(`wanna_step_4_completed_${session.email}`, 'true');
                localStorage.setItem(`wanna_step_4_score_${session.email}`, stars.toString());
              } catch {}
            }
          }}
        />
      )}

      {isStep5Open && (
        <Step3LessonPractice
          theme="songkran"
          practiceMode="jib"
          targetPose={2}
          poseName="จีบข้าง"
          refImage={sidejibImg}
          stepId="step-5"
          alreadyCompleted={isStep5Completed}
          session={session}
          onClose={() => setIsStep5Open(false)}
          onComplete={(stars) => {
            setStep5Score(stars);
            logHistory('บทที่ 2: ฝึกจีบปรกข้าง', 'practice', stars, 3);
            if (stars === 3) {
              setIsStep5Completed(true);
              try {
                localStorage.setItem(`wanna_step_5_completed_${session.email}`, 'true');
                localStorage.setItem(`wanna_step_5_score_${session.email}`, stars.toString());
              } catch {}
            }
          }}
        />
      )}

      {isStep6PracticeOpen && (
        <Step3LessonPractice
          theme="songkran"
          practiceMode="jib"
          targetPose={3}
          poseName="จีบคว่ำ"
          refImage={downjibImg}
          stepId="step-6"
          alreadyCompleted={isStep6PracticeCompleted}
          session={session}
          onClose={() => setIsStep6PracticeOpen(false)}
          onComplete={(stars) => {
            setStep6PracticeScore(stars);
            logHistory('บทที่ 2: ฝึกจีบคว่ำ', 'practice', stars, 3);
            if (stars === 3) {
              setIsStep6PracticeCompleted(true);
              try {
                localStorage.setItem(`wanna_step_6_practice_completed_${session.email}`, 'true');
                localStorage.setItem(`wanna_step_6_practice_score_${session.email}`, stars.toString());
              } catch {}
            }
          }}
        />
      )}

      {isStep7PracticeOpen && (
        <Step3LessonPractice
          theme="songkran"
          practiceMode="jib"
          targetPose={4}
          poseName="จีบหลัง"
          refImage={behindjibImg}
          stepId="step-7"
          alreadyCompleted={isStep7PracticeCompleted}
          session={session}
          onClose={() => setIsStep7PracticeOpen(false)}
          onComplete={(stars) => {
            setStep7PracticeScore(stars);
            logHistory('บทที่ 2: ฝึกจีบส่งหลัง', 'practice', stars, 3);
            if (stars === 3) {
              setIsStep7PracticeCompleted(true);
              try {
                localStorage.setItem(`wanna_step_7_practice_completed_${session.email}`, 'true');
                localStorage.setItem(`wanna_step_7_practice_score_${session.email}`, stars.toString());
              } catch {}
            }
          }}
        />
      )}

      {isStep6Open && (
        <Step6PostTest
          theme="songkran"
          theoryQuestions={CH2_POST_TEST}
          practicalPoses={[
            { name: 'จีบหงาย', targetPose: 0 },
            { name: 'จีบปรกหน้า', targetPose: 1 },
            { name: 'จีบข้าง', targetPose: 2 },
            { name: 'จีบคว่ำ', targetPose: 3 },
            { name: 'จีบหลัง', targetPose: 4 },
          ]}
          practiceMode="jib"
          unitNumber={2}
          unitLabel="ด่านสุดท้ายประจำบทที่ 2"
          practicalCountLabel="5 ท่าทาง"
          finalTitle="จบบทเรียนบทที่ 2 สมบูรณ์แล้ว!"
          finalDescription="ขอแสดงความยินดีด้วยค่ะ! คุณผ่านทั้งแบบทดสอบภาคทฤษฎีเรื่องดนตรีและจังหวะ และภาคปฏิบัติท่าจีบครบทุกท่าแล้ว บทที่ 3 ได้รับการปลดล็อกแล้วค่ะ!"
          onClose={() => setIsStep6Open(false)}
          onComplete={(score) => {
            const bestScore = Math.max(normalizedChapter2PostScore ?? 0, score);
            setIsStep6Completed(true);
            setStep6Score(bestScore);
            moveToNextAvailableChapter(2);
            logHistory('บทที่ 2: แบบทดสอบหลังเรียน', 'test', score, 100);
            try {
              localStorage.setItem(`wanna_step_6_completed_${session.email}`, 'true');
              localStorage.setItem(`wanna_step_6_score_${session.email}`, bestScore.toString());
            } catch {}
            setIsStep6Open(false);
          }}
        />
      )}

      {isCh3PreTestOpen && ch3PreTestScore === null && (
        <PreTestQuiz
          theme="mixed"
          questions={CH3_PRE_TEST}
          chapterLabel="บทที่ 3"
          topicLabel="เพลงดวงจันทร์ขวัญฟ้าและการรำวงมาตรฐาน"
          onComplete={handleCh3PreTestComplete}
          onSkip={handleCh3PreTestSkip}
          onClose={() => setIsCh3PreTestOpen(false)}
        />
      )}

      {isCh3LessonOpen && (
        <Step2LessonQuiz
          theme="mixed"
          questions={CH3_LESSON_QUESTIONS}
          title="บทที่ 3: เรียนรู้การรำเพลงดวงจันทร์ขวัญฟ้า"
          subtitle="สังเกตท่ารำ จังหวะ การใช้มือ และการก้าวเท้า"
          videoDescription="ชมคลิปการรำต้นแบบให้จบ แล้วทำกิจกรรมทบทวนเพื่อเตรียมพร้อมก่อนฝึกทีละช่วง"
          quizSubjectLabel="เพลงดวงจันทร์ขวัญฟ้าและการรำวงมาตรฐาน"
          resultTitle="พร้อมเข้าสู่มินิเกมแล้ว!"
          resultDescription="คุณได้ชมการรำต้นแบบและทบทวนเนื้อหาบทที่ 3 ครบถ้วนแล้วค่ะ"
          unlockMessage={'มินิเกม "เรียงงงๆ จงถูกต้อง!" ได้รับการปลดล็อกแล้ว เล่นให้จบก่อนเริ่มฝึกรำช่วง 0-7 วินาทีค่ะ'}
          videoStorageKey={`wanna_ch3_step_2_max_time_${session.email}`}
          videoSrc={CHAPTER_3_LESSON_VIDEO_URL}
          alreadyCompleted={isCh3LessonCompleted}
          onComplete={(score) => {
            setIsCh3LessonCompleted(true);
            setCh3LessonScore(score);
            logHistory('บทที่ 3: แบบฝึกหัดระหว่างเรียน', 'theory', score, CH3_LESSON_QUESTIONS.length);
            try {
              localStorage.setItem(`wanna_ch3_step_2_completed_${session.email}`, 'true');
              localStorage.setItem(`wanna_ch3_step_2_score_${session.email}`, score.toString());
            } catch {}
          }}
          onClose={() => setIsCh3LessonOpen(false)}
        />
      )}

      {isCh3MinigameOpen && (
        <Chapter3SequenceMiniGame
          onClose={() => setIsCh3MinigameOpen(false)}
          onComplete={handleCh3MinigameComplete}
        />
      )}

      {activeCh3Practice && (
        <Chapter3DancePractice
          variant="practice"
          segmentDurationSeconds={activeCh3Practice.durationSeconds}
          stageTitle={`บทที่ 3: ${activeCh3Practice.title}`}
          onClose={() => setActiveCh3Practice(null)}
          onComplete={(score) => handleCh3PracticeComplete(activeCh3Practice, score)}
        />
      )}

      {isCh3PostTestOpen && (
        <PreTestQuiz
          theme="mixed"
          title="แบบทดสอบท้ายบท"
          instantFeedback
          questions={CH3_POST_TEST}
          chapterLabel="บทที่ 3"
          topicLabel="เพลงดวงจันทร์ขวัญฟ้าและการรำวงมาตรฐาน"
          onComplete={handleCh3TheoryComplete}
          onClose={() => setIsCh3PostTestOpen(false)}
        />
      )}

      {isChapter3Open && (
        <Chapter3DancePractice
          variant="exam"
          stageTitle="ด่านสอบบทที่ 3: รำเต็มเพลง"
          onClose={() => {
            setPendingCh3Theory(null);
            setIsChapter3Open(false);
          }}
          onComplete={handleCh3FinalDanceComplete}
        />
      )}

      <AnimatePresence>
        {preTestSummaryModal && preTestSummaryModal.isOpen && (
          <PreTestSummaryModal
            chapterNumber={preTestSummaryModal.chapterNumber}
            questions={preTestSummaryModal.questions}
            answers={preTestSummaryModal.answers}
            score={preTestSummaryModal.score}
            maxScore={preTestSummaryModal.maxScore}
            wasSkipped={preTestSummaryModal.wasSkipped}
            onClose={() => setPreTestSummaryModal(null)}
            onStartLesson={() => {
              const ch = preTestSummaryModal.chapterNumber;
              setPreTestSummaryModal(null);
              if (ch === 1) setIsCh1Step2Open(true);
              else if (ch === 2) setIsStep2Open(true);
              else if (ch === 3) setIsCh3LessonOpen(true);
            }}
            onViewDetailedReview={() => {
              const ch = preTestSummaryModal.chapterNumber;
              setPreTestSummaryModal(null);
              if (ch === 1) setShowCh1ReviewModal(true);
              else if (ch === 2) setShowReviewModal(true);
              else if (ch === 3) setShowCh3ReviewModal(true);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedHistoryActivity && (
          <ActivityHistoryModal
            activity={selectedHistoryActivity}
            onClose={() => setSelectedHistoryActivity(null)}
          />
        )}
        {showCh1ReviewModal && ch1UserAnswers !== null && ch1PreTestScore !== null && (
          <PreTestReviewModal
            chapterNumber={1}
            questions={CH1_PRE_TEST}
            answers={ch1UserAnswers}
            score={ch1PreTestScore}
            maxScore={ch1PreTestMaxScore}
            onClose={() => setShowCh1ReviewModal(false)}
          />
        )}
        {showReviewModal && userAnswers !== null && preTestScore !== null && (
          <PreTestReviewModal
            chapterNumber={2}
            questions={CH2_PRE_TEST}
            answers={userAnswers}
            score={preTestScore}
            maxScore={preTestMaxScore}
            onClose={() => setShowReviewModal(false)}
          />
        )}
        {showCh3ReviewModal && ch3UserAnswers !== null && ch3PreTestScore !== null && (
          <PreTestReviewModal
            chapterNumber={3}
            questions={CH3_PRE_TEST}
            answers={ch3UserAnswers}
            score={ch3PreTestScore}
            maxScore={ch3PreTestMaxScore}
            onClose={() => setShowCh3ReviewModal(false)}
          />
        )}
      </AnimatePresence>

      {/* QUIZ ANSWER KEY REVIEW MODAL ("เฉลยตอนจบ") */}
      <AnimatePresence>
        {showReviewModal && userAnswers !== null && false && (
          <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-4xl bg-wanna-card border border-wanna-border rounded-3xl p-6 md:p-8 shadow-2xl relative my-8"
            >
              {/* Close Button */}
              <button
                onClick={() => setShowReviewModal(false)}
                className="absolute top-4 right-4 p-2 rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-white transition-colors"
              >
                <X size={20} />
              </button>

              {/* Ceremony Header */}
              <div className="text-center pb-6 border-b border-wanna-border mb-6">
                <div className="inline-flex items-center gap-1.5 bg-wanna-gold/10 border border-wanna-gold/20 px-3 py-1 rounded-full text-xs font-bold text-wanna-gold mb-3">
                  <Award size={13} />
                  <span>ผลคะแนนและคำเฉลยแบบทดสอบ</span>
                </div>
                <h2 className="font-formal text-2xl sm:text-3xl font-bold text-neutral-100">
                  เฉลยแบบทดสอบก่อนเรียน (บทที่ 2)
                </h2>
                <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                  นี่คือรายละเอียดคำเฉลยนาฏศิลป์และผลการประเมินของคุณ
                </p>

                {/* Score badge */}
                <div className="mt-5 flex items-center justify-center gap-2">
                  <div className="bg-neutral-900 border border-wanna-border rounded-2xl px-6 py-3 flex items-center gap-4">
                    <span className="text-xs text-neutral-400 text-left block font-medium">
                      ผลสอบรวม:
                    </span>
                    <span className="text-3xl font-formal font-bold text-wanna-gold">
                      {preTestScore}
                    </span>
                    <span className="text-neutral-500 font-formal text-lg font-bold">/</span>
                    <span className="text-neutral-400 font-formal text-lg font-bold">10</span>
                    <span className="text-xs text-neutral-500 font-medium">คะแนน</span>
                  </div>
                </div>
              </div>

              {/* Review List of 10 questions */}
              <div className="space-y-6 max-h-[420px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-neutral-800">
                {CH2_PRE_TEST.map((q, idx) => {
                  const userAnswer = userAnswers![q.id];
                  const isCorrect = userAnswer === q.correctAnswer;

                  return (
                    <div
                      key={q.id}
                      className={`p-4 sm:p-5 rounded-2xl border transition-all ${
                        isCorrect
                          ? 'bg-emerald-950/5 border-emerald-900/30'
                          : 'bg-red-950/5 border-red-900/20'
                      }`}
                    >
                      <div className="flex justify-between items-start gap-3 mb-3">
                        <h4 className="font-formal text-sm sm:text-base font-bold text-neutral-100">
                          ข้อที่ {idx + 1}. {q.text}
                        </h4>
                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase shrink-0 ${
                          isCorrect
                            ? 'bg-emerald-900/30 text-emerald-400 border border-emerald-500/20'
                            : 'bg-red-900/30 text-red-400 border border-red-500/20'
                        }`}>
                          {isCorrect ? 'ถูกต้อง' : 'ไม่ถูกต้อง'}
                        </span>
                      </div>

                      {/* Display the choices */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                        {q.options.map((opt) => {
                          const isOptUserAnswer = opt.key === userAnswer;
                          const isOptCorrect = opt.key === q.correctAnswer;

                          let borderClass = 'border-neutral-800/60 bg-neutral-900/20';
                          let textClass = 'text-neutral-400';
                          let badge = '';

                          if (isOptCorrect) {
                            borderClass = 'border-emerald-600/40 bg-emerald-950/20';
                            textClass = 'text-emerald-300 font-semibold';
                            badge = ' (คำตอบที่ถูกต้อง)';
                          } else if (isOptUserAnswer) {
                            borderClass = 'border-red-600/30 bg-red-950/20';
                            textClass = 'text-red-400 font-semibold';
                            badge = ' (คำตอบที่คุณเลือก)';
                          }

                          return (
                            <div
                              key={opt.key}
                              className={`p-2.5 rounded-xl border text-xs flex items-center gap-2 ${borderClass} ${textClass}`}
                            >
                              <span className={`w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                isOptCorrect
                                  ? 'bg-emerald-500 text-neutral-950'
                                  : isOptUserAnswer
                                  ? 'bg-red-500 text-neutral-950'
                                  : 'bg-neutral-800 text-neutral-500'
                              }`}>
                                {opt.key}
                              </span>
                              <span className="leading-relaxed">
                                {opt.text}{badge}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Explanation box */}
                      <div className="mt-4 p-3 rounded-xl bg-neutral-900/60 border border-neutral-800/80 text-xs text-neutral-300 flex items-start gap-2">
                        <AlertCircle size={14} className="text-wanna-gold mt-0.5 shrink-0" />
                        <div>
                          <strong className="text-wanna-gold">เฉลย/คำอธิบาย:</strong> {q.explanation}
                        </div>
                      </div>

                    </div>
                  );
                })}
              </div>

              {/* Close Button at the bottom */}
              <div className="mt-6 pt-4 border-t border-wanna-border flex justify-end">
                <button
                  onClick={() => setShowReviewModal(false)}
                  className="px-6 py-2 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 font-bold rounded-xl text-xs transition-colors"
                >
                  ปิดหน้าต่างคำเฉลย
                </button>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CHAPTER 1 REVIEW MODAL */}
      <AnimatePresence>
        {showCh1ReviewModal && ch1UserAnswers !== null && false && (
          <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-4xl bg-wanna-card border border-wanna-border rounded-3xl p-6 md:p-8 shadow-2xl relative my-8"
            >
              <button
                onClick={() => setShowCh1ReviewModal(false)}
                className="absolute top-4 right-4 p-2 rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-white transition-colors"
              >
                <X size={20} />
              </button>
              <div className="text-center pb-6 border-b border-wanna-border mb-6">
                <div className="inline-flex items-center gap-1.5 bg-wanna-gold/10 border border-wanna-gold/20 px-3 py-1 rounded-full text-xs font-bold text-wanna-gold mb-3">
                  <Award size={13} />
                  <span>ผลคะแนนและคำเฉลยแบบทดสอบ</span>
                </div>
                <h2 className="font-formal text-2xl sm:text-3xl font-bold text-neutral-100">
                  เฉลยแบบทดสอบก่อนเรียน (บทที่ 1)
                </h2>
                <div className="mt-5 flex items-center justify-center gap-2">
                  <div className="bg-neutral-900 border border-wanna-border rounded-2xl px-6 py-3 flex items-center gap-4">
                    <span className="text-3xl font-formal font-bold text-wanna-gold">{ch1PreTestScore}</span>
                    <span className="text-neutral-400 font-bold">/ 10 คะแนน</span>
                  </div>
                </div>
              </div>
              <div className="space-y-6 max-h-[420px] overflow-y-auto pr-2">
                {CH1_PRE_TEST.map((q, idx) => {
                  const userAnswer = ch1UserAnswers![q.id];
                  const isCorrect = userAnswer === q.correctAnswer;
                  return (
                    <div key={q.id} className={`p-4 rounded-2xl border ${isCorrect ? 'border-emerald-900/30' : 'border-red-900/20'}`}>
                      <h4 className="font-formal text-sm font-bold text-neutral-100 mb-2">ข้อที่ {idx + 1}. {q.text}</h4>
                      <p className="text-xs text-neutral-400">{q.explanation}</p>
                    </div>
                  );
                })}
              </div>
              <div className="mt-6 pt-4 border-t border-wanna-border flex justify-end">
                <button onClick={() => setShowCh1ReviewModal(false)} className="px-6 py-2 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 font-bold rounded-xl text-xs">
                  ปิดหน้าต่างคำเฉลย
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Locked/Feedback Level Popups */}
      <AnimatePresence>
        {lockedNodeMessage && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-sm rounded-2xl border border-wanna-border bg-wanna-card p-6 shadow-2xl text-center"
            >
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-wanna-gold/10 border border-wanna-gold/20 text-wanna-gold mb-3.5">
                <Sparkles size={20} />
              </div>
              <h3 className="font-formal text-base font-bold text-neutral-200">ผลการทบทวนและคำแนะนำ</h3>
              <p className="text-xs text-neutral-400 mt-2.5 leading-relaxed">
                {lockedNodeMessage}
              </p>

              <button
                onClick={() => setLockedNodeMessage(null)}
                className="w-full mt-5 py-2 bg-wanna-gold hover:bg-wanna-gold-hover text-neutral-950 text-xs font-bold rounded-lg transition-all"
              >
                ตกลงค่ะ
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
