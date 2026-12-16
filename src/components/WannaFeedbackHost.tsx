import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  WANNA_FEEDBACK_EVENT,
  WANNA_FEEDBACK_UNLOCK_EVENT,
  type WannaFeedbackKind,
} from '../services/wannaFeedbackService';

const FEEDBACK: Record<WannaFeedbackKind, {
  audio: string;
  image: string;
  alt: string;
  title: string;
  tone: string;
}> = {
  correct: {
    audio: '/audio/wanna-feedback/correct.mp3',
    image: '/study/emblem.svg',
    alt: 'น้องวันนาปรบมือ',
    title: 'ถูกต้องค่ะ!',
    tone: 'border-emerald-400/70 bg-emerald-950/95 text-emerald-100 [--wanna-bubble-tail:#052e16]',
  },
  wrong: {
    audio: '/audio/wanna-feedback/wrong.mp3',
    image: '/study/emblem.svg',
    alt: 'น้องวันนาให้คำแนะนำ',
    title: 'ยังไม่ถูก ลองอีกครั้งนะคะ',
    tone: 'border-rose-400/70 bg-rose-950/95 text-rose-100 [--wanna-bubble-tail:#4c0519]',
  },
  complete: {
    audio: '/audio/wanna-feedback/complete.mp3',
    image: '/study/emblem.svg',
    alt: 'น้องวันนาแสดงความยินดี',
    title: 'ผ่านด่านแล้วค่ะ!',
    tone: 'border-wanna-gold/70 bg-neutral-950/95 text-wanna-gold [--wanna-bubble-tail:#0a0a0a]',
  },
  uncomplete: {
    audio: '/audio/wanna-feedback/uncomplete.mp3',
    image: '/study/emblem.svg',
    alt: 'น้องวันนาให้กำลังใจ',
    title: 'ยังไม่ผ่าน ลองฝึกอีกครั้งนะคะ',
    tone: 'border-orange-400/70 bg-orange-950/95 text-orange-100 [--wanna-bubble-tail:#431407]',
  },
  'tempo-faster': {
    audio: '/audio/ching-chap/tempo-faster.mp3',
    image: '/study/emblem.svg',
    alt: 'น้องวันนาแนะนำให้ตบเร็วขึ้น',
    title: 'เร็วขึ้นอีกนิดค่ะ!',
    tone: 'border-red-400/80 bg-red-950/95 text-red-100 [--wanna-bubble-tail:#450a0a]',
  },
  'tempo-slower': {
    audio: '/audio/ching-chap/tempo-slower.mp3',
    image: '/study/emblem.svg',
    alt: 'น้องวันนาแนะนำให้ตบช้าลง',
    title: 'ช้าลงอีกนิดค่ะ!',
    tone: 'border-red-400/80 bg-red-950/95 text-red-100 [--wanna-bubble-tail:#450a0a]',
  },
};

interface ActiveFeedback {
  id: number;
  kind: WannaFeedbackKind;
}

export default function WannaFeedbackHost() {
  const [active, setActive] = useState<ActiveFeedback | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const activeIdRef = useRef(0);

  useEffect(() => {
    const clearFallback = () => {
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    };

    const hideIfCurrent = (id: number) => {
      if (activeIdRef.current === id) setActive(null);
    };

    const handleFeedback = (event: Event) => {
      const kind = (event as CustomEvent<WannaFeedbackKind>).detail;
      if (!FEEDBACK[kind]) return;

      const id = activeIdRef.current + 1;
      activeIdRef.current = id;
      clearFallback();
      setActive({ id, kind });

      const audio = audioRef.current;
      if (!audio) {
        fallbackTimerRef.current = window.setTimeout(() => hideIfCurrent(id), 2600);
        return;
      }

      audio.pause();
      audio.muted = false;
      audio.volume = 1;
      audio.onended = () => hideIfCurrent(id);
      audio.onerror = () => {
        fallbackTimerRef.current = window.setTimeout(() => hideIfCurrent(id), 2200);
      };
      audio.src = FEEDBACK[kind].audio;
      audio.currentTime = 0;
      void audio.play().catch(() => {
        fallbackTimerRef.current = window.setTimeout(() => hideIfCurrent(id), 2600);
      });
    };

    const handleUnlock = () => {
      const audio = audioRef.current;
      if (!audio || !audio.paused) return;
      const feedbackIdBeforeUnlock = activeIdRef.current;
      audio.muted = true;
      audio.src = FEEDBACK.correct.audio;
      audio.currentTime = 0;
      void audio.play().then(() => {
        if (activeIdRef.current === feedbackIdBeforeUnlock) {
          audio.pause();
          audio.currentTime = 0;
        }
        audio.muted = false;
      }).catch(() => {
        audio.muted = false;
      });
    };

    window.addEventListener(WANNA_FEEDBACK_EVENT, handleFeedback);
    window.addEventListener(WANNA_FEEDBACK_UNLOCK_EVENT, handleUnlock);
    return () => {
      window.removeEventListener(WANNA_FEEDBACK_EVENT, handleFeedback);
      window.removeEventListener(WANNA_FEEDBACK_UNLOCK_EVENT, handleUnlock);
      clearFallback();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
      }
    };
  }, []);

  const config = active ? FEEDBACK[active.kind] : null;

  return (
    <>
      {/* Recorded voices are withheld. Use the existing caption fallback. */}
      <AnimatePresence>
        {active && config && (
          <motion.aside
            key={active.id}
            initial={{ opacity: 0, y: 28, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 330, damping: 25 }}
            aria-live="assertive"
            className="pointer-events-none fixed bottom-3 right-3 z-[10000] flex max-w-[min(92vw,420px)] items-end gap-2 sm:bottom-6 sm:right-6 sm:gap-3"
          >
            <img
              src={config.image}
              alt=""
              className="wanna-talking-avatar h-28 w-24 shrink-0 origin-bottom object-contain object-bottom drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)] sm:h-44 sm:w-36"
            />
            <div className={`wanna-speech-bubble mb-4 rounded-2xl border-2 px-4 py-3 text-center text-base font-bold shadow-2xl backdrop-blur-md sm:mb-7 sm:px-6 sm:py-4 sm:text-xl ${config.tone}`}>
              <div className="mb-1 flex items-center justify-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/70">
                <span>คำแนะนำ</span>
                <span className="wanna-speaking-dots" aria-hidden="true"><i /><i /><i /></span>
              </div>
              <p>{config.title}</p>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
