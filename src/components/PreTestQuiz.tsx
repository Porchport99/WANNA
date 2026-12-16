import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, AlertTriangle, ArrowRight, ArrowLeft, Award, X, HelpCircle, CheckCircle2, XCircle } from 'lucide-react';

import type { AnswerKey, QuizQuestion } from '../data/chapterQuizzes';
import { CH1_PRE_TEST, CH2_PRE_TEST } from '../data/chapterQuizzes';
import { playWannaFeedback } from '../services/wannaFeedbackService';
import ThemeBackdrop, { type LessonTheme } from './ThemeBackdrop';

export type { QuizQuestion as Question };

interface PreTestQuizProps {
  questions: QuizQuestion[];
  chapterLabel: string;
  topicLabel: string;
  theme?: LessonTheme;
  onComplete: (score: number, userAnswers: Record<number, AnswerKey>) => void;
  onClose: () => void;
  title?: string;
  instantFeedback?: boolean;
  allowSkip?: boolean;
  onSkip?: () => void;
}

export default function PreTestQuiz({
  questions,
  chapterLabel,
  topicLabel,
  theme,
  onComplete,
  onClose,
  title = 'แบบทดสอบก่อนเรียน',
  instantFeedback = false,
  allowSkip = true,
  onSkip,
}: PreTestQuizProps) {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, AnswerKey>>({});
  const [showConfirmClose, setShowConfirmClose] = useState(false);
  const [showConfirmSkip, setShowConfirmSkip] = useState(false);
  const [answerFeedback, setAnswerFeedback] = useState<Record<number, boolean>>({});

  const currentQuestion = questions[currentQuestionIndex];
  const totalQuestions = questions.length;
  const hasImageOptions = currentQuestion.options.some((option) => option.image);
  const effectiveTheme: LessonTheme = theme ?? (
    chapterLabel.includes('1') ? 'loykratong' : chapterLabel.includes('2') ? 'songkran' : 'mixed'
  );

  const handleSelectOption = (optionKey: AnswerKey) => {
    if (instantFeedback && Object.prototype.hasOwnProperty.call(answerFeedback, currentQuestion.id)) return;
    setSelectedAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: optionKey
    }));
    if (instantFeedback) {
      const isCorrect = optionKey === currentQuestion.correctAnswer;
      setAnswerFeedback((prev) => ({ ...prev, [currentQuestion.id]: isCorrect }));
      playWannaFeedback(isCorrect ? 'correct' : 'wrong');
    }
  };

  const handleNext = () => {
    if (currentQuestionIndex < totalQuestions - 1) {
      setCurrentQuestionIndex((prev) => prev + 1);
    }
  };

  const handlePrev = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex((prev) => prev - 1);
    }
  };

  const handleSubmit = () => {
    // Calculate score
    let calculatedScore = 0;
    questions.forEach((q) => {
      if (selectedAnswers[q.id] === q.correctAnswer) {
        calculatedScore += 1;
      }
    });

    onComplete(calculatedScore, selectedAnswers);
  };

  const handleExecuteSkip = () => {
    setShowConfirmSkip(false);
    if (onSkip) {
      onSkip();
    } else {
      onClose();
    }
  };

  const isAllAnswered = questions.every((q) => selectedAnswers[q.id] !== undefined);
  const progressPercent = ((Object.keys(selectedAnswers).length) / totalQuestions) * 100;
  const hasCurrentFeedback = Object.prototype.hasOwnProperty.call(answerFeedback, currentQuestion.id);
  const currentAnswerIsCorrect = answerFeedback[currentQuestion.id];
  const correctOption = currentQuestion.options.find((option) => option.key === currentQuestion.correctAnswer);

  return (
    <div id="quiz-screen-overlay" className="fixed inset-0 z-50 bg-[#0F0F0F] flex flex-col justify-between overflow-y-auto">
      {/* Background layer: Theme backdrop and floating ornaments */}
      <ThemeBackdrop theme={effectiveTheme} dim="soft" />

      {/* Quiz Header Bar */}
      <div className="relative z-10 border-b border-wanna-border/80 bg-wanna-card/85 backdrop-blur-xl px-4 py-4 sticky top-0 shadow-lg">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-wanna-gold/10 border border-wanna-gold/30 flex items-center justify-center text-wanna-gold">
              <HelpCircle size={16} />
            </div>
            <div>
              <h2 className="font-formal text-sm sm:text-base font-bold text-neutral-200">
                {title}
              </h2>
              <p className="text-[10px] text-wanna-gold font-medium uppercase tracking-wider">
                {chapterLabel} • {topicLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            {/* Answered counter */}
            <span className="text-xs text-neutral-400 font-mono hidden sm:inline-block">
              ตอบแล้ว {Object.keys(selectedAnswers).length}/{totalQuestions} ข้อ
            </span>

            {/* Skip Pre-Test Button */}
            {allowSkip && (
              <button
                type="button"
                onClick={() => setShowConfirmSkip(true)}
                className="px-3 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:border-amber-500/50 text-xs font-bold transition-all shadow-sm flex items-center gap-1"
              >
                <span>ข้ามแบบทดสอบ</span>
                <ArrowRight size={13} />
              </button>
            )}

            <button
              id="close-quiz-btn"
              onClick={() => setShowConfirmClose(true)}
              className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-red-400 transition-colors"
              title="ปิด"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="max-w-4xl mx-auto mt-4 h-1.5 w-full bg-neutral-800 rounded-full overflow-hidden">
          <motion.div
            className="h-full bg-wanna-gold"
            initial={{ width: 0 }}
            animate={{ width: `${progressPercent}%` }}
            transition={{ duration: 0.3 }}
          />
        </div>
      </div>

      {/* Main Quiz Content Card */}
      <div className="relative z-10 max-w-3xl w-full mx-auto px-4 py-8 flex-1 flex flex-col justify-center">
        <motion.div
          key={currentQuestionIndex}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          className="wanna-pattern-surface bg-wanna-card/85 border border-wanna-border/80 backdrop-blur-xl rounded-3xl p-6 sm:p-8 gold-glow relative shadow-2xl"
        >
          {/* Question Indicator */}
          <div className="flex justify-between items-center mb-5">
            <span className="text-xs font-bold text-wanna-gold border border-wanna-gold/20 px-2.5 py-1 rounded-full uppercase">
              ข้อที่ {currentQuestionIndex + 1} จาก {totalQuestions}
            </span>
            <span className="text-[10px] text-gray-500 font-mono">
              นาฏศิลป์พื้นฐาน 101
            </span>
          </div>

          {/* Question Text */}
          <h3 className="font-formal text-lg sm:text-xl font-bold text-neutral-100 leading-relaxed mb-6">
            {currentQuestion.text}
          </h3>

          {/* Options List */}
          <div className={hasImageOptions ? 'grid grid-cols-2 gap-3 sm:grid-cols-4' : 'space-y-3'}>
            {currentQuestion.options.map((option) => {
              const isSelected = selectedAnswers[currentQuestion.id] === option.key;
              const revealCorrect = instantFeedback && hasCurrentFeedback && option.key === currentQuestion.correctAnswer;
              const revealWrong = instantFeedback && hasCurrentFeedback && isSelected && !currentAnswerIsCorrect;
              return (
                <button
                  key={option.key}
                  onClick={() => handleSelectOption(option.key)}
                  disabled={instantFeedback && hasCurrentFeedback}
                  className={`w-full overflow-hidden rounded-xl border-2 text-left transition-all duration-300 group ${
                    revealCorrect
                      ? 'border-emerald-400 bg-emerald-950/35 text-emerald-100 shadow-md shadow-emerald-900/20'
                      : revealWrong
                      ? 'border-rose-400 bg-rose-950/35 text-rose-100 shadow-md shadow-rose-900/20'
                      : isSelected
                      ? 'bg-wanna-gold/5 border-wanna-gold text-wanna-gold shadow-md shadow-wanna-gold/5'
                      : 'bg-wanna-input border-wanna-border text-neutral-300 hover:text-neutral-100 hover:border-gray-700'
                  } disabled:cursor-default`}
                >
                  {option.image && (
                    <img
                      src={option.image}
                      alt={option.imageAlt ?? `ภาพท่ารำตัวเลือก ${option.key}`}
                      className="aspect-[4/5] w-full object-cover"
                    />
                  )}
                  <div className="flex items-center justify-between gap-3.5 p-4">
                    <div className="flex min-w-0 items-center gap-3.5">
                    <span className={`w-7 h-7 rounded-lg font-bold text-xs flex items-center justify-center transition-colors ${
                      revealCorrect
                        ? 'bg-emerald-400 text-emerald-950'
                        : revealWrong
                        ? 'bg-rose-400 text-rose-950'
                        : isSelected
                        ? 'bg-wanna-gold text-neutral-950'
                        : 'bg-neutral-800 text-neutral-400 group-hover:bg-neutral-700'
                    }`}>
                      {option.key}
                    </span>
                    <span className="text-sm font-medium leading-relaxed">
                      {option.text}
                    </span>
                    </div>

                    {/* Select ring indicator */}
                    <div className={`w-5 h-5 shrink-0 rounded-full border flex items-center justify-center transition-all ${
                      revealCorrect
                        ? 'border-emerald-400 bg-emerald-400 text-emerald-950'
                        : revealWrong
                        ? 'border-rose-400 bg-rose-400 text-rose-950'
                        : isSelected
                        ? 'border-wanna-gold bg-wanna-gold text-neutral-950'
                        : 'border-neutral-700 bg-transparent'
                    }`}>
                      {revealWrong ? <X size={12} strokeWidth={3} /> : (isSelected || revealCorrect) && <Check size={12} strokeWidth={3} />}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            {instantFeedback && hasCurrentFeedback && (
              <motion.div
                key={`feedback-${currentQuestion.id}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`mt-5 rounded-xl border p-4 ${
                  currentAnswerIsCorrect
                    ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-100'
                    : 'border-rose-500/40 bg-rose-950/30 text-rose-100'
                }`}
              >
                <div className="flex items-start gap-3">
                  {currentAnswerIsCorrect
                    ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                    : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />}
                  <div>
                    <p className="font-bold">{currentAnswerIsCorrect ? 'ตอบถูกต้องค่ะ' : 'คำตอบนี้ยังไม่ถูกต้อง'}</p>
                    {!currentAnswerIsCorrect && correctOption && (
                      <p className="mt-1 text-sm leading-6 text-rose-100/80">
                        คำตอบที่ถูกต้องคือ {correctOption.key}: {correctOption.text}
                      </p>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* Bottom Control Bar */}
      <div className="relative z-10 border-t border-wanna-border/80 bg-wanna-card/85 backdrop-blur-xl px-4 py-4 sticky bottom-0 shadow-lg">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <button
            onClick={handlePrev}
            disabled={currentQuestionIndex === 0}
            className="px-4 py-2.5 rounded-xl border border-wanna-border text-neutral-400 hover:text-neutral-200 hover:border-gray-600 disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center gap-1.5 text-xs font-semibold"
          >
            <ArrowLeft size={14} />
            <span>ย้อนกลับ</span>
          </button>

          <div className="flex items-center gap-2">
            {allowSkip && (
              <button
                type="button"
                onClick={() => setShowConfirmSkip(true)}
                className="px-4 py-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-xs font-bold transition-all flex items-center gap-1 sm:hidden"
              >
                <span>ข้าม</span>
              </button>
            )}

            {currentQuestionIndex === totalQuestions - 1 ? (
              <button
                onClick={handleSubmit}
                disabled={!isAllAnswered}
                className="px-6 py-2.5 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0F0F0F] font-bold rounded-xl transition-all active:scale-95 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5 text-xs uppercase tracking-wider shadow-md"
              >
                <span>ส่งแบบทดสอบ</span>
                <Award size={14} />
              </button>
            ) : (
              <button
                onClick={handleNext}
                disabled={selectedAnswers[currentQuestion.id] === undefined}
                className="px-5 py-2.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 hover:border-gray-600 text-neutral-200 font-bold rounded-xl transition-all disabled:opacity-35 disabled:pointer-events-none flex items-center gap-1.5 text-xs font-semibold shadow-sm"
              >
                <span>ข้อต่อไป</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Skip Confirmation Dialog */}
      <AnimatePresence>
        {showConfirmSkip && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-sm rounded-3xl border border-wanna-border bg-wanna-card/95 backdrop-blur-xl p-6 shadow-2xl text-center relative"
            >
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-amber-950/40 border border-amber-900/30 text-amber-400 mb-4">
                <HelpCircle className="w-6 h-6" />
              </div>
              <h3 className="font-formal text-lg font-bold text-neutral-100">ต้องการข้ามแบบทดสอบก่อนเรียนหรือไม่?</h3>
              <p className="text-xs text-neutral-400 mt-2 leading-relaxed">
                คุณสามารถเริ่มเรียนบทเรียนได้ทันที และสามารถกลับมาทำหรือตรวจผลการประเมินได้ตลอดเวลา
              </p>

              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowConfirmSkip(false)}
                  className="flex-1 py-2.5 text-xs border border-neutral-700 hover:border-gray-500 rounded-xl text-neutral-300 transition-all font-semibold"
                >
                  ทำต่อ
                </button>
                <button
                  type="button"
                  onClick={handleExecuteSkip}
                  className="flex-1 py-2.5 text-xs bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-xl transition-all shadow-md"
                >
                  ข้ามแบบทดสอบ
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Exit Confirmation Dialog */}
      <AnimatePresence>
        {showConfirmClose && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-sm rounded-3xl border border-wanna-border bg-wanna-card/95 backdrop-blur-xl p-6 shadow-2xl text-center relative"
            >
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-red-950/40 border border-red-900/30 text-red-400 mb-4">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="font-formal text-lg font-bold text-neutral-100">ต้องการยกเลิกแบบทดสอบหรือไม่?</h3>
              <p className="text-xs text-neutral-400 mt-2 leading-relaxed">
                การตั้งค่าและคำตอบของคุณจะไม่ได้รับการจัดเก็บบันทึก หากออกจากการทำแบบทดสอบในขณะนี้
              </p>

              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setShowConfirmClose(false)}
                  className="flex-1 py-2.5 text-xs border border-neutral-700 hover:border-gray-500 rounded-xl text-neutral-300 transition-all font-semibold"
                >
                  ทำต่อ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowConfirmClose(false);
                    onClose();
                  }}
                  className="flex-1 py-2.5 text-xs bg-red-600 hover:bg-red-500 text-white font-semibold rounded-xl transition-all shadow-md"
                >
                  ออกจากการทำ
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export { CH1_PRE_TEST, CH2_PRE_TEST };
