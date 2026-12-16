import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, X } from 'lucide-react';
import type { ActivityHistory } from '../types';
import ThemeBackdrop from './ThemeBackdrop';

interface DailyPoint {
  dateKey: string;
  label: string;
  avgPercent: number | null;
  activityCount: number;
}

function buildDailyPoints(history: ActivityHistory[], limit?: number): DailyPoint[] {
  const byDay = new Map<string, { percents: number[]; count: number }>();

  for (const item of history) {
    const d = new Date(item.timestamp);
    const dateKey = [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-');

    const entry = byDay.get(dateKey) ?? { percents: [], count: 0 };
    if (item.score !== undefined && item.maxScore && item.maxScore > 0) {
      entry.percents.push((item.score / item.maxScore) * 100);
    }
    entry.count += 1;
    byDay.set(dateKey, entry);
  }

  const entries = Array.from(byDay.entries()).sort(([a], [b]) => a.localeCompare(b));
  const visibleEntries = limit ? entries.slice(-limit) : entries;

  return visibleEntries.map(([dateKey, { percents, count }]) => {
      const [y, m, d] = dateKey.split('-').map(Number);
      const label = new Date(y, m - 1, d).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short',
      });
      return {
        dateKey,
        label,
        avgPercent: percents.length
          ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length)
          : null,
        activityCount: count,
      };
  });
}

interface ProgressChartProps {
  history: ActivityHistory[];
  chapters: ChapterProgressSummary[];
}

export interface ChapterProgressSummary {
  chapter: number;
  title: string;
  completedStages: number;
  totalStages: number;
  passed: boolean;
  postTestScore?: number | null;
  theoryScores: number[];
  practiceScores: number[];
  completedStageNames: string[];
}

interface SkillStat {
  label: string;
  value: number;
}

function averagePercent(items: ActivityHistory[]): number {
  const percents = items
    .filter((item) => item.score !== undefined && item.maxScore && item.maxScore > 0)
    .map((item) => (item.score! / item.maxScore!) * 100);

  if (!percents.length) return 0;
  return Math.round(percents.reduce((a, b) => a + b, 0) / percents.length);
}

function averageValues(values: number[]): number {
  const valid = values.filter(value => Number.isFinite(value));
  if (!valid.length) return 0;
  return Math.round(valid.reduce((sum, value) => sum + value, 0) / valid.length);
}

function buildSkillStats(history: ActivityHistory[], chapters: ChapterProgressSummary[]): SkillStat[] {
  const scored = history.filter((item) => item.score !== undefined && item.maxScore && item.maxScore > 0);
  const theory = history.filter((item) => item.type === 'theory' || item.type === 'quiz');
  const practice = history.filter((item) => item.type === 'practice');
  const tests = history.filter((item) => item.type === 'test');
  const recent = history.filter((item) => Date.now() - item.timestamp <= 7 * 24 * 60 * 60 * 1000);
  const theoryFromProgress = chapters.flatMap(chapter => chapter.theoryScores);
  const practiceFromProgress = chapters.flatMap(chapter => chapter.practiceScores);
  const postTestsFromProgress = chapters.flatMap(chapter => (
    chapter.postTestScore === null || chapter.postTestScore === undefined ? [] : [chapter.postTestScore]
  ));
  const completion = chapters.length > 0
    ? Math.round(chapters.reduce((sum, chapter) => sum + chapter.completedStages / Math.max(1, chapter.totalStages), 0) / chapters.length * 100)
    : 0;
  const theoryValue = averageValues([
    ...theoryFromProgress,
    ...(theory.length ? [averagePercent(theory)] : []),
  ]);
  const practiceValue = averageValues([
    ...practiceFromProgress,
    ...(practice.length ? [averagePercent(practice)] : []),
  ]);
  const testValue = averageValues([
    ...postTestsFromProgress,
    ...(tests.length ? [averagePercent(tests)] : []),
  ]);

  return [
    { label: 'ทฤษฎี', value: theoryValue },
    { label: 'ปฏิบัติ', value: practiceValue },
    { label: 'ทบทวนท้ายบท', value: testValue },
    { label: 'สม่ำเสมอ', value: Math.min(100, recent.length * 14) },
    { label: 'ความคืบหน้า', value: chapters.length ? completion : averagePercent(scored) },
  ];
}

