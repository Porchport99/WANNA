import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock3,
  GraduationCap,
  Hash,
  KeyRound,
  Loader2,
  LogOut,
  Route,
  School,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import type { Classroom, ClassroomMembership, TeacherAccount, UserSession } from '../types';
import {
  convertAccountToTeacher,
  getClassroomPreview,
  joinClassroom,
  leaveClassroom,
} from '../services/classroomService';

interface LearnerClassroomSettingsProps {
  session: UserSession;
  membership: ClassroomMembership | null;
  classroom: Classroom | null;
  onLearningContextChanged: () => void;
  onConvertedToTeacher: (account: TeacherAccount) => void;
}

type BusyAction = 'convert' | 'preview' | 'join' | 'leave' | null;
type JoinStep = 'warning' | 'code' | 'profile';

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

function Modal({
  open,
  titleId,
  descriptionId,
  onClose,
  closeDisabled = false,
  children,
}: {
  open: boolean;
  titleId: string;
  descriptionId?: string;
  onClose: () => void;
  closeDisabled?: boolean;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);

  useEffect(() => {
    onCloseRef.current = onClose;
    closeDisabledRef.current = closeDisabled;
  }, [closeDisabled, onClose]);

  useEffect(() => {
    if (!open) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
        panelRef.current.focus();
      }
    }, 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !closeDisabledRef.current) onCloseRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/85 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !closeDisabled) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className="relative my-auto max-h-[calc(100vh-1.5rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-wanna-gold/25 bg-[#171719] shadow-2xl shadow-black/70 outline-none sm:max-h-[calc(100vh-3rem)]"
      >
        <button
          type="button"
          aria-label="ปิดหน้าต่าง"
          onClick={onClose}
          disabled={closeDisabled}
          className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-lg border border-neutral-700 bg-black/25 text-neutral-400 transition hover:border-neutral-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <X size={17} />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-800/45 bg-red-950/30 px-3.5 py-3 text-xs leading-relaxed text-red-200">
      {message}
    </p>
  );
}

