import { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Code2,
  FastForward,
  Loader2,
  Shuffle,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Unlock,
} from 'lucide-react';
import type { ActivityHistory, UserSession } from '../types';
import { flushProgress, replaceProgress } from '../services/progressService';
import DeveloperAccessManager from './DeveloperAccessManager';
import {
  isPrimaryDeveloperEmail,
  PRIMARY_DEVELOPER_EMAIL,
} from '../services/developerAccessService';
import {
  CH1_LESSON_QUESTIONS,
  CH1_POST_TEST,
  CH1_PRE_TEST,
  CH2_LESSON_QUESTIONS,
  CH2_POST_TEST,
  CH2_PRE_TEST,
  type AnswerKey,
  type LessonQuestion,
  type QuizQuestion,
} from '../data/chapterQuizzes';
import {
  CH3_LESSON_QUESTIONS,
  CH3_POST_TEST,
  CH3_PRE_TEST,
} from '../data/chapter3Curriculum';

export const DEVELOPER_EMAIL = PRIMARY_DEVELOPER_EMAIL;
export const DEVELOPER_DASHBOARD_RELEASE = 'developer-dashboard-v5';

const SETTINGS_RETURN_PREFIX = 'wanna_developer_return_to_settings_';

export function isDeveloperEmail(email: string | null | undefined): boolean {
  return isPrimaryDeveloperEmail(email);
}

export function consumeDeveloperSettingsReturn(email: string): boolean {
  try {
    const key = `${SETTINGS_RETURN_PREFIX}${email.toLowerCase()}`;
    const shouldReturn = sessionStorage.getItem(key) === 'true';
    if (shouldReturn) sessionStorage.removeItem(key);
    return shouldReturn;
  } catch {
    return false;
  }
}

interface ProgressWrite {
  prefix: string;
  value: string;
}

interface ProgressCheck {
  prefix: string;
  equals?: string;
  atLeast?: number;
}

interface DeveloperStage {
  id: string;
  label: string;
  writes: ProgressWrite[];
  completeWhen: ProgressCheck;
}

interface DeveloperChapter {
  chapter: 1 | 2 | 3;
  title: string;
  stages: DeveloperStage[];
}

const complete = (prefix: string): ProgressCheck => ({ prefix, equals: 'true' });
const present = (prefix: string): ProgressCheck => ({ prefix });
const write = (prefix: string, value: string | number): ProgressWrite => ({ prefix, value: String(value) });

