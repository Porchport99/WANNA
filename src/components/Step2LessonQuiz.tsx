import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Award,
  HelpCircle,
  X,
  ArrowRight,
  ChevronRight,
  Sparkles,
  BookOpen,
  Maximize2
} from 'lucide-react';

import type { LessonQuestion } from '../data/chapterQuizzes';
import ThemeBackdrop, { type LessonTheme } from './ThemeBackdrop';
import { playWannaFeedback } from '../services/wannaFeedbackService';

interface ShuffledQuestion {
  id: number;
  text: string;
  options: {
    key: 'ก' | 'ข' | 'ค' | 'ง';
    text: string;
    isCorrect: boolean;
    image?: string;
    imageAlt?: string;
  }[];
  explanation: string;
}

function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

interface Step2LessonQuizProps {
  questions: LessonQuestion[];
  title: string;
  subtitle: string;
  videoDescription: string;
  quizSubjectLabel: string;
  resultTitle: string;
  resultDescription: string;
  unlockMessage: string;
  videoStorageKey?: string;
  onComplete: (score: number) => void;
  onClose: () => void;
  alreadyCompleted: boolean;
  theme?: LessonTheme;
  videoSrc: string;
  videoOrientation?: 'landscape' | 'portrait';
}

export default function Step2LessonQuiz({
  questions,
  title,
  subtitle,
  videoDescription,
  quizSubjectLabel,
  resultTitle,
  resultDescription,
  unlockMessage,
  videoStorageKey = 'wanna_step_2_max_time',
  onComplete,
  onClose,
  alreadyCompleted,
  theme = 'loykratong',
  videoSrc,
  videoOrientation = 'landscape',
}: Step2LessonQuizProps) {
  const [phase, setPhase] = useState<'video' | 'quiz' | 'result'>(
    'video'
  );

  // Real HTML Video states
  const videoPlayerRef = useRef<HTMLVideoElement | null>(null);
  const videoFrameRef = useRef<HTMLDivElement | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(1);
  const [maxTimeWatched, setMaxTimeWatched] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(videoStorageKey);
      return saved ? parseFloat(saved) : 0;
    } catch { return 0; }
  });
  const [videoCompleted, setVideoCompleted] = useState(false);
  const [seekWarning, setSeekWarning] = useState<string | null>(null);

  // Quiz states
  const [activeQueue, setActiveQueue] = useState<ShuffledQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<'ก' | 'ข' | 'ค' | 'ง' | null>(null);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [isAnswerCorrect, setIsAnswerCorrect] = useState(false);

  // Track questions answered wrong on first attempt
  const [failedQuestions, setFailedQuestions] = useState<Set<number>>(new Set());
  // Total original questions
  const totalOriginal = questions.length;

  // Initialize quiz questions and options with randomized order
  const startQuiz = () => {
    const prepared = questions.map((q) => {
      const shuffledOpts = shuffleArray(q.options);
      const keys: ('ก' | 'ข' | 'ค' | 'ง')[] = ['ก', 'ข', 'ค', 'ง'];
      const optionsWithKeys = shuffledOpts.map((opt, idx) => ({
        key: keys[idx],
        text: opt.text,
        isCorrect: opt.isCorrect,
        image: opt.image,
        imageAlt: opt.imageAlt,
      }));
      return {
        id: q.id,
        text: q.text,
        options: optionsWithKeys,
        explanation: q.explanation
      };
    });

    // Shuffle the sequence of the 10 questions to solve
    const shuffledSequence = shuffleArray(prepared);
    setActiveQueue(shuffledSequence);
    setCurrentIndex(0);
    setSelectedOption(null);
    setHasSubmitted(false);
    setFailedQuestions(new Set());
    setPhase('quiz');
  };

  // Sync video play/pause
  useEffect(() => {
    if (!videoPlayerRef.current) return;
    if (videoPlaying) {
      videoPlayerRef.current.play().catch(() => {
        setVideoPlaying(false);
      });
    } else {
      videoPlayerRef.current.pause();
    }
  }, [videoPlaying]);

  const handleTimeUpdate = () => {
    if (!videoPlayerRef.current) return;
    const current = videoPlayerRef.current.currentTime;
    setVideoTime(current);
    if (!alreadyCompleted && current > maxTimeWatched) {
      setMaxTimeWatched(current);
      try {
        localStorage.setItem(videoStorageKey, current.toString());
      } catch {}
    }
  };

  const handleDurationChange = () => {
    if (!videoPlayerRef.current) return;
    setVideoDuration(videoPlayerRef.current.duration || 1);
  };

  const handleVideoEnded = () => {
    setVideoPlaying(false);
    setVideoCompleted(true);
  };

  const handlePlayPause = () => {
    setVideoPlaying(!videoPlaying);
  };

  const handleResetVideo = () => {
    if (!videoPlayerRef.current) return;
    videoPlayerRef.current.currentTime = 0;
    setVideoTime(0);
    setVideoPlaying(true);
    setVideoCompleted(false);
  };

  const handleFullscreen = async () => {
    const frame = videoFrameRef.current;
    if (!frame) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await frame.requestFullscreen();
  };

  const handleSeekBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!videoPlayerRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const width = rect.width;
    const ratio = Math.max(0, Math.min(1, clickX / width));
    const targetTime = ratio * videoDuration;

    if (alreadyCompleted || targetTime <= maxTimeWatched) {
      videoPlayerRef.current.currentTime = targetTime;
      setVideoTime(targetTime);
      setSeekWarning(null);
    } else {
      // Flash a temporary warning
      setSeekWarning('คุณต้องศึกษาเนื้อหาให้จบก่อน จึงจะข้ามวิดีโอได้ค่ะ');
      setTimeout(() => setSeekWarning(null), 3000);
    }
  };

  // Helper to format time (e.g. 02:15)
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handleSelectOption = (key: 'ก' | 'ข' | 'ค' | 'ง') => {
    if (hasSubmitted) return;
    setSelectedOption(key);
  };

  const handleSubmitAnswer = () => {
    if (!selectedOption || hasSubmitted) return;

    const currentQ = activeQueue[currentIndex];
    const selectedOptObj = currentQ.options.find((opt) => opt.key === selectedOption);
    const correct = selectedOptObj?.isCorrect || false;

    setIsAnswerCorrect(correct);
    setHasSubmitted(true);
    playWannaFeedback(correct ? 'correct' : 'wrong');

    if (correct) {
      // If correct on first attempt, we don't add to failedQuestions.
    } else {
      // Mark as failed on first attempt
      setFailedQuestions((prev) => {
        const next = new Set(prev);
        next.add(currentQ.id);
        return next;
      });

      // Append copy of this question to the end of activeQueue to be answered again later!
      setActiveQueue((prev) => [...prev, currentQ]);
    }
  };

  const handleNextQuestion = () => {
    setSelectedOption(null);
    setHasSubmitted(false);

    if (currentIndex < activeQueue.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      // Completed the activeQueue! Calculate score based on original questions that did not fail
      const firstAttemptCorrectCount = totalOriginal - failedQuestions.size;
      playWannaFeedback('complete');
      onComplete(firstAttemptCorrectCount);
      setPhase('result');
    }
  };

  // Helper to find original index of current active question

  return (
    <div id="step-2-lesson-overlay" className="fixed inset-0 z-50 bg-[#0F0F0F] flex flex-col justify-between overflow-y-auto">
      <ThemeBackdrop theme={theme} />

      {/* Header */}
      <div className="border-b border-wanna-border bg-wanna-card/95 backdrop-blur-md px-4 py-4 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-wanna-gold/10 border border-wanna-gold/30 flex items-center justify-center text-wanna-gold">
              <BookOpen size={16} />
            </div>
            <div>
              <h2 className="font-formal text-sm sm:text-base font-bold text-neutral-200">
                {title}
              </h2>
              <p className="text-[10px] text-wanna-gold font-medium uppercase tracking-wider">
                {subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-red-400 transition-colors"
              title="ปิด"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Areas */}
      <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-8">
        <AnimatePresence mode="wait">

          {/* Phase 1: Video Player */}
          {phase === 'video' && !videoSrc && (
            <motion.section className="wanna-glass-panel mx-auto max-w-xl space-y-5 rounded-3xl p-8 text-center">
              <BookOpen className="mx-auto text-amber-200" size={38} />
              <h2 className="text-xl font-bold">{quizSubjectLabel}</h2>
              <p className="text-sm leading-7 text-neutral-200">ชุดศึกษาไม่รวมวิดีโอ ฝึกตอบคำถาม {questions.length} ข้อพร้อมคำอธิบาย หากตอบผิดจะได้ลองข้อนั้นอีกครั้ง</p>
              <button onClick={startQuiz} className="rounded-xl bg-amber-200 px-6 py-3 font-bold text-neutral-950">เริ่มแบบฝึกหัด</button>
            </motion.section>
          )}
          {phase === 'video' && videoSrc && (
            <motion.div
              key="video-phase"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="space-y-6 w-full"
            >
              {alreadyCompleted && (
                <div className="p-4 rounded-xl bg-wanna-gold/10 border border-wanna-gold/30 text-xs text-wanna-gold flex items-center gap-2.5 max-w-2xl mx-auto">
                  <Award size={16} />
                  <span>คุณผ่านด่านนี้แล้ว สามารถเลือกเข้าเรียนซ้ำหรือข้ามไปทำแบบทดสอบใหม่ได้ทันทีค่ะ</span>
                </div>
              )}

              <div className="text-center max-w-xl mx-auto">
                <h3 className="font-formal text-lg sm:text-xl font-bold text-neutral-100">
                  รับชมคลิปวิดีโอประกอบการเรียนรู้
                </h3>
                <p className="text-xs text-neutral-400 mt-1">
                  {videoDescription}
                </p>
              </div>

              {/* Aspect-Ratio 16:9 Mock Player Screen */}
              <div ref={videoFrameRef} className={`${videoOrientation === 'portrait' ? 'max-w-[360px] aspect-[9/16]' : 'max-w-2xl aspect-video'} w-full mx-auto rounded-2xl border border-wanna-border bg-neutral-950 flex flex-col justify-between overflow-hidden relative shadow-2xl gold-glow`}>

                {/* Real HTML Video element */}
                <video
                  ref={videoPlayerRef}
                  src={videoSrc}
                  preload="metadata"
                  className={`absolute inset-0 w-full h-full z-0 ${videoOrientation === 'portrait' ? 'object-contain' : 'object-cover'}`}
                  onTimeUpdate={handleTimeUpdate}
                  onDurationChange={handleDurationChange}
                  onEnded={handleVideoEnded}
                  onClick={handlePlayPause}
                  playsInline
                />

                {/* Video Play HUD Overlay when paused */}
                {!videoPlaying && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none z-10">
                    <div className="w-16 h-16 rounded-full bg-wanna-gold/90 text-neutral-950 flex items-center justify-center shadow-lg transition-transform hover:scale-110">
                      <Play size={28} className="ml-1" />
                    </div>
                  </div>
                )}

                {/* Seek Warning Alert */}
                {seekWarning && (
                  <div className="absolute top-16 left-1/2 -translate-x-1/2 bg-red-950/90 border border-red-500/50 text-red-300 text-[11px] px-3.5 py-2 rounded-xl shadow-lg z-20 whitespace-nowrap inline-flex items-center gap-1.5">
                    <AlertCircle size={14} /> {seekWarning}
                  </div>
                )}

                {/* Top Player Info Bar */}
                <div className="p-4 bg-gradient-to-b from-neutral-950/90 to-transparent flex items-center justify-between z-10 relative">
                  <span className="text-[10px] text-neutral-300 font-bold tracking-wider uppercase bg-neutral-900/80 px-2 py-0.5 rounded border border-neutral-800">
                    บทเรียนประกอบภาพสื่อวีดิทัศน์
                  </span>
                  <span className="text-xs text-wanna-gold font-bold font-mono">
                    {formatTime(videoDuration - videoTime)}
                  </span>
                </div>

                {/* Bottom Player Controls & Stream progress */}
                <div className="p-4 bg-gradient-to-t from-neutral-950/90 via-neutral-950/60 to-transparent space-y-3 z-10 relative mt-auto">

                  {/* Slider bar */}
                  <div
                    onClick={handleSeekBarClick}
                    className="h-1.5 w-full bg-neutral-800 rounded-full relative cursor-pointer"
                  >
                    {/* Max watched range indicator */}
                    {!alreadyCompleted && (
                      <div
                        className="absolute h-full bg-neutral-700/60 rounded-full"
                        style={{ width: `${(maxTimeWatched / videoDuration) * 100}%` }}
                      />
                    )}
                    <div
                      className="absolute h-full bg-gradient-to-r from-[#8C6B1B] via-wanna-gold to-[#F3CD5F] rounded-full transition-all duration-75"
                      style={{ width: `${(videoTime / videoDuration) * 100}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs text-neutral-400">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={handlePlayPause}
                        className="p-1.5 rounded-full bg-wanna-gold text-neutral-950 hover:bg-wanna-gold-hover transition-colors shadow"
                        title={videoPlaying ? "หยุด" : "เล่น"}
                      >
                        {videoPlaying ? <Pause size={14} /> : <Play size={14} />}
                      </button>
                      <button
                        onClick={handleResetVideo}
                        className="p-1.5 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 transition-colors border border-neutral-700"
                        title="เล่นใหม่ตั้งแต่ต้น"
                      >
                        <RotateCcw size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleFullscreen()}
                        className="rounded-full border border-neutral-700 bg-neutral-800 p-1.5 text-neutral-300 transition-colors hover:bg-neutral-700"
                        title="ขยายเต็มหน้าจอ"
                        aria-label="ขยายวิดีโอเต็มหน้าจอ"
                      >
                        <Maximize2 size={14} />
                      </button>
                    </div>

                    <span className="font-mono text-[10px]">
                      {formatTime(videoTime)} / {formatTime(videoDuration)}
                    </span>
                  </div>
                </div>

              </div>

              {/* Action area below player */}
              <div className="flex flex-col sm:flex-row gap-3 justify-center items-center pt-2 max-w-md mx-auto">
                <button
                  onClick={startQuiz}
                  disabled={!videoCompleted && !alreadyCompleted}
                  className="w-full sm:w-auto px-8 py-3 bg-wanna-gold hover:bg-wanna-gold-hover disabled:bg-neutral-800 disabled:text-neutral-500 disabled:border-neutral-700 disabled:cursor-not-allowed border border-wanna-gold/20 text-[#0F0F0F] font-bold rounded-xl text-xs uppercase tracking-wider transition-all duration-300 flex items-center justify-center gap-2 shadow-lg hover:scale-[1.02] active:scale-95 disabled:hover:scale-100"
                >
                  <span>เริ่มทำแบบทดสอบประจำบท</span>
                  <Award size={14} />
                </button>
                {alreadyCompleted && (
                  <button
                    onClick={onClose}
                    className="w-full sm:w-auto px-6 py-3 bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 font-medium rounded-xl text-xs transition-all duration-300"
                  >
                    กลับสู่หน้าแรก
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {/* Phase 2: Active Loop Quiz */}
          {phase === 'quiz' && activeQueue[currentIndex] && (
            <motion.div
              key={`quiz-${currentIndex}`}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6 w-full max-w-2xl mx-auto"
            >

              {/* Question progress and stats */}
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-bold text-wanna-gold border border-wanna-gold/20 px-2.5 py-1 rounded-full uppercase">
                    คิวข้อสอบลำดับที่ {currentIndex + 1} จาก {activeQueue.length} ข้อ
                  </span>

                  {/* Progress info of unique solved */}
                  <span className="text-[10px] text-neutral-400 font-mono">
                    ตอบถูกครั้งแรกสำเร็จ {totalOriginal - failedQuestions.size} / {totalOriginal} ด่านย่อย
                  </span>
                </div>

                {/* Visual indicator bar representing unique questions answered correct vs wrong */}
                <div className="h-1.5 w-full bg-neutral-800 rounded-full overflow-hidden mt-1 relative flex">
                  {/* Finished segments out of original */}
                  <div
                    className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-300"
                    style={{ width: `${((totalOriginal - failedQuestions.size) / totalOriginal) * 100}%` }}
                  />
                </div>
              </div>

              {/* Main Quiz Card */}
              <div className="wanna-pattern-surface bg-wanna-card border border-wanna-border rounded-2xl p-6 sm:p-8 gold-glow relative">

                {/* Background flare */}
                <div className="absolute top-0 right-0 w-24 h-24 bg-[radial-gradient(circle_at_top_right,rgba(197,160,40,0.04),transparent_70%)] pointer-events-none" />

                {/* Sub title */}
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-5 h-5 rounded-full bg-wanna-gold/10 border border-wanna-gold/30 flex items-center justify-center text-wanna-gold">
                    <HelpCircle size={10} />
                  </div>
                  <span className="text-[10px] text-wanna-gold font-semibold uppercase tracking-wider">
                    {quizSubjectLabel}
                  </span>
                </div>

                {/* Question text */}
                <h3 className="font-formal text-lg sm:text-xl font-bold text-neutral-100 leading-relaxed mb-6">
                  {activeQueue[currentIndex].text}
                </h3>

                {/* Shuffled options */}
                <div className={activeQueue[currentIndex].options.some((option) => option.image) ? 'grid grid-cols-2 gap-3 sm:grid-cols-4' : 'space-y-3'}>
                  {activeQueue[currentIndex].options.map((option) => {
                    const isSelected = selectedOption === option.key;

                    let btnStyle = "bg-wanna-input border-wanna-border text-neutral-300 hover:text-neutral-100 hover:border-gray-700";
                    let keyCircleStyle = "bg-neutral-800 text-neutral-400";

                    if (isSelected) {
                      btnStyle = "bg-wanna-gold/5 border-wanna-gold text-wanna-gold shadow-md shadow-wanna-gold/5";
                      keyCircleStyle = "bg-wanna-gold text-neutral-950";
                    }

                    // Submission highlights
                    if (hasSubmitted) {
                      const isCorrectOpt = option.isCorrect;
                      const isChosenAndWrong = isSelected && !isCorrectOpt;

                      if (isCorrectOpt) {
                        btnStyle = "bg-emerald-950/20 border-emerald-500 text-emerald-400 font-bold";
                        keyCircleStyle = "bg-emerald-500 text-neutral-950";
                      } else if (isChosenAndWrong) {
                        btnStyle = "bg-red-950/20 border-red-500 text-red-400 font-bold";
                        keyCircleStyle = "bg-red-500 text-neutral-950";
                      } else {
                        btnStyle = "opacity-40 bg-neutral-900/50 border-neutral-900 text-neutral-500 cursor-not-allowed";
                        keyCircleStyle = "bg-neutral-800 text-neutral-600";
                      }
                    }

                    return (
                      <button
                        key={option.key}
                        disabled={hasSubmitted}
                        onClick={() => handleSelectOption(option.key)}
                        className={`w-full overflow-hidden rounded-xl border-2 text-left transition-all duration-200 group ${btnStyle}`}
                      >
                        {option.image && (
                          <img
                            src={option.image}
                            alt={option.imageAlt ?? `ภาพท่ารำตัวเลือก ${option.key}`}
                            className="aspect-[4/5] w-full object-cover"
                          />
                        )}
                        <div className="flex items-center gap-3.5 p-4">
                          <span className={`w-7 h-7 rounded-lg font-bold text-xs flex items-center justify-center transition-colors ${keyCircleStyle}`}>
                            {option.key}
                          </span>
                          <span className="text-xs sm:text-sm font-medium leading-relaxed">
                            {option.text}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Instant Correct/Incorrect Feedback Panel */}
                <AnimatePresence>
                  {hasSubmitted && (
                    <motion.div
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`mt-6 p-4 rounded-xl border ${
                        isAnswerCorrect
                          ? 'bg-emerald-950/10 border-emerald-500/20 text-emerald-300'
                          : 'bg-red-950/10 border-red-500/20 text-red-300'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`mt-0.5 p-1 rounded-full shrink-0 ${isAnswerCorrect ? 'bg-emerald-950 text-emerald-400' : 'bg-red-950 text-red-400'}`}>
                          {isAnswerCorrect ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                        </div>
                        <div className="space-y-1">
                          <h4 className="text-xs sm:text-sm font-bold">
                            {isAnswerCorrect ? 'ยอดเยี่ยมมาก! ตอบคำถามถูกต้อง' : 'อ๊ะ! ยังไม่ถูกต้องนะคะ'}
                          </h4>
                          <p className="text-[11px] text-neutral-300 leading-relaxed">
                            <strong className="text-wanna-gold">อธิบายเพิ่มเติม:</strong> {activeQueue[currentIndex].explanation}
                          </p>
                          {!isAnswerCorrect && (
                            <p className="text-[10px] text-red-400/90 font-medium mt-1">
                              * ข้อที่ตอบผิดนี้จะถูกนำไปสุ่มเรียนใหม่อีกครั้งที่ท้ายแถวเพื่อทบทวนค่ะ
                            </p>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

              </div>

              {/* Bottom control row */}
              <div className="flex justify-end pt-2">
                {!hasSubmitted ? (
                  <button
                    onClick={handleSubmitAnswer}
                    disabled={!selectedOption}
                    className="px-6 py-3 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0F0F0F] font-bold rounded-xl text-xs uppercase tracking-wider transition-all duration-300 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5 shadow-md active:scale-95"
                  >
                    <span>ส่งคำตอบ</span>
                    <ChevronRight size={14} />
                  </button>
                ) : (
                  <button
                    onClick={handleNextQuestion}
                    className="px-6 py-3 bg-gradient-to-r from-neutral-800 to-neutral-750 hover:from-neutral-700 hover:to-neutral-650 text-white font-bold rounded-xl text-xs uppercase tracking-wider transition-all duration-300 flex items-center gap-1.5 shadow-md active:scale-95"
                  >
                    <span>
                      {currentIndex === activeQueue.length - 1 ? 'ดูผลการเรียน' : 'ข้อถัดไป'}
                    </span>
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>

            </motion.div>
          )}

          {/* Phase 3: Congratulations / Result Screen */}
          {phase === 'result' && (
            <motion.div
              key="result-phase"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="space-y-6 w-full max-w-md mx-auto text-center"
            >
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-wanna-gold/10 border-2 border-wanna-gold/30 text-wanna-gold mb-2 shadow-inner">
                <Award size={36} className="animate-pulse" />
              </div>

              <div className="space-y-2">
                <h3 className="font-formal text-xl sm:text-2xl font-bold bg-gradient-to-r from-gold-100 via-wanna-gold to-gold-100 bg-clip-text text-transparent">
                  {resultTitle}
                </h3>
                <p className="text-xs text-neutral-400">
                  {resultDescription}
                </p>
              </div>

              {/* Display first-attempt score */}
              <div className="bg-wanna-card border border-wanna-border rounded-2xl p-6 shadow-xl space-y-4">
                <div className="space-y-1">
                  <span className="text-[10px] text-neutral-500 uppercase tracking-wider font-semibold block">
                    คะแนนทำถูกต้องในการตอบครั้งแรก
                  </span>
                  <div className="flex items-baseline justify-center gap-1">
                    <span className="text-4xl font-formal font-bold text-wanna-gold">
                      {totalOriginal - failedQuestions.size}
                    </span>
                    <span className="text-neutral-500 font-bold text-lg">/</span>
                    <span className="text-neutral-400 font-bold text-lg">{totalOriginal}</span>
                    <span className="text-xs text-neutral-500 font-medium ml-1">คะแนน</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-900/60 border border-neutral-800 text-xs text-neutral-300 leading-relaxed text-left flex items-start gap-2.5">
                  <Sparkles size={16} className="text-wanna-gold mt-0.5 shrink-0" />
                  <span>
                    {videoSrc ? unlockMessage : 'กลับไปทบทวนคำตอบและดูประวัติได้ในหน้าความคืบหน้า'}
                  </span>
                </div>
              </div>

              <div className="pt-2">
                <button
                  onClick={onClose}
                  className="w-full py-3.5 bg-wanna-gold hover:bg-wanna-gold-hover text-[#0F0F0F] text-xs font-bold rounded-xl transition-all shadow-md active:scale-95"
                >
                  กลับสู่เส้นทางการเรียนรู้
                </button>
              </div>
            </motion.div>
          )}

        </AnimatePresence>

    </div>
  </div>
  );
}