function ActionButton({
  children,
  loading,
  disabled,
  tone = 'gold',
  type = 'button',
  onClick,
}: {
  children: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  tone?: 'gold' | 'danger' | 'neutral';
  type?: 'button' | 'submit';
  onClick?: () => void;
}) {
  const toneClass = tone === 'danger'
    ? 'border-red-500/30 bg-red-600 text-white hover:bg-red-500'
    : tone === 'neutral'
      ? 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:border-neutral-500 hover:text-white'
      : 'border-wanna-gold bg-wanna-gold text-neutral-950 hover:bg-wanna-gold-hover';

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${toneClass}`}
    >
      {loading && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export default function LearnerClassroomSettings({
  session,
  membership,
  classroom,
  onLearningContextChanged,
  onConvertedToTeacher,
}: LearnerClassroomSettingsProps) {
  const teacherTitleId = useId();
  const teacherDescriptionId = useId();
  const joinTitleId = useId();
  const joinDescriptionId = useId();
  const leaveTitleId = useId();
  const leaveDescriptionId = useId();

  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState(false);
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [joinStep, setJoinStep] = useState<JoinStep>('warning');
  const [password, setPassword] = useState('');
  const [classroomCode, setClassroomCode] = useState('');
  const [preview, setPreview] = useState<Classroom | null>(null);
  const [learnerName, setLearnerName] = useState('');
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [teacherError, setTeacherError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  const hasActiveMembership = membership?.status === 'active';
  const activeClassroomName = classroom?.name
    ?? (membership ? `ชั้นเรียน ${membership.classroomCode}` : 'ชั้นเรียนของคุณ');
  const activeTeacherName = classroom?.teacherDisplayName ?? classroom?.teacherEmail ?? 'ผู้สอนประจำชั้นเรียน';
  const activeClassroomCode = classroom?.code ?? membership?.classroomCode ?? '';
  const isAccountReady = Boolean(session.uid && session.email && !session.isGuest);

  const resetJoinFlow = () => {
    setJoinStep('warning');
    setClassroomCode('');
    setPreview(null);
    setLearnerName('');
    setJoinError(null);
  };

  const openTeacherModal = () => {
    if (hasActiveMembership || !isAccountReady) return;
    setPassword('');
    setTeacherError(null);
    setIsTeacherModalOpen(true);
  };

  const openJoinModal = () => {
    if (hasActiveMembership || !isAccountReady) return;
    resetJoinFlow();
    setIsJoinModalOpen(true);
  };

  const requireAccount = () => {
    if (!session.uid || !session.email || session.isGuest) {
      throw new Error('กรุณาเข้าสู่ระบบด้วยบัญชีของคุณก่อนดำเนินการ');
    }
    return { uid: session.uid, email: session.email };
  };

  const handleConvertToTeacher = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!password || busyAction) return;
    if (hasActiveMembership) {
      setTeacherError('กรุณาออกจากชั้นเรียนปัจจุบันก่อนเปลี่ยนเป็นบัญชีผู้สอน');
      return;
    }

    setTeacherError(null);
    setBusyAction('convert');
    try {
      requireAccount();
      const account = await convertAccountToTeacher(password);
      setIsTeacherModalOpen(false);
      setPassword('');
      onConvertedToTeacher(account);
    } catch (error) {
      setTeacherError(errorMessage(error, 'ไม่สามารถเปลี่ยนเป็นบัญชีผู้สอนได้ กรุณาลองใหม่'));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreviewClassroom = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (classroomCode.length !== 6 || busyAction) return;

    setJoinError(null);
    setBusyAction('preview');
    try {
      requireAccount();
      const result = await getClassroomPreview(classroomCode);
      if (!result || result.status !== 'active') {
        throw new Error('ไม่พบชั้นเรียนที่เปิดใช้งานด้วยรหัสนี้ กรุณาตรวจสอบตัวพิมพ์ใหญ่ ตัวพิมพ์เล็ก และตัวเลขอีกครั้ง');
      }
      setPreview(result);
      setJoinStep('profile');
    } catch (error) {
      setPreview(null);
      setJoinError(errorMessage(error, 'ไม่สามารถตรวจสอบรหัสชั้นเรียนได้ กรุณาลองใหม่'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinClassroom = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const displayName = learnerName.trim();
    if (!preview || !displayName || busyAction) return;

    setJoinError(null);
    setBusyAction('join');
    try {
      const account = requireAccount();
      await joinClassroom({
        studentUid: account.uid,
        studentEmail: account.email,
        code: preview.code,
        displayName,
      });
      setIsJoinModalOpen(false);
      resetJoinFlow();
      onLearningContextChanged();
    } catch (error) {
      setJoinError(errorMessage(error, 'ไม่สามารถเข้าร่วมชั้นเรียนได้ กรุณาลองใหม่'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleLeaveClassroom = async () => {
    if (!hasActiveMembership || busyAction) return;

    setLeaveError(null);
    setBusyAction('leave');
    try {
      const account = requireAccount();
      await leaveClassroom(account.uid);
      setIsLeaveModalOpen(false);
      onLearningContextChanged();
    } catch (error) {
      setLeaveError(errorMessage(error, 'ไม่สามารถออกจากชั้นเรียนได้ กรุณาลองใหม่'));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-2xl border border-wanna-gold/20 bg-wanna-card p-5 sm:p-6" aria-labelledby="teacher-account-heading">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-wanna-gold/25 bg-wanna-gold/10 text-wanna-gold">
            <GraduationCap size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 id="teacher-account-heading" className="text-sm font-bold text-neutral-100">บัญชีสำหรับผู้สอน</h3>
            <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
              เปลี่ยนพื้นที่ผู้เรียนเป็นระบบจัดการห้องเรียน ติดตามผล และกำหนดเส้นทางการเรียนรู้สำหรับนักเรียน
            </p>
          </div>
        </div>

        <div className="flex gap-2.5 rounded-xl border border-amber-700/30 bg-amber-950/20 px-3.5 py-3 text-[11px] leading-relaxed text-amber-100/90">
          <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
          <p>
            การเปลี่ยนประเภทบัญชีเป็นการเปลี่ยนถาวรและไม่สามารถย้อนกลับมาเป็นบัญชีผู้เรียนได้ หากต้องการปิดบัญชีผู้สอนจะต้องลบบัญชีเท่านั้น
          </p>
        </div>

        {hasActiveMembership && (
          <p id="teacher-membership-block" className="rounded-xl border border-cyan-800/35 bg-cyan-950/20 px-3.5 py-3 text-[11px] leading-relaxed text-cyan-100">
            ขณะนี้คุณอยู่ใน “{activeClassroomName}” กรุณาออกจากชั้นเรียนก่อนจึงจะเปลี่ยนเป็นบัญชีผู้สอนได้
          </p>
        )}

        <button
          type="button"
          onClick={openTeacherModal}
          disabled={hasActiveMembership || !isAccountReady}
          aria-describedby={hasActiveMembership ? 'teacher-membership-block' : undefined}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-wanna-gold/35 bg-wanna-gold/10 px-4 py-2.5 text-xs font-bold text-wanna-gold transition hover:bg-wanna-gold/15 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <KeyRound size={15} aria-hidden="true" /> เปลี่ยนเป็นบัญชีผู้สอน
        </button>
      </section>

      <section className="space-y-4 rounded-2xl border border-cyan-700/25 bg-wanna-card p-5 sm:p-6" aria-labelledby="join-classroom-heading">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-cyan-500/25 bg-cyan-950/35 text-cyan-300">
            <School size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="join-classroom-heading" className="text-sm font-bold text-neutral-100">เข้าร่วมชั้นเรียน</h3>
              {hasActiveMembership && (
                <span className="rounded-full border border-emerald-600/35 bg-emerald-950/30 px-2 py-0.5 text-[9px] font-bold text-emerald-300">กำลังเรียนอยู่</span>
              )}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-neutral-400">
              ใช้รหัส 6 ตัวจากผู้สอนเพื่อเรียนตามเส้นทางและกิจกรรมที่กำหนดให้กับชั้นเรียน
            </p>
          </div>
        </div>

        {hasActiveMembership ? (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl border border-neutral-700/80 bg-neutral-950/35">
              <div className="border-b border-neutral-800 px-4 py-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">ชั้นเรียนปัจจุบัน</p>
                <h4 className="mt-1 break-words font-formal text-lg font-bold text-neutral-100">{activeClassroomName}</h4>
              </div>
              <dl className="grid gap-px bg-neutral-800 sm:grid-cols-2">
                <div className="bg-[#141416] px-4 py-3">
                  <dt className="text-[10px] text-neutral-500">สร้างและดูแลโดย</dt>
                  <dd className="mt-1 break-words text-xs font-bold text-neutral-200">{activeTeacherName}</dd>
                </div>
                <div className="bg-[#141416] px-4 py-3">
                  <dt className="text-[10px] text-neutral-500">รหัสเข้าชั้นเรียน</dt>
                  <dd className="mt-1 font-mono text-sm font-bold tracking-[0.2em] text-wanna-gold">{activeClassroomCode || '—'}</dd>
                </div>
                <div className="bg-[#141416] px-4 py-3 sm:col-span-2">
                  <dt className="text-[10px] text-neutral-500">ชื่อที่แสดงในชั้นเรียน</dt>
                  <dd className="mt-1 break-words text-xs font-bold text-neutral-200">{membership.displayName}</dd>
                </div>
              </dl>
            </div>

            <button
              type="button"
              onClick={() => {
                setLeaveError(null);
                setIsLeaveModalOpen(true);
              }}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-red-950/20 px-4 py-2.5 text-xs font-bold text-red-300 transition hover:border-red-500/45 hover:bg-red-950/35"
            >
              <LogOut size={15} aria-hidden="true" /> ออกจากชั้นเรียน
            </button>
          </div>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { Icon: Route, text: 'เรียนตามเส้นทางที่ครูกำหนด' },
                { Icon: BarChart3, text: 'ส่งผลการเรียนให้ครูติดตาม' },
                { Icon: ShieldCheck, text: 'ออกจากห้องได้ในการตั้งค่า' },
              ].map(({ Icon, text }) => (
                <div key={text} className="flex items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-950/25 px-3 py-2.5 text-[10px] leading-snug text-neutral-400 sm:flex-col sm:text-center">
                  <Icon size={16} className="shrink-0 text-cyan-400" aria-hidden="true" />
                  <span>{text}</span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={openJoinModal}
              disabled={!isAccountReady}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-950/30 px-4 py-2.5 text-xs font-bold text-cyan-200 transition hover:bg-cyan-900/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Hash size={15} aria-hidden="true" /> ใส่รหัสเพื่อเข้าร่วม
            </button>
          </>
        )}
      </section>

      <Modal
        open={isTeacherModalOpen}
        titleId={teacherTitleId}
        descriptionId={teacherDescriptionId}
        onClose={() => setIsTeacherModalOpen(false)}
        closeDisabled={busyAction === 'convert'}
      >
        <form onSubmit={handleConvertToTeacher}>
          <div className="border-b border-neutral-800 px-5 pb-4 pt-5 pr-14 sm:px-6 sm:pt-6">
            <span className="grid h-11 w-11 place-items-center rounded-xl border border-amber-500/25 bg-amber-950/30 text-amber-300">
              <GraduationCap size={22} aria-hidden="true" />
            </span>
            <h2 id={teacherTitleId} className="mt-4 font-formal text-xl font-bold text-neutral-100">ยืนยันการเปลี่ยนเป็นบัญชีผู้สอน</h2>
            <p id={teacherDescriptionId} className="mt-1.5 text-xs leading-relaxed text-neutral-400">
              โปรดอ่านผลของการเปลี่ยนประเภทบัญชีก่อนกรอกรหัสผ่านเพื่อยืนยัน
            </p>
          </div>

          <div className="space-y-4 px-5 py-5 sm:px-6">
            <div className="rounded-xl border border-red-800/40 bg-red-950/25 p-4">
              <p className="flex items-center gap-2 text-xs font-bold text-red-200">
                <AlertTriangle size={16} aria-hidden="true" /> การเปลี่ยนนี้ไม่สามารถย้อนกลับได้
              </p>
              <ul className="mt-3 space-y-2 pl-5 text-[11px] leading-relaxed text-red-100/75 [list-style:disc]">
                <li>หน้าหลักจะเปลี่ยนเป็นพื้นที่จัดการห้องเรียนสำหรับผู้สอน</li>
                <li>บัญชีนี้จะไม่สามารถกลับมาใช้เส้นทางในฐานะผู้เรียนได้</li>
                <li>การปิดบัญชีผู้สอนทำได้ด้วยการลบบัญชีถาวรเท่านั้น</li>
              </ul>
            </div>

            <div>
              <label htmlFor="teacher-current-password" className="text-xs font-bold text-neutral-200">รหัสผ่านปัจจุบัน</label>
              <p className="mt-1 text-[10px] text-neutral-500">ใช้ยืนยันว่าเป็นเจ้าของบัญชีนี้จริง</p>
              <input
                id="teacher-current-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setTeacherError(null);
                }}
                disabled={busyAction === 'convert'}
                className="mt-2 h-11 w-full rounded-xl border border-neutral-700 bg-neutral-950/50 px-3.5 text-sm text-white outline-none transition placeholder:text-neutral-600 focus:border-wanna-gold"
                placeholder="กรอกรหัสผ่านปัจจุบัน"
                autoFocus
              />
            </div>

            <InlineError message={teacherError} />
          </div>

          <div className="grid gap-2 border-t border-neutral-800 bg-black/15 px-5 py-4 sm:grid-cols-2 sm:px-6">
            <ActionButton tone="neutral" disabled={busyAction === 'convert'} onClick={() => setIsTeacherModalOpen(false)}>ยกเลิก</ActionButton>
            <ActionButton type="submit" loading={busyAction === 'convert'} disabled={!password}>ยืนยันการเปลี่ยนบัญชี</ActionButton>
          </div>
        </form>
      </Modal>

      <Modal
        open={isJoinModalOpen}
        titleId={joinTitleId}
        descriptionId={joinDescriptionId}
        onClose={() => setIsJoinModalOpen(false)}
        closeDisabled={busyAction === 'preview' || busyAction === 'join'}
      >
        {joinStep === 'warning' && (
          <div>
            <div className="border-b border-neutral-800 px-5 pb-4 pt-5 pr-14 sm:px-6 sm:pt-6">
              <span className="grid h-11 w-11 place-items-center rounded-xl border border-cyan-500/25 bg-cyan-950/35 text-cyan-300">
                <School size={22} aria-hidden="true" />
              </span>
              <h2 id={joinTitleId} className="mt-4 font-formal text-xl font-bold text-neutral-100">ก่อนเข้าร่วมชั้นเรียน</h2>
              <p id={joinDescriptionId} className="mt-1.5 text-xs leading-relaxed text-neutral-400">
                เมื่อเข้าร่วม ผู้จัดการชั้นเรียนจะสามารถดูข้อมูลที่เกี่ยวข้องกับการเรียนและกำหนดเส้นทางให้คุณได้
              </p>
            </div>

            <div className="space-y-4 px-5 py-5 sm:px-6">
              <div className="space-y-2.5">
                {[
                  { Icon: UserRound, title: 'ข้อมูลประจำชั้นเรียน', text: 'ครูจะเห็นชื่อที่คุณกรอก วันที่เข้าร่วม และสถานะการเป็นสมาชิก' },
                  { Icon: Clock3, title: 'เวลาและประวัติการเรียน', text: 'ครูจะเข้าถึงเวลาเรียน ประวัติการเข้าเรียน กิจกรรมที่ทำ และวันที่ใช้งาน' },
                  { Icon: BarChart3, title: 'คะแนนและพัฒนาการ', text: 'ครูจะเห็นคะแนน คำตอบ ผลการฝึก ความคืบหน้า และพัฒนาการในแต่ละบท' },
                  { Icon: Route, title: 'เส้นทางที่ครูจัดให้', text: 'ครูสามารถเลือกบท เปลี่ยนลำดับ และเปิดหรือปิดแบบทดสอบ ทฤษฎี ภาคปฏิบัติ และมินิเกมได้' },
                ].map(({ Icon, title, text }) => (
                  <div key={title} className="flex gap-3 rounded-xl border border-neutral-800 bg-neutral-950/30 p-3.5">
                    <Icon size={17} className="mt-0.5 shrink-0 text-cyan-400" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-bold text-neutral-200">{title}</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-neutral-500">{text}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex gap-2.5 rounded-xl border border-red-800/40 bg-red-950/25 px-3.5 py-3 text-[11px] leading-relaxed text-red-100/85">
                <AlertTriangle size={17} className="mt-0.5 shrink-0 text-red-400" aria-hidden="true" />
                <p><strong className="text-red-200">เมื่อตัดสินใจออกจากชั้นเรียน</strong> เส้นทาง คะแนน ประวัติ และเวลาเรียนจะถูกรีเซ็ต แล้วกลับไปเริ่มเส้นทางมาตรฐานตั้งแต่ต้น</p>
              </div>
            </div>

            <div className="grid gap-2 border-t border-neutral-800 bg-black/15 px-5 py-4 sm:grid-cols-2 sm:px-6">
              <ActionButton tone="neutral" onClick={() => setIsJoinModalOpen(false)}>ยังไม่เข้าร่วม</ActionButton>
              <ActionButton onClick={() => {
                setJoinError(null);
                setJoinStep('code');
              }}>
                เข้าใจแล้ว ดำเนินการต่อ <ArrowRight size={15} aria-hidden="true" />
              </ActionButton>
            </div>
          </div>
        )}

        {joinStep === 'code' && (
          <form onSubmit={handlePreviewClassroom}>
            <div className="border-b border-neutral-800 px-5 pb-4 pt-5 pr-14 sm:px-6 sm:pt-6">
              <p className="text-[10px] font-bold uppercase tracking-widest text-cyan-400">ขั้นตอนที่ 1 จาก 2</p>
              <h2 id={joinTitleId} className="mt-2 font-formal text-xl font-bold text-neutral-100">ใส่รหัสเข้าชั้นเรียน</h2>
              <p id={joinDescriptionId} className="mt-1.5 text-xs leading-relaxed text-neutral-400">
                รหัสมี 6 ตัว ประกอบด้วยอักษรภาษาอังกฤษและตัวเลข โดยตัวพิมพ์ใหญ่และตัวพิมพ์เล็กถือเป็นคนละตัวกัน
              </p>
            </div>

            <div className="space-y-4 px-5 py-6 sm:px-6">
              <div>
                <label htmlFor="classroom-code" className="text-xs font-bold text-neutral-200">รหัส 6 ตัว</label>
                <input
                  id="classroom-code"
                  value={classroomCode}
                  onChange={(event) => {
                    const nextCode = event.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 6);
                    setClassroomCode(nextCode);
                    setPreview(null);
                    setJoinError(null);
                  }}
                  inputMode="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  maxLength={6}
                  disabled={busyAction === 'preview'}
                  className="mt-2 h-14 w-full rounded-xl border border-neutral-700 bg-neutral-950/60 px-4 text-center font-mono text-2xl font-bold tracking-[0.28em] text-wanna-gold outline-none transition placeholder:text-neutral-700 focus:border-cyan-500"
                  placeholder="aB3xY9"
                  aria-describedby="classroom-code-hint"
                  autoFocus
                />
                <div id="classroom-code-hint" className="mt-2 flex items-center justify-between text-[10px] text-neutral-500">
                  <span>กรอกตามที่ครูส่งให้ทุกตัว</span>
                  <span aria-live="polite">{classroomCode.length} / 6</span>
                </div>
              </div>
              <InlineError message={joinError} />
            </div>

            <div className="grid gap-2 border-t border-neutral-800 bg-black/15 px-5 py-4 sm:grid-cols-2 sm:px-6">
              <ActionButton tone="neutral" disabled={busyAction === 'preview'} onClick={() => {
                setJoinError(null);
                setJoinStep('warning');
              }}>
                <ArrowLeft size={15} aria-hidden="true" /> ย้อนกลับ
              </ActionButton>
              <ActionButton type="submit" loading={busyAction === 'preview'} disabled={classroomCode.length !== 6}>
                ตรวจสอบรหัส <ArrowRight size={15} aria-hidden="true" />
              </ActionButton>
            </div>
          </form>
        )}

        {joinStep === 'profile' && preview && (
          <form onSubmit={handleJoinClassroom}>
            <div className="border-b border-neutral-800 px-5 pb-4 pt-5 pr-14 sm:px-6 sm:pt-6">
              <p className="text-[10px] font-bold uppercase tracking-widest text-cyan-400">ขั้นตอนที่ 2 จาก 2</p>
              <h2 id={joinTitleId} className="mt-2 font-formal text-xl font-bold text-neutral-100">ยืนยันชั้นเรียนและชื่อของคุณ</h2>
              <p id={joinDescriptionId} className="mt-1.5 text-xs leading-relaxed text-neutral-400">ตรวจสอบรายละเอียดให้ถูกต้องก่อนเข้าร่วมชั้นเรียน</p>
            </div>

            <div className="space-y-4 px-5 py-5 sm:px-6">
              <div className="overflow-hidden rounded-xl border border-cyan-700/30 bg-cyan-950/15">
                <div className="flex items-start gap-3 p-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-cyan-400/10 text-cyan-300"><BookOpen size={19} aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-cyan-400">ชั้นเรียนที่จะเข้าร่วม</p>
                    <h3 className="mt-0.5 break-words font-formal text-lg font-bold text-neutral-100">{preview.name}</h3>
                    <p className="mt-1 break-words text-[11px] text-neutral-400">สร้างโดย <strong className="text-neutral-200">{preview.teacherDisplayName}</strong></p>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-cyan-800/25 bg-black/15 px-4 py-2.5 text-[10px] text-neutral-500">
                  <span>รหัสชั้นเรียน</span>
                  <span className="font-mono font-bold tracking-[0.18em] text-wanna-gold">{preview.code}</span>
                </div>
              </div>

              <div>
                <label htmlFor="classroom-display-name" className="text-xs font-bold text-neutral-200">ชื่อของคุณในชั้นเรียน</label>
                <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">ผู้สอนจะเห็นชื่อนี้ในรายชื่อนักเรียน กรุณาใช้ชื่อที่ผู้สอนสามารถระบุตัวคุณได้</p>
                <input
                  id="classroom-display-name"
                  value={learnerName}
                  onChange={(event) => {
                    setLearnerName(event.target.value.slice(0, 60));
                    setJoinError(null);
                  }}
                  autoComplete="name"
                  maxLength={60}
                  disabled={busyAction === 'join'}
                  className="mt-2 h-11 w-full rounded-xl border border-neutral-700 bg-neutral-950/50 px-3.5 text-sm text-white outline-none transition placeholder:text-neutral-600 focus:border-cyan-500"
                  placeholder="กรอกชื่อของคุณ"
                  autoFocus
                />
              </div>

              <InlineError message={joinError} />
            </div>

            <div className="grid gap-2 border-t border-neutral-800 bg-black/15 px-5 py-4 sm:grid-cols-2 sm:px-6">
              <ActionButton tone="neutral" disabled={busyAction === 'join'} onClick={() => {
                setJoinError(null);
                setJoinStep('code');
              }}>
                <ArrowLeft size={15} aria-hidden="true" /> เปลี่ยนรหัส
              </ActionButton>
              <ActionButton type="submit" loading={busyAction === 'join'} disabled={!learnerName.trim()}>
                <CheckCircle2 size={15} aria-hidden="true" /> ยืนยันเข้าชั้นเรียน
              </ActionButton>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={isLeaveModalOpen}
        titleId={leaveTitleId}
        descriptionId={leaveDescriptionId}
        onClose={() => setIsLeaveModalOpen(false)}
        closeDisabled={busyAction === 'leave'}
      >
        <div>
          <div className="border-b border-neutral-800 px-5 pb-4 pt-5 pr-14 sm:px-6 sm:pt-6">
            <span className="grid h-11 w-11 place-items-center rounded-xl border border-red-500/25 bg-red-950/30 text-red-300">
              <LogOut size={21} aria-hidden="true" />
            </span>
            <h2 id={leaveTitleId} className="mt-4 font-formal text-xl font-bold text-neutral-100">ยืนยันการออกจากชั้นเรียน</h2>
            <p id={leaveDescriptionId} className="mt-1.5 text-xs leading-relaxed text-neutral-400">
              คุณกำลังจะออกจาก “{activeClassroomName}” ซึ่งดูแลโดย {activeTeacherName}
            </p>
          </div>

          <div className="space-y-4 px-5 py-5 sm:px-6">
            <div className="rounded-xl border border-red-800/45 bg-red-950/25 p-4">
              <p className="flex items-center gap-2 text-xs font-bold text-red-200">
                <AlertTriangle size={16} aria-hidden="true" /> ผลที่จะเกิดขึ้นหลังยืนยัน
              </p>
              <ul className="mt-3 space-y-2 pl-5 text-[11px] leading-relaxed text-red-100/75 [list-style:disc]">
                <li>การตั้งค่าและลำดับบทเรียนของชั้นเรียนนี้จะหยุดมีผลทันที</li>
                <li>ผู้สอนจะไม่สามารถจัดการเส้นทางหรือบันทึกกิจกรรมใหม่ของคุณได้</li>
                <li>คะแนน ประวัติ เวลาเรียน และความคืบหน้าจะถูกรีเซ็ต</li>
                <li>เส้นทางจะกลับเป็นแบบมาตรฐาน และคุณต้องเริ่มเรียนใหม่ตั้งแต่ต้น</li>
              </ul>
            </div>
            <p className="rounded-xl border border-neutral-800 bg-neutral-950/30 px-3.5 py-3 text-[11px] leading-relaxed text-neutral-400">
              หากต้องการเรียนในห้องนี้อีกครั้ง คุณจะต้องขอรหัสจากผู้สอนและเข้าร่วมใหม่
            </p>
            <InlineError message={leaveError} />
          </div>

          <div className="grid gap-2 border-t border-neutral-800 bg-black/15 px-5 py-4 sm:grid-cols-2 sm:px-6">
            <ActionButton tone="neutral" disabled={busyAction === 'leave'} onClick={() => setIsLeaveModalOpen(false)}>อยู่ในชั้นเรียนต่อ</ActionButton>
            <ActionButton tone="danger" loading={busyAction === 'leave'} onClick={() => void handleLeaveClassroom()}>
              ยืนยันออกและรีเซ็ต
            </ActionButton>
          </div>
        </div>
      </Modal>
    </div>
  );
}
