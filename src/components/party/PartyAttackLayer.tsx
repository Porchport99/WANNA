import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

export type PartyEffectItem = 'krathong' | 'lantern' | 'watergun' | 'bowl';

/**
 * A short-lived obstruction sent by another player.
 *
 * `id` should be unique for every use of an item. When no explicit target is
 * supplied, the effect is shown to every player except its source.
 */
export interface PartyEffectEvent {
  id: string;
  item: PartyEffectItem | string;
  fromUid?: string | null;
  sourceUid?: string | null;
  attackerUid?: string | null;
  targetUid?: string | null;
  targetUids?: readonly string[] | null;
  recipientUid?: string | null;
  recipientUids?: readonly string[] | null;
  createdAtMs?: number | null;
  expiresAtMs?: number | null;
  startedAt?: number | null;
  expiresAt?: number | null;
}

export interface PartyAttackLayerProps {
  activeEffect: PartyEffectEvent | null;
  localUid: string;
  onEffectEnd?: (effect: PartyEffectEvent) => void;
}

export const PARTY_EFFECT_DURATION_MS = 5_000;
export const PARTY_LOCAL_FEED_BLUR_CLASS = 'party-local-feed--effect-blurred';

const EFFECT_IMAGES: Record<PartyEffectItem, string> = {
  krathong: '/refphoto/krathong.png',
  lantern: '/refphoto/komloy.png',
  watergun: '/refphoto/watergun.png',
  bowl: '/refphoto/kan.png',
};

const KRATHONGS = [
  { top: -8, size: 66, duration: 3.8, delay: 0.0, rotate: -8 },
  { top: 11, size: 52, duration: 3.2, delay: 0.35, rotate: 7 },
  { top: 31, size: 70, duration: 4.1, delay: 0.1, rotate: -3 },
  { top: 55, size: 58, duration: 3.5, delay: 0.65, rotate: 10 },
  { top: 75, size: 48, duration: 3.0, delay: 0.2, rotate: -12 },
  { top: 2, size: 43, duration: 3.1, delay: 1.15, rotate: 13 },
  { top: 24, size: 55, duration: 3.7, delay: 1.35, rotate: -7 },
  { top: 48, size: 72, duration: 4.2, delay: 1.0, rotate: 4 },
  { top: 69, size: 60, duration: 3.4, delay: 1.45, rotate: -4 },
  { top: 84, size: 44, duration: 3.0, delay: 1.7, rotate: 8 },
] as const;

const LANTERNS = [
  { left: -5, size: 42, duration: 4.0, delay: 0.0, drift: 12 },
  { left: 8, size: 31, duration: 3.4, delay: 0.45, drift: -8 },
  { left: 19, size: 38, duration: 4.2, delay: 0.15, drift: 7 },
  { left: 31, size: 46, duration: 3.8, delay: 0.75, drift: -12 },
  { left: 44, size: 33, duration: 3.2, delay: 0.3, drift: 9 },
  { left: 55, size: 44, duration: 4.4, delay: 0.05, drift: -6 },
  { left: 68, size: 36, duration: 3.5, delay: 0.6, drift: 10 },
  { left: 81, size: 41, duration: 4.1, delay: 0.25, drift: -9 },
  { left: 91, size: 34, duration: 3.3, delay: 0.9, drift: 8 },
  { left: 2, size: 36, duration: 3.5, delay: 1.55, drift: -7 },
  { left: 15, size: 48, duration: 4.3, delay: 1.25, drift: 11 },
  { left: 28, size: 32, duration: 3.1, delay: 1.8, drift: -10 },
  { left: 47, size: 40, duration: 3.9, delay: 1.45, drift: 7 },
  { left: 62, size: 49, duration: 4.5, delay: 1.1, drift: -11 },
  { left: 77, size: 31, duration: 3.2, delay: 1.7, drift: 9 },
  { left: 88, size: 45, duration: 4.0, delay: 1.35, drift: -8 },
] as const;

