import type { AnswerKey } from '../data/chapterQuizzes';

export interface PreTestResult {
  score: number | null;
  answers: Record<number, AnswerKey> | null;
  maxScore: number | null;
}

type ChapterNumber = 1 | 2 | 3;

function normalizedKeys(chapter: ChapterNumber, email: string) {
  return {
    score: `wanna_ch${chapter}_pretest_score_${email}`,
    answers: `wanna_ch${chapter}_pretest_answers_${email}`,
    maxScore: `wanna_ch${chapter}_pretest_max_score_${email}`,
  };
}

function legacyChapter2Keys(email: string) {
  return {
    score: `wanna_pretest_score_${email}`,
    answers: `wanna_pretest_answers_${email}`,
  };
}

export function loadPreTestResult(chapter: ChapterNumber, email: string): PreTestResult {
  try {
    const keys = normalizedKeys(chapter, email);
    const legacy = chapter === 2 ? legacyChapter2Keys(email) : null;
    const rawScore = localStorage.getItem(keys.score) ?? (legacy ? localStorage.getItem(legacy.score) : null);
    const rawAnswers = localStorage.getItem(keys.answers) ?? (legacy ? localStorage.getItem(legacy.answers) : null);
    const answers = rawAnswers ? JSON.parse(rawAnswers) as Record<number, AnswerKey> : null;
    const storedMaxScore = Number(localStorage.getItem(keys.maxScore));
    const maxScore = Number.isFinite(storedMaxScore) && storedMaxScore > 0
      ? storedMaxScore
      : answers
        ? Object.keys(answers).length
        : null;

    if (chapter === 2 && legacy && rawScore !== null && localStorage.getItem(keys.score) === null) {
      localStorage.setItem(keys.score, rawScore);
      if (rawAnswers !== null) localStorage.setItem(keys.answers, rawAnswers);
      if (maxScore !== null) localStorage.setItem(keys.maxScore, String(maxScore));
    }

    return {
      score: rawScore === null ? null : Number.parseInt(rawScore, 10),
      answers,
      maxScore,
    };
  } catch {
    return { score: null, answers: null, maxScore: null };
  }
}

export function savePreTestResult(
  chapter: ChapterNumber,
  email: string,
  score: number,
  answers: Record<number, AnswerKey>,
  maxScore: number,
): void {
  const keys = normalizedKeys(chapter, email);
  localStorage.setItem(keys.score, String(score));
  localStorage.setItem(keys.answers, JSON.stringify(answers));
  localStorage.setItem(keys.maxScore, String(maxScore));
}
