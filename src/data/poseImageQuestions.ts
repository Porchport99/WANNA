import type { AnswerKey, LessonQuestion, QuizQuestion, QuizOption } from './chapterQuizzes';

export interface DancePoseImage {
  name: string;
  image: string;
}

const OPTION_KEYS: AnswerKey[] = ['ก', 'ข', 'ค', 'ง'];

export const CHAPTER_1_POSES: DancePoseImage[] = [
  { name: 'ตั้งวงบน', image: '/refphoto/upperwong.png' },
  { name: 'ตั้งวงกลาง', image: '/refphoto/middlewong.png' },
  { name: 'ตั้งวงล่าง', image: '/refphoto/bottomwong.png' },
];

export const CHAPTER_2_POSES: DancePoseImage[] = [
  { name: 'จีบหงาย', image: '/refphoto/upjib.png' },
  { name: 'จีบปรกหน้า', image: '/refphoto/facejib.png' },
  { name: 'จีบข้าง', image: '/refphoto/sidejib.png' },
  { name: 'จีบคว่ำ', image: '/refphoto/downjib.png' },
  { name: 'จีบหลัง', image: '/refphoto/behindjib.png' },
];

export const CHAPTER_3_POSES: DancePoseImage[] = [
  { name: 'ช้างประสานงา', image: '/refphoto/chang-prasan-nga.jpg' },
  { name: 'จันทร์ทรงกลดแปลง', image: '/refphoto/chan-song-klot.jpg' },
];

function buildCandidates(
  pose: DancePoseImage,
  poseIndex: number,
  distractorPool: DancePoseImage[],
): { options: QuizOption[]; correctAnswer: AnswerKey } {
  const distractors = distractorPool.filter((candidate) => candidate.name !== pose.name);
  const rotatedDistractors = distractors
    .map((_, index) => distractors[(index + poseIndex) % distractors.length])
    .slice(0, 3);
  const correctIndex = poseIndex % OPTION_KEYS.length;
  const candidates = [...rotatedDistractors];
  candidates.splice(correctIndex, 0, pose);

  return {
    options: candidates.slice(0, 4).map((candidate, index) => ({
      key: OPTION_KEYS[index],
      text: 'เลือกภาพนี้',
      image: candidate.image,
      imageAlt: `ภาพท่ารำตัวเลือก ${OPTION_KEYS[index]}`,
    })),
    correctAnswer: OPTION_KEYS[correctIndex],
  };
}

export function createPoseQuizQuestions(
  startId: number,
  poses: DancePoseImage[],
  distractorPool: DancePoseImage[],
  prompt: (poseName: string) => string,
): QuizQuestion[] {
  return poses.map((pose, index) => {
    const { options, correctAnswer } = buildCandidates(pose, index, distractorPool);
    return {
      id: startId + index,
      text: prompt(pose.name),
      options,
      correctAnswer,
      explanation: `ภาพที่ถูกต้องคือท่า “${pose.name}” สังเกตระดับมือ ทิศทางฝ่ามือ และแนววงแขนให้ตรงกับท่าต้นแบบ`,
    };
  });
}

export function createPoseLessonQuestions(
  startId: number,
  poses: DancePoseImage[],
  distractorPool: DancePoseImage[],
  prompt: (poseName: string) => string,
): LessonQuestion[] {
  return poses.map((pose, index) => {
    const { options, correctAnswer } = buildCandidates(pose, index, distractorPool);
    return {
      id: startId + index,
      text: prompt(pose.name),
      options: options.map((option) => ({
        text: option.text,
        image: option.image,
        imageAlt: option.imageAlt,
        isCorrect: option.key === correctAnswer,
      })),
      explanation: `ภาพที่ถูกต้องคือท่า “${pose.name}” ให้จดจำตำแหน่งมือและแนวแขนจากภาพต้นแบบ`,
    };
  });
}

export const ALL_POSES = [
  ...CHAPTER_1_POSES,
  ...CHAPTER_2_POSES,
  ...CHAPTER_3_POSES,
];
