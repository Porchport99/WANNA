import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Sparkles,
  Pencil,
  Trash2,
  Award,
  School,
  AlertTriangle,
} from 'lucide-react';
import type { CustomPose } from '../types/customPose';
import type { Classroom } from '../types';
import {
  deleteCustomPose,
  togglePoseClassroomAssignment,
} from '../services/customPoseService';

interface CustomPoseListSectionProps {
  poses: CustomPose[];
  rooms: Classroom[];
  teacherUid: string;
  teacherEmail: string;
  onCreateNew: () => void;
  onEdit: (pose: CustomPose) => void;
  onTestPractice: (pose: CustomPose) => void;
  onTestExam?: (pose: CustomPose) => void;
  onPoseUpdated: () => void;
}

export default function CustomPoseListSection({
  poses,
  rooms,
  teacherUid,
  onCreateNew,
  onEdit,
  onTestPractice,
  onTestExam,
  onPoseUpdated,
}: CustomPoseListSectionProps) {
  const [poseToDelete, setPoseToDelete] = useState<CustomPose | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [activeAssignPoseId, setActiveAssignPoseId] = useState<string | null>(null);

  const handleDelete = async () => {
    if (!poseToDelete) return;
    setIsDeleting(true);
    try {
      await deleteCustomPose(teacherUid, poseToDelete.id);
      setPoseToDelete(null);
      onPoseUpdated();
    } catch (e) {
      console.error('Failed to delete pose:', e);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleRoom = async (pose: CustomPose, roomCode: string) => {
    const isAssigned = pose.assignedClassroomCodes?.includes(roomCode) ?? false;
    await togglePoseClassroomAssignment(teacherUid, pose.id, roomCode, !isAssigned);
    onPoseUpdated();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-wanna-gold">
            ท่ารำที่คุณครูสร้างขึ้นเอง
          </p>
          <h1 className="mt-2 font-formal text-2xl font-bold text-neutral-100 sm:text-3xl">
            คลังท่ารำของผู้สอน
          </h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-400">
            สร้างท่ารำใหม่ด้วยภาพถ่ายของคุณครู 1–10 ภาพ ระบบจะบันทึกองศาแขน ศอก ข้อมือ และประเมินการตรวจมือตามที่คุณครูกำหนด
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-wanna-gold px-5 text-xs font-bold text-neutral-950 shadow-lg shadow-wanna-gold/15 transition hover:bg-wanna-gold-hover active:scale-[0.98]"
        >
          <Plus size={17} /> สร้างท่ารำใหม่
        </button>
      </div>

      {/* Overview Metric */}
      <div className="flex items-center justify-between rounded-xl border border-neutral-800 bg-[#12141a] px-4 py-3 text-xs">
        <span className="text-neutral-400">
          สร้างแล้ว <strong className="text-neutral-100">{poses.length}</strong> ท่ารำ
        </span>
        <span className="text-neutral-500">
          {rooms.length > 0 ? `พร้อมมอบหมายให้ ${rooms.length} ห้องเรียน` : 'ยังไม่มีห้องเรียน'}
        </span>
      </div>

      {/* Pose List */}
      {poses.length === 0 ? (
        <div className="wanna-glass-panel wanna-panel-highlight mx-auto grid min-h-[400px] max-w-2xl place-items-center overflow-hidden rounded-[2rem] p-8 text-center sm:p-12">
          <div>
            <div className="mx-auto mb-5 flex h-40 items-end justify-center overflow-hidden">
              <img
                src="/study/emblem.svg"
                alt="น้องวันนาช่วยคุณครูสร้างท่ารำ"
                className="h-full w-auto object-contain object-bottom drop-shadow-[0_12px_22px_rgba(0,0,0,0.55)]"
              />
            </div>
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-wanna-gold/25 bg-wanna-gold/10 text-wanna-gold">
              <Sparkles size={24} />
            </span>
            <h2 className="mt-4 font-formal text-xl font-bold text-wanna-gold">ยังไม่มีท่ารำที่สร้างเอง</h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-6 text-neutral-400">
              กดปุ่ม <strong className="text-neutral-200">สร้างท่ารำใหม่</strong> เพื่ออัปโหลดภาพ 1–10 ภาพ และกำหนดเงื่อนไขการจีบมือ ระบบจะบันทึกท่ารำของคุณครูและนำไปให้นักเรียนฝึกได้ทันที
            </p>
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-wanna-gold px-6 text-xs font-bold text-neutral-950 hover:bg-wanna-gold-hover"
            >
              <Plus size={17} /> สร้างท่ารำแรก
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {poses.map((pose) => {
            const coverIndex = pose.coverImageIndex ?? 0;
            const firstImage = pose.images?.[coverIndex] || '/refphoto/upjib.png';
            const assignedCount = pose.assignedClassroomCodes?.length ?? 0;

            let objectPosition = 'center top';
            const coverRef = pose.references?.[coverIndex];
            if (coverRef?.landmarks && coverRef.landmarks.length > 0) {
              const xs = coverRef.landmarks.map((l) => l.x);
              const ys = coverRef.landmarks.map((l) => l.y);
              const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
              const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
              const px = Math.max(0, Math.min(100, cx * 100));
              const py = Math.max(0, Math.min(100, (cy - 0.05) * 100)); // offset slightly upwards for head room
              objectPosition = `${px.toFixed(1)}% ${py.toFixed(1)}%`;
            }

            return (
              <motion.article
                key={pose.id}
                layout
                className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-wanna-gold/25 bg-gradient-to-br from-[#1a1c24] via-[#14161e] to-[#0f1015] p-5 shadow-xl shadow-black/30"
              >
                <div>
                  {/* Image & Badges */}
                  <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-black/50 border border-white/10 mb-4">
                    <img
                      src={firstImage}
                      alt={pose.name}
                      style={{ objectPosition }}
                      className="w-full h-full object-cover bg-[#0a0b0e]"
                    />

                  </div>

                  {/* Pose Details */}
                  <h2 className="font-formal text-lg font-bold text-neutral-100 line-clamp-1">{pose.name}</h2>
                  <p className="mt-1 text-xs text-neutral-400 line-clamp-2 leading-relaxed">
                    {pose.description || 'ไม่มีคำอธิบาย'}
                  </p>

                  {/* Hand Setup Info */}
                  <div className="mt-3.5 grid grid-cols-2 gap-2 text-[10px]">
                    <div className="rounded-lg bg-black/30 border border-white/5 p-2 text-center">
                      <span className="text-neutral-500 block">มือซ้ายของภาพ</span>
                      <strong className={pose.leftHandJeeb ? 'text-wanna-gold' : 'text-neutral-300'}>
                        {pose.leftHandJeeb ? 'ท่าจีบ' : 'ไม่จีบ (แบมือ)'}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-black/30 border border-white/5 p-2 text-center">
                      <span className="text-neutral-500 block">มือขวาของภาพ</span>
                      <strong className={pose.rightHandJeeb ? 'text-wanna-gold' : 'text-neutral-300'}>
                        {pose.rightHandJeeb ? 'ท่าจีบ' : 'ไม่จีบ (แบมือ)'}
                      </strong>
                    </div>
                  </div>

                  {/* Assigned Classrooms info */}
                  <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-3 text-[10px] text-neutral-400">
                    <span className="flex items-center gap-1.5">
                      <School size={13} className="text-wanna-gold" />
                      มอบหมายให้ {assignedCount} ห้องเรียน
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveAssignPoseId(activeAssignPoseId === pose.id ? null : pose.id)
                      }
                      className="font-bold text-wanna-gold hover:text-wanna-gold-hover transition"
                    >
                      {activeAssignPoseId === pose.id ? 'ปิดการมอบหมาย' : 'จัดการห้องเรียน'}
                    </button>
                  </div>

                  {/* Classroom Assignment Drawer */}
                  <AnimatePresence>
                    {activeAssignPoseId === pose.id && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="mt-3 space-y-1.5 rounded-xl bg-black/40 border border-neutral-700 p-3 overflow-hidden"
                      >
                        <p className="text-[10px] font-bold text-neutral-300 mb-2">
                          เลือกห้องเรียนที่จะให้นักเรียนเห็นท่านี้:
                        </p>
                        {rooms.length === 0 ? (
                          <p className="text-[10px] text-neutral-500">ยังไม่มีห้องเรียน กรุณาสร้างห้องเรียนก่อน</p>
                        ) : (
                          rooms.map((room) => {
                            const isAssigned = pose.assignedClassroomCodes?.includes(room.code) ?? false;
                            return (
                              <label
                                key={room.code}
                                className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[10px] cursor-pointer transition ${
                                  isAssigned
                                    ? 'bg-wanna-gold/15 text-wanna-gold font-bold'
                                    : 'bg-neutral-800/40 text-neutral-400 hover:text-neutral-200'
                                }`}
                              >
                                <span className="truncate">
                                  {room.name} ({room.code})
                                </span>
                                <input
                                  type="checkbox"
                                  checked={isAssigned}
                                  onChange={() => void handleToggleRoom(pose, room.code)}
                                  className="h-3.5 w-3.5 accent-[#c5a028] rounded"
                                />
                              </label>
                            );
                          })
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Actions Footer */}
                <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => onEdit(pose)}
                      aria-label="แก้ไขท่ารำ"
                      className="p-2 rounded-lg text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100 transition"
                      title="แก้ไขท่านี้"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPoseToDelete(pose)}
                      aria-label="ลบท่ารำ"
                      className="p-2 rounded-lg text-neutral-400 hover:bg-red-950/40 hover:text-red-300 transition"
                      title="ลบท่านี้"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onTestPractice(pose)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 px-3 text-xs font-bold transition"
                      title="เปิดกล้องทดลองฝึกท่านี้"
                    >
                      <Sparkles size={13} className="text-wanna-gold" /> ฝึกซ้อม
                    </button>
                    <button
                      type="button"
                      onClick={() => onTestExam?.(pose)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-wanna-gold hover:bg-wanna-gold-hover text-neutral-950 px-3 text-xs font-bold shadow transition"
                      title="เปิดกล้องทดสอบการให้คะแนนและคำแนะนำ (โหมดสอบ)"
                    >
                      <Award size={13} /> จำลองการสอบ
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {poseToDelete && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-md rounded-2xl border border-red-900/45 bg-[#14151b] p-6 shadow-2xl space-y-4"
            >
              <div className="w-10 h-10 rounded-xl bg-red-950/40 border border-red-800/40 flex items-center justify-center text-red-400">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-red-300">ลบท่า “{poseToDelete.name}”?</h2>
                <p className="mt-1 text-xs text-neutral-400 leading-relaxed">
                  ท่ารำนี้และโมเดล AI ที่ Train ไว้จะถูกลบออกจากระบบ และจะถูกนำออกจากคลังคำศัพท์ของห้องเรียนทั้งหมดโดยอัตโนมัติ
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPoseToDelete(null)}
                  disabled={isDeleting}
                  className="h-10 rounded-xl border border-neutral-700 bg-neutral-800 text-xs font-bold text-neutral-300 hover:bg-neutral-700 transition"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={isDeleting}
                  className="h-10 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white transition disabled:opacity-50"
                >
                  {isDeleting ? 'กำลังลบ...' : 'ยืนยันการลบ'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
