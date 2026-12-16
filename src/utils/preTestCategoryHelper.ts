import type { AnswerKey, QuizQuestion } from '../data/chapterQuizzes';

export interface PreTestCategory {
  id: string;
  name: string;
  questionIds: number[];
  color: {
    barGradient: string;
    badgeBg: string;
    badgeBorder: string;
    badgeText: string;
    iconColor: string;
  };
}

export interface CategoryResult {
  category: PreTestCategory;
  totalQuestions: number;
  correctQuestions: number;
  percentage: number;
}

export interface NongWannaFeedback {
  image: string;
  alt: string;
  speechText: string;
  mood: 'praise' | 'encourage' | 'teach';
}

export const CHAPTER_PRE_TEST_CATEGORIES: Record<1 | 2 | 3, PreTestCategory[]> = {
  1: [
    {
      id: 'ch1-intro',
      name: 'รู้จักนาฏศิลป์ไทย',
      questionIds: [1, 2, 3, 4, 5, 6, 7],
      color: {
        barGradient: 'from-emerald-400 to-teal-300',
        badgeBg: 'bg-emerald-950/70',
        badgeBorder: 'border-emerald-400/40',
        badgeText: 'text-emerald-300',
        iconColor: 'text-emerald-400',
      },
    },
    {
      id: 'ch1-wong',
      name: 'ท่าตั้งวงพื้นฐาน',
      questionIds: [8, 9, 10, 11, 12, 13, 14, 15],
      color: {
        barGradient: 'from-purple-400 to-indigo-300',
        badgeBg: 'bg-purple-950/70',
        badgeBorder: 'border-purple-400/40',
        badgeText: 'text-purple-300',
        iconColor: 'text-purple-400',
      },
    },
  ],
  2: [
    {
      id: 'ch2-music',
      name: 'เข้าใจดนตรี',
      questionIds: [1],
      color: {
        barGradient: 'from-sky-400 to-cyan-300',
        badgeBg: 'bg-sky-950/70',
        badgeBorder: 'border-sky-400/40',
        badgeText: 'text-sky-300',
        iconColor: 'text-sky-400',
      },
    },
    {
      id: 'ch2-rhythm',
      name: 'จังหวะนาฏศิลป์ไทย',
      questionIds: [2, 3, 4],
      color: {
        barGradient: 'from-amber-400 to-yellow-300',
        badgeBg: 'bg-amber-950/70',
        badgeBorder: 'border-amber-400/40',
        badgeText: 'text-amber-300',
        iconColor: 'text-amber-400',
      },
    },
    {
      id: 'ch2-jib',
      name: 'ท่าจีบพื้นฐาน',
      questionIds: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      color: {
        barGradient: 'from-pink-400 to-rose-300',
        badgeBg: 'bg-pink-950/70',
        badgeBorder: 'border-pink-400/40',
        badgeText: 'text-pink-300',
        iconColor: 'text-pink-400',
      },
    },
  ],
  3: [
    {
      id: 'ch3-song',
      name: 'ความเข้าใจต่อเพลง',
      questionIds: [101, 102, 104, 107, 108, 110],
      color: {
        barGradient: 'from-indigo-400 to-blue-300',
        badgeBg: 'bg-indigo-950/70',
        badgeBorder: 'border-indigo-400/40',
        badgeText: 'text-indigo-300',
        iconColor: 'text-indigo-400',
      },
    },
    {
      id: 'ch3-dance',
      name: 'ความเข้าใจต่อการรำ',
      questionIds: [103, 105, 106, 109],
      color: {
        barGradient: 'from-teal-400 to-emerald-300',
        badgeBg: 'bg-teal-950/70',
        badgeBorder: 'border-teal-400/40',
        badgeText: 'text-teal-300',
        iconColor: 'text-teal-400',
      },
    },
  ],
};

/**
 * Calculates category breakdown results given questions and user answers.
 */
