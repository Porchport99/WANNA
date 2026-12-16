import { motion } from 'motion/react';
import { Award, BookOpen, CheckCircle2, FileText, Sparkles, X } from 'lucide-react';

import type { AnswerKey, QuizQuestion } from '../data/chapterQuizzes';
import {
  computePreTestCategoryResults,
  getNongWannaPreTestFeedback,
} from '../utils/preTestCategoryHelper';

interface PreTestSummaryModalProps {
  chapterNumber: 1 | 2 | 3;
  questions: QuizQuestion[];
  answers: Record<number, AnswerKey>;
  score: number;
  maxScore: number;
  wasSkipped?: boolean;
  onClose: () => void;
  onStartLesson: () => void;
  onViewDetailedReview: () => void;
}

export default function PreTestSummaryModal({
  chapterNumber,
  questions,
  answers,
  score,
  maxScore,
  wasSkipped = false,
  onClose,
  onStartLesson,
  onViewDetailedReview,
}: PreTestSummaryModalProps) {
  const categoryResults = computePreTestCategoryResults(chapterNumber, questions, answers);
  const feedback = getNongWannaPreTestFeedback(categoryResults, score, maxScore);
  const totalPercent = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-md animate-fadeIn">
      <motion.div
        initial={{ scale: 0.94, opacity: 0, y: 15 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.94, opacity: 0, y: 15 }}
        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
        className="relative my-6 w-full max-w-3xl rounded-3xl border border-wanna-border/90 bg-wanna-card/95 p-6 shadow-2xl backdrop-blur-xl md:p-8"
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดหน้าต่างสรุปผล"
          className="absolute right-4 top-4 rounded-full p-2 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
        >
          <X size={20} />
        </button>

        {/* Header */}
        <div className="border-b border-wanna-border/80 pb-5 text-center">
          <div className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-wanna-gold/30 bg-wanna-gold/10 px-3.5 py-1 text-xs font-bold text-wanna-gold shadow-sm">
            <Sparkles size={14} className="animate-spin text-wanna-gold" />
            <span>ผลการประเมินความรู้ก่อนเรียน</span>
          </div>

          <h2 className="font-formal text-2xl font-bold text-neutral-100 sm:text-3xl">
            สรุปผลแบบทดสอบก่อนเรียน (บทที่ {chapterNumber})
          </h2>

          <p className="mt-1 text-xs leading-relaxed text-neutral-400">
            {wasSkipped
              ? 'คุณได้ข้ามแบบทดสอบก่อนเรียน ระบบพร้อมนำคุณเข้าสู่เนื้อหาบทเรียนแล้วค่ะ'
              : 'สำรวจจุดแข็งและเนื้อหาที่สามารถเรียนรู้เพิ่มเติมได้ในบทเรียนนี้'}
          </p>

          {/* Overall Score Banner */}
          {!wasSkipped && (
            <div className="mt-4 flex items-center justify-center gap-3">
              <div className="flex items-center gap-3.5 rounded-2xl border border-wanna-gold/30 bg-gradient-to-r from-neutral-900 via-neutral-900/90 to-neutral-900 px-6 py-2.5 shadow-lg">
                <div className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-wanna-gold" />
                  <span className="text-xs font-bold text-neutral-300">คะแนนรวม:</span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-formal text-2xl font-black text-wanna-gold">{score}</span>
                  <span className="text-sm font-bold text-neutral-500">/</span>
                  <span className="text-sm font-bold text-neutral-400">{maxScore}</span>
                  <span className="text-xs text-neutral-400">ข้อ</span>
                </div>
                <span className="rounded-lg bg-wanna-gold/20 px-2 py-0.5 text-xs font-black text-wanna-gold">
                  {totalPercent}%
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Category Breakdown (Large Progress Bars with Pastel Styling) */}
        {!wasSkipped && (
          <div className="my-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                ผลประเมินแยกตามหมวดหมู่เนื้อหา
              </h3>
              <span className="text-[11px] text-neutral-500">
                วิเคราะห์ความเข้าใจรายหัวข้อ
              </span>
            </div>

            <div className="space-y-3.5">
              {categoryResults.map((result, index) => {
                const { category, correctQuestions, totalQuestions, percentage } = result;
                return (
                  <div
                    key={category.id}
                    className="rounded-2xl border border-white/10 bg-neutral-900/60 p-3.5 sm:p-4 transition-all hover:border-white/20"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border text-xs font-black ${category.color.badgeBg} ${category.color.badgeBorder} ${category.color.badgeText}`}>
                          {index + 1}
                        </span>
                        <span className="font-formal text-sm sm:text-base font-bold text-neutral-100">
                          {category.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-neutral-400">
                          ตอบถูก {correctQuestions}/{totalQuestions} ข้อ
                        </span>
                        <span className={`rounded-md border px-2 py-0.5 text-xs font-black shadow-sm ${category.color.badgeBg} ${category.color.badgeBorder} ${category.color.badgeText}`}>
                          {percentage}%
                        </span>
                      </div>
                    </div>

                    {/* Big Progress Bar */}
                    <div className="relative h-5 sm:h-6 w-full overflow-hidden rounded-full border border-white/10 bg-neutral-950/80 p-0.5 shadow-inner">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.max(percentage, 3)}%` }}
                        transition={{ duration: 0.8, delay: 0.15 * index, ease: 'easeOut' }}
                        className={`h-full rounded-full bg-gradient-to-r ${category.color.barGradient} shadow-md flex items-center justify-end pr-2`}
                      >
                        {percentage >= 25 && (
                          <span className="text-[10px] font-black text-neutral-950 select-none">
                            {percentage}%
                          </span>
                        )}
                      </motion.div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Nong Wanna Dynamic AI Commentary & Advice Box */}
        <div className="my-5 overflow-hidden rounded-2xl border border-wanna-border/80 bg-gradient-to-r from-[#141414] to-[#1a1813] p-4 sm:p-5 shadow-inner">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
            {/* Mascot Image */}
            <div className="relative shrink-0">
              <div className="h-16 w-16 sm:h-20 sm:w-20 overflow-hidden rounded-full border-2 border-wanna-gold/50 bg-neutral-900 p-1 shadow-lg">
                <img
                  src={feedback.image}
                  alt=""
                  className="h-full w-full object-contain"
                />
              </div>
              <span className="absolute -bottom-1 -right-1 rounded-full border border-wanna-gold/40 bg-neutral-950 px-1.5 py-0.5 text-[9px] font-bold text-wanna-gold shadow">
                น้องวันนา
              </span>
            </div>

            {/* Speech Bubble */}
            <div className="flex-1 text-center sm:text-left">
              <div className="mb-1 inline-flex items-center gap-1 text-[11px] font-bold text-wanna-gold">
                <CheckCircle2 size={13} className="text-wanna-gold" />
                <span>คำแนะนำสำหรับการเรียนบทนี้:</span>
              </div>
              <p className="font-sans text-xs sm:text-sm font-medium leading-relaxed text-neutral-200">
                "{feedback.speechText}"
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-col-reverse sm:flex-row items-center justify-between gap-3 border-t border-wanna-border/80 pt-4">
          <button
            type="button"
            onClick={onViewDetailedReview}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-neutral-700 bg-neutral-800/90 px-5 py-3 text-xs font-bold text-neutral-200 transition-all hover:border-wanna-gold/50 hover:bg-neutral-700 hover:text-white"
          >
            <FileText size={15} className="text-wanna-gold" />
            <span>ดูผลลัพธ์และเฉลยละเอียด</span>
          </button>

          <button
            type="button"
            onClick={onStartLesson}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-wanna-gold px-7 py-3 text-xs font-bold uppercase tracking-wider text-neutral-950 shadow-lg transition-all hover:bg-wanna-gold-hover active:scale-95"
          >
            <BookOpen size={16} />
            <span>เข้าสู่บทเรียน</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
