import { useEffect, useState } from 'react';
import { Loader2, MailPlus, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import {
  addDeveloperAccess,
  isPrimaryDeveloperEmail,
  listDeveloperAccess,
  PRIMARY_DEVELOPER_EMAIL,
  removeDeveloperAccess,
  type DeveloperAccessEntry,
} from '../services/developerAccessService';

interface DeveloperAccessManagerProps {
  email: string;
}

export default function DeveloperAccessManager({ email }: DeveloperAccessManagerProps) {
  const [entries, setEntries] = useState<DeveloperAccessEntry[]>([]);
  const [newEmail, setNewEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadEntries = async () => {
    setLoading(true);
    setError(null);
    try {
      setEntries(await listDeveloperAccess(email));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'โหลดรายชื่อ Developer ไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isPrimaryDeveloperEmail(email)) return;
    void loadEntries();
  }, [email]);

  if (!isPrimaryDeveloperEmail(email)) return null;

  const handleAdd = async () => {
    if (busyEmail || !newEmail.trim()) return;
    setBusyEmail(newEmail.trim().toLowerCase());
    setMessage(null);
    setError(null);
    try {
      const addedEmail = await addDeveloperAccess(newEmail, email);
      setNewEmail('');
      setMessage(`เพิ่มสิทธิ์ Developer ให้ ${addedEmail} แล้ว`);
      await loadEntries();
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : 'เพิ่มสิทธิ์ Developer ไม่สำเร็จ');
    } finally {
      setBusyEmail(null);
    }
  };

  const handleRemove = async (targetEmail: string) => {
    if (busyEmail) return;
    setBusyEmail(targetEmail);
    setMessage(null);
    setError(null);
    try {
      await removeDeveloperAccess(targetEmail, email);
      setEntries(current => current.filter(item => item.email !== targetEmail));
      setMessage(`ลบสิทธิ์ Developer ของ ${targetEmail} แล้ว`);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'ลบสิทธิ์ Developer ไม่สำเร็จ');
    } finally {
      setBusyEmail(null);
    }
  };

  return (
    <div className="rounded-xl border border-sky-400/20 bg-sky-400/[0.04] p-4">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-sky-400/25 bg-sky-400/10 text-sky-300">
          <UserPlus size={17} />
        </div>
        <div>
          <h4 className="text-xs font-bold text-sky-200">จัดการสิทธิ์ Developer</h4>
          <p className="mt-1 text-[10px] leading-relaxed text-neutral-500">
            เฉพาะบัญชีหลักเท่านั้นที่เพิ่มหรือลบอีเมลได้ ผู้ได้รับสิทธิ์ใช้ Dashboard กับข้อมูลของบัญชีตนเอง
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <MailPlus size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            type="email"
            value={newEmail}
            onChange={event => setNewEmail(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') void handleAdd();
            }}
            placeholder="อีเมลที่ต้องการเพิ่ม"
            className="h-11 w-full rounded-lg border border-white/10 bg-black/30 pl-9 pr-3 text-xs text-neutral-200 outline-none transition placeholder:text-neutral-600 focus:border-sky-400/40"
          />
        </label>
        <button
          type="button"
          onClick={() => void handleAdd()}
          disabled={Boolean(busyEmail) || !newEmail.trim()}
          className="flex h-11 items-center justify-center gap-2 rounded-lg bg-sky-400 px-4 text-xs font-bold text-sky-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {busyEmail === newEmail.trim().toLowerCase() ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
          เพิ่มอีเมล
        </button>
      </div>

      <div className="mt-4 space-y-2">
        <div className="flex items-center justify-between rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-bold text-emerald-200">{PRIMARY_DEVELOPER_EMAIL}</p>
            <p className="mt-0.5 text-[9px] text-emerald-400">บัญชีหลัก · ลบสิทธิ์ไม่ได้</p>
          </div>
          <ShieldCheck size={16} className="shrink-0 text-emerald-300" />
        </div>

        {loading ? (
          <div className="flex h-14 items-center justify-center text-neutral-500">
            <Loader2 size={16} className="animate-spin" />
          </div>
        ) : entries.length === 0 ? (
          <p className="rounded-lg border border-dashed border-white/10 px-3 py-3 text-center text-[10px] text-neutral-600">
            ยังไม่มีอีเมล Developer เพิ่มเติม
          </p>
        ) : entries.map(entry => (
          <div key={entry.email} className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-black/20 px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-[11px] font-bold text-neutral-300">{entry.email}</p>
              <p className="mt-0.5 text-[9px] text-neutral-600">
                {entry.addedAt ? `เพิ่มเมื่อ ${new Date(entry.addedAt).toLocaleDateString('th-TH')}` : 'Developer เพิ่มเติม'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRemove(entry.email)}
              disabled={Boolean(busyEmail)}
              aria-label={`ลบสิทธิ์ ${entry.email}`}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-red-400/20 bg-red-400/[0.06] text-red-300 transition hover:bg-red-400/10 disabled:opacity-40"
            >
              {busyEmail === entry.email ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
            </button>
          </div>
        ))}
      </div>

      {(message || error) && (
        <p role="status" className={`mt-3 rounded-lg border px-3 py-2 text-[10px] ${
          error
            ? 'border-red-400/20 bg-red-400/[0.06] text-red-200'
            : 'border-sky-400/20 bg-sky-400/[0.06] text-sky-200'
        }`}>
          {error ?? message}
        </p>
      )}
    </div>
  );
}
