import { motion } from 'motion/react';
import { CheckCircle2, Clock3, HelpCircle, X, XCircle } from 'lucide-react';
import type { ActivityHistory } from '../types';

interface AnswerDetail {
  questionNumber: number;
  question: string;
  selectedAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  explanation: string;
}

interface ActivityHistoryModalProps {
  activity: ActivityHistory;
  onClose: () => void;
}

function parseAnswerHistory(activity: ActivityHistory): AnswerDetail[] {
  const raw = activity.details?.answerHistoryJson;
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is AnswerDetail => (
      Boolean(item)
      && typeof item === 'object'
      && typeof (item as AnswerDetail).questionNumber === 'number'
      && typeof (item as AnswerDetail).question === 'string'
      && typeof (item as AnswerDetail).selectedAnswer === 'string'
      && typeof (item as AnswerDetail).correctAnswer === 'string'
      && typeof (item as AnswerDetail).isCorrect === 'boolean'
    ));
  } catch {
    return [];
  }
}

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return 'ไม่มีข้อมูลเวลา';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  if (hours > 0) return `${hours} ชม. ${minutes} นาที`;
  if (minutes > 0) return `${minutes} นาที ${remainingSeconds} วินาที`;
  return `${remainingSeconds} วินาที`;
}

export default function ActivityHistoryModal({ activity, onClose }: ActivityHistoryModalProps) {
  const answers = parseAnswerHistory(activity);
  const correctCount = answers.filter(answer => answer.isCorrect).length;
  const feedback = typeof activity.details?.feedback === 'string' ? activity.details.feedback : null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/85 p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        className="relative my-8 w-full max-w-4xl overflow-hidden rounded-3xl border border-wanna-border bg-wanna-card shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดประวัติกิจกรรม"
          className="absolute right-4 top-4 z-10 rounded-full p-2 text-neutral-400 transition hover:bg-neutral-800 hover:text-white"
        >
          <X size={20} />
        </button>

        <div className="border-b border-wanna-border bg-black/20 px-5 py-6 pr-14 sm:px-7">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-wanna-gold">รายละเอียดประวัติการเรียน</p>
          <h2 className="mt-2 font-formal text-xl font-bold text-neutral-100 sm:text-2xl">{activity.title}</h2>
          <div className="mt-4 flex flex-wrap gap-2 text-[10px]">
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-neutral-300">
              {new Date(activity.timestamp).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/20 bg-sky-400/[0.07] px-3 py-1 text-sky-200">
              <Clock3 size={11} /> {formatDuration(activity.durationSeconds)}
            </span>
            {activity.score !== undefined && activity.maxScore !== undefined && (
              <span className="rounded-full border border-wanna-gold/20 bg-wanna-gold/[0.07] px-3 py-1 font-bold text-wanna-gold">
                คะแนน {activity.score}/{activity.maxScore}
              </span>
            )}
          </div>
        </div>

        <div className="max-h-[68vh] overflow-y-auto p-5 sm:p-7">
          {answers.length > 0 ? (
            <>
              <div className="mb-5 grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3 text-center">
                  <p className="text-[9px] text-neutral-500">ทั้งหมด</p>
                  <p className="mt-1 font-mono text-lg font-bold text-neutral-200">{answers.length}</p>
                </div>
                <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-3 text-center">
                  <p className="text-[9px] text-emerald-500">ตอบถูก</p>
                  <p className="mt-1 font-mono text-lg font-bold text-emerald-300">{correctCount}</p>
                </div>
                <div className="rounded-xl border border-red-400/15 bg-red-400/[0.05] p-3 text-center">
                  <p className="text-[9px] text-red-500">ตอบผิด</p>
                  <p className="mt-1 font-mono text-lg font-bold text-red-300">{answers.length - correctCount}</p>
                </div>
              </div>

              <div className="space-y-3">
                {answers.map(answer => (
                  <div
                    key={answer.questionNumber}
                    className={`rounded-2xl border p-4 ${
                      answer.isCorrect
                        ? 'border-emerald-400/20 bg-emerald-400/[0.04]'
                        : 'border-red-400/20 bg-red-400/[0.04]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs font-bold leading-relaxed text-neutral-200">
                        ข้อ {answer.questionNumber}. {answer.question}
                      </p>
                      {answer.isCorrect
                        ? <CheckCircle2 size={17} className="shrink-0 text-emerald-300" />
                        : <XCircle size={17} className="shrink-0 text-red-300" />}
                    </div>
                    <div className="mt-3 grid gap-2 text-[11px] sm:grid-cols-2">
                      <div className={`rounded-lg border px-3 py-2 ${
                        answer.isCorrect
                          ? 'border-emerald-400/15 bg-emerald-400/[0.04] text-emerald-200'
                          : 'border-red-400/15 bg-red-400/[0.04] text-red-200'
                      }`}>
                        <span className="block text-[9px] opacity-60">คำตอบที่เลือก</span>
                        <span className="mt-1 block">{answer.selectedAnswer}</span>
                      </div>
                      <div className="rounded-lg border border-emerald-400/15 bg-emerald-400/[0.04] px-3 py-2 text-emerald-200">
                        <span className="block text-[9px] opacity-60">คำตอบที่ถูกต้อง</span>
                        <span className="mt-1 block">{answer.correctAnswer}</span>
                      </div>
                    </div>
                    {answer.explanation && (
                      <div className="mt-3 flex items-start gap-2 rounded-lg border border-white/[0.07] bg-black/20 px-3 py-2 text-[10px] leading-relaxed text-neutral-400">
                        <HelpCircle size={13} className="mt-0.5 shrink-0 text-wanna-gold" />
                        {answer.explanation}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-white/[0.07] bg-black/20 p-6 text-center">
              <CheckCircle2 size={28} className="mx-auto text-emerald-300" />
              <h3 className="mt-3 text-sm font-bold text-neutral-200">บันทึกกิจกรรมครบแล้ว</h3>
              <p className="mt-2 text-xs leading-relaxed text-neutral-500">
                {feedback ?? 'กิจกรรมนี้บันทึกคะแนน เวลาเรียน วันเวลา และจำนวนครั้งที่ฝึกไว้ในประวัติแล้ว'}
              </p>
              {typeof activity.details?.attemptCount === 'number' && (
                <p className="mt-3 text-[10px] text-neutral-400">จำนวนครั้งที่ลอง: {activity.details.attemptCount} ครั้ง</p>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
