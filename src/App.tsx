import { lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { onAuthStateChanged } from 'firebase/auth';
import LoginCard from './components/LoginCard';
import WannaDashboard from './components/WannaDashboard';
import { UserSession } from './types';
import { auth } from './lib/firebase';
import { userToSession, logoutUser } from './services/authService';
import { hydrateProgress, startProgressAutoSync, flushProgress } from './services/progressService';
import WannaFeedbackHost from './components/WannaFeedbackHost';

import { subscribeDeveloperAccess } from './services/developerAccessService';
import {
  acknowledgeClassroomRemoval,
  subscribeClassroom,
  subscribeClassroomMembership,
  subscribeTeacherAccount,
} from './services/classroomService';
import type { Classroom, ClassroomMembership, TeacherAccount } from './types';

const TeacherDashboard = lazy(() => import('./components/TeacherDashboard'));

export default function App() {
  const [session, setSession] = useState<UserSession | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [progressReady, setProgressReady] = useState(false);
  const [teacherAccount, setTeacherAccount] = useState<TeacherAccount | null>(null);
  const [classroomMembership, setClassroomMembership] = useState<ClassroomMembership | null>(null);
  const [activeClassroom, setActiveClassroom] = useState<Classroom | null>(null);
  const [accountContextReady, setAccountContextReady] = useState(false);
  const [accountContextError, setAccountContextError] = useState<string | null>(null);
  const [classroomContextError, setClassroomContextError] = useState<string | null>(null);
  const [contextRetryRevision, setContextRetryRevision] = useState(0);
  const [dashboardRevision, setDashboardRevision] = useState(0);
  const [developerAccount, setDeveloperAccount] = useState(false);
  const [developerAccessReady, setDeveloperAccessReady] = useState(false);
  const classroomRemovalInFlightRef = useRef(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        const s = userToSession(user);
        setSession(s);
        setProgressReady(false);
        setAccountContextReady(false);
        setAccountContextError(null);
        setClassroomContextError(null);
        setDeveloperAccessReady(false);
      } else {
        setSession(null);
        setProgressReady(false);
        setTeacherAccount(null);
        setClassroomMembership(null);
        setActiveClassroom(null);
        setAccountContextReady(false);
        setAccountContextError(null);
        setClassroomContextError(null);
        setDeveloperAccount(false);
        setDeveloperAccessReady(true);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!session?.email) {
      setDeveloperAccount(false);
      setDeveloperAccessReady(true);
      return undefined;
    }
    setDeveloperAccessReady(false);
    return subscribeDeveloperAccess(
      session.email,
      allowed => {
        setDeveloperAccount(allowed);
        setDeveloperAccessReady(true);
      },
      () => {
        setDeveloperAccount(false);
        setDeveloperAccessReady(true);
      },
    );
  }, [session?.email]);

  const resetRemovedClassroomContext = useCallback(async () => {
    if (!session?.uid || !session.email || classroomRemovalInFlightRef.current) return;
    classroomRemovalInFlightRef.current = true;
    setAccountContextReady(false);
    setProgressReady(false);
    try {
      await acknowledgeClassroomRemoval(session.uid);
      setClassroomMembership(null);
      setActiveClassroom(null);
      setAccountContextError(null);
      setDashboardRevision((revision) => revision + 1);
      setAccountContextReady(true);
    } catch {
      // Keep the removal marker so the reset is retried on the next snapshot/login.
      setAccountContextError('ยังรีเซ็ตข้อมูลหลังออกจากชั้นเรียนไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง');
      setAccountContextReady(false);
    } finally {
      classroomRemovalInFlightRef.current = false;
    }
  }, [session?.email, session?.uid]);

  useEffect(() => {
    if (!session?.uid) return undefined;
    setAccountContextReady(false);
    setAccountContextError(null);
    let teacherLoaded = false;
    let membershipLoaded = false;
    let contextFailed = false;
    const markReady = () => {
      if (!contextFailed && teacherLoaded && membershipLoaded) setAccountContextReady(true);
    };

    const unsubscribeTeacher = subscribeTeacherAccount(
      session.uid,
      (account) => {
        teacherLoaded = true;
        setTeacherAccount(account);
        markReady();
      },
      (error) => {
        contextFailed = true;
        setAccountContextReady(false);
        setAccountContextError(`ไม่สามารถตรวจสอบประเภทบัญชีได้: ${error.message}`);
      },
    );
    const unsubscribeMembership = subscribeClassroomMembership(
      session.uid,
      (membership) => {
        membershipLoaded = true;
        if (membership?.status === 'removed' || membership?.resetRequired) {
          setClassroomMembership(membership);
          void resetRemovedClassroomContext();
        } else {
          setClassroomMembership(membership);
          setActiveClassroom((current) => (
            current && membership && current.code === membership.classroomCode ? current : null
          ));
          markReady();
        }
      },
      (error) => {
        contextFailed = true;
        setAccountContextReady(false);
        setAccountContextError(`ไม่สามารถตรวจสอบชั้นเรียนของบัญชีนี้ได้: ${error.message}`);
      },
    );

    return () => {
      unsubscribeTeacher();
      unsubscribeMembership();
    };
  }, [contextRetryRevision, resetRemovedClassroomContext, session?.uid]);

  useEffect(() => {
    if (classroomMembership?.status !== 'active') {
      setActiveClassroom(null);
      setClassroomContextError(null);
      return undefined;
    }
    setClassroomContextError(null);
    return subscribeClassroom(
      classroomMembership.classroomCode,
      (classroom) => {
        setClassroomContextError(null);
        setActiveClassroom(classroom?.status === 'active' ? classroom : null);
      },
      (error) => {
        setActiveClassroom(null);
        setClassroomContextError(`ไม่สามารถโหลดเส้นทางของชั้นเรียนได้: ${error.message}`);
      },
    );
  }, [classroomMembership?.classroomCode, classroomMembership?.status, contextRetryRevision]);

  useEffect(() => {
    if (!session?.uid || !session.email || !accountContextReady) return undefined;
    if (teacherAccount) {
      setProgressReady(true);
      return undefined;
    }

    let cancelled = false;
    setProgressReady(false);
    const expectedClassroomCode = classroomMembership?.status === 'active'
      ? classroomMembership.classroomCode
      : null;
    void hydrateProgress(session.uid, session.email, expectedClassroomCode)
      .then(() => {
        if (cancelled) return;
        setAccountContextError(null);
        setProgressReady(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : 'ไม่สามารถเตรียมข้อมูลความก้าวหน้าได้';
        setProgressReady(false);
        setAccountContextError(`ไม่สามารถเตรียมข้อมูลการเรียนได้: ${message}`);
      });
    return () => {
      cancelled = true;
    };
  }, [
    accountContextReady,
    classroomMembership?.classroomCode,
    classroomMembership?.status,
    contextRetryRevision,
    session?.email,
    session?.uid,
    developerAccount,
    teacherAccount,
  ]);

  useEffect(() => {
    if (
      !session?.uid
      || !session.email
      || !accountContextReady
      || !progressReady
      || teacherAccount
    ) return undefined;
    const expectedClassroomCode = classroomMembership?.status === 'active'
      ? classroomMembership.classroomCode
      : null;
    return startProgressAutoSync(session.uid, session.email, expectedClassroomCode);
  }, [
    accountContextReady,
    classroomMembership?.classroomCode,
    classroomMembership?.status,
    dashboardRevision,
    progressReady,
    session?.email,
    session?.uid,
    developerAccount,
    teacherAccount,
  ]);

  const handleLogout = async () => {
    if (session?.uid && session.email) {
      try {
        await flushProgress(
          session.uid,
          session.email,
          classroomMembership?.status === 'active' ? classroomMembership.classroomCode : null,
        );
      } catch {
        /* ignore */
      }
    }
    await logoutUser();
    setSession(null);
  };

  if (!authReady || (session && !developerAccessReady)) {
    return (
      <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-wanna-gold/30 border-t-wanna-gold animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-wanna-dark">
      <AnimatePresence mode="wait">
        {session && (accountContextError || classroomContextError) ? (
          <motion.div
            key="account-context-error"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex min-h-screen items-center justify-center bg-[#0A0A0A] p-5"
          >
            <div className="w-full max-w-md rounded-2xl border border-red-900/40 bg-[#131313] p-6 text-center shadow-2xl shadow-black/40">
              <h1 className="font-formal text-xl font-bold text-red-300">ยังเปิดพื้นที่บัญชีไม่ได้</h1>
              <p className="mt-3 text-xs leading-6 text-neutral-400">{accountContextError ?? classroomContextError}</p>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="h-11 rounded-xl border border-neutral-700 bg-neutral-900 text-xs font-bold text-neutral-300"
                >
                  ออกจากระบบ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAccountContextError(null);
                    setClassroomContextError(null);
                    setAccountContextReady(false);
                    setContextRetryRevision(revision => revision + 1);
                  }}
                  className="h-11 rounded-xl bg-wanna-gold text-xs font-bold text-neutral-950"
                >
                  ลองอีกครั้ง
                </button>
              </div>
            </div>
          </motion.div>
        ) : session
        && progressReady
        && accountContextReady
        && (teacherAccount || classroomMembership?.status !== 'active' || activeClassroom) ? (
          <motion.div
            key={teacherAccount ? 'teacher-dashboard' : `learner-dashboard-${classroomMembership?.classroomCode ?? 'personal'}-${dashboardRevision}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {teacherAccount ? (
              <TeacherDashboard session={session} onLogout={handleLogout} />
            ) : (
              <WannaDashboard
                session={session}
                developerAccess={developerAccount}
                onLogout={handleLogout}
                classroom={activeClassroom}
                classroomMembership={classroomMembership}
                onLearningContextChanged={() => setDashboardRevision((revision) => revision + 1)}
                onConvertedToTeacher={(account) => { setTeacherAccount(account); setProgressReady(true); setAccountContextReady(true); }}
                onDeveloperProgressChanged={() => setDashboardRevision((revision) => revision + 1)}
              />
            )}
          </motion.div>
        ) : !session ? (
          <motion.div
            key="login"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <LoginCard />
          </motion.div>
        ) : (
          <motion.div
            key="account-context-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0A0A0A] text-neutral-400"
          >
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-wanna-gold/30 border-t-wanna-gold" />
            <p className="text-xs">กำลังเตรียมพื้นที่การเรียนรู้...</p>
          </motion.div>
        )}
      </AnimatePresence>

      <WannaFeedbackHost />

    </div>
  );
}