const DEVELOPER_CHAPTERS: DeveloperChapter[] = [
  {
    chapter: 1,
    title: 'พื้นฐานและท่าตั้งวง',
    stages: [
      {
        id: 'ch1-pretest',
        label: 'แบบทดสอบก่อนเรียน',
        writes: [
          write('wanna_ch1_pretest_score_', CH1_PRE_TEST.length),
          write('wanna_ch1_pretest_max_score_', CH1_PRE_TEST.length),
        ],
        completeWhen: present('wanna_ch1_pretest_score_'),
      },
      {
        id: 'ch1-lesson',
        label: 'บทเรียนและแบบทดสอบ',
        writes: [write('wanna_ch1_step_2_completed_', 'true')],
        completeWhen: complete('wanna_ch1_step_2_completed_'),
      },
      {
        id: 'ch1-upper-wong',
        label: 'ฝึกตั้งวงบน',
        writes: [write('wanna_ch1_step_3_completed_', 'true')],
        completeWhen: complete('wanna_ch1_step_3_completed_'),
      },
      {
        id: 'ch1-middle-wong',
        label: 'ฝึกตั้งวงกลาง',
        writes: [write('wanna_ch1_step_4_completed_', 'true')],
        completeWhen: complete('wanna_ch1_step_4_completed_'),
      },
      {
        id: 'ch1-lower-wong',
        label: 'ฝึกตั้งวงล่าง',
        writes: [write('wanna_ch1_step_5_completed_', 'true')],
        completeWhen: complete('wanna_ch1_step_5_completed_'),
      },
      {
        id: 'ch1-posttest',
        label: 'แบบทดสอบหลังเรียน',
        writes: [
          write('wanna_ch1_posttest_completed_', 'true'),
          write('wanna_ch1_posttest_score_', 100),
        ],
        completeWhen: complete('wanna_ch1_posttest_completed_'),
      },
    ],
  },
  {
    chapter: 2,
    title: 'ดนตรี จังหวะ และท่าจีบ',
    stages: [
      {
        id: 'ch2-pretest',
        label: 'แบบทดสอบก่อนเรียน',
        writes: [
          write('wanna_ch2_pretest_score_', CH2_PRE_TEST.length),
          write('wanna_ch2_pretest_max_score_', CH2_PRE_TEST.length),
        ],
        completeWhen: present('wanna_ch2_pretest_score_'),
      },
      {
        id: 'ch2-lesson',
        label: 'บทเรียนและแบบทดสอบ',
        writes: [
          write('wanna_step_2_completed_', 'true'),
          write('wanna_step_2_score_', CH2_LESSON_QUESTIONS.length),
        ],
        completeWhen: complete('wanna_step_2_completed_'),
      },
      {
        id: 'ch2-rhythm-3',
        label: 'มินิเกม "1 2 ฉิ่ง!" · 3 ชั้น',
        writes: [write('wanna_ch2_rhythm_minigame_progress_', 1)],
        completeWhen: { prefix: 'wanna_ch2_rhythm_minigame_progress_', atLeast: 1 },
      },
      {
        id: 'ch2-rhythm-2',
        label: 'มินิเกม "1 2 ฉิ่ง!" · 2 ชั้น',
        writes: [write('wanna_ch2_rhythm_minigame_progress_', 2)],
        completeWhen: { prefix: 'wanna_ch2_rhythm_minigame_progress_', atLeast: 2 },
      },
      {
        id: 'ch2-rhythm-1',
        label: 'มินิเกม "1 2 ฉิ่ง!" · ชั้นเดียว',
        writes: [
          write('wanna_ch2_rhythm_minigame_progress_', 3),
          write('wanna_ch2_rhythm_minigame_completed_', 'true'),
        ],
        completeWhen: { prefix: 'wanna_ch2_rhythm_minigame_progress_', atLeast: 3 },
      },
      {
        id: 'ch2-up-jib',
        label: 'ฝึกจีบหงาย',
        writes: [
          write('wanna_step_3_completed_', 'true'),
          write('wanna_step_3_score_', 100),
        ],
        completeWhen: complete('wanna_step_3_completed_'),
      },
      {
        id: 'ch2-face-jib',
        label: 'ฝึกจีบปรกหน้า',
        writes: [
          write('wanna_step_4_completed_', 'true'),
          write('wanna_step_4_score_', 100),
        ],
        completeWhen: complete('wanna_step_4_completed_'),
      },
      {
        id: 'ch2-side-jib',
        label: 'ฝึกจีบปรกข้าง',
        writes: [
          write('wanna_step_5_completed_', 'true'),
          write('wanna_step_5_score_', 100),
        ],
        completeWhen: complete('wanna_step_5_completed_'),
      },
      {
        id: 'ch2-down-jib',
        label: 'ฝึกจีบคว่ำ',
        writes: [
          write('wanna_step_6_practice_completed_', 'true'),
          write('wanna_step_6_practice_score_', 100),
        ],
        completeWhen: complete('wanna_step_6_practice_completed_'),
      },
      {
        id: 'ch2-behind-jib',
        label: 'ฝึกจีบส่งหลัง',
        writes: [
          write('wanna_step_7_practice_completed_', 'true'),
          write('wanna_step_7_practice_score_', 100),
        ],
        completeWhen: complete('wanna_step_7_practice_completed_'),
      },
      {
        id: 'ch2-posttest',
        label: 'แบบทดสอบหลังเรียน',
        writes: [
          write('wanna_step_6_completed_', 'true'),
          write('wanna_step_6_score_', 100),
        ],
        completeWhen: complete('wanna_step_6_completed_'),
      },
    ],
  },
  {
    chapter: 3,
    title: 'รำเพลงดวงจันทร์ขวัญฟ้า',
    stages: [
      {
        id: 'ch3-pretest',
        label: 'แบบทดสอบก่อนเรียน',
        writes: [
          write('wanna_ch3_pretest_score_', CH3_PRE_TEST.length),
          write('wanna_ch3_pretest_max_score_', CH3_PRE_TEST.length),
        ],
        completeWhen: present('wanna_ch3_pretest_score_'),
      },
      {
        id: 'ch3-lesson',
        label: 'คลิปและกิจกรรมระหว่างเรียน',
        writes: [
          write('wanna_ch3_step_2_completed_', 'true'),
          write('wanna_ch3_step_2_score_', CH3_LESSON_QUESTIONS.length),
        ],
        completeWhen: complete('wanna_ch3_step_2_completed_'),
      },
      {
        id: 'ch3-sequence',
        label: 'มินิเกม "เรียงงงๆ จงถูกต้อง!"',
        writes: [write('wanna_ch3_minigame_completed_', 'true')],
        completeWhen: complete('wanna_ch3_minigame_completed_'),
      },
      {
        id: 'ch3-practice-7',
        label: 'ฝึกรำ 0–7 วินาที',
        writes: [write('wanna_ch3_practice_7_score_', 100)],
        completeWhen: { prefix: 'wanna_ch3_practice_7_score_', atLeast: 50 },
      },
      {
        id: 'ch3-practice-21',
        label: 'ฝึกรำ 0–21 วินาที',
        writes: [write('wanna_ch3_practice_21_score_', 100)],
        completeWhen: { prefix: 'wanna_ch3_practice_21_score_', atLeast: 50 },
      },
      {
        id: 'ch3-practice-49',
        label: 'ฝึกรำ 0–49 วินาที',
        writes: [write('wanna_ch3_practice_49_score_', 100)],
        completeWhen: { prefix: 'wanna_ch3_practice_49_score_', atLeast: 50 },
      },
      {
        id: 'ch3-practice-full',
        label: 'ฝึกรำเต็มเพลง',
        writes: [write('wanna_ch3_practice_full_score_', 100)],
        completeWhen: { prefix: 'wanna_ch3_practice_full_score_', atLeast: 50 },
      },
      {
        id: 'ch3-posttest',
        label: 'ด่านทดสอบท้ายบท',
        writes: [
          write('wanna_ch3_posttest_theory_score_', CH3_POST_TEST.length),
          write('wanna_ch3_exam_dance_score_', 100),
          write('wanna_ch3_posttest_score_', 100),
          write('wanna_ch3_score_', 100),
          write('wanna_ch3_posttest_completed_', 'true'),
          write('wanna_ch3_completed_', 'true'),
        ],
        completeWhen: complete('wanna_ch3_completed_'),
      },
    ],
  },
];

function progressKey(prefix: string, email: string): string {
  return `${prefix}${email}`;
}

function stageIsComplete(stage: DeveloperStage, email: string): boolean {
  try {
    const raw = localStorage.getItem(progressKey(stage.completeWhen.prefix, email));
    if (raw === null) return false;
    if (stage.completeWhen.equals !== undefined) return raw === stage.completeWhen.equals;
    if (stage.completeWhen.atLeast !== undefined) {
      const value = Number(raw);
      return Number.isFinite(value) && value >= stage.completeWhen.atLeast;
    }
    return true;
  } catch {
    return false;
  }
}

function chapterIsComplete(chapter: DeveloperChapter, email: string): boolean {
  return chapter.stages.every(stage => stageIsComplete(stage, email));
}

function stageIsUnlocked(chapterIndex: number, stageIndex: number, email: string): boolean {
  const earlierChaptersComplete = DEVELOPER_CHAPTERS
    .slice(0, chapterIndex)
    .every(chapter => chapterIsComplete(chapter, email));
  const earlierStagesComplete = DEVELOPER_CHAPTERS[chapterIndex].stages
    .slice(0, stageIndex)
    .every(stage => stageIsComplete(stage, email));
  return earlierChaptersComplete && earlierStagesComplete;
}

