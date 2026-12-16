import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  FileImage,
  FileText,
  Lock,
  RefreshCw,
  Sparkles,
  UserRoundCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { createPortal } from 'react-dom';
import { claimCertificateIdentity } from '../services/progressService';

type CertificateTier = 'pass' | 'good' | 'excellent';
type DownloadFormat = 'png' | 'pdf';

interface ChapterCertificateScore {
  chapter: 1 | 2 | 3;
  title: string;
  score: number;
}

interface CertificateCenterProps {
  uid: string | null;
  email: string | null;
  chapterScores: ChapterCertificateScore[];
  onRetake: (chapter: 1 | 2 | 3) => void;
}

interface TierDefinition {
  id: CertificateTier;
  title: string;
  shortTitle: string;
  requirement: string;
  description: string;
  accent: string;
}

const TIERS: TierDefinition[] = [
  {
    id: 'pass',
    title: 'เกียรติบัตรผ่านเกณฑ์',
    shortTitle: 'ผ่านหลักสูตร',
    requirement: 'เรียนจบครบ 3 บท',
    description: 'ได้ผ่านการเรียนรู้ฝึกฝนนาฏศิลป์ครบหลักสูตรจากโปรแกรมวันนา',
    accent: '#c99a2d',
  },
  {
    id: 'good',
    title: 'เกียรติบัตรคะแนนดี',
    shortTitle: 'ระดับดี',
    requirement: 'คะแนนเฉลี่ยมากกว่า 80',
    description: 'ได้ผ่านการเรียนรู้ฝึกฝนนาฏศิลป์ครบหลักสูตรจากโปรแกรมวันนา โดยมีคะแนนโดยรวมในระดับดี (มากกว่า 80 คะแนน จาก 100 คะแนน)',
    accent: '#34a77a',
  },
  {
    id: 'excellent',
    title: 'เกียรติบัตรคะแนนดีเยี่ยม',
    shortTitle: 'ระดับดีเยี่ยม',
    requirement: 'คะแนนเฉลี่ยมากกว่า 90',
    description: 'ได้ผ่านการเรียนรู้ฝึกฝนนาฏศิลป์ครบหลักสูตรจากโปรแกรมวันนา โดยมีคะแนนโดยรวมในระดับดีเยี่ยม (มากกว่า 90 คะแนน จาก 100 คะแนน)',
    accent: '#8b5cf6',
  },
];

const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

function certificateNameKey(email: string): string {
  return `wanna_certificate_name_${email}`;
}

function certificateIssuedAtKey(email: string): string {
  return `wanna_certificate_issued_at_${email}`;
}