const WATER_BLOBS = [
  { left: -4, top: 4, size: 35, delay: 0.0, hue: '#38bdf8' },
  { left: 17, top: -8, size: 28, delay: 0.35, hue: '#7dd3fc' },
  { left: 43, top: 3, size: 42, delay: 0.15, hue: '#0ea5e9' },
  { left: 72, top: -6, size: 34, delay: 0.55, hue: '#60a5fa' },
  { left: 88, top: 15, size: 26, delay: 0.25, hue: '#38bdf8' },
  { left: -8, top: 37, size: 43, delay: 0.65, hue: '#60a5fa' },
  { left: 20, top: 30, size: 31, delay: 0.1, hue: '#0ea5e9' },
  { left: 56, top: 32, size: 38, delay: 0.45, hue: '#7dd3fc' },
  { left: 82, top: 42, size: 45, delay: 0.05, hue: '#0284c7' },
  { left: 4, top: 67, size: 37, delay: 0.3, hue: '#38bdf8' },
  { left: 31, top: 61, size: 47, delay: 0.6, hue: '#60a5fa' },
  { left: 65, top: 69, size: 32, delay: 0.2, hue: '#7dd3fc' },
  { left: 85, top: 76, size: 40, delay: 0.5, hue: '#0ea5e9' },
  { left: 44, top: 88, size: 29, delay: 0.0, hue: '#38bdf8' },
] as const;

const ITEM_ALIASES: Record<string, PartyEffectItem> = {
  krathong: 'krathong',
  kratong: 'krathong',
  loykrathong: 'krathong',
  'loy-krathong': 'krathong',
  กระทง: 'krathong',
  lantern: 'lantern',
  komloy: 'lantern',
  'kom-loy': 'lantern',
  'sky-lantern': 'lantern',
  โคม: 'lantern',
  โคมลอย: 'lantern',
  watergun: 'watergun',
  'water-gun': 'watergun',
  squirtgun: 'watergun',
  'squirt-gun': 'watergun',
  ปืนฉีดน้ำ: 'watergun',
  bowl: 'bowl',
  kan: 'bowl',
  waterbowl: 'bowl',
  'water-bowl': 'bowl',
  ขัน: 'bowl',
  ขันน้ำ: 'bowl',
};

function normalizeItem(item: string): PartyEffectItem | null {
  const normalized = item.trim().toLocaleLowerCase('en-US').replace(/[\s_]+/g, '-');
  return ITEM_ALIASES[normalized] ?? ITEM_ALIASES[item.trim()] ?? null;
}

function targetsLocalPlayer(effect: PartyEffectEvent, localUid: string): boolean {
  const sourceUid = effect.sourceUid ?? effect.attackerUid ?? effect.fromUid ?? null;
  const singleTarget = effect.targetUid ?? effect.recipientUid ?? null;
  const targetList = effect.targetUids ?? effect.recipientUids ?? null;
  const targetsEveryone = singleTarget === '*' || singleTarget === 'all'
    || targetList?.some((uid) => uid === '*' || uid === 'all');

  if (targetsEveryone) return sourceUid !== localUid;
  if (singleTarget) return singleTarget === localUid;
  if (targetList && targetList.length > 0) return targetList.includes(localUid);
  return !sourceUid || sourceUid !== localUid;
}

function getRemainingDuration(effect: PartyEffectEvent): number {
  const now = Date.now();
  if (typeof effect.expiresAtMs === 'number') {
    return Math.max(0, Math.min(PARTY_EFFECT_DURATION_MS, effect.expiresAtMs - now));
  }
  if (typeof effect.expiresAt === 'number') {
    return Math.max(0, Math.min(PARTY_EFFECT_DURATION_MS, effect.expiresAt - now));
  }
  if (typeof effect.createdAtMs === 'number') {
    return Math.max(0, PARTY_EFFECT_DURATION_MS - Math.max(0, now - effect.createdAtMs));
  }
  if (typeof effect.startedAt === 'number') {
    return Math.max(0, PARTY_EFFECT_DURATION_MS - Math.max(0, now - effect.startedAt));
  }
  return PARTY_EFFECT_DURATION_MS;
}