function collectWritesThrough(chapterIndex: number, stageCount: number): ProgressWrite[] {
  const writes: ProgressWrite[] = [];
  DEVELOPER_CHAPTERS.forEach((chapter, currentChapterIndex) => {
    if (currentChapterIndex < chapterIndex) {
      chapter.stages.forEach(stage => writes.push(...stage.writes));
    } else if (currentChapterIndex === chapterIndex) {
      chapter.stages.slice(0, stageCount).forEach(stage => writes.push(...stage.writes));
    }
  });
  return writes;
}

function setProgressValue(email: string, item: ProgressWrite): void {
  const key = progressKey(item.prefix, email);
  const current = localStorage.getItem(key);
  const currentNumber = current === null ? Number.NaN : Number(current);
  const nextNumber = Number(item.value);

  if (Number.isFinite(currentNumber) && Number.isFinite(nextNumber)) {
    localStorage.setItem(key, String(Math.max(currentNumber, nextNumber)));
    return;
  }
  if (current === 'true') return;
  localStorage.setItem(key, item.value);
}

type ScoreBand = 'low' | 'medium' | 'high' | 'random';

interface FlatDeveloperStage {
  chapterIndex: number;
  stageIndex: number;
  chapter: 1 | 2 | 3;
  chapterTitle: string;
  stage: DeveloperStage;
}

interface SimulatedScore {
  label: string;
  value: number;
  maxScore: number;
  kind: 'theory' | 'practice';
}

interface SimulatedProfilePreview {
  reachedStageId: string;
  reachedLabel: string;
  completedStageCount: number;
  scores: SimulatedScore[];
  activityCount: number;
  questionAnswerCount: number;
  totalLearningSeconds: number;
  sessionCount: number;
  progress: Record<string, string>;
}

const SCORE_BAND_OPTIONS: Array<{ value: ScoreBand; label: string; detail: string }> = [
  { value: 'low', label: 'ต่ำ', detail: 'เน้นคะแนนช่วงล่าง' },
  { value: 'medium', label: 'กลาง', detail: 'คะแนนระดับกลาง' },
  { value: 'high', label: 'สูง', detail: 'เน้นคะแนนช่วงสูง' },
  { value: 'random', label: 'คละ', detail: 'สุ่มต่ำถึงสูง' },
];

const FLAT_DEVELOPER_STAGES: FlatDeveloperStage[] = DEVELOPER_CHAPTERS.flatMap(
  (chapter, chapterIndex) => chapter.stages.map((stage, stageIndex) => ({
    chapterIndex,
    stageIndex,
    chapter: chapter.chapter,
    chapterTitle: chapter.title,
    stage,
  })),
);

type RandomSource = () => number;

interface SimulatedAnswerDetail {
  questionNumber: number;
  question: string;
  selectedAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  explanation: string;
}

type AssessmentDefinition =
  | {
      mode: 'quiz';
      questions: QuizQuestion[];
      scorePrefix?: string;
      answerPrefix?: string;
    }
  | {
      mode: 'lesson';
      questions: LessonQuestion[];
      scorePrefix?: string;
    };

