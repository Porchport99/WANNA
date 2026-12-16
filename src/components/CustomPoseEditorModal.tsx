import { useState, useRef } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Upload,
  Sparkles,
  AlertCircle,
  Trash2,
  Loader2,
  BookOpen,
  ArrowRight,
  ArrowLeft,
  Check,
  Hand,
  Layers,
  CheckCircle2,
} from 'lucide-react';
import type { CustomPose, CustomPoseReference } from '../types/customPose';
import {
  analyzeReferenceImage,
  DEFAULT_ANGLE_TOLERANCE,
  processCustomPoseReferences,
} from '../utils/customPoseTrainer';
import { compressImageToDataUrl } from '../utils/imageCompressor';
import { saveCustomPose } from '../services/customPoseService';

interface CustomPoseEditorModalProps {
  teacherUid: string;
  teacherEmail: string;
  initialPose?: CustomPose | null;
  onClose: () => void;
  onSaved: (pose: CustomPose) => void;
}

interface ImageUploadItem {
  id: string;
  url: string;
  analyzedReference?: CustomPoseReference;
  status: 'pending' | 'analyzing' | 'valid' | 'invalid';
  errorMessage?: string;
}

type WizardStep = 1 | 2 | 3;

export default function CustomPoseEditorModal({
  teacherUid,
  teacherEmail,
  initialPose,
  onClose,
  onSaved,
}: CustomPoseEditorModalProps) {
  const [currentStep, setCurrentStep] = useState<WizardStep>(1);
  const [name, setName] = useState(initialPose?.name ?? '');
  const [description, setDescription] = useState(initialPose?.description ?? '');
  const [leftHandJeeb, setLeftHandJeeb] = useState(initialPose?.leftHandJeeb ?? false);
  const [rightHandJeeb, setRightHandJeeb] = useState(initialPose?.rightHandJeeb ?? false);
  const [coverIndex, setCoverIndex] = useState<number>(initialPose?.coverImageIndex ?? 0);

  const [images, setImages] = useState<ImageUploadItem[]>(() => {
    if (initialPose && initialPose.images?.length > 0) {
      return initialPose.images.map((url, idx) => ({
        id: `img_${idx}_${Date.now()}`,
        url,
        analyzedReference: initialPose.references[idx],
        status: 'valid' as const,
      }));
    }
    return [];
  });

  const [isProcessing, setIsProcessing] = useState(false);
  const [processStep, setProcessStep] = useState<string | null>(null);
  const [currentPhaseIndex, setCurrentPhaseIndex] = useState<number>(0);
  const [trainProgress, setTrainProgress] = useState<{ epoch: number; total: number; loss: number } | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setGeneralError(null);

    const currentCount = images.length;
    const availableSlots = 10 - currentCount;
    if (availableSlots <= 0) {
      setGeneralError('สามารถอัปโหลดภาพตัวอย่างได้สูงสุด 10 ภาพต่อหนึ่งท่ารำ');
      return;
    }

    const filesToLoad = Array.from(files).slice(0, availableSlots);
    const newItems: ImageUploadItem[] = [];

    for (const file of filesToLoad) {
      if (!file.type.startsWith('image/')) continue;
      try {
        // บีบอัดภาพให้อยู่ในขนาดไม่เกิน 600px เพื่อป้องกัน QuotaExceededError
        const compressedDataUrl = await compressImageToDataUrl(file, 600, 0.72);
        newItems.push({
          id: `img_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          url: compressedDataUrl,
          status: 'pending',
        });
      } catch (e) {
        console.error('Failed to compress image:', e);
      }
    }

    setImages((prev) => [...prev, ...newItems]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const targetIndex = prev.findIndex((item) => item.id === id);
      if (targetIndex === coverIndex) {
        setCoverIndex(0); // Reset cover index if the cover image is removed
      } else if (targetIndex < coverIndex) {
        setCoverIndex(coverIndex - 1); // Shift cover index if an earlier image is removed
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const loadImageElement = (dataUrl: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = dataUrl;
    });
  };

  const handleStartTraining = async () => {
    setGeneralError(null);

    const cleanName = name.trim();
    if (!cleanName) {
      setCurrentStep(1);
      setGeneralError('กรุณากรอกชื่อท่ารำก่อนดำเนินการ');
      return;
    }

    if (images.length === 0) {
      setGeneralError('กรุณาอัปโหลดภาพตัวอย่างท่ารำที่ถูกต้องอย่างน้อย 1 ภาพ (สูงสุด 10 ภาพ)');
      return;
    }

    setIsProcessing(true);
    setCurrentPhaseIndex(0);
    setProcessStep('กำลังเตรียมความพร้อมและตรวจความสมบูรณ์ของภาพ...');
    setTrainProgress(null);

    try {
      const validReferences: CustomPoseReference[] = [];
      const updatedImages = [...images];

      // 1. วิเคราะห์แต่ละภาพด้วย MediaPipe Pose (2D Joints)
      setCurrentPhaseIndex(1);
      for (let i = 0; i < updatedImages.length; i++) {
        const item = updatedImages[i];
        setProcessStep(`กำลังวิเคราะห์ข้อต่อร่างกายภาพที่ ${i + 1} จาก ${updatedImages.length}...`);

        try {
          const imgEl = await loadImageElement(item.url);
          const analysis = await analyzeReferenceImage(imgEl, item.id, item.url);

          if (!analysis.success || !analysis.reference) {
            updatedImages[i] = {
              ...item,
              status: 'invalid',
              errorMessage: analysis.errorMessage ?? 'ตรวจไม่พบตำแหน่งร่างกายที่สมบูรณ์',
            };
            setImages([...updatedImages]);
            throw new Error(`ภาพที่ ${i + 1}: ${analysis.errorMessage ?? 'ตรวจไม่พบท่าทางที่ชัดเจน'}`);
          }

          updatedImages[i] = {
            ...item,
            status: 'valid',
            analyzedReference: analysis.reference,
            errorMessage: undefined,
          };
          validReferences.push(analysis.reference);
        } catch (imgErr) {
          updatedImages[i] = {
            ...item,
            status: 'invalid',
            errorMessage: imgErr instanceof Error ? imgErr.message : 'วิเคราะห์ภาพไม่สำเร็จ',
          };
          setImages([...updatedImages]);
          throw imgErr;
        }
      }

      setImages([...updatedImages]);

      if (validReferences.length === 0) {
        throw new Error('ไม่มีภาพตัวอย่างที่ผ่านการตรวจจับท่าทาง กรุณาตรวจสอบภาพและลองใหม่');
      }

      // 2. ประมวลผลข้อมูลทางเรขาคณิต (Geometry) สำหรับการเปรียบเทียบ
      setCurrentPhaseIndex(2);
      setProcessStep('กำลังเตรียมฐานข้อมูลท่ารำสำหรับการเปรียบเทียบ (Geometry Matching)...');

      const trainedModel = await processCustomPoseReferences(
        validReferences,
        DEFAULT_ANGLE_TOLERANCE
      );

      // 3. บันทึกข้อมูล Custom Pose
      setCurrentPhaseIndex(4);
      setProcessStep('กำลังบันทึกข้อมูลท่ารำลงสู่ระบบคลัง...');
      const poseId = initialPose?.id ?? `pose_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      const newCustomPose: CustomPose = {
        id: poseId,
        teacherUid,
        teacherEmail,
        name: cleanName,
        description: description.trim(),
        images: updatedImages.map((item) => item.url),
        leftHandJeeb,
        rightHandJeeb,
        references: validReferences,
        trainedModel,
        toleranceDegrees: DEFAULT_ANGLE_TOLERANCE,
        coverImageIndex: coverIndex,
        assignedClassroomCodes: initialPose?.assignedClassroomCodes ?? [],
        createdAt: initialPose?.createdAt ?? Date.now(),
        updatedAt: Date.now(),
      };

      await saveCustomPose(newCustomPose);
      setIsSuccess(true);
      setProcessStep('บันทึกโมเดลท่ารำสำเร็จเรียบร้อย!');

      setTimeout(() => {
        onSaved(newCustomPose);
      }, 1200);
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการสร้างโมเดลท่ารำ');
      setIsProcessing(false);
      setProcessStep(null);
    }
  };

  const STEPS_META = [
    { num: 1, label: 'ข้อมูลท่ารำ', icon: BookOpen },
    { num: 2, label: 'รูปแบบมือ', icon: Hand },
    { num: 3, label: 'ภาพท่ารำ & บันทึก', icon: Sparkles },
  ];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/85 p-3 sm:p-4 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="w-full max-w-3xl flex flex-col overflow-hidden rounded-2xl border border-wanna-gold/30 bg-[#12141c] shadow-[0_20px_60px_rgba(0,0,0,0.8)] max-h-[92vh]"
      >
        {/* Header with Close */}
        <div className="flex shrink-0 items-center justify-between border-b border-neutral-800/80 px-6 py-4 bg-[#161824]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-wanna-gold/15 border border-wanna-gold/30 flex items-center justify-center text-wanna-gold">
              <Sparkles size={16} />
            </div>
            <div>
              <h2 className="font-formal text-base sm:text-lg font-bold text-neutral-100">
                {initialPose ? 'แก้ไขท่ารำที่สร้างเอง' : 'สร้างท่ารำใหม่โดยคุณครู'}
              </h2>
              <p className="text-[10px] text-neutral-400">
                สร้างท่ารำพิเศษเพื่อนำไปใช้ในห้องเรียน
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="rounded-xl p-2 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200 transition disabled:opacity-30"
          >
            <X size={18} />
          </button>
        </div>

        {/* Wizard Step Indicator */}
        {!isProcessing && (
          <div className="border-b border-neutral-800/60 bg-[#101218] px-6 py-3">
            <div className="flex items-center justify-between max-w-xl mx-auto">
              {STEPS_META.map((step, idx) => {
                const IconComponent = step.icon;
                const isActive = currentStep === step.num;
                const isPassed = currentStep > step.num;
                return (
                  <div key={step.num} className="flex items-center flex-1 last:flex-none">
                    <button
                      type="button"
                      onClick={() => {
                        if (step.num === 1) setCurrentStep(1);
                        if (step.num === 2 && name.trim()) setCurrentStep(2);
                        if (step.num === 3 && name.trim()) setCurrentStep(3);
                      }}
                      className="flex items-center gap-2 group text-left outline-none"
                    >
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition ${
                          isPassed
                            ? 'bg-emerald-500 text-neutral-950 shadow-sm shadow-emerald-500/30'
                            : isActive
                            ? 'bg-wanna-gold text-neutral-950 shadow-md shadow-wanna-gold/25 ring-2 ring-wanna-gold/30'
                            : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                        }`}
                      >
                        {isPassed ? <Check size={14} strokeWidth={3} /> : step.num}
                      </div>
                      <div className="hidden sm:flex items-center gap-1.5">
                        <IconComponent size={13} className={isActive ? 'text-wanna-gold' : 'text-neutral-500'} />
                        <p
                          className={`text-xs font-bold transition ${
                            isActive ? 'text-wanna-gold' : isPassed ? 'text-neutral-200' : 'text-neutral-500'
                          }`}
                        >
                          {step.label}
                        </p>
                      </div>
                    </button>
                    {idx < STEPS_META.length - 1 && (
                      <div
                        className={`h-0.5 flex-1 mx-3 rounded transition ${
                          currentStep > step.num ? 'bg-emerald-500/70' : 'bg-neutral-800'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7">
          {/* General Error Notice */}
          {generalError && (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-800 bg-red-950/40 p-4 text-xs text-red-200">
              <AlertCircle size={17} className="text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{generalError}</div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════
              LOADING & TRAINING SCREEN (STEP 4)
             ═══════════════════════════════════════════════════════════════ */}
          {isProcessing && (
            <div className="py-8 px-4 flex flex-col items-center justify-center text-center space-y-6">
              <div className="relative">
                <div className="w-20 h-20 rounded-2xl bg-wanna-gold/15 border border-wanna-gold/40 flex items-center justify-center text-wanna-gold shadow-[0_0_40px_rgba(235,219,159,0.18)]">
                  {isSuccess ? (
                    <CheckCircle2 size={42} className="text-emerald-400 animate-bounce" />
                  ) : (
                    <Loader2 size={40} className="animate-spin text-wanna-gold" />
                  )}
                </div>
              </div>

              <div className="space-y-1.5 max-w-md">
                <h3 className="font-formal text-xl font-bold text-neutral-100">
                  {isSuccess ? 'ประมวลผลท่ารำสำเร็จแล้ว!' : 'กำลังประมวลผลข้อมูลเรขาคณิต'}
                </h3>
                <p className="text-xs text-neutral-400 leading-relaxed">{processStep}</p>
              </div>

              {/* Training Progress Bar */}
              {trainProgress && (
                <div className="w-full max-w-md rounded-2xl border border-neutral-700/80 bg-[#161822] p-4 text-left space-y-2.5">
                  <div className="flex justify-between items-center text-xs font-mono">
                    <span className="text-wanna-gold font-bold">
                      Epoch {trainProgress.epoch} / {trainProgress.total}
                    </span>
                    <span className="text-neutral-400 text-[11px]">
                      Loss: <strong className="text-emerald-400">{trainProgress.loss.toFixed(4)}</strong>
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-neutral-900 border border-neutral-700">
                    <div
                      className="h-full bg-[linear-gradient(90deg,#c5a028,#ebdb9f)] transition-all duration-150 rounded-full"
                      style={{
                        width: `${Math.round((trainProgress.epoch / trainProgress.total) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Progress Steps Checklist */}
              <div className="w-full max-w-md grid grid-cols-1 gap-2 text-left pt-2">
                {[
                  { text: 'ตรวจความสมบูรณ์และบีบอัดภาพถ่าย' },
                  { text: 'วิเคราะห์ข้อต่อ 2D ด้วย MediaPipe Pose' },
                  { text: 'ประมวลผลข้อมูลทางเรขาคณิต (Geometry)' },
                  { text: 'บันทึกท่ารำลงระบบชั้นเรียน' },
                ].map((st, i) => {
                  const isDone = currentPhaseIndex > i || isSuccess;
                  const isCurrent = currentPhaseIndex === i && !isSuccess;
                  return (
                    <div
                      key={i}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-xs transition ${
                        isDone
                          ? 'border-emerald-800/50 bg-emerald-950/20 text-emerald-300'
                          : isCurrent
                          ? 'border-wanna-gold/50 bg-wanna-gold/10 text-wanna-gold font-bold'
                          : 'border-neutral-800/60 bg-neutral-900/30 text-neutral-500'
                      }`}
                    >
                      {isDone ? (
                        <Check size={14} className="text-emerald-400 shrink-0" />
                      ) : isCurrent ? (
                        <Loader2 size={14} className="animate-spin text-wanna-gold shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-neutral-700 shrink-0 text-[9px] flex items-center justify-center font-mono">
                          {i + 1}
                        </span>
                      )}
                      <span>{st.text}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════
              STEP 1: ข้อมูลท่ารำ (Name & Description)
             ═══════════════════════════════════════════════════════════════ */}
          {!isProcessing && currentStep === 1 && (
            <motion.div
              key="step-1"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              className="space-y-6"
            >
              <div>
                <h3 className="font-formal text-lg font-bold text-neutral-100">
                  ขั้นตอนที่ 1: กำหนดชื่อและคำอธิบายท่ารำ
                </h3>
                <p className="text-xs text-neutral-400 mt-1">
                  ตั้งชื่อท่ารำและเขียนคำแนะนำเพื่อให้นักเรียนเข้าใจก่อนเริ่มเปิดกล้องฝึกซ้อม
                </p>
              </div>

              <div className="space-y-5">
                <div>
                  <label htmlFor="pose-name" className="block text-xs font-bold text-neutral-200">
                    ชื่อท่ารำ <span className="text-red-400">*</span>
                  </label>
                  <input
                    id="pose-name"
                    type="text"
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="เช่น ท่าสอดสร้อยมาลาแปลง, ท่าพรหมสี่หน้า"
                    className="mt-2 h-12 w-full rounded-xl border border-neutral-700 bg-[#161822] px-4 text-sm text-neutral-100 placeholder:text-neutral-500 outline-none focus:border-wanna-gold/70 focus:ring-1 focus:ring-wanna-gold/30 transition"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center">
                    <label htmlFor="pose-desc" className="block text-xs font-bold text-neutral-200">
                      คำอธิบายท่ารำ (แสดงในหน้าฝึกของนักเรียน)
                    </label>
                    <span className="text-[10px] text-neutral-500">{description.length}/500</span>
                  </div>
                  <textarea
                    id="pose-desc"
                    rows={4}
                    maxLength={500}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="อธิบายระดับแขน ลักษณะมือ การเอียงศีรษะ หรือความหมายของท่านี้เพื่อให้นักเรียนเข้าใจได้ง่าย"
                    className="mt-2 w-full rounded-xl border border-neutral-700 bg-[#161822] p-3.5 text-xs text-neutral-100 placeholder:text-neutral-500 outline-none focus:border-wanna-gold/70 focus:ring-1 focus:ring-wanna-gold/30 resize-none leading-relaxed transition"
                  />
                </div>

                <div className="rounded-xl border border-wanna-gold/20 bg-wanna-gold/[0.04] p-4 text-xs text-neutral-400 flex items-start gap-3">
                  <BookOpen size={18} className="text-wanna-gold shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <strong className="text-neutral-200">คำแนะนำ:</strong> ชื่อท่ารำที่สื่อความหมายชัดเจนจะช่วยให้นักเรียนค้นหาในคลังคำศัพท์ท่ารำได้สะดวกยิ่งขึ้น
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ═══════════════════════════════════════════════════════════════
              STEP 2: รูปแบบมือ (Left / Right Jeeb Configuration)
             ═══════════════════════════════════════════════════════════════ */}
          {!isProcessing && currentStep === 2 && (
            <motion.div
              key="step-2"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              className="space-y-6"
            >
              <div>
                <h3 className="font-formal text-lg font-bold text-neutral-100">
                  ขั้นตอนที่ 2: กำหนดรูปแบบมือของท่ารำ
                </h3>
                <p className="text-xs text-neutral-400 mt-1">
                  คำว่า <strong className="text-wanna-gold">“ซ้าย/ขวา”</strong> หมายถึง <strong>ด้านซ้ายและขวาของภาพถ่าย</strong> โดยคุณครูเป็นผู้กำหนดและระบบจะไม่เดาเอง
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Left Side of Image Card */}
                <div className="rounded-2xl border border-neutral-700/80 bg-[#161822] p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-neutral-700/60 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-wanna-gold" />
                      <span className="text-sm font-bold text-neutral-200">มือด้านซ้ายของภาพ</span>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${
                        leftHandJeeb
                          ? 'border-wanna-gold bg-wanna-gold/15 text-wanna-gold'
                          : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                      }`}
                    >
                      {leftHandJeeb ? '✓ ท่าจีบ' : '✓ ไม่จีบ (แบมือ)'}
                    </span>
                  </div>

                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    ตรงกับมือที่ปรากฏทาง <strong>ฝั่งซ้ายของจอภาพ</strong>
                  </p>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setLeftHandJeeb(true)}
                      className={`p-3.5 rounded-xl border text-left flex flex-col justify-between transition ${
                        leftHandJeeb
                          ? 'border-wanna-gold bg-wanna-gold/15 text-neutral-100 shadow-[0_0_20px_rgba(235,219,159,0.12)]'
                          : 'border-neutral-700/70 bg-[#12141a] text-neutral-400 hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex justify-between items-start">
                        <Sparkles size={18} className={leftHandJeeb ? 'text-wanna-gold' : 'text-neutral-500'} />
                        {leftHandJeeb && <Check size={14} className="text-wanna-gold" />}
                      </div>
                      <div className="mt-3">
                        <span className="block text-xs font-bold">ท่าจีบ</span>
                        <span className="block text-[10px] text-neutral-400 mt-0.5">นิ้วโป้งจรดนิ้วชี้</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setLeftHandJeeb(false)}
                      className={`p-3.5 rounded-xl border text-left flex flex-col justify-between transition ${
                        !leftHandJeeb
                          ? 'border-cyan-400 bg-cyan-500/15 text-neutral-100 shadow-[0_0_20px_rgba(6,182,212,0.12)]'
                          : 'border-neutral-700/70 bg-[#12141a] text-neutral-400 hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex justify-between items-start">
                        <Hand size={18} className={!leftHandJeeb ? 'text-cyan-400' : 'text-neutral-500'} />
                        {!leftHandJeeb && <Check size={14} className="text-cyan-400" />}
                      </div>
                      <div className="mt-3">
                        <span className="block text-xs font-bold">ไม่จีบ / แบมือ</span>
                        <span className="block text-[10px] text-neutral-400 mt-0.5">ตั้งวงหรือเหยียดนิ้ว</span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Right Side of Image Card */}
                <div className="rounded-2xl border border-neutral-700/80 bg-[#161822] p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-neutral-700/60 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
                      <span className="text-sm font-bold text-neutral-200">มือด้านขวาของภาพ</span>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${
                        rightHandJeeb
                          ? 'border-wanna-gold bg-wanna-gold/15 text-wanna-gold'
                          : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                      }`}
                    >
                      {rightHandJeeb ? '✓ ท่าจีบ' : '✓ ไม่จีบ (แบมือ)'}
                    </span>
                  </div>

                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    ตรงกับมือที่ปรากฏทาง <strong>ฝั่งขวาของจอภาพ</strong>
                  </p>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setRightHandJeeb(true)}
                      className={`p-3.5 rounded-xl border text-left flex flex-col justify-between transition ${
                        rightHandJeeb
                          ? 'border-wanna-gold bg-wanna-gold/15 text-neutral-100 shadow-[0_0_20px_rgba(235,219,159,0.12)]'
                          : 'border-neutral-700/70 bg-[#12141a] text-neutral-400 hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex justify-between items-start">
                        <Sparkles size={18} className={rightHandJeeb ? 'text-wanna-gold' : 'text-neutral-500'} />
                        {rightHandJeeb && <Check size={14} className="text-wanna-gold" />}
                      </div>
                      <div className="mt-3">
                        <span className="block text-xs font-bold">ท่าจีบ</span>
                        <span className="block text-[10px] text-neutral-400 mt-0.5">นิ้วโป้งจรดนิ้วชี้</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRightHandJeeb(false)}
                      className={`p-3.5 rounded-xl border text-left flex flex-col justify-between transition ${
                        !rightHandJeeb
                          ? 'border-cyan-400 bg-cyan-500/15 text-neutral-100 shadow-[0_0_20px_rgba(6,182,212,0.12)]'
                          : 'border-neutral-700/70 bg-[#12141a] text-neutral-400 hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex justify-between items-start">
                        <Hand size={18} className={!rightHandJeeb ? 'text-cyan-400' : 'text-neutral-500'} />
                        {!rightHandJeeb && <Check size={14} className="text-cyan-400" />}
                      </div>
                      <div className="mt-3">
                        <span className="block text-xs font-bold">ไม่จีบ / แบมือ</span>
                        <span className="block text-[10px] text-neutral-400 mt-0.5">ตั้งวงหรือเหยียดนิ้ว</span>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ═══════════════════════════════════════════════════════════════
              STEP 3: อัปโหลดภาพถ่าย & สรุปการตั้งค่า
             ═══════════════════════════════════════════════════════════════ */}
          {!isProcessing && currentStep === 3 && (
            <motion.div
              key="step-3"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              className="space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="font-formal text-lg font-bold text-neutral-100">
                    ขั้นตอนที่ 3: อัปโหลดภาพท่ารำ (1–10 ภาพ)
                  </h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    ทุกภาพคือตัวอย่างที่ถูกต้อง โมเดลจะเรียนรู้จากทุกภาพโดยไม่เฉลี่ยรวมกัน
                  </p>
                </div>
                <span className="self-start sm:self-auto text-xs font-bold px-3 py-1 rounded-full bg-wanna-gold/15 text-wanna-gold border border-wanna-gold/30">
                  {images.length} / 10 ภาพ
                </span>
              </div>

              {/* Upload Dropzone */}
              {images.length < 10 && (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-neutral-700 hover:border-wanna-gold/60 rounded-2xl p-6 sm:p-8 text-center transition cursor-pointer bg-[#161822]/70 hover:bg-[#1a1d2c]"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleFileSelect(e.target.files)}
                  />
                  <div className="w-12 h-12 rounded-2xl bg-wanna-gold/10 border border-wanna-gold/30 flex items-center justify-center text-wanna-gold mx-auto mb-3">
                    <Upload size={22} />
                  </div>
                  <p className="text-sm font-bold text-neutral-200">
                    คลิกหรือลากไฟล์ภาพมาวางที่นี่
                  </p>
                  <p className="text-[11px] text-neutral-500 mt-1">
                    รองรับไฟล์ JPG, PNG, WebP (ระบบจะปรับขนาดภาพให้อัตโนมัติเพื่อความรวดเร็ว)
                  </p>
                </div>
              )}

              {/* Image Grid */}
              {images.length > 0 && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                    {images.map((item, idx) => {
                      let objectPosition = 'center top';
                      if (item.analyzedReference?.landmarks && item.analyzedReference.landmarks.length > 0) {
                        const xs = item.analyzedReference.landmarks.map((l) => l.x);
                        const ys = item.analyzedReference.landmarks.map((l) => l.y);
                        const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
                        const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
                        const px = Math.max(0, Math.min(100, cx * 100));
                        const py = Math.max(0, Math.min(100, (cy - 0.05) * 100));
                        objectPosition = `${px.toFixed(1)}% ${py.toFixed(1)}%`;
                      }

                      return (
                      <div
                        key={item.id}
                        className="relative group rounded-xl border border-neutral-700/80 bg-neutral-950 overflow-hidden aspect-[3/4] shadow-md"
                      >
                        <img
                          src={item.url}
                          alt={`ตัวอย่างที่ ${idx + 1}`}
                          style={{ objectPosition }}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-80" />

                        <span className="absolute top-2 left-2 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-bold text-wanna-gold border border-white/10">
                          ภาพที่ {idx + 1}
                        </span>

                        {item.status === 'invalid' && (
                          <span className="absolute bottom-2 inset-x-2 rounded bg-red-950/90 border border-red-800 p-1 text-[9px] text-red-200 leading-tight truncate">
                            {item.errorMessage ?? 'ไม่ผ่าน'}
                          </span>
                        )}

                        {idx === coverIndex ? (
                          <div className="absolute top-2 right-2 rounded-md bg-wanna-gold px-2 py-0.5 text-[10px] font-bold text-neutral-950 shadow-lg border border-wanna-gold-hover">
                            ภาพปก
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCoverIndex(idx);
                            }}
                            className="absolute top-2 right-9 p-1.5 rounded-lg bg-black/60 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-white/10 transition text-[9px] font-bold shadow-md opacity-0 group-hover:opacity-100"
                            title="ตั้งเป็นภาพปก"
                          >
                            ตั้งเป็นปก
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeImage(item.id);
                          }}
                          className={`absolute ${idx === coverIndex ? 'bottom-2 right-2' : 'top-2 right-2'} p-1.5 rounded-lg bg-black/80 hover:bg-red-600 text-neutral-300 hover:text-white transition shadow-md`}
                          title="ลบภาพนี้"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )})}
                  </div>
                </div>
              )}

              {/* Configuration Summary Card */}
              <div className="rounded-2xl border border-neutral-800 bg-[#151720] p-4 text-xs space-y-2">
                <div className="flex items-center gap-2 text-wanna-gold font-bold">
                  <Layers size={15} />
                  <span>สรุปการตั้งค่าท่ารำ</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-neutral-300 pt-1">
                  <div>
                    <span className="text-neutral-500">ชื่อท่ารำ:</span>{' '}
                    <strong className="text-neutral-100">{name || '-'}</strong>
                  </div>
                  <div>
                    <span className="text-neutral-500">มือซ้ายภาพ:</span>{' '}
                    <strong className={leftHandJeeb ? 'text-wanna-gold' : 'text-cyan-300'}>
                      {leftHandJeeb ? 'จีบ' : 'ไม่จีบ'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-500">มือขวาภาพ:</span>{' '}
                    <strong className={rightHandJeeb ? 'text-wanna-gold' : 'text-cyan-300'}>
                      {rightHandJeeb ? 'จีบ' : 'ไม่จีบ'}
                    </strong>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </div>

        {/* Modal Footer with Stepper Controls */}
        {!isProcessing && (
          <div className="border-t border-neutral-800 px-6 py-4 bg-[#161824] flex items-center justify-between gap-3">
            {currentStep > 1 ? (
              <button
                type="button"
                onClick={() => setCurrentStep((prev) => (prev - 1) as WizardStep)}
                className="h-11 px-4 rounded-xl border border-neutral-700 bg-neutral-800/80 text-xs font-bold text-neutral-300 hover:bg-neutral-700 flex items-center gap-2 transition"
              >
                <ArrowLeft size={15} /> ย้อนกลับ
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="h-11 px-5 rounded-xl border border-neutral-700 bg-neutral-800/80 text-xs font-bold text-neutral-300 hover:bg-neutral-700 transition"
              >
                ยกเลิก
              </button>
            )}

            {currentStep < 3 ? (
              <button
                type="button"
                onClick={() => {
                  if (currentStep === 1) {
                    if (!name.trim()) {
                      setGeneralError('กรุณากรอกชื่อท่ารำก่อนไปขั้นตอนถัดไป');
                      return;
                    }
                    setGeneralError(null);
                    setCurrentStep(2);
                  } else if (currentStep === 2) {
                    setCurrentStep(3);
                  }
                }}
                disabled={currentStep === 1 && !name.trim()}
                className="h-11 px-6 rounded-xl bg-wanna-gold hover:bg-wanna-gold-hover text-neutral-950 text-xs font-bold flex items-center gap-2 shadow-lg shadow-wanna-gold/15 transition disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span>ถัดไป</span>
                <ArrowRight size={15} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStartTraining()}
                disabled={images.length === 0 || !name.trim()}
                className="h-11 px-7 rounded-xl bg-[linear-gradient(90deg,#c5a028,#ebdb9f)] hover:brightness-110 text-neutral-950 text-xs font-bold flex items-center gap-2 shadow-lg shadow-wanna-gold/20 transition disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Sparkles size={16} />
                <span>บันทึกข้อมูลท่ารำ</span>
              </button>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