function playProceduralEffect(item: PartyEffectItem): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const AudioContextConstructor = window.AudioContext
    ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextConstructor) return () => undefined;

  let context: AudioContext;
  try {
    context = new AudioContextConstructor({ latencyHint: 'interactive' });
  } catch {
    return () => undefined;
  }

  const sources: Array<OscillatorNode | AudioBufferSourceNode> = [];
  const now = context.currentTime + 0.01;

  const addNoise = (
    duration: number,
    filterType: BiquadFilterType,
    startFrequency: number,
    endFrequency: number,
    peakGain: number,
  ) => {
    const frameCount = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, frameCount, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = Math.random() * 2 - 1;
    }

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    filter.type = filterType;
    filter.Q.value = filterType === 'bandpass' ? 1.5 : 0.75;
    filter.frequency.setValueAtTime(Math.max(40, startFrequency), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFrequency), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peakGain), now + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(gain).connect(context.destination);
    source.start(now);
    source.stop(now + duration + 0.02);
    sources.push(source);
  };

  const addBubbleTone = (frequency: number, duration: number, peakGain: number) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.42, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
    sources.push(oscillator);
  };

  if (item === 'krathong' || item === 'lantern') {
    addNoise(0.9, 'bandpass', item === 'lantern' ? 420 : 250, 1_800, 0.18);
    addBubbleTone(item === 'lantern' ? 520 : 260, 0.42, 0.045);
  } else if (item === 'watergun') {
    addNoise(0.72, 'highpass', 180, 2_400, 0.2);
    addNoise(0.48, 'lowpass', 1_900, 320, 0.16);
    addBubbleTone(680, 0.38, 0.07);
  } else {
    addNoise(0.95, 'lowpass', 2_300, 190, 0.28);
    addNoise(0.55, 'bandpass', 900, 280, 0.12);
    addBubbleTone(430, 0.52, 0.08);
  }

  void context.resume().catch(() => {
    if (context.state !== 'closed') void context.close().catch(() => undefined);
  });

  const closeTimer = window.setTimeout(() => {
    if (context.state !== 'closed') void context.close().catch(() => undefined);
  }, 1_600);

  return () => {
    window.clearTimeout(closeTimer);
    sources.forEach((source) => {
      try {
        source.stop();
      } catch {
        // A source that has already finished does not need further cleanup.
      }
    });
    if (context.state !== 'closed') void context.close().catch(() => undefined);
  };
}

function KrathongStorm({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-amber-950/10">
      {KRATHONGS.map((krathong, index) => (
        <motion.img
          key={`${krathong.top}-${krathong.delay}`}
          src={EFFECT_IMAGES.krathong}
          alt=""
          draggable={false}
          className={`absolute max-w-none select-none drop-shadow-[0_22px_24px_rgba(0,0,0,0.72)] ${index >= 6 ? 'hidden sm:block' : ''}`}
          style={{
            top: `${krathong.top}%`,
            left: reduceMotion ? `${(index * 23) % 88 - 8}%` : 0,
            width: `${krathong.size}vmin`,
          }}
          initial={reduceMotion ? false : { x: '-78vmin', rotate: krathong.rotate, opacity: 0.35 }}
          animate={reduceMotion
            ? { opacity: 0.92, rotate: krathong.rotate }
            : {
                x: 'calc(100vw + 80vmin)',
                y: [0, 16, -9, 8],
                rotate: [krathong.rotate, krathong.rotate + 8, krathong.rotate - 5],
                opacity: [0.42, 1, 1, 0.72],
              }}
          transition={reduceMotion
            ? { duration: 0.12, delay: Math.min(0.12, krathong.delay * 0.05) }
            : { duration: krathong.duration, delay: krathong.delay, ease: 'linear', repeat: Infinity }}
        />
      ))}
    </div>
  );
}

function LanternStorm({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-orange-950/15">
      {LANTERNS.map((lantern, index) => (
        <motion.img
          key={`${lantern.left}-${lantern.delay}`}
          src={EFFECT_IMAGES.lantern}
          alt=""
          draggable={false}
          className={`absolute max-w-none select-none drop-shadow-[0_0_34px_rgba(251,146,60,0.72)] ${index >= 9 ? 'hidden sm:block' : ''}`}
          style={{
            left: `${lantern.left}%`,
            bottom: reduceMotion ? `${(index * 17) % 85 - 8}%` : `-${lantern.size}vmin`,
            width: `${lantern.size}vmin`,
          }}
          initial={reduceMotion ? false : { y: 0, rotate: -4, opacity: 0.35 }}
          animate={reduceMotion
            ? { opacity: 0.94, rotate: (index % 3 - 1) * 5 }
            : {
                y: `calc(-100vh - ${lantern.size * 1.7}vmin)`,
                x: [0, lantern.drift, -lantern.drift * 0.6, lantern.drift * 0.35],
                rotate: [-5, 6, -3],
                opacity: [0.3, 1, 1, 0.6],
              }}
          transition={reduceMotion
            ? { duration: 0.12, delay: Math.min(0.12, lantern.delay * 0.05) }
            : { duration: lantern.duration, delay: lantern.delay, ease: 'linear', repeat: Infinity }}
        />
      ))}
    </div>
  );
}