function formatThaiIssueDate(timestamp: number): string {
  const date = new Date(timestamp);
  return `ให้ไว้ ณ วันที่ ${date.getDate()} ${THAI_MONTHS[date.getMonth()]} พ.ศ. ${date.getFullYear() + 543}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`โหลดภาพไม่สำเร็จ: ${src}`));
    image.src = src;
  });
}

function drawCover(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = (image.naturalWidth - sourceWidth) / 2;
  const sourceY = (image.naturalHeight - sourceHeight) / 2;
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
}

function drawWrappedCenteredText(
  context: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  words.forEach((word) => {
    const testLine = line ? `${line} ${word}` : word;
    if (line && context.measureText(testLine).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = testLine;
    }
  });
  if (line) lines.push(line);
  lines.forEach((value, index) => context.fillText(value, centerX, startY + index * lineHeight));
  return startY + lines.length * lineHeight;
}

async function renderCertificateCanvas(
  learnerName: string,
  issuedAt: number,
  tier: TierDefinition,
): Promise<HTMLCanvasElement> {
  await document.fonts.ready;
  await Promise.all([
    document.fonts.load('700 60px Sarabun'),
    document.fonts.load('700 72px Charm'),
  ]).catch(() => {});
  const background = await loadImage('/refphoto/theme-loykratong.png');

  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1131;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('ไม่สามารถสร้างเกียรติบัตรได้');

  drawCover(context, background, 0, 0, canvas.width, canvas.height);
  const shade = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  shade.addColorStop(0, 'rgba(10, 18, 38, 0.78)');
  shade.addColorStop(0.5, 'rgba(16, 24, 49, 0.58)');
  shade.addColorStop(1, 'rgba(15, 18, 39, 0.80)');
  context.fillStyle = shade;
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.shadowColor = 'rgba(0, 0, 0, 0.35)';
  context.shadowBlur = 34;
  context.fillStyle = '#fffdf7';
  context.beginPath();
  context.roundRect(68, 58, 1464, 1015, 12);
  context.fill();
  context.shadowBlur = 0;

  context.strokeStyle = '#8b691f';
  context.lineWidth = 7;
  context.strokeRect(86, 76, 1428, 979);
  context.strokeStyle = '#d0aa43';
  context.lineWidth = 2;
  context.strokeRect(104, 94, 1392, 943);
  context.strokeStyle = 'rgba(139, 105, 31, 0.45)';
  context.lineWidth = 1;
  context.strokeRect(116, 106, 1368, 919);

  const drawCorner = (x: number, y: number, sx: number, sy: number) => {
    context.save();
    context.translate(x, y);
    context.scale(sx, sy);
    context.strokeStyle = '#b58a2b';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(0, 74);
    context.quadraticCurveTo(0, 0, 74, 0);
    context.moveTo(13, 74);
    context.quadraticCurveTo(13, 13, 74, 13);
    context.stroke();
    context.fillStyle = '#b58a2b';
    context.save();
    context.translate(29, 29);
    context.rotate(Math.PI / 4);
    context.fillRect(-8, -8, 16, 16);
    context.restore();
    context.restore();
  };
  drawCorner(122, 112, 1, 1);
  drawCorner(1478, 112, -1, 1);
  drawCorner(122, 1019, 1, -1);
  drawCorner(1478, 1019, -1, -1);

  context.textAlign = 'center';
  context.fillStyle = '#5d4315';
  context.font = '700 68px Charm, Sarabun, sans-serif';
  context.fillText('WANNA', 800, 218);

  context.fillStyle = '#a37720';
  context.fillRect(500, 245, 220, 2);
  context.fillRect(880, 245, 220, 2);
  context.beginPath();
  context.arc(800, 245, 7, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#7b5b22';
  context.font = '700 21px Sarabun, sans-serif';
  context.fillText(tier.title, 800, 287);

  context.fillStyle = '#4d4439';
  context.font = '500 28px Sarabun, sans-serif';
  context.fillText('เกียรติบัตรฉบับนี้มอบไว้แก่', 800, 362);

  context.fillStyle = '#211d22';
  context.font = '700 58px Sarabun, sans-serif';
  context.fillText(learnerName, 800, 455);
  const nameLine = context.createLinearGradient(390, 0, 1210, 0);
  nameLine.addColorStop(0, 'rgba(181, 138, 43, 0)');
  nameLine.addColorStop(0.18, '#b58a2b');
  nameLine.addColorStop(0.82, '#b58a2b');
  nameLine.addColorStop(1, 'rgba(181, 138, 43, 0)');
  context.fillStyle = nameLine;
  context.fillRect(390, 481, 820, 2);

  context.fillStyle = '#3f3934';
  context.font = '500 27px Sarabun, sans-serif';
  const descriptionBottom = drawWrappedCenteredText(context, tier.description, 800, 545, 1060, 48);

  context.fillStyle = '#50483f';
  context.font = '500 24px Sarabun, sans-serif';
  context.fillText(formatThaiIssueDate(issuedAt), 800, Math.max(800, descriptionBottom + 68));

  context.fillStyle = '#5d4b30';
  context.font = '700 19px Sarabun, sans-serif';
  context.fillText('วันนา: สื่อการสอนการร่ายรำนาฏศิลป์ไทยผ่านเทคโนโลยี', 800, 940);
  context.font = '600 18px Sarabun, sans-serif';
  context.fillText('การตรวจจับการเคลื่อนไหวด้วยปัญญาประดิษฐ์', 800, 974);

  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('สร้างไฟล์ไม่สำเร็จ')), type, quality);
  });
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  parts.forEach((part) => {
    output.set(part, offset);
    offset += part.length;
  });
  return output;
}

function createPdfWithJpeg(jpeg: Uint8Array, imageWidth: number, imageHeight: number): Blob {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLength = 0;
  const append = (value: string | Uint8Array) => {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    parts.push(bytes);
    byteLength += bytes.length;
  };
  const addTextObject = (id: number, body: string) => {
    offsets[id] = byteLength;
    append(`${id} 0 obj\n${body}\nendobj\n`);
  };

  append('%PDF-1.4\n');
  addTextObject(1, '<< /Type /Catalog /Pages 2 0 R >>');
  addTextObject(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  addTextObject(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>');
  const pageStream = 'q\n841.89 0 0 595.28 0 0 cm\n/Im0 Do\nQ\n';
  addTextObject(4, `<< /Length ${encoder.encode(pageStream).length} >>\nstream\n${pageStream}endstream`);
  offsets[5] = byteLength;
  append(`5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  append(jpeg);
  append('\nendstream\nendobj\n');

  const xrefOffset = byteLength;
  append('xref\n0 6\n0000000000 65535 f \n');
  for (let id = 1; id <= 5; id += 1) {
    append(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  append(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);
  return new Blob([concatBytes(parts)], { type: 'application/pdf' });
}

function safeFilename(value: string): string {
  return value.replace(/[^\p{L}\p{M}\p{N}\-_]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'ผู้เรียน';
}

export default function CertificateCenter({ uid, email, chapterScores, onRetake }: CertificateCenterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [savedName, setSavedName] = useState(() => {
    if (!email) return '';
    return localStorage.getItem(certificateNameKey(email))?.trim() ?? '';
  });
  const [issuedAt, setIssuedAt] = useState(() => {
    if (!email) return Date.now();
    const stored = Number(localStorage.getItem(certificateIssuedAtKey(email)));
    return Number.isFinite(stored) && stored > 0 ? stored : Date.now();
  });
  const [nameDraft, setNameDraft] = useState('');
  const [confirmedOneTime, setConfirmedOneTime] = useState(false);
  const [nameError, setNameError] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [generating, setGenerating] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState('');
  const [preparedDownload, setPreparedDownload] = useState<{
    url: string;
    filename: string;
    format: DownloadFormat;
  } | null>(null);

  useEffect(() => () => {
    if (preparedDownload) URL.revokeObjectURL(preparedDownload.url);
  }, [preparedDownload]);

  const averageScore = useMemo(() => {
    if (chapterScores.length === 0) return 0;
    return chapterScores.reduce((sum, item) => sum + item.score, 0) / chapterScores.length;
  }, [chapterScores]);

  const tierUnlocked = (tier: CertificateTier): boolean => {
    if (tier === 'excellent') return averageScore > 90;
    if (tier === 'good') return averageScore > 80;
    return true;
  };

  const saveLearnerName = async () => {
    if (!email) return;
    const normalized = nameDraft.trim().replace(/\s+/g, ' ');
    if (normalized.length < 2 || normalized.length > 80 || /[\u0000-\u001F<>]/.test(normalized)) {
      setNameError('กรุณากรอกชื่อผู้เรียน 2–80 ตัวอักษร โดยไม่ใช้อักขระพิเศษ < หรือ >');
      return;
    }
    if (!confirmedOneTime) {
      setNameError('กรุณายืนยันก่อนว่าตรวจสอบชื่อถูกต้องแล้ว');
      return;
    }
    setSavingName(true);
    setNameError('');
    const claimedAt = Date.now();
    try {
      const identity = uid
        ? await claimCertificateIdentity(uid, email, normalized)
        : { name: normalized, issuedAt: claimedAt };
      localStorage.setItem(certificateNameKey(email), identity.name);
      localStorage.setItem(certificateIssuedAtKey(email), String(identity.issuedAt));
      setSavedName(identity.name);
      setIssuedAt(identity.issuedAt);
      setNameDraft('');
    } catch (error) {
      setNameError(error instanceof Error ? error.message : 'บันทึกชื่อไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSavingName(false);
    }
  };

  const downloadCertificate = async (tier: TierDefinition, format: DownloadFormat) => {
    if (!savedName || !tierUnlocked(tier.id)) return;
    const operation = `${tier.id}-${format}`;
    setGenerating(operation);
    setDownloadError('');
    try {
      const canvas = await renderCertificateCanvas(savedName, issuedAt, tier);
      const filename = `เกียรติบัตรวันนา-${tier.shortTitle}-${safeFilename(savedName)}`;
      let blob: Blob;
      let completeFilename: string;
      if (format === 'png') {
        blob = await canvasToBlob(canvas, 'image/png');
        completeFilename = `${filename}.png`;
      } else {
        const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.95);
        const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
        blob = createPdfWithJpeg(jpegBytes, canvas.width, canvas.height);
        completeFilename = `${filename}.pdf`;
      }
      setPreparedDownload(current => {
        if (current) URL.revokeObjectURL(current.url);
        return { url: URL.createObjectURL(blob), filename: completeFilename, format };
      });
    } catch {
      setDownloadError('สร้างไฟล์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setGenerating(null);
    }
  };

  return (
    <>
      <section className="relative overflow-hidden rounded-2xl border border-wanna-gold/25 bg-[linear-gradient(135deg,rgba(73,52,13,0.38),rgba(22,24,35,0.96))] p-6 shadow-xl">
        <div className="pointer-events-none absolute -right-16 -top-20 h-52 w-52 rounded-full bg-wanna-gold/10 blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-wanna-gold/25 bg-wanna-gold/10 text-wanna-gold">
              <Award size={22} />
            </span>
            <div>
              <p className="text-[9px] font-black uppercase tracking-[0.16em] text-emerald-300">เรียนครบหลักสูตรแล้ว</p>
              <h3 className="mt-1 font-formal text-lg font-black text-neutral-100">ขอรับเกียรติบัตร</h3>
              <p className="mt-1 max-w-md text-[10px] leading-5 text-neutral-400">กรอกชื่อผู้เรียนเพียงครั้งเดียว ตรวจสอบสิทธิ์ และดาวน์โหลดเกียรติบัตรฉบับทางการเป็น PDF หรือรูปภาพ</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-wanna-gold px-5 py-3 text-xs font-black text-neutral-950 transition hover:bg-wanna-gold-hover"
          >
            <Award size={16} /> เปิดรายละเอียด
          </button>
        </div>
      </section>

      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isOpen && (
            <motion.div
            className="fixed inset-0 z-[500] flex items-stretch justify-center bg-[#070911]/96 p-0 backdrop-blur-xl sm:items-center sm:p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="certificate-center-title"
              className="flex h-[100dvh] w-full max-w-5xl flex-col overflow-hidden border border-wanna-gold/25 bg-[#111521] shadow-2xl sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-3xl"
              initial={{ y: 18, scale: 0.985 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ y: 18, scale: 0.985 }}
              onClick={(event) => event.stopPropagation()}
            >
              <header className="relative shrink-0 overflow-hidden border-b border-white/10 bg-[linear-gradient(135deg,rgba(86,61,15,0.78),rgba(17,21,33,0.98))] px-5 py-5 sm:px-8 sm:py-6">
                <div className="pointer-events-none absolute right-0 top-0 h-52 w-52 rounded-full bg-wanna-gold/10 blur-3xl" />
                <div className="relative flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl border border-wanna-gold/30 bg-wanna-gold/12 text-wanna-gold"><Award size={24} /></span>
                    <div>
                      <p className="text-[9px] font-black uppercase tracking-[0.2em] text-wanna-gold/75">WANNA CERTIFICATE</p>
                      <h2 id="certificate-center-title" className="mt-1 font-formal text-xl font-black text-white sm:text-3xl">ขอรับเกียรติบัตรหลักสูตรวันนา</h2>
                    </div>
                  </div>
                  <button type="button" onClick={() => setIsOpen(false)} aria-label="ปิดรายละเอียดเกียรติบัตร" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-black/20 text-neutral-300 transition hover:bg-white/10 hover:text-white">
                    <X size={18} />
                  </button>
                </div>
                <p className="relative mt-4 max-w-3xl text-xs leading-6 text-neutral-300">ระบบใช้คะแนนสูงสุดจากบททดสอบท้ายบททั้งภาคทฤษฎีและภาคปฏิบัติเพื่อตรวจระดับเกียรติบัตร โดยจะไม่พิมพ์คะแนนจริงของผู้เรียนลงในใบเกียรติบัตร</p>
              </header>

              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5 sm:p-8">
                {!savedName ? (
                  <section className="rounded-2xl border border-cyan-300/20 bg-cyan-400/[0.055] p-5">
                    <div className="flex items-center gap-2 text-cyan-100"><UserRoundCheck size={18} /><h3 className="font-formal text-base font-black">กรอกชื่อผู้รับเกียรติบัตร</h3></div>
                    <p className="mt-2 text-[10px] leading-5 text-cyan-100/60">กรอกได้เพียงครั้งเดียวและไม่สามารถเปลี่ยนภายหลัง กรุณาตรวจสอบคำนำหน้า ชื่อ และนามสกุลให้ถูกต้องก่อนยืนยัน</p>
                    <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                      <input value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} maxLength={80} placeholder="คำนำหน้า ชื่อ และนามสกุล" className="min-w-0 flex-1 rounded-xl border border-cyan-200/20 bg-black/35 px-4 py-3 text-sm font-bold text-white outline-none placeholder:text-neutral-600 focus:border-cyan-300/55" />
                      <button type="button" disabled={savingName || !nameDraft.trim() || !confirmedOneTime} onClick={() => void saveLearnerName()} className="rounded-xl bg-cyan-300 px-5 py-3 text-xs font-black text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-35">{savingName ? 'กำลังบันทึก...' : 'ยืนยันชื่อถาวร'}</button>
                    </div>
                    <label className="mt-3 flex cursor-pointer items-start gap-2 text-[10px] leading-5 text-neutral-300">
                      <input type="checkbox" checked={confirmedOneTime} onChange={(event) => setConfirmedOneTime(event.target.checked)} className="mt-1 accent-cyan-300" />
                      ฉันตรวจสอบชื่อแล้ว และเข้าใจว่าจะไม่สามารถเปลี่ยนชื่อบนเกียรติบัตรภายหลังได้
                    </label>
                    {nameError && <p className="mt-2 text-[10px] font-bold text-red-300">{nameError}</p>}
                  </section>
                ) : (
                  <section className="flex flex-col gap-2 rounded-2xl border border-emerald-300/20 bg-emerald-400/[0.055] p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3 text-emerald-100"><CheckCircle2 size={20} /><div><p className="text-[9px] font-bold text-emerald-300/70">ชื่อผู้รับเกียรติบัตรที่ยืนยันแล้ว</p><p className="font-formal text-lg font-black">{savedName}</p></div></div>
                    <p className="text-[10px] text-emerald-100/60">{formatThaiIssueDate(issuedAt)}</p>
                  </section>
                )}

                <section>
                  <div className="mb-3"><h3 className="font-formal text-base font-black text-neutral-100">ประเภทเกียรติบัตรที่ขอรับได้</h3><p className="mt-1 text-[10px] text-neutral-500">เลือกดาวน์โหลดเฉพาะระดับที่ปลดล็อกแล้ว โดยไม่มีภาพตัวอย่างและไม่มีคะแนนจริงแสดงบนใบ</p></div>
                  <div className="space-y-3">
                    {TIERS.map((tier) => {
                      const scoreUnlocked = tierUnlocked(tier.id);
                      const unlocked = Boolean(savedName) && scoreUnlocked;
                      const pngOperation = `${tier.id}-png`;
                      const pdfOperation = `${tier.id}-pdf`;
                      return (
                        <article key={tier.id} className={`grid gap-4 rounded-2xl border p-5 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-center ${scoreUnlocked ? 'border-wanna-gold/22 bg-white/[0.035]' : 'border-white/8 bg-black/18'}`}>
                          <div className="min-w-0">
                            <div className="flex items-start justify-between gap-3"><div><p className="font-formal text-base font-black text-neutral-100">{tier.title}</p><p className="mt-1 text-[9px] font-bold" style={{ color: tier.accent }}>{tier.requirement}</p></div>{scoreUnlocked ? <Sparkles size={18} className="shrink-0" style={{ color: tier.accent }} /> : <Lock size={18} className="shrink-0 text-neutral-600" />}</div>
                            <p className="mt-3 text-[10px] leading-5 text-neutral-400">{tier.description}</p>
                            {!scoreUnlocked && <p className="mt-3 rounded-lg bg-black/25 px-3 py-2 text-[9px] text-neutral-500">ยังไม่ถึงเกณฑ์ของเกียรติบัตรระดับนี้ สามารถกลับไปทำบททดสอบท้ายบทใหม่ได้</p>}
                            {!savedName && scoreUnlocked && <p className="mt-3 rounded-lg bg-black/25 px-3 py-2 text-[9px] text-neutral-500">กรุณายืนยันชื่อผู้เรียนก่อนดาวน์โหลด</p>}
                          </div>
                          <div className="grid grid-cols-2 gap-2 sm:w-56">
                            <button type="button" disabled={!unlocked || generating !== null} onClick={() => void downloadCertificate(tier, 'png')} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-[10px] font-black text-neutral-200 transition hover:border-wanna-gold/30 hover:text-wanna-gold disabled:cursor-not-allowed disabled:opacity-30"><FileImage size={13} /> {generating === pngOperation ? 'กำลังสร้าง...' : 'รูปภาพ'}</button>
                            <button type="button" disabled={!unlocked || generating !== null} onClick={() => void downloadCertificate(tier, 'pdf')} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-wanna-gold px-3 py-2.5 text-[10px] font-black text-neutral-950 transition hover:bg-wanna-gold-hover disabled:cursor-not-allowed disabled:opacity-30">{generating === pdfOperation ? <Download size={13} className="animate-bounce" /> : <FileText size={13} />} {generating === pdfOperation ? 'กำลังสร้าง...' : 'PDF'}</button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-2xl border border-white/8 bg-black/20 p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="font-formal text-sm font-black text-neutral-200">ต้องการเพิ่มระดับเกียรติบัตร?</h3><p className="mt-1 text-[10px] text-neutral-500">ระบบจะเก็บคะแนนครั้งที่ดีที่สุดไว้เสมอ เลือกกลับไปทำบททดสอบท้ายบทได้ด้านล่าง</p></div></div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-3">{chapterScores.map((item) => <button key={item.chapter} type="button" onClick={() => { setIsOpen(false); onRetake(item.chapter); }} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-[10px] font-bold text-neutral-300 transition hover:border-wanna-gold/30 hover:text-wanna-gold"><RefreshCw size={13} /> บทที่ {item.chapter}: {item.title}</button>)}</div>
                </section>

                {preparedDownload && (
                  <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-emerald-300/25 bg-emerald-400/10 p-4 sm:flex-row">
                    <div className="flex min-w-0 items-center gap-2 text-emerald-100"><CheckCircle2 size={18} className="shrink-0" /><div className="min-w-0"><p className="text-xs font-black">สร้างไฟล์เรียบร้อยแล้ว</p><p className="truncate text-[9px] text-emerald-100/55">{preparedDownload.filename}</p></div></div>
                    <a href={preparedDownload.url} download={preparedDownload.filename} onClick={() => { const completed = preparedDownload; window.setTimeout(() => { URL.revokeObjectURL(completed.url); setPreparedDownload(current => current?.url === completed.url ? null : current); }, 1_500); }} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-300 px-5 py-2.5 text-xs font-black text-emerald-950 transition hover:bg-emerald-200"><Download size={15} /> ดาวน์โหลด{preparedDownload.format === 'pdf' ? ' PDF' : 'รูปภาพ'}</a>
                  </div>
                )}
                {downloadError && <p className="text-center text-[10px] font-bold text-red-300">{downloadError}</p>}
              </div>
            </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