function createRandomSource(seed: string): RandomSource {
  let value = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    value ^= seed.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return () => {
    value += 0x6D2B79F5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInteger(min: number, max: number, random: RandomSource = Math.random): number {
  return Math.floor(random() * (max - min + 1)) + min;
}

function scoreMaximum(prefix: string): number {
  if (prefix === 'wanna_ch1_pretest_score_') return CH1_PRE_TEST.length;
  if (prefix === 'wanna_ch2_pretest_score_') return CH2_PRE_TEST.length;
  if (prefix === 'wanna_ch3_pretest_score_') return CH3_PRE_TEST.length;
  if (prefix === 'wanna_step_2_score_') return CH2_LESSON_QUESTIONS.length;
  if (prefix === 'wanna_ch3_step_2_score_') return CH3_LESSON_QUESTIONS.length;
  if (prefix === 'wanna_ch3_posttest_theory_score_') return CH3_POST_TEST.length;
  return 100;
}

function scoreKind(prefix: string): 'theory' | 'practice' | null {
  if (!prefix.includes('score_') || prefix.includes('max_score_')) return null;
  if (
    prefix.includes('practice_')
    || prefix.includes('exam_dance_')
    || /^wanna_step_[345]_score_$/.test(prefix)
  ) return 'practice';
  return 'theory';
}

function scorePercentForBand(
  band: ScoreBand,
  kind: 'theory' | 'practice',
  random: RandomSource,
): number {
  const ranges: Record<ScoreBand, [number, number]> = kind === 'practice'
    ? {
        low: [50, 64],
        medium: [65, 84],
        high: [85, 100],
        random: [50, 100],
      }
    : {
        low: [20, 45],
        medium: [50, 79],
        high: [85, 100],
        random: [20, 100],
      };
  return randomInteger(...ranges[band], random);
}

function simulatedActivityType(stageId: string): ActivityHistory['type'] {
  if (stageId.includes('posttest')) return 'test';
  if (stageId.includes('pretest') || stageId.includes('lesson')) return 'quiz';
  if (
    stageId.includes('practice')
    || stageId.includes('jib')
    || stageId.includes('wong')
    || stageId.includes('rhythm')
    || stageId.includes('sequence')
  ) return 'practice';
  return 'theory';
}

function assessmentForStage(stageId: string): AssessmentDefinition | null {
  const assessments: Record<string, AssessmentDefinition> = {
    'ch1-pretest': {
      mode: 'quiz',
      questions: CH1_PRE_TEST,
      scorePrefix: 'wanna_ch1_pretest_score_',
      answerPrefix: 'wanna_ch1_pretest_answers_',
    },
    'ch1-lesson': { mode: 'lesson', questions: CH1_LESSON_QUESTIONS },
    'ch1-posttest': { mode: 'quiz', questions: CH1_POST_TEST, scorePrefix: 'wanna_ch1_posttest_score_' },
    'ch2-pretest': {
      mode: 'quiz',
      questions: CH2_PRE_TEST,
      scorePrefix: 'wanna_ch2_pretest_score_',
      answerPrefix: 'wanna_ch2_pretest_answers_',
    },
    'ch2-lesson': { mode: 'lesson', questions: CH2_LESSON_QUESTIONS, scorePrefix: 'wanna_step_2_score_' },
    'ch2-posttest': { mode: 'quiz', questions: CH2_POST_TEST, scorePrefix: 'wanna_step_6_score_' },
    'ch3-pretest': {
      mode: 'quiz',
      questions: CH3_PRE_TEST,
      scorePrefix: 'wanna_ch3_pretest_score_',
      answerPrefix: 'wanna_ch3_pretest_answers_',
    },
    'ch3-lesson': { mode: 'lesson', questions: CH3_LESSON_QUESTIONS, scorePrefix: 'wanna_ch3_step_2_score_' },
    'ch3-posttest': {
      mode: 'quiz',
      questions: CH3_POST_TEST,
      scorePrefix: 'wanna_ch3_posttest_theory_score_',
      answerPrefix: 'wanna_ch3_posttest_answers_',
    },
  };
  return assessments[stageId] ?? null;
}

function shuffledIndices(length: number, random: RandomSource): number[] {
  const indices = Array.from({ length }, (_, index) => index);
  for (let index = indices.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInteger(0, index, random);
    [indices[index], indices[swapIndex]] = [indices[swapIndex], indices[index]];
  }
  return indices;
}

function buildAssessmentAnswers(
  definition: AssessmentDefinition,
  correctCount: number,
  random: RandomSource,
): { details: SimulatedAnswerDetail[]; canonicalAnswers: Record<number, AnswerKey> | null } {
  const correctIndices = new Set(shuffledIndices(definition.questions.length, random).slice(0, correctCount));

  if (definition.mode === 'quiz') {
    const canonicalAnswers: Record<number, AnswerKey> = {};
    const details = definition.questions.map((question, index) => {
      const shouldBeCorrect = correctIndices.has(index);
      const wrongOptions = question.options.filter(option => option.key !== question.correctAnswer);
      const selectedKey = shouldBeCorrect
        ? question.correctAnswer
        : wrongOptions[randomInteger(0, wrongOptions.length - 1, random)].key;
      canonicalAnswers[question.id] = selectedKey;
      return {
        questionNumber: index + 1,
        question: question.text,
        selectedAnswer: `${selectedKey}. ${question.options.find(option => option.key === selectedKey)?.text ?? ''}`,
        correctAnswer: `${question.correctAnswer}. ${question.options.find(option => option.key === question.correctAnswer)?.text ?? ''}`,
        isCorrect: selectedKey === question.correctAnswer,
        explanation: question.explanation,
      };
    });
    return { details, canonicalAnswers };
  }

  return {
    canonicalAnswers: null,
    details: definition.questions.map((question, index) => {
      const correctOption = question.options.find(option => option.isCorrect) ?? question.options[0];
      const wrongOptions = question.options.filter(option => !option.isCorrect);
      const selectedOption = correctIndices.has(index)
        ? correctOption
        : wrongOptions[randomInteger(0, wrongOptions.length - 1, random)] ?? correctOption;
      return {
        questionNumber: index + 1,
        question: question.text,
        selectedAnswer: selectedOption.text,
        correctAnswer: correctOption.text,
        isCorrect: selectedOption.isCorrect,
        explanation: question.explanation,
      };
    }),
  };
}

function simulatedDurationSeconds(_type: ActivityHistory['type'], _stageId: string, random: RandomSource): number {
  // สุ่มเวลาเรียนแต่ละด่านให้อยู่ในช่วง 6 - 8 นาที (360 - 480 วินาที)
  return randomInteger(360, 480, random);
}

function buildSimulatedProfile(
  email: string,
  reachedStageId: string,
  theoryBand: ScoreBand,
  practiceBand: ScoreBand,
): SimulatedProfilePreview {
  const targetIndex = reachedStageId === 'none'
    ? -1
    : FLAT_DEVELOPER_STAGES.findIndex(item => item.stage.id === reachedStageId);
  const completed = targetIndex >= 0 ? FLAT_DEVELOPER_STAGES.slice(0, targetIndex + 1) : [];
  const baseWrites = targetIndex >= 0
    ? collectWritesThrough(completed[targetIndex].chapterIndex, completed[targetIndex].stageIndex + 1)
    : [];
  const random = createRandomSource(`${email}:${reachedStageId}:${Date.now()}:${Math.random()}`);
  const theoryBaseline = scorePercentForBand(theoryBand, 'theory', random);
  const practiceBaseline = scorePercentForBand(practiceBand, 'practice', random);
  const scoreByPrefix = new Map<string, SimulatedScore>();
  const writeByPrefix = new Map<string, ProgressWrite>();
  baseWrites.forEach(item => {
    const kind = scoreKind(item.prefix);
    if (!kind) {
      writeByPrefix.set(item.prefix, item);
      return;
    }
    const maxScore = scoreMaximum(item.prefix);
    const stageIndex = completed.findIndex(entry => entry.stage.writes.some(writeItem => writeItem.prefix === item.prefix));
    const progressTrend = completed.length <= 1 ? 0 : Math.round((stageIndex / (completed.length - 1)) * 6) - 3;
    const percent = Math.max(
      kind === 'practice' ? 50 : 1,
      Math.min(100, (kind === 'theory' ? theoryBaseline : practiceBaseline) + progressTrend + randomInteger(-4, 4, random)),
    );
    const value = Math.max(1, Math.min(maxScore, Math.round((percent / 100) * maxScore)));
    const stage = [...completed].reverse().find(entry => entry.stage.writes.some(writeItem => writeItem.prefix === item.prefix));
    scoreByPrefix.set(item.prefix, {
      label: stage?.stage.label ?? 'คะแนนจำลอง',
      value,
      maxScore,
      kind,
    });
    writeByPrefix.set(item.prefix, write(item.prefix, value));
  });

  const chapter3Theory = scoreByPrefix.get('wanna_ch3_posttest_theory_score_');
  const chapter3Dance = scoreByPrefix.get('wanna_ch3_exam_dance_score_');
  if (chapter3Theory && chapter3Dance) {
    const theoryPercent = Math.round((chapter3Theory.value / chapter3Theory.maxScore) * 100);
    const finalScore = Math.round((theoryPercent * 0.4) + (chapter3Dance.value * 0.6));
    for (const prefix of ['wanna_ch3_posttest_score_', 'wanna_ch3_score_']) {
      writeByPrefix.set(prefix, write(prefix, finalScore));
      scoreByPrefix.set(prefix, {
        label: 'คะแนนรวมท้ายบทที่ 3',
        value: finalScore,
        maxScore: 100,
        kind: 'theory',
      });
    }
  }

  const progress: Record<string, string> = {};
  writeByPrefix.forEach(item => {
    progress[progressKey(item.prefix, email)] = item.value;
  });

  const now = Date.now();
  const stageGroups: FlatDeveloperStage[][] = [];
  for (let index = 0; index < completed.length;) {
    const groupSize = Math.min(completed.length - index, randomInteger(1, 3, random));
    stageGroups.push(completed.slice(index, index + groupSize));
    index += groupSize;
  }
  const sessionHistory: Array<{ id: string; startedAt: number; lastActiveAt: number; durationSeconds: number }> = [];
  const activities: ActivityHistory[] = [];
  let questionAnswerCount = 0;
  let stageNumber = 0;
  let sessionStart = now - Math.max(2, stageGroups.length * 2) * 86400000;

  stageGroups.forEach((group, sessionIndex) => {
    if (sessionIndex > 0) sessionStart += randomInteger(1, 3, random) * 86400000;
    const sessionId = `developer-session-${now}-${sessionIndex}`;
    let sessionOffsetSeconds = randomInteger(60, 420, random);
    const sessionStartedAt = Math.min(sessionStart + randomInteger(8, 18, random) * 3600000, now - 3600000);

    group.forEach(entry => {
      const type = simulatedActivityType(entry.stage.id);
      const durationSeconds = simulatedDurationSeconds(type, entry.stage.id, random);
      const completedAt = Math.min(
        sessionStartedAt + ((sessionOffsetSeconds + durationSeconds) * 1000),
        now - 60000,
      );
      const stageScore = entry.stage.id === 'ch3-posttest'
        ? scoreByPrefix.get('wanna_ch3_posttest_score_')
        : entry.stage.writes
            .map(item => scoreByPrefix.get(item.prefix))
            .find(Boolean);
      const assessment = assessmentForStage(entry.stage.id);
      let activityScore = stageScore?.value ?? Math.max(1, Math.min(100,
        (type === 'practice' ? practiceBaseline : theoryBaseline) + randomInteger(-4, 4, random),
      ));
      let activityMaxScore = stageScore?.maxScore ?? 100;
      const details: Record<string, string | number | boolean> = {
        simulated: true,
        dataCompleteness: 'full',
        sessionId,
        startedAt: completedAt - (durationSeconds * 1000),
        completedAt,
      };

      if (assessment) {
        const storedAssessmentScore = assessment.scorePrefix
          ? scoreByPrefix.get(assessment.scorePrefix)
          : null;
        const assessmentPercent = storedAssessmentScore
          ? Math.round((storedAssessmentScore.value / storedAssessmentScore.maxScore) * 100)
          : Math.max(1, Math.min(100, theoryBaseline + randomInteger(-3, 3, random)));
        const correctCount = Math.max(0, Math.min(
          assessment.questions.length,
          Math.round((assessmentPercent / 100) * assessment.questions.length),
        ));
        const answerHistory = buildAssessmentAnswers(assessment, correctCount, random);
        questionAnswerCount += answerHistory.details.length;
        details.answerHistoryJson = JSON.stringify(answerHistory.details);
        details.questionCount = answerHistory.details.length;
        details.correctCount = correctCount;
        details.incorrectCount = answerHistory.details.length - correctCount;
        if (assessment.mode === 'quiz' && assessment.answerPrefix && answerHistory.canonicalAnswers) {
          progress[progressKey(assessment.answerPrefix, email)] = JSON.stringify(answerHistory.canonicalAnswers);
        }
        if (!stageScore) {
          activityScore = correctCount;
          activityMaxScore = assessment.questions.length;
        }
      } else {
        details.accuracyPercent = Math.round((activityScore / activityMaxScore) * 100);
        details.attemptCount = randomInteger(1, 3, random);
        details.feedback = activityScore / activityMaxScore >= 0.85
          ? 'ทำได้สม่ำเสมอและควบคุมจังหวะได้ดี'
          : activityScore / activityMaxScore >= 0.65
            ? 'ทำได้ตามเกณฑ์ มีบางช่วงที่ควรฝึกซ้ำ'
            : 'ผ่านเกณฑ์เบื้องต้นและควรฝึกซ้ำเพื่อเพิ่มความแม่นยำ';
      }

      activities.push({
        id: `developer-sim-${now}-${stageNumber}`,
        title: `บทที่ ${entry.chapter}: ${entry.stage.label}`,
        type,
        score: activityScore,
        maxScore: activityMaxScore,
        timestamp: completedAt,
        chapter: entry.chapter,
        stageId: entry.stage.id,
        durationSeconds,
        details,
      });
      stageNumber += 1;
      sessionOffsetSeconds += durationSeconds + randomInteger(120, 600, random);
    });

    const sessionLastActivity = activities.at(-1);
    const lastActiveAt = sessionLastActivity?.timestamp ?? sessionStartedAt;
    sessionHistory.push({
      id: sessionId,
      startedAt: sessionStartedAt,
      lastActiveAt,
      durationSeconds: Math.max(0, Math.round((lastActiveAt - sessionStartedAt) / 1000)),
    });
  });

  const activityByStage = new Map(activities.map(activity => [activity.stageId, activity]));
  const lessonWatchTimes: Array<[string, string]> = [
    ['ch1-lesson', 'wanna_ch1_step_2_max_time_'],
    ['ch2-lesson', 'wanna_ch2_step_2_max_time_'],
    ['ch3-lesson', 'wanna_ch3_step_2_max_time_'],
  ];
  lessonWatchTimes.forEach(([stageId, prefix]) => {
    const durationSeconds = activityByStage.get(stageId)?.durationSeconds;
    if (durationSeconds) progress[progressKey(prefix, email)] = String(Math.round(durationSeconds * 0.82));
  });

  const newestFirstActivities = [...activities].sort((a, b) => b.timestamp - a.timestamp);
  const totalLearningSeconds = activities.reduce((total, activity) => total + (activity.durationSeconds ?? 0), 0);
  const latestSession = sessionHistory.at(-1);
  const latestActivity = newestFirstActivities[0];

  progress[`wanna_history_${email}`] = JSON.stringify(newestFirstActivities);
  progress[`wanna_total_learning_seconds_${email}`] = String(totalLearningSeconds);
  progress[`wanna_session_count_${email}`] = String(sessionHistory.length);
  progress[`wanna_last_session_started_at_${email}`] = String(latestSession?.startedAt ?? now);
  progress[`wanna_last_session_seconds_${email}`] = String(latestSession?.durationSeconds ?? 0);
  progress[`wanna_last_activity_at_${email}`] = String(latestActivity?.timestamp ?? now);
  progress[`wanna_session_history_${email}`] = JSON.stringify(sessionHistory);
  try {
    const cameraResolution = localStorage.getItem('wanna_camera_resolution');
    const fontSize = localStorage.getItem('wanna_font_size');
    if (cameraResolution) progress.wanna_camera_resolution = cameraResolution;
    if (fontSize) progress.wanna_font_size = fontSize;
  } catch {}

  return {
    reachedStageId,
    reachedLabel: targetIndex >= 0
      ? `บทที่ ${completed[targetIndex].chapter} · ${completed[targetIndex].stage.label}`
      : 'ยังไม่เริ่มเรียน',
    completedStageCount: completed.length,
    scores: [...scoreByPrefix.values()],
    activityCount: newestFirstActivities.length,
    questionAnswerCount,
    totalLearningSeconds,
    sessionCount: sessionHistory.length,
    progress,
  };
}

interface DeveloperDashboardProps {
  session: UserSession;
  developerAccess: boolean;
  classroomCode?: string | null;
  onProgressChanged: () => void;
}

export default function DeveloperDashboard({
  session,
  developerAccess,
  classroomCode = null,
  onProgressChanged,
}: DeveloperDashboardProps) {
  const email = session.email ?? '';
  const [, setRevision] = useState(0);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [profileStageId, setProfileStageId] = useState('ch2-side-jib');
  const [theoryScoreBand, setTheoryScoreBand] = useState<ScoreBand>('high');
  const [practiceScoreBand, setPracticeScoreBand] = useState<ScoreBand>('low');
  const [profilePreview, setProfilePreview] = useState<SimulatedProfilePreview | null>(null);

  if (!developerAccess || !session.uid) return null;

  const completedStages = DEVELOPER_CHAPTERS.reduce(
    (total, chapter) => total + chapter.stages.filter(stage => stageIsComplete(stage, email)).length,
    0,
  );
  const totalStages = DEVELOPER_CHAPTERS.reduce((total, chapter) => total + chapter.stages.length, 0);
  const progressPercent = Math.round((completedStages / totalStages) * 100);
  const finalChapterIndex = DEVELOPER_CHAPTERS.length - 1;
  const finalChapter = DEVELOPER_CHAPTERS[finalChapterIndex];
  const everyStageUnlocked = stageIsUnlocked(
    finalChapterIndex,
    finalChapter.stages.length - 1,
    email,
  );

  const applyProgress = async (actionId: string, writes: ProgressWrite[], successMessage: string) => {
    if (busyAction || writes.length === 0) return;
    setBusyAction(actionId);
    setMessage(null);
    try {
      writes.forEach(item => setProgressValue(email, item));
      setRevision(revision => revision + 1);
      await flushProgress(session.uid!, email, classroomCode).catch(() => {});
      try {
        sessionStorage.setItem(`${SETTINGS_RETURN_PREFIX}${email.toLowerCase()}`, 'true');
      } catch {}
      setMessage(successMessage);
      onProgressChanged();
    } catch {
      setMessage('ไม่สามารถบันทึกความคืบหน้าได้ กรุณาลองอีกครั้ง');
    } finally {
      setBusyAction(null);
    }
  };

  const unlockEveryStage = () => {
    void applyProgress(
      'unlock-all',
      collectWritesThrough(finalChapterIndex, finalChapter.stages.length - 1),
      'ปลดล็อกทุกด่านแล้ว',
    );
  };

  const completeEveryStage = () => {
    void applyProgress(
      'complete-all',
      collectWritesThrough(finalChapterIndex, finalChapter.stages.length),
      'เพิ่มความคืบหน้าครบทุกด่านแล้ว',
    );
  };

  const generateProfilePreview = (
    stageId = profileStageId,
    theoryBand = theoryScoreBand,
    practiceBand = practiceScoreBand,
  ) => {
    setProfilePreview(buildSimulatedProfile(email, stageId, theoryBand, practiceBand));
    setMessage(null);
  };

  const randomizeEverything = () => {
    const stage = FLAT_DEVELOPER_STAGES[randomInteger(0, FLAT_DEVELOPER_STAGES.length - 1)].stage.id;
    const bands: ScoreBand[] = ['low', 'medium', 'high', 'random'];
    const theoryBand = bands[randomInteger(0, bands.length - 1)];
    const practiceBand = bands[randomInteger(0, bands.length - 1)];
    setProfileStageId(stage);
    setTheoryScoreBand(theoryBand);
    setPracticeScoreBand(practiceBand);
    generateProfilePreview(stage, theoryBand, practiceBand);
  };

  const confirmSimulatedProfile = async () => {
    if (!profilePreview || busyAction || !session.uid) return;
    setBusyAction('confirm-simulated-profile');
    setMessage(null);
    try {
      await replaceProgress(session.uid, email, profilePreview.progress, classroomCode);
      try {
        sessionStorage.setItem(`${SETTINGS_RETURN_PREFIX}${email.toLowerCase()}`, 'true');
      } catch {}
      setMessage(`สร้างโปรไฟล์จำลองถึง “${profilePreview.reachedLabel}” แล้ว`);
      onProgressChanged();
    } catch (profileError) {
      setMessage(profileError instanceof Error ? profileError.message : 'สร้างโปรไฟล์จำลองไม่สำเร็จ');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section
      data-developer-dashboard={DEVELOPER_DASHBOARD_RELEASE}
      className="overflow-hidden rounded-2xl border border-emerald-500/35 bg-[linear-gradient(145deg,rgba(6,78,59,0.2),rgba(16,18,23,0.96)_38%)] shadow-[0_18px_55px_rgba(0,0,0,0.2)]"
    >
      <div className="border-b border-emerald-500/20 px-5 py-5 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
              <Code2 size={19} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-emerald-200">Developer Dashboard</h3>
                <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-300">
                  Developer
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
                เพิ่มความคืบหน้าและปลดล็อกด่านของบัญชีนี้ ข้อมูลจะซิงก์กับ Firebase อัตโนมัติ
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/15 bg-black/25 px-3 py-2 text-[10px] text-neutral-400">
            <ShieldCheck size={14} className="text-emerald-300" />
            สิทธิ์เฉพาะบัญชี
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-bold text-neutral-300">ความคืบหน้ารวม</span>
            <span className="font-mono text-emerald-300">{completedStages}/{totalStages} ด่าน · {progressPercent}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-black/35">
            <div
              className="h-full rounded-full bg-[linear-gradient(90deg,#34d399,#f4d06f)] transition-[width] duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={unlockEveryStage}
            disabled={Boolean(busyAction) || everyStageUnlocked}
            className="flex h-11 items-center justify-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 text-xs font-bold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busyAction === 'unlock-all' ? <Loader2 size={15} className="animate-spin" /> : <Unlock size={15} />}
            ปลดล็อกทุกด่าน
          </button>
          <button
            type="button"
            onClick={completeEveryStage}
            disabled={Boolean(busyAction) || completedStages === totalStages}
            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 text-xs font-bold text-emerald-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busyAction === 'complete-all' ? <Loader2 size={15} className="animate-spin" /> : <FastForward size={15} />}
            เพิ่มความคืบหน้าครบทุกด่าน
          </button>
        </div>

        {message && (
          <p role="status" className="mt-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
            {message}
          </p>
        )}
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        <div className="rounded-xl border border-violet-400/25 bg-[linear-gradient(145deg,rgba(124,58,237,0.12),rgba(0,0,0,0.2))] p-4">
          <div className="flex items-start gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-violet-400/25 bg-violet-400/10 text-violet-300">
              <Sparkles size={17} />
            </div>
            <div>
              <h4 className="text-xs font-bold text-violet-200">ตัวสร้างโปรไฟล์ข้อมูลจำลอง</h4>
              <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
                เลือกด่านล่าสุดและแนวคะแนน แล้วสุ่มตัวอย่างก่อนกดยืนยัน ข้อมูลเดิมของบัญชีนี้จะถูกแทนที่เมื่อยืนยันเท่านั้น
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-[10px] font-bold text-neutral-400">เรียนถึงด่านไหนแล้ว</span>
              <select
                value={profileStageId}
                onChange={event => {
                  setProfileStageId(event.target.value);
                  setProfilePreview(null);
                }}
                className="h-11 w-full rounded-lg border border-white/10 bg-[#111318] px-3 text-xs text-neutral-200 outline-none focus:border-violet-400/40"
              >
                <option value="none">ยังไม่เริ่มเรียน</option>
                {DEVELOPER_CHAPTERS.map(chapter => (
                  <optgroup key={chapter.chapter} label={`บทที่ ${chapter.chapter} · ${chapter.title}`}>
                    {chapter.stages.map(stage => (
                      <option key={stage.id} value={stage.id}>{stage.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ['คะแนนทฤษฎี', theoryScoreBand, setTheoryScoreBand],
                ['คะแนนปฏิบัติ', practiceScoreBand, setPracticeScoreBand],
              ] as const).map(([label, selectedBand, setSelectedBand]) => (
                <div key={label}>
                  <span className="mb-1.5 block text-[10px] font-bold text-neutral-400">{label}</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SCORE_BAND_OPTIONS.map(option => (
                      <button
                        key={option.value}
                        type="button"
                        title={option.detail}
                        onClick={() => {
                          setSelectedBand(option.value);
                          setProfilePreview(null);
                        }}
                        className={`rounded-lg border px-2 py-2 text-[10px] font-bold transition ${
                          selectedBand === option.value
                            ? 'border-violet-400/35 bg-violet-400/15 text-violet-200'
                            : 'border-white/[0.07] bg-black/20 text-neutral-500 hover:text-neutral-300'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={randomizeEverything}
                disabled={Boolean(busyAction)}
                className="flex h-11 items-center justify-center gap-2 rounded-lg border border-violet-400/25 bg-violet-400/[0.07] px-3 text-xs font-bold text-violet-200 transition hover:bg-violet-400/12 disabled:opacity-40"
              >
                <Shuffle size={14} />
                สุ่มทั้งหมด
              </button>
              <button
                type="button"
                onClick={() => generateProfilePreview()}
                disabled={Boolean(busyAction)}
                className="flex h-11 items-center justify-center gap-2 rounded-lg bg-violet-400 px-3 text-xs font-bold text-violet-950 transition hover:bg-violet-300 disabled:opacity-40"
              >
                <SlidersHorizontal size={14} />
                สุ่มตามค่าที่กำหนด
              </button>
            </div>
          </div>

          {profilePreview && (
            <div className="mt-4 rounded-xl border border-violet-300/20 bg-black/30 p-4">
              <div className="flex items-center gap-2 text-violet-200">
                <BarChart3 size={15} />
                <p className="text-[11px] font-bold">ตัวอย่างก่อนยืนยัน</p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-4">
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-2.5">
                  <span className="block text-neutral-600">ด่านที่ผ่าน</span>
                  <span className="mt-1 block font-mono text-sm font-bold text-neutral-200">{profilePreview.completedStageCount}/{totalStages}</span>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-2.5">
                  <span className="block text-neutral-600">คำตอบรายข้อ</span>
                  <span className="mt-1 block font-mono text-sm font-bold text-neutral-200">{profilePreview.questionAnswerCount}</span>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-2.5">
                  <span className="block text-neutral-600">กิจกรรม/ครั้ง</span>
                  <span className="mt-1 block font-mono text-sm font-bold text-neutral-200">{profilePreview.activityCount}/{profilePreview.sessionCount}</span>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-2.5">
                  <span className="block text-neutral-600">เวลาเรียนรวม</span>
                  <span className="mt-1 block font-mono text-sm font-bold text-neutral-200">
                    {(profilePreview.totalLearningSeconds / 3600).toFixed(1)} ชม.
                  </span>
                </div>
              </div>
              <p className="mt-3 rounded-lg border border-white/[0.07] bg-black/20 px-3 py-2 text-[10px] text-neutral-400">
                ด่านล่าสุด: <span className="font-bold text-violet-200">{profilePreview.reachedLabel}</span>
              </p>
              {profilePreview.scores.length > 0 && (
                <div className="mt-3 max-h-36 space-y-1.5 overflow-y-auto pr-1">
                  {profilePreview.scores.map((score, index) => (
                    <div key={`${score.label}-${index}`} className="flex items-center justify-between gap-3 rounded-md bg-white/[0.03] px-2.5 py-1.5 text-[10px]">
                      <span className="min-w-0 truncate text-neutral-500">{score.label}</span>
                      <span className={`shrink-0 font-mono font-bold ${score.kind === 'practice' ? 'text-amber-300' : 'text-sky-300'}`}>
                        {score.value}/{score.maxScore}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => void confirmSimulatedProfile()}
                disabled={Boolean(busyAction)}
                className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 text-xs font-bold text-emerald-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busyAction === 'confirm-simulated-profile' ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                ยืนยันสร้างโปรไฟล์ข้อมูลจำลอง
              </button>
            </div>
          )}
        </div>

        <DeveloperAccessManager email={email} />

        {DEVELOPER_CHAPTERS.map((chapter, chapterIndex) => {
          const chapterCompleted = chapter.stages.filter(stage => stageIsComplete(stage, email)).length;
          const nextIncompleteIndex = chapter.stages.findIndex(stage => !stageIsComplete(stage, email));
          const chapterDone = nextIncompleteIndex === -1;
          return (
            <div key={chapter.chapter} className="rounded-xl border border-white/[0.07] bg-black/20 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-400">บทที่ {chapter.chapter}</p>
                  <h4 className="mt-1 text-sm font-bold text-neutral-200">{chapter.title}</h4>
                  <p className="mt-1 text-[10px] text-neutral-500">ผ่านแล้ว {chapterCompleted}/{chapter.stages.length} ด่าน</p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:w-auto">
                  <button
                    type="button"
                    disabled={Boolean(busyAction) || chapterDone}
                    onClick={() => void applyProgress(
                      `next-${chapter.chapter}`,
                      collectWritesThrough(chapterIndex, nextIncompleteIndex + 1),
                      `เพิ่มความคืบหน้าบทที่ ${chapter.chapter} อีก 1 ด่านแล้ว`,
                    )}
                    className="rounded-lg border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-[10px] font-bold text-emerald-200 transition hover:bg-emerald-400/10 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busyAction === `next-${chapter.chapter}` ? 'กำลังบันทึก...' : 'เพิ่ม 1 ด่าน'}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction) || chapterDone}
                    onClick={() => void applyProgress(
                      `chapter-${chapter.chapter}`,
                      collectWritesThrough(chapterIndex, chapter.stages.length),
                      `เพิ่มความคืบหน้าบทที่ ${chapter.chapter} ครบแล้ว`,
                    )}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] font-bold text-neutral-300 transition hover:border-emerald-400/25 hover:text-emerald-200 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busyAction === `chapter-${chapter.chapter}` ? 'กำลังบันทึก...' : 'ผ่านทั้งบท'}
                  </button>
                </div>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {chapter.stages.map((stage, stageIndex) => {
                  const completed = stageIsComplete(stage, email);
                  const unlocked = stageIsUnlocked(chapterIndex, stageIndex, email);
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      disabled={Boolean(busyAction) || unlocked}
                      onClick={() => void applyProgress(
                        `unlock-${stage.id}`,
                        collectWritesThrough(chapterIndex, stageIndex),
                        `ปลดล็อกด่าน “${stage.label}” แล้ว`,
                      )}
                      className={`flex min-h-12 items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition ${
                        completed
                          ? 'border-emerald-400/20 bg-emerald-400/[0.07]'
                          : unlocked
                            ? 'border-wanna-gold/20 bg-wanna-gold/[0.05]'
                            : 'border-white/[0.07] bg-black/15 hover:border-emerald-400/25'
                      } disabled:cursor-default`}
                    >
                      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${
                        completed
                          ? 'border-emerald-400/30 bg-emerald-400/15 text-emerald-300'
                          : unlocked
                            ? 'border-wanna-gold/30 bg-wanna-gold/10 text-wanna-gold'
                            : 'border-neutral-700 bg-neutral-900 text-neutral-500'
                      }`}>
                        {completed ? <CheckCircle2 size={13} /> : unlocked ? <Unlock size={12} /> : <ChevronRight size={13} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] font-bold text-neutral-300">{stage.label}</span>
                        <span className={`mt-0.5 block text-[9px] ${completed ? 'text-emerald-400' : unlocked ? 'text-wanna-gold' : 'text-neutral-600'}`}>
                          {completed ? 'ผ่านแล้ว' : unlocked ? 'เปิดใช้งานแล้ว' : 'กดเพื่อปลดล็อก'}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