function WaterGunBlast({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-sky-950/12">
      {WATER_BLOBS.map((blob, index) => (
        <motion.div
          key={`${blob.left}-${blob.top}`}
          className="absolute rounded-[45%_55%_58%_42%/55%_42%_58%_45%] border-4 border-white/30 shadow-[inset_0_0_32px_rgba(255,255,255,0.46),0_16px_32px_rgba(3,105,161,0.4)]"
          style={{
            left: `${blob.left}%`,
            top: `${blob.top}%`,
            width: `${blob.size}vmin`,
            height: `${blob.size * 0.82}vmin`,
            background: `radial-gradient(circle at 30% 24%, rgba(255,255,255,0.86), ${blob.hue} 27%, rgba(2,132,199,0.88) 72%)`,
          }}
          initial={reduceMotion ? false : { opacity: 0, scale: 0.25, rotate: index * 19 }}
          animate={reduceMotion
            ? { opacity: 0.86, scale: 1, rotate: index * 19 }
            : {
                opacity: [0, 0.94, 0.82, 0],
                scale: [0.28, 1.22, 1.08, 1.42],
                x: [0, (index % 2 ? -1 : 1) * 22],
                y: [0, (index % 3 - 1) * 20],
                rotate: [index * 19, index * 19 + 22],
              }}
          transition={reduceMotion
            ? { duration: 0.12 }
            : { duration: 1.85, delay: blob.delay, ease: 'easeOut', repeat: Infinity, repeatDelay: 0.25 }}
        />
      ))}

      <motion.img
        src={EFFECT_IMAGES.watergun}
        alt=""
        draggable={false}
        className="absolute left-1/2 top-1/2 z-20 w-[min(78vmin,720px)] max-w-none -translate-x-1/2 -translate-y-1/2 select-none drop-shadow-[0_30px_35px_rgba(0,0,0,0.72)] [clip-path:inset(0_8%_0_0)]"
        initial={reduceMotion ? false : { opacity: 0, scale: 0.35, rotate: -24 }}
        animate={reduceMotion
          ? { opacity: 1, scale: 1, rotate: -8 }
          : { opacity: 1, scale: [0.72, 1.05, 0.92, 1.03], rotate: [-24, 336, 696] }}
        transition={reduceMotion
          ? { duration: 0.12 }
          : { opacity: { duration: 0.18 }, scale: { duration: 0.9, repeat: Infinity }, rotate: { duration: 2.25, ease: 'linear', repeat: Infinity } }}
      />
    </div>
  );
}

function BowlSplash({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-sky-300/18" data-party-blur-local-feed="true">
      <motion.div
        className="absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,rgba(224,242,254,0.16),rgba(14,165,233,0.28)_52%,rgba(3,105,161,0.38))]"
        initial={reduceMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduceMotion ? 0.12 : 0.24 }}
      />
      <motion.img
        src={EFFECT_IMAGES.bowl}
        alt=""
        draggable={false}
        className="absolute left-1/2 top-1/2 h-[112vh] w-[112vw] max-w-none -translate-x-1/2 -translate-y-1/2 select-none object-contain drop-shadow-[0_28px_42px_rgba(2,45,90,0.7)]"
        initial={reduceMotion ? false : { y: '65vh', opacity: 0.25, scale: 0.7, rotate: -10 }}
        animate={reduceMotion
          ? { y: 0, opacity: 0.98, scale: 1.08, rotate: 0 }
          : {
              y: ['65vh', '-7vh', '1vh', '-2vh'],
              opacity: [0.25, 1, 1, 0.96],
              scale: [0.7, 1.18, 1.06, 1.12],
              rotate: [-10, 7, -4, 3],
            }}
        transition={reduceMotion ? { duration: 0.12 } : { duration: 0.88, ease: 'easeOut' }}
      />
      {!reduceMotion && (
        <motion.div
          className="absolute inset-x-[-12%] top-[38%] h-[32%] rounded-[50%] bg-gradient-to-b from-white/38 via-sky-200/45 to-sky-500/20 blur-xl"
          initial={{ opacity: 0, scaleX: 0.25, scaleY: 0.3 }}
          animate={{ opacity: [0, 0.85, 0.45], scaleX: [0.25, 1.1, 1.28], scaleY: [0.3, 1, 0.72] }}
          transition={{ duration: 0.72, ease: 'easeOut' }}
        />
      )}
    </div>
  );
}

