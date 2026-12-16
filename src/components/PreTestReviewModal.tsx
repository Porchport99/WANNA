import { motion } from 'motion/react';
import { AlertCircle, Award, X } from 'lucide-react';

import type { AnswerKey, QuizQuestion } from '../data/chapterQuizzes';

interface PreTestReviewModalProps {
  chapterNumber: 1 | 2 | 3;
  questions: QuizQuestion[];
  answers: Record<number, AnswerKey>;
  score: number;
  maxScore: number;
  onClose: () => void;
}

export default function PreTestReviewModal({
  chapterNumber,
  questions,
  answers,
  score,
  maxScore,
  onClose,
}: PreTestReviewModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-4">
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="relative my-8 w-full max-w-4xl rounded-3xl border border-wanna-border bg-wanna-card p-6 shadow-2xl md:p-8"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดหน้าต่างคำเฉลย"
          className="absolute right-4 top-4 rounded-full p-2 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
        >
          <X size={20} />
        </button>

        <div className="mb-6 border-b border-wanna-border pb-6 text-center">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-wanna-gold/20 bg-wanna-gold/10 px-3 py-1 text-xs font-bold text-wanna-gold">
            <Award size={13} />
            <span>ประวัติคำตอบและคำเฉลย</span>
          </div>
          <h2 className="font-formal text-2xl font-bold text-neutral-100 sm:text-3xl">
            แบบทดสอบก่อนเรียน (บทที่ {chapterNumber})
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-neutral-400">
            ตรวจสอบคำตอบที่เลือก ผลถูกผิด และคำอธิบายของทุกข้อ
          </p>
          <div className="mt-5 flex items-center justify-center">
            <div className="flex items-center gap-3 rounded-2xl border border-wanna-border bg-neutral-900 px-6 py-3">
              <span className="text-xs font-medium text-neutral-400">ผลสอบรวม</span>
              <span className="font-formal text-3xl font-bold text-wanna-gold">{score}</span>
              <span className="font-formal text-lg font-bold text-neutral-500">/</span>
              <span className="font-formal text-lg font-bold text-neutral-400">{maxScore}</span>
              <span className="text-xs font-medium text-neutral-500">คะแนน</span>
            </div>
          </div>
        </div>

        <div className="max-h-[55vh] space-y-6 overflow-y-auto pr-2">
          {questions.map((question, index) => {
            const userAnswer = answers[question.id];
            const isAnswered = userAnswer !== undefined;
            const isCorrect = userAnswer === question.correctAnswer;
            const hasImages = question.options.some((option) => option.image);

            return (
              <div
                key={question.id}
                className={`rounded-2xl border p-4 sm:p-5 ${
                  !isAnswered
                    ? 'border-neutral-700/60 bg-neutral-900/20'
                    : isCorrect
                      ? 'border-emerald-900/30 bg-emerald-950/5'
                      : 'border-red-900/20 bg-red-950/5'
                }`}
              >
                <div className="mb-3 flex items-start justify-between gap-3">
                  <h4 className="font-formal text-sm font-bold text-neutral-100 sm:text-base">
                    ข้อที่ {index + 1}. {question.text}
                  </h4>
                  <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                    !isAnswered
                      ? 'border-neutral-700 bg-neutral-800 text-neutral-400'
                      : isCorrect
                        ? 'border-emerald-500/20 bg-emerald-900/30 text-emerald-400'
                        : 'border-red-500/20 bg-red-900/30 text-red-400'
                  }`}>
                    {!isAnswered ? 'ไม่ได้ตอบในครั้งเดิม' : isCorrect ? 'ถูกต้อง' : 'ไม่ถูกต้อง'}
                  </span>
                </div>

                <div className={hasImages ? 'grid grid-cols-2 gap-2 sm:grid-cols-4' : 'grid grid-cols-1 gap-2 sm:grid-cols-2'}>
                  {question.options.map((option) => {
                    const isUserAnswer = option.key === userAnswer;
                    const isCorrectAnswer = option.key === question.correctAnswer;
                    const borderClass = isCorrectAnswer
                      ? 'border-emerald-600/40 bg-emerald-950/20'
                      : isUserAnswer
                        ? 'border-red-600/30 bg-red-950/20'
                        : 'border-neutral-800/60 bg-neutral-900/20';
                    const textClass = isCorrectAnswer
                      ? 'text-emerald-300'
                      : isUserAnswer
                        ? 'text-red-400'
                        : 'text-neutral-400';

                    return (
                      <div key={option.key} className={`overflow-hidden rounded-xl border text-xs ${borderClass} ${textClass}`}>
                        {option.image && (
                          <img
                            src={option.image}
                            alt={option.imageAlt ?? `ภาพท่ารำตัวเลือก ${option.key}`}
                            className="aspect-[4/5] w-full object-cover"
                          />
                        )}
                        <div className="flex items-center gap-2 p-2.5">
                          <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${
                            isCorrectAnswer
                              ? 'bg-emerald-500 text-neutral-950'
                              : isUserAnswer
                                ? 'bg-red-500 text-neutral-950'
                                : 'bg-neutral-800 text-neutral-500'
                          }`}>
                            {option.key}
                          </span>
                          <span className="leading-relaxed">
                            {option.text}
                            {isCorrectAnswer ? ' (คำตอบที่ถูกต้อง)' : isUserAnswer ? ' (คำตอบที่คุณเลือก)' : ''}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 flex items-start gap-2 rounded-xl border border-neutral-800/80 bg-neutral-900/60 p-3 text-xs text-neutral-300">
                  <AlertCircle size={14} className="mt-0.5 shrink-0 text-wanna-gold" />
                  <div>
                    <strong className="text-wanna-gold">เฉลย/คำอธิบาย:</strong> {question.explanation}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex justify-end border-t border-wanna-border pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-neutral-700 bg-neutral-800 px-6 py-2 text-xs font-bold text-neutral-200 transition-colors hover:bg-neutral-700"
          >
            ปิดหน้าต่างคำเฉลย
          </button>
        </div>
      </motion.div>
    </div>
  );
}
