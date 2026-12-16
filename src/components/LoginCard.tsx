import { useEffect, useState, FormEvent } from 'react';
import { motion } from 'motion/react';
import { Eye, EyeOff, Lock, LogIn, Mail, UserPlus, LifeBuoy } from 'lucide-react';
import { loginWithEmail, registerWithEmail, requestPasswordReset } from '../services/authService';
import { WANNA_LOGO_SRC } from '../constants/brand';
import ThemeBackdrop from './ThemeBackdrop';

type AuthMode = 'login' | 'register';

export default function LoginCard() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [activeBackdrop, setActiveBackdrop] = useState<'loykratong' | 'songkran'>('loykratong');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showResetContact, setShowResetContact] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetMessage, setResetMessage] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveBackdrop((currentTheme) => (
        currentTheme === 'loykratong' ? 'songkran' : 'loykratong'
      ));
    }, 20_000);

    return () => window.clearInterval(timer);
  }, []);

  const isRegister = mode === 'register';
  const validateEmail = (value: string) => /\S+@\S+\.\S+/.test(value);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
    setPassword('');
    setConfirmPassword('');
    setShowResetContact(false);
    setResetMessage('');
  };

  const handlePasswordReset = async () => {
    setError('');
    setResetMessage('');
    if (!validateEmail(email)) {
      setError('กรุณากรอกอีเมลที่ใช้สมัครสมาชิกให้ถูกต้อง');
      return;
    }

    setIsSendingReset(true);
    try {
      await requestPasswordReset(email);
      setResetMessage('ดูขั้นตอนรีเซ็ตในคอนโซล Auth Emulator บนเครื่อง ไม่มีการส่งอีเมลจริง');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถส่งลิงก์ได้ กรุณาลองใหม่ภายหลัง');
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email || !password || (isRegister && !confirmPassword)) {
      setError('กรุณากรอกข้อมูลให้ครบถ้วน');
      return;
    }

    if (!validateEmail(email)) {
      setError('รูปแบบอีเมลไม่ถูกต้อง');
      return;
    }

    if (isRegister && password.length < 10) {
      setError('รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร');
      return;
    }

    if (isRegister && password !== confirmPassword) {
      setError('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
      return;
    }

    setIsLoading(true);
    try {
      if (isRegister) {
        await registerWithEmail(email, password);
      } else {
        await loginWithEmail(email, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่');
    } finally {
      setIsLoading(false);
    }
  };

  const inputClass =
    'h-12 w-full rounded-lg border border-wanna-gold/20 bg-neutral-950/70 pl-11 pr-4 text-sm text-neutral-100 outline-none transition focus:border-wanna-gold/70 focus:bg-neutral-950 focus:ring-2 focus:ring-wanna-gold/15 disabled:cursor-not-allowed disabled:opacity-60';

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#10152a] text-neutral-100">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <motion.div
          className="absolute inset-0"
          initial={false}
          animate={{ opacity: activeBackdrop === 'loykratong' ? 1 : 0 }}
          transition={{ duration: 2.4, ease: 'easeInOut' }}
        >
          <ThemeBackdrop theme="loykratong" dim="soft" />
        </motion.div>
        <motion.div
          className="absolute inset-0"
          initial={false}
          animate={{ opacity: activeBackdrop === 'songkran' ? 1 : 0 }}
          transition={{ duration: 2.4, ease: 'easeInOut' }}
        >
          <ThemeBackdrop theme="songkran" dim="soft" />
        </motion.div>
      </div>
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(20,22,46,0.2),rgba(13,19,42,0.38)_58%,rgba(7,10,26,0.54))]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_14%_12%,rgba(250,204,92,0.28),transparent_34%),radial-gradient(circle_at_82%_18%,rgba(56,189,248,0.28),transparent_34%),radial-gradient(circle_at_48%_88%,rgba(96,165,250,0.18),transparent_32%)]" />

      <div className="relative z-10 mx-auto grid min-h-screen w-full max-w-7xl items-center gap-6 px-4 py-6 md:grid-cols-[minmax(0,1fr)_440px] md:px-8 lg:px-12">
        <motion.section
          initial={{ opacity: 0, x: -18 }}
          animate={{ opacity: 1, x: 0 }}
          className="relative hidden min-h-[620px] items-end md:flex"
        >
          <img
            src="/study/emblem.svg"
            alt=""
            className="absolute bottom-0 left-[8%] max-h-[82vh] w-auto max-w-[62%] object-contain drop-shadow-[0_20px_30px_rgba(0,0,0,0.5)]"
          />
          <div className="wanna-glass-panel relative mb-10 ml-[48%] max-w-sm rounded-3xl p-5">
            <div className="flex items-center gap-3">
              <img src={WANNA_LOGO_SRC} alt="WANNA" className="h-12 w-auto" />
              <div>
                <h1 className="font-formal text-2xl font-bold text-white">น้องวันนา</h1>
                <p className="text-xs font-semibold text-wanna-gold">เพื่อนคู่ฝึกนาฏศิลป์ไทยของคุณ</p>
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-neutral-200">
              เรียนรู้ท่ารำ ฝึกกับกล้อง และติดตามพัฒนาการได้ครบในที่เดียว
            </p>
          </div>
        </motion.section>

        <motion.section
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          className="wanna-glass-panel ml-auto w-full max-w-[440px] overflow-hidden rounded-[2rem]"
        >
          <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4 md:hidden">
            <img src={WANNA_LOGO_SRC} alt="WANNA" className="h-11 w-auto" />
            <div>
              <div className="text-base font-bold">น้องวันนา</div>
              <div className="text-[10px] text-wanna-gold">ระบบเรียนรู้นาฏศิลป์ไทย</div>
            </div>
          </div>

          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
            <div>
              <p className="text-xs font-semibold text-wanna-gold">Firebase Emulator · ใช้อีเมลและรหัสผ่านสมมติเท่านั้น</p>
              <h2 className="mt-1 text-xl font-bold text-neutral-100">
                {isRegister ? 'สร้างบัญชีผู้เรียน' : 'เข้าสู่ระบบผู้เรียน'}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-2 border-b border-white/10 bg-black/20 p-1.5">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`h-10 rounded-xl text-sm font-bold transition ${mode === 'login' ? 'bg-wanna-gold text-neutral-950 shadow-[0_8px_20px_rgba(197,160,40,0.18)]' : 'text-neutral-400 hover:bg-white/5 hover:text-neutral-100'}`}
            >
              เข้าสู่ระบบ
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`h-10 rounded-xl text-sm font-bold transition ${mode === 'register' ? 'bg-wanna-gold text-neutral-950 shadow-[0_8px_20px_rgba(197,160,40,0.18)]' : 'text-neutral-400 hover:bg-white/5 hover:text-neutral-100'}`}
            >
              ลงทะเบียน
            </button>
          </div>

          <motion.form
            key={mode}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            onSubmit={handleSubmit}
            className="space-y-4 p-5 sm:p-6"
          >
            <div>
              <label htmlFor="auth-email" className="mb-2 block text-sm font-medium text-neutral-300">อีเมล</label>
              <div className="relative">
                <Mail size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(event) => { setEmail(event.target.value); setError(''); setResetMessage(''); }}
                  className={inputClass}
                  disabled={isLoading}
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label htmlFor="auth-password" className="text-sm font-medium text-neutral-300">รหัสผ่าน</label>
                {!isRegister && (
                  <button
                    type="button"
                    onClick={() => setShowResetContact(value => !value)}
                    className="text-xs font-semibold text-wanna-gold hover:text-wanna-gold-hover"
                  >
                    ลืมรหัสผ่าน?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  minLength={isRegister ? 10 : 6}
                  maxLength={128}
                  value={password}
                  onChange={(event) => { setPassword(event.target.value); setError(''); }}
                  className={`${inputClass} pr-11`}
                  disabled={isLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(value => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-neutral-500 transition hover:text-neutral-200"
                  aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {showResetContact && !isRegister && (
              <div className="flex items-start gap-2 rounded-lg border border-wanna-gold/25 bg-wanna-gold/10 px-3 py-3 text-xs leading-relaxed text-neutral-200">
                <LifeBuoy size={16} className="mt-0.5 shrink-0 text-wanna-gold" />
                <div className="space-y-2">
                  <p>กรอกอีเมลสมมติเพื่อให้ Auth Emulator สร้างลิงก์ทดสอบบนเครื่อง</p>
                  <button
                    type="button"
                    onClick={() => void handlePasswordReset()}
                    disabled={isSendingReset}
                    className="rounded-md border border-wanna-gold/40 bg-black/30 px-3 py-1.5 font-bold text-wanna-gold transition hover:bg-black/50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSendingReset ? 'กำลังส่ง...' : 'สร้างลิงก์รีเซ็ตในเครื่อง'}
                  </button>
                  {resetMessage && <p className="text-emerald-300">{resetMessage}</p>}
                </div>
              </div>
            )}

            {isRegister && (
              <div>
                <label htmlFor="auth-confirm-password" className="mb-2 block text-sm font-medium text-neutral-300">ยืนยันรหัสผ่าน</label>
                <div className="relative">
                  <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={10}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(event) => { setConfirmPassword(event.target.value); setError(''); }}
                    className={inputClass}
                    disabled={isLoading}
                  />
                </div>
              </div>
            )}

            {error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}

            <button
              type="submit"
              disabled={isLoading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-wanna-gold text-sm font-bold text-neutral-950 shadow-lg shadow-wanna-gold/15 transition hover:bg-wanna-gold-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isRegister ? <UserPlus size={18} /> : <LogIn size={18} />}
              {isLoading ? 'กำลังดำเนินการ...' : isRegister ? 'ลงทะเบียน' : 'เข้าสู่ระบบ'}
            </button>
          </motion.form>
        </motion.section>
      </div>
    </main>
  );
}