function EffectScene({ item, reduceMotion }: { item: PartyEffectItem; reduceMotion: boolean }) {
  if (item === 'krathong') return <KrathongStorm reduceMotion={reduceMotion} />;
  if (item === 'lantern') return <LanternStorm reduceMotion={reduceMotion} />;
  if (item === 'watergun') return <WaterGunBlast reduceMotion={reduceMotion} />;
  return <BowlSplash reduceMotion={reduceMotion} />;
}

export default function PartyAttackLayer({
  activeEffect,
  localUid,
  onEffectEnd,
}: PartyAttackLayerProps) {
  // Attack motion is essential gameplay feedback, so keep the entrance and
  // travel animation active even when the surrounding OS reduces UI motion.
  const prefersReducedMotion = false;
  const [expiredEffectId, setExpiredEffectId] = useState<string | null>(null);
  const onEffectEndRef = useRef(onEffectEnd);
  const activeEffectRef = useRef(activeEffect);
  onEffectEndRef.current = onEffectEnd;
  activeEffectRef.current = activeEffect;

  const normalizedItem = useMemo(
    () => activeEffect ? normalizeItem(activeEffect.item) : null,
    [activeEffect],
  );
  const isForLocalPlayer = Boolean(
    activeEffect
    && normalizedItem
    && targetsLocalPlayer(activeEffect, localUid),
  );
  const effectId = activeEffect?.id ?? null;
  const isVisible = Boolean(
    activeEffect
    && normalizedItem
    && isForLocalPlayer
    && effectId !== expiredEffectId,
  );

  useEffect(() => {
    const effect = activeEffectRef.current;
    if (!effect || !normalizedItem || !isForLocalPlayer || !effectId) return undefined;
    const duration = getRemainingDuration(effect);
    if (duration <= 0) {
      setExpiredEffectId(effectId);
      onEffectEndRef.current?.(effect);
      return undefined;
    }

    const stopAudio = playProceduralEffect(normalizedItem);
    const timer = window.setTimeout(() => {
      setExpiredEffectId(effectId);
      onEffectEndRef.current?.(effect);
    }, duration);

    return () => {
      window.clearTimeout(timer);
      stopAudio();
    };
  }, [effectId, isForLocalPlayer, normalizedItem]);

  useEffect(() => {
    if (!isVisible || normalizedItem !== 'bowl') return undefined;

    const addedBlurClass: HTMLElement[] = [];
    document.querySelectorAll<HTMLElement>('[data-party-local-feed]').forEach((element) => {
      const marker = element.dataset.partyLocalFeed;
      const isLocalFeed = marker === localUid || marker === 'true' || marker === '' || marker === 'local';
      if (!isLocalFeed || element.classList.contains(PARTY_LOCAL_FEED_BLUR_CLASS)) return;
      element.classList.add(PARTY_LOCAL_FEED_BLUR_CLASS);
      addedBlurClass.push(element);
    });

    return () => {
      addedBlurClass.forEach((element) => element.classList.remove(PARTY_LOCAL_FEED_BLUR_CLASS));
    };
  }, [isVisible, localUid, normalizedItem]);

  return (
    <>
      <style>{`
        .${PARTY_LOCAL_FEED_BLUR_CLASS} {
          filter: blur(15px) saturate(0.72) brightness(0.82) !important;
          transition: filter 180ms ease-out;
        }
        @media (prefers-reduced-motion: reduce) {
          .${PARTY_LOCAL_FEED_BLUR_CLASS} {
            transition: none !important;
          }
        }
      `}</style>
      <AnimatePresence>
        {isVisible && activeEffect && normalizedItem && (
          <motion.div
            key={effectId}
            aria-hidden="true"
            data-party-effect={normalizedItem}
            data-party-effect-source={activeEffect.sourceUid ?? activeEffect.attackerUid ?? activeEffect.fromUid ?? undefined}
            data-party-blur-local-feed={normalizedItem === 'bowl' ? 'true' : undefined}
            data-party-local-uid={localUid}
            className="pointer-events-none fixed inset-0 z-[450] isolate overflow-hidden select-none"
            initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.18 : 0.34, ease: 'easeOut' }}
          >
            <motion.div
              className="absolute left-1/2 top-1/2 z-50 h-[36vmin] w-[36vmin] -translate-x-1/2 -translate-y-1/2 rounded-full border-[10px] border-white/45"
              initial={{ opacity: 0.85, scale: 0.12 }}
              animate={{ opacity: 0, scale: 2.6 }}
              transition={{ duration: prefersReducedMotion ? 0.2 : 0.62, ease: 'easeOut' }}
            />
            <EffectScene item={normalizedItem} reduceMotion={prefersReducedMotion} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
