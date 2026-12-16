import { motion } from 'motion/react';
import {
  Music2,
  Play,
  Sparkles,
  Timer,
  Trophy,
  UsersRound,
  Zap,
} from 'lucide-react';

interface MiniGameHubProps {
  onOpenRhythm: (level: 0 | 1 | 2) => void;
  onOpenSequence: () => void;
  onOpenParty: () => void;
}

const cardMotion = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
};

export default function MiniGameHub({
  onOpenRhythm,
  onOpenSequence,
  onOpenParty,
}: MiniGameHubProps) {
  return (
    <motion.div
      key="minigames-tab"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.2 }}
      className="wanna-category-minigames space-y-6"
    >
      <div className="mx-auto max-w-3xl text-center">
        <h2 className="font-formal text-2xl font-bold text-neutral-100 sm:text-3xl">เลือกเกมที่อยากท้าทาย</h2>
        <p className="mt-2 text-xs leading-6 text-neutral-400 sm:text-sm">
          ฝึกจังหวะ ทบทวนลำดับท่ารำ หรือชวนเพื่อนมาแข่งตรวจจับท่าพร้อมกันแบบเรียลไทม์
        </p>
      </div>

      <motion.section
        {...cardMotion}
        transition={{ delay: 0.04, duration: 0.28 }}
        className="wanna-pattern-surface relative isolate overflow-hidden rounded-3xl border border-violet-300/30 bg-[linear-gradient(135deg,rgba(105,65,154,0.74),rgba(42,29,83,0.94)_48%,rgba(29,24,60,0.94))] p-5 shadow-[0_28px_80px_rgba(0,0,0,0.38)] sm:p-7"
      >
        <div className="absolute -right-12 -top-14 h-48 w-48 rounded-full bg-violet-300/18 blur-3xl" />
        <div className="absolute -bottom-20 left-1/3 h-56 w-56 rounded-full bg-fuchsia-300/12 blur-3xl" />
        <img
          src="/refphoto/komloy.png"
          alt=""
          className="pointer-events-none absolute -right-8 -top-12 hidden w-44 rotate-6 opacity-20 sm:block lg:w-56"
        />
        <img
          src="/refphoto/watergun.png"
          alt=""
          className="pointer-events-none absolute -bottom-20 right-28 hidden w-52 -rotate-12 opacity-15 [clip-path:inset(0_8%_0_0)] lg:block"
        />

        <div className="relative z-10 grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-violet-200/30 bg-violet-200/10 px-3 py-1 text-[10px] font-bold text-violet-100">เกมปาร์ตี้ใหม่</span>
              <span className="rounded-full border border-white/10 bg-black/20 px-3 py-1 text-[10px] font-bold text-neutral-300">2–5 คน</span>
              <span className="rounded-full border border-white/10 bg-black/20 px-3 py-1 text-[10px] font-bold text-neutral-300">120 วินาที</span>
            </div>
            <h3 className="mt-4 font-formal text-2xl font-black text-white sm:text-4xl">ปาร์ตี้ท่าไหนใครถูก?</h3>
            <p className="mt-3 max-w-2xl text-xs leading-6 text-neutral-300 sm:text-sm">
              สร้างห้องหรือใส่รหัสเพื่อน แข่งทำท่าสุ่มให้ถูกภายใน 15 วินาที สะสมไอเท็มเทศกาลแล้วส่งเอฟเฟกต์ไปป่วนหน้าจอคู่แข่ง
            </p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[11px] font-semibold text-neutral-300">
              <span className="inline-flex items-center gap-1.5"><UsersRound size={15} className="text-violet-200" /> ภาพผู้เล่นสด</span>
              <span className="inline-flex items-center gap-1.5"><Zap size={15} className="text-violet-200" /> ไอเท็มป่วน 4 แบบ</span>
              <span className="inline-flex items-center gap-1.5"><Trophy size={15} className="text-violet-200" /> จัดอันดับหลังจบเกม</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenParty}
            className="group flex h-14 min-w-52 items-center justify-center gap-2 rounded-2xl bg-[linear-gradient(135deg,#c4a7ff,#7c3aed)] px-7 text-sm font-black text-[#1f123f] shadow-[0_14px_40px_rgba(124,58,237,0.3)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0"
          >
            <Play size={19} fill="currentColor" /> เข้าโหมดปาร์ตี้
          </button>
        </div>
      </motion.section>

      <div className="grid gap-4 md:grid-cols-2">
        <motion.section
          {...cardMotion}
          transition={{ delay: 0.1, duration: 0.28 }}
          className="wanna-glass-panel wanna-pattern-surface rounded-2xl border-violet-300/30 p-5"
        >
          <div className="flex items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-violet-300/15 text-violet-200">
              <Music2 size={23} />
            </span>
            <div>
              <h3 className="font-formal text-lg font-bold text-violet-100">มินิเกม "1 2 ฉิ่ง!"</h3>
              <p className="mt-1 text-xs leading-5 text-neutral-400">ตบมือหรือกดให้ตรงเสียงฉิ่ง–ฉับ เลือกฝึกได้ครบทั้ง 3 ระดับ</p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2">
            {(['3 ชั้น', '2 ชั้น', 'ชั้นเดียว'] as const).map((label, index) => (
              <button
                key={label}
                type="button"
                onClick={() => onOpenRhythm(index as 0 | 1 | 2)}
                className="h-11 rounded-xl border border-violet-300/30 bg-violet-300/12 text-xs font-bold text-violet-100 transition hover:border-violet-200/50 hover:bg-violet-300/20"
              >
                {label}
              </button>
            ))}
          </div>
        </motion.section>

        <motion.section
          {...cardMotion}
          transition={{ delay: 0.16, duration: 0.28 }}
          className="wanna-glass-panel wanna-pattern-surface rounded-2xl border-violet-300/30 p-5"
        >
          <div className="flex items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-violet-300/15 text-violet-200">
              <Sparkles size={23} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-formal text-lg font-bold text-violet-100">มินิเกม "เรียงงงๆ จงถูกต้อง!"</h3>
              <p className="mt-1 text-xs leading-5 text-neutral-400">สังเกตท่าต้นแบบ แล้วเลือกภาพท่าถัดไปด้วยเมาส์ หรือทำท่ารำด้วยร่างกายภายใน 10 วินาที</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSequence}
            className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-violet-300/30 bg-violet-300/12 text-xs font-bold text-violet-100 transition hover:bg-violet-300/24"
          >
            <Timer size={15} /> เล่นมินิเกม
          </button>
        </motion.section>
      </div>
    </motion.div>
  );
}