export function computePreTestCategoryResults(
  chapter: 1 | 2 | 3,
  questions: QuizQuestion[],
  answers: Record<number, AnswerKey>,
): CategoryResult[] {
  const categories = CHAPTER_PRE_TEST_CATEGORIES[chapter] ?? [];

  return categories.filter(cat => questions.some(q => cat.questionIds.includes(q.id))).map((cat) => {
    // Find all questions in the test that belong to this category
    const catQuestions = questions.filter((q) => cat.questionIds.includes(q.id));

    // If no exact match (e.g. pose questions added dynamically), fallback
    const effectiveQuestions = catQuestions.length > 0
      ? catQuestions
      : questions.filter((q) => cat.questionIds.some((id) => id === q.id));

    let correctCount = 0;
    effectiveQuestions.forEach((q) => {
      const userAnswer = answers[q.id];
      if (userAnswer && userAnswer === q.correctAnswer) {
        correctCount += 1;
      }
    });

    const total = effectiveQuestions.length > 0 ? effectiveQuestions.length : 1;
    const percentage = Math.round((correctCount / total) * 100);

    return {
      category: cat,
      totalQuestions: total,
      correctQuestions: correctCount,
      percentage,
    };
  });
}

/**
 * Generates 10 dynamic, smart, personalized Thai feedback variations from Nong Wanna
 * based on the user's category results.
 */