function ProgressLineChart({ points, large = false }: { points: DailyPoint[]; large?: boolean }) {
  const chartW = large ? 760 : 320;
  const chartH = large ? 300 : 140;
  const padL = large ? 52 : 36;
  const padR = large ? 24 : 12;
  const padT = large ? 22 : 12;
  const padB = large ? 54 : 32;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const scored = points.filter((p) => p.avgPercent !== null);
  const xAt = (i: number) =>
    padL + (points.length <= 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const yAt = (v: number) => padT + innerH - (v / 100) * innerH;
  const linePath = scored
    .map((p, idx) => {
      const pointIdx = points.findIndex((pt) => pt.dateKey === p.dateKey);
      return `${idx === 0 ? 'M' : 'L'} ${xAt(pointIdx)} ${yAt(p.avgPercent!)}`;
    })
    .join(' ');
  const barMax = Math.max(...points.map((p) => p.activityCount), 1);
  const palette = large
    ? {
        line: '#67e8f9',
        bar: 'rgba(196,181,253,0.36)',
        point: '#f9a8d4',
        pointStroke: '#312e81',
        label: '#cbd5e1',
      }
    : {
        line: '#C5A028',
        bar: 'rgba(197,160,40,0.15)',
        point: '#C5A028',
        pointStroke: '#0F0F0F',
        label: '#737373',
      };

  return (
    <svg
      viewBox={`0 0 ${chartW} ${chartH}`}
      className="w-full h-auto"
      role="img"
      aria-label="กราฟพัฒนาการรายวัน"
    >
      {[0, 25, 50, 75, 100].map((v) => (
        <g key={v}>
          <line
            x1={padL}
            y1={yAt(v)}
            x2={chartW - padR}
            y2={yAt(v)}
            stroke="rgba(197,160,40,0.12)"
            strokeWidth={1}
          />
          <text x={padL - 8} y={yAt(v) + 4} textAnchor="end" fill="#737373" fontSize={large ? 11 : 8}>
            {v}
          </text>
        </g>
      ))}

      {points.map((p, i) => {
        const barH = (p.activityCount / barMax) * (innerH * 0.25);
        return (
          <rect
            key={`bar-${p.dateKey}`}
            x={xAt(i) - (large ? 6 : 4)}
            y={padT + innerH - barH}
            width={large ? 12 : 8}
            height={barH}
            fill={palette.bar}
            rx={2}
          />
        );
      })}

      {scored.length >= 2 && (
        <path
          d={linePath}
          fill="none"
          stroke={palette.line}
          strokeWidth={large ? 3 : 2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {points.map((p, i) => (
        <g key={p.dateKey}>
          {p.avgPercent !== null && (
            <>
              <circle
                cx={xAt(i)}
                cy={yAt(p.avgPercent)}
                r={large ? 6 : 4}
                fill={palette.point}
                stroke={palette.pointStroke}
                strokeWidth={1.5}
              />
              {large && (
                <text x={xAt(i)} y={yAt(p.avgPercent) - 12} textAnchor="middle" fill="#F5EECF" fontSize={10}>
                  {p.avgPercent}%
                </text>
              )}
            </>
          )}
          <text
            x={xAt(i)}
            y={chartH - (large ? 18 : 8)}
            textAnchor="middle"
            fill={palette.label}
            fontSize={large ? 10 : 7}
            transform={points.length > (large ? 10 : 7) ? `rotate(-25, ${xAt(i)}, ${chartH - (large ? 18 : 8)})` : undefined}
          >
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function RadarChart({ stats, vibrant = false }: { stats: SkillStat[]; vibrant?: boolean }) {
  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 108;
  const pointAt = (idx: number, value: number) => {
    const angle = -Math.PI / 2 + (idx / stats.length) * Math.PI * 2;
    const r = radius * (value / 100);
    return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
  };
  const maxPointAt = (idx: number) => pointAt(idx, 100);
  const polygon = stats.map((stat, idx) => pointAt(idx, stat.value)).map((p) => `${p.x},${p.y}`).join(' ');
  const palette = vibrant
    ? { line: 'rgba(103,232,249,0.26)', fill: 'rgba(167,139,250,0.28)', edge: '#a78bfa', dot: '#f9a8d4', label: '#67e8f9' }
    : { line: 'rgba(197,160,40,0.16)', fill: 'rgba(197,160,40,0.22)', edge: '#C5A028', dot: '#F5EECF', label: '#D4AF37' };

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-sm mx-auto h-auto" role="img" aria-label="กราฟใยแมงมุมแสดงความสามารถปัจจุบัน">
      {[0.25, 0.5, 0.75, 1].map((scale) => (
        <polygon
          key={scale}
          points={stats.map((_, idx) => {
            const p = pointAt(idx, scale * 100);
            return `${p.x},${p.y}`;
          }).join(' ')}
          fill="none"
          stroke={palette.line}
          strokeWidth={1}
        />
      ))}
      {stats.map((stat, idx) => {
        const p = maxPointAt(idx);
        const label = pointAt(idx, 118);
        return (
          <g key={stat.label}>
            <line x1={cx} y1={cy} x2={p.x} y2={p.y} stroke={palette.line} />
            <text x={label.x} y={label.y + 4} textAnchor="middle" fill={palette.label} fontSize={12} fontWeight={700}>
              {stat.label}
            </text>
            <text x={label.x} y={label.y + 19} textAnchor="middle" fill="#A3A3A3" fontSize={10}>
              {stat.value}%
            </text>
          </g>
        );
      })}
      <polygon points={polygon} fill={palette.fill} stroke={palette.edge} strokeWidth={2.5} />
      {stats.map((stat, idx) => {
        const p = pointAt(idx, stat.value);
        return <circle key={`${stat.label}-dot`} cx={p.x} cy={p.y} r={4} fill={palette.dot} stroke={palette.edge} />;
      })}
    </svg>
  );
}

export default function ProgressChart({ history, chapters }: ProgressChartProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const points = useMemo(() => buildDailyPoints(history, 14), [history]);
  const fullPoints = useMemo(() => buildDailyPoints(history), [history]);
  const skillStats = useMemo(() => buildSkillStats(history, chapters), [history, chapters]);
  const passedChapters = chapters.filter(chapter => chapter.passed).length;
  const expandedModal = isExpanded ? (
    <div
      className="fixed inset-0"
      style={{
        zIndex: 2147483647,
        background: 'rgba(3,6,20,0.62)',
        backdropFilter: 'blur(8px)',
        overflowY: 'auto',
        padding: '24px',
      }}
    >
      <ThemeBackdrop theme="loykratong" dim="soft" />
      <div className="relative z-10" style={{ minHeight: '100%', display: 'flex', alignItems: 'flex-start', justifyContent: 'center' }}>
        <div
          className="wanna-full-progress-surface w-full max-w-7xl border rounded-2xl shadow-2xl overflow-hidden"
          style={{ maxWidth: '1120px' }}
        >
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-wanna-border">
            <div>
              <h2 className="font-formal text-xl font-bold text-wanna-gold">กราฟพัฒนาการแบบเต็ม</h2>
              <p className="text-xs text-neutral-500">ทำครบ {passedChapters} จาก {chapters.length} บท พร้อมคะแนนและด่านที่เรียนจบจริง</p>
            </div>
            <button
              type="button"
              onClick={() => setIsExpanded(false)}
              className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-lg border border-neutral-700 text-neutral-300 hover:text-red-300 hover:border-red-500/40 transition-colors"
              aria-label="ปิดกราฟเต็ม"
            >
              <X size={18} />
            </button>
          </div>

          <div className="grid gap-3 border-b border-wanna-border p-5 sm:grid-cols-3">
            {chapters.map(chapter => {
              const percent = Math.round(chapter.completedStages / Math.max(1, chapter.totalStages) * 100);
              const accent = chapter.chapter === 1
                ? { card: 'border-violet-300/30 bg-violet-950/25', text: 'text-violet-200', meter: 'bg-violet-400' }
                : chapter.chapter === 2
                  ? { card: 'border-cyan-300/30 bg-cyan-950/25', text: 'text-cyan-200', meter: 'bg-cyan-400' }
                  : { card: 'border-rose-300/30 bg-rose-950/25', text: 'text-rose-200', meter: 'bg-rose-400' };
              return (
                <section key={chapter.chapter} className={`rounded-xl border p-4 backdrop-blur-sm ${accent.card}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className={`text-[10px] font-bold ${accent.text}`}>บทที่ {chapter.chapter}</div>
                      <h3 className="mt-1 text-sm font-bold text-neutral-200">{chapter.title}</h3>
                    </div>
                    <span className={`shrink-0 rounded-md border px-2 py-1 text-[10px] font-bold ${chapter.passed ? 'border-emerald-700/40 bg-emerald-950/30 text-emerald-300' : 'border-neutral-700 bg-neutral-900 text-neutral-400'}`}>
                      {chapter.passed ? 'ทำครบแล้ว' : 'กำลังเรียน'}
                    </span>
                  </div>
                  <div className="mt-4 flex items-center justify-between text-[10px] text-neutral-400">
                    <span>ทำแล้ว {chapter.completedStages}/{chapter.totalStages} ด่าน</span>
                    <span>{percent}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-neutral-800">
                    <div className={`h-full ${accent.meter}`} style={{ width: `${percent}%` }} />
                  </div>
                  <div className="mt-3 text-xs text-neutral-400">
                    ทบทวนภาคทฤษฎี <strong className="text-neutral-100">{chapter.postTestScore === null || chapter.postTestScore === undefined ? 'ยังไม่มีคะแนน' : `${chapter.postTestScore}/100`}</strong>
                  </div>
                  <p className="mt-2 text-[10px] leading-relaxed text-neutral-500">
                    {chapter.completedStageNames.length > 0
                      ? `ผ่านแล้ว: ${chapter.completedStageNames.join(', ')}`
                      : 'ยังไม่มีด่านที่ผ่าน'}
                  </p>
                </section>
              );
            })}
          </div>

          <div
            className="p-5"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
              gap: '20px',
            }}
          >
            <section className="rounded-xl border border-cyan-300/25 bg-slate-950/45 p-4 backdrop-blur-sm" style={{ minWidth: 0 }}>
              <div className="flex items-center justify-between gap-3 mb-3">
                <h3 className="text-sm font-bold text-neutral-200">กราฟเส้นตามวันที่</h3>
                <span className="text-[10px] text-neutral-500">คะแนนเฉลี่ยต่อวัน (%)</span>
              </div>
              <ProgressLineChart points={fullPoints} large />
            </section>

            <section className="rounded-xl border border-violet-300/25 bg-violet-950/25 p-4 backdrop-blur-sm" style={{ minWidth: 0 }}>
              <div className="mb-3">
                <h3 className="text-sm font-bold text-neutral-200">กราฟใยแมงมุม</h3>
                <p className="text-[10px] text-neutral-500">ประเมินจากข้อมูลล่าสุดที่บันทึกในระบบ</p>
              </div>
              <RadarChart stats={skillStats} vibrant />
            </section>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className="space-y-3" style={{ width: '100%', maxWidth: '100%', minWidth: 0, overflow: 'hidden' }}>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-wanna-gold/25 bg-wanna-gold/10 text-wanna-gold hover:bg-wanna-gold/15 transition-colors text-[10px] font-bold"
        >
          <Maximize2 size={12} />
          ดูกราฟเต็ม
        </button>
      </div>

      {points.length > 0 ? (
        <div style={{ width: '100%', maxWidth: '100%', overflow: 'hidden' }}>
          <ProgressLineChart points={points} />
        </div>
      ) : (
        <p className="py-7 text-center text-xs text-neutral-500">ยังไม่มีกิจกรรมรายวัน แต่ดูสถานะด่านและคะแนนเดิมได้ในกราฟเต็ม</p>
      )}

      <div className="flex flex-wrap gap-3 text-[10px] text-neutral-500 justify-center">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-wanna-gold inline-block rounded" />
          คะแนนเฉลี่ย (%)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 bg-wanna-gold/15 inline-block rounded-sm" />
          จำนวนกิจกรรม/วัน
        </span>
      </div>

      {points.length > 0 && <div className="space-y-1.5 max-h-[120px] overflow-y-auto pr-1">
        {[...points].reverse().map((p) => (
          <div key={p.dateKey} className="flex justify-between text-[10px] text-neutral-400">
            <span>{p.label}</span>
            <span>
              {p.avgPercent !== null ? `${p.avgPercent}% เฉลี่ย` : '—'}
              {' · '}
              {p.activityCount} กิจกรรม
            </span>
          </div>
        ))}
      </div>}

      {expandedModal && createPortal(expandedModal, document.body)}
    </div>
  );
}