export function getNongWannaPreTestFeedback(
  categoryResults: CategoryResult[],
  overallScore: number,
  maxScore: number,
): NongWannaFeedback {
  if (!categoryResults || categoryResults.length === 0) {
    return {
      image: '/study/emblem.svg',
      alt: 'น้องวันนาให้คำแนะนำ',
      speechText: 'ยินดีต้อนรับสู่บทเรียนค่ะ เดี๋ยวเราไปเริ่มเรียนรู้และฝึกปฏิบัติไปด้วยกันนะคะ!',
      mood: 'encourage',
    };
  }

  // Sort categories by score percentage
  const sorted = [...categoryResults].sort((a, b) => b.percentage - a.percentage);
  const bestCategory = sorted[0];
  const lowestCategory = sorted[sorted.length - 1];

  const overallRatio = maxScore > 0 ? overallScore / maxScore : 0;
  const isPerfect = overallRatio === 1;
  const isVeryGood = overallRatio >= 0.75;
  const hasDistinctWeak = lowestCategory.percentage < 70 && lowestCategory.percentage < bestCategory.percentage;

  // 10 Smart contextual commentary templates
  if (isPerfect) {
    const perfectTemplates = [
      {
        image: '/study/emblem.svg',
        alt: 'น้องวันนาปรบมือชื่นชม',
        speechText: `สุดยอดมากเลยค่ะ! ทำคะแนนเต็ม 100% ทั้งเรื่อง${bestCategory.category.name} และทุกหมวดหมู่ มีพื้นฐานยอดเยี่ยมมาก ไปลุยบทเรียนต่อได้เลยค่ะ!`,
        mood: 'praise' as const,
      },
      {
        image: '/study/emblem.svg',
        alt: 'น้องวันนายินดีด้วย',
        speechText: `ว้าว! เก่งมากเลยค่ะ มีความรู้ความเข้าใจเรื่อง${bestCategory.category.name} อย่างแม่นยำครบถ้วน บทเรียนนี้จะช่วยให้คุณรำได้สง่างามยิ่งขึ้นแน่นอนค่ะ!`,
        mood: 'praise' as const,
      },
    ];
    return perfectTemplates[Math.floor(Math.random() * perfectTemplates.length)];
  }

  if (hasDistinctWeak) {
    const weakTemplates = [
      {
        image: '/study/emblem.svg',
        alt: 'น้องวันนาให้คำแนะนำ',
        speechText: `ดูเหมือนว่ายังเข้าใจเรื่อง${lowestCategory.category.name} ไม่ครบนะคะ และก็ยังเรียนเรื่อง${bestCategory.category.name} เพิ่มเติมได้อีก เดี๋ยวเราไปลุยในบทเรียนกันเลยค่ะ!`,
        mood: 'teach' as const,
      },
      {
        image: '/study/emblem.svg',
        alt: 'น้องวันนาให้กำลังใจ',
        speechText: `เยี่ยมยอดมากเลยค่ะ! ทำได้ดีในเรื่อง${bestCategory.category.name} แต่ยังสามารถเพิ่มเติมส่วน${lowestCategory.category.name} ได้นะคะ เดี๋ยวเราไปฝึกกันดีกว่า!`,
        mood: 'encourage' as const,
      },
      {
        image: '/study/emblem.svg',
        alt: 'น้องวันนาแนะแนวทาง',
        speechText: `เก่งมากเลยค่ะ มีพื้นฐานในเรื่อง${bestCategory.category.name} แน่นแล้ว แต่เรื่อง${lowestCategory.category.name} ยังมีเทคนิคสนุกๆ รออยู่ในบทเรียนนะคะ!`,
        mood: 'teach' as const,
      },
      {
        image: '/study/emblem.svg',
        alt: 'น้องวันนาเชิญชวนเข้าสู่บทเรียน',
        speechText: `ได้ลองสำรวจความรู้ตัวเองแล้วสุดยอดเลยค่ะ! เรื่อง${bestCategory.category.name} ทำได้ดีมาก ส่วนเรื่อง${lowestCategory.category.name} เดี๋ยววันนาจะพาไปฝึกให้คล่องเลยค่ะ!`,
        mood: 'encourage' as const,
      },
      {
        image: '/study/emblem.svg',
        alt: 'น้องวันนาให้คำแนะนำ',
        speechText: `ทำแบบทดสอบได้น่าชื่นชมมากค่ะ! จุดที่ยังเข้าใจเรื่อง${lowestCategory.category.name} ไม่ครบไม่ต้องกังวลนะคะ บทเรียนนี้จะช่วยเติมเต็มให้แน่นอนค่ะ!`,
        mood: 'teach' as const,
      },
      {
        image: '/study/emblem.svg',
        alt: 'น้องวันนาชื่นชม',
        speechText: `ว้าว! มีความรู้ความเข้าใจเรื่อง${bestCategory.category.name} เป็นอย่างดีเลยค่ะ ไปเสริมความแม่นยำเรื่อง${lowestCategory.category.name} ในด่านต่อไปกันนะคะ!`,
        mood: 'praise' as const,
      },
    ];
    return weakTemplates[Math.floor(Math.random() * weakTemplates.length)];
  }

  if (isVeryGood) {
    const goodTemplates = [
      {
        image: '/study/emblem.svg',
        alt: 'น้องวันนายินดีด้วย',
        speechText: `ยินดีด้วยที่ทำแบบทดสอบก่อนเรียนสำเร็จค่ะ! ความรู้เรื่อง${bestCategory.category.name} ยอดเยี่ยมมาก พร้อมไปต่อยอดในด่านถัดไปแล้วค่ะ!`,
        mood: 'praise' as const,
      },
      {
        image: '/study/emblem.svg',
        alt: 'น้องวันนาให้กำลังใจ',
        speechText: `น้องวันนาภูมิใจในความตั้งใจมากค่ะ! ทำคะแนนได้สวยในทุกหมวดเลย เดี๋ยวเราไปลุยฝึกท่ารำจริงกันต่อเลยนะคะ!`,
        mood: 'praise' as const,
      },
    ];
    return goodTemplates[Math.floor(Math.random() * goodTemplates.length)];
  }

  // Developing / Beginner templates
  const beginnerTemplates = [
    {
      image: '/study/emblem.svg',
      alt: 'น้องวันนาให้คำแนะนำอย่างอบอุ่น',
      speechText: `เริ่มต้นได้ดีมากเลยค่ะ! ถึงแม้เรื่อง${lowestCategory.category.name} จะยังตอบไม่ครบ แต่เราสามารถไปเรียนรู้เพิ่มเติมในบทเรียนได้สบายๆ เลยค่ะ!`,
      mood: 'teach' as const,
    },
    {
      image: '/study/emblem.svg',
      alt: 'น้องวันนาพร้อมพาไปฝึก',
      speechText: `สุดยอดเลยค่ะ! มีแววรำสวยแน่นอน เดี๋ยวเราไปทำความเข้าใจเรื่อง${lowestCategory.category.name} ให้กระจ่าง แล้วไปสนุกกับการรำกันนะคะ!`,
      mood: 'encourage' as const,
    },
  ];
  return beginnerTemplates[Math.floor(Math.random() * beginnerTemplates.length)];
}
