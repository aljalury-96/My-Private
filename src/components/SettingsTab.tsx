import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { CollapsedSectionsState, PublicSettings, WaLog } from '../shared/types.ts';
import { TEMPLATE_PLACEHOLDERS, formatWhatsAppNumber } from '../shared/types.ts';
import { api } from '../lib/api.ts';
import { ConfirmModal } from './Modals.tsx';

interface SettingsTabProps {
  settings: PublicSettings | null;
  waLogs: WaLog[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface CollapsibleSectionProps {
  title: string;
  subtitle: string;
  collapsed: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

function CollapsibleSection({
  title,
  subtitle,
  collapsed,
  onToggle,
  children,
}: CollapsibleSectionProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
        aria-expanded={!collapsed}
      >
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>
        </div>
        <span className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500">
          {collapsed ? <ChevronDown className="w-5 h-5" /> : <ChevronUp className="w-5 h-5" />}
        </span>
      </button>
      {!collapsed && <div className="px-5 pb-5 pt-2 border-t border-slate-100">{children}</div>}
    </section>
  );
}

export function SettingsTab({ settings, waLogs, onRefresh, onNotify }: SettingsTabProps) {
  const [teacherName, setTeacherName] = useState('');
  const [fonnteTokenInput, setFonnteTokenInput] = useState('');
  const [testPhone, setTestPhone] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderTime, setReminderTime] = useState('07:00');
  const [reminderTemplate, setReminderTemplate] = useState('');
  const [cycleLength, setCycleLength] = useState(8);
  const [autoBillEnabled, setAutoBillEnabled] = useState(true);
  const [billTemplate, setBillTemplate] = useState('');

  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [sendingTest, setSendingTest] = useState(false);
  const [sendingNow, setSendingNow] = useState(false);
  const [confirmClearAllLogs, setConfirmClearAllLogs] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setTeacherName(settings.teacher_name);
    setReminderEnabled(settings.reminder_enabled);
    setReminderTime(settings.reminder_time);
    setReminderTemplate(settings.reminder_template);
    setCycleLength(settings.cycle_length);
    setAutoBillEnabled(settings.auto_bill_enabled);
    setBillTemplate(settings.bill_template);
  }, [settings]);

  if (!settings) {
    return <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />;
  }

  const collapsed = settings.ui_collapsed_sections;

  const toggleSection = async (key: keyof CollapsedSectionsState) => {
    try {
      await api.updateSettings({
        ui_collapsed_sections: {
          [key]: !collapsed[key],
        },
      });
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan tampilan seksi.', 'error');
    }
  };

  const handleSaveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSection('teacher');
    try {
      await api.updateSettings({ teacher_name: teacherName.trim() });
      await onRefresh();
      onNotify('Profil guru berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan profil guru.', 'error');
    } finally {
      setSavingSection(null);
    }
  };

  const handleSaveFonnte = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fonnteTokenInput.trim()) return;
    setSavingSection('fonnte');
    try {
      await api.updateSettings({ fonnte_token: fonnteTokenInput.trim() });
      setFonnteTokenInput('');
      await onRefresh();
      onNotify('Token Fonnte berhasil disimpan aman di server.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan token Fonnte.', 'error');
    } finally {
      setSavingSection(null);
    }
  };

  const handleClearFonnte = async () => {
    setSavingSection('fonnte_clear');
    try {
      await api.updateSettings({ fonnte_token: '', clear_fonnte_token: true });
      await onRefresh();
      onNotify('Token Fonnte telah dihapus dari server.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus token.', 'error');
    } finally {
      setSavingSection(null);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = formatWhatsAppNumber(testPhone);
    if (!normalized) return;
    setSendingTest(true);
    try {
      const res = await api.testFonnte(normalized);
      await onRefresh();
      onNotify(
        res.ok ? 'Pesan tes WhatsApp berhasil dikirim!' : `Tes gagal: ${res.detail}`,
        res.ok ? 'success' : 'error'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim pesan tes.', 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSection('reminder');
    try {
      await api.updateSettings({
        reminder_enabled: reminderEnabled,
        reminder_time: reminderTime,
        reminder_template: reminderTemplate,
      });
      await onRefresh();
      onNotify('Pengaturan pengingat harian disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengingat.', 'error');
    } finally {
      setSavingSection(null);
    }
  };

  const handleSendTodayNow = async () => {
    setSendingNow(true);
    try {
      const res = await api.sendTodayRemindersNow();
      await onRefresh();
      if (res.totalTargeted === 0) {
        onNotify(
          res.skippedAlreadySent > 0
            ? `Semua jadwal hari ini (${res.skippedAlreadySent}) sudah menerima pengingat.`
            : 'Tidak ada jadwal aktif hari ini yang perlu dikirim pengingat.'
        );
      } else {
        onNotify(
          `Pengingat diproses: ${res.sentCount} terkirim, ${res.failedCount} gagal.`,
          res.failedCount > 0 && res.sentCount === 0 ? 'error' : 'success'
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim pengingat hari ini.', 'error');
    } finally {
      setSendingNow(false);
    }
  };

  const handleSaveCycleBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSection('cycle');
    try {
      await api.updateSettings({
        cycle_length: Math.max(1, Math.min(100, Number(cycleLength) || 8)),
        auto_bill_enabled: autoBillEnabled,
        bill_template: billTemplate,
      });
      await onRefresh();
      onNotify('Pengaturan siklus dan tagihan disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan siklus.', 'error');
    } finally {
      setSavingSection(null);
    }
  };

  const messageTypeLabel: Record<WaLog['message_type'], string> = {
    reminder_auto: 'Pengingat Otomatis',
    reminder_manual: 'Pengingat Manual',
    billing_auto: 'Tagihan Otomatis',
    billing_manual: 'Tagihan Manual',
    test: 'Pesan Tes',
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Pengaturan</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Konfigurasi profil guru, token Fonnte di server, jadwal pengingat WIB, dan siklus tagihan.
        </p>
      </div>

      {/* 1. Profil Guru */}
      <CollapsibleSection
        title="Profil Guru"
        subtitle={`Nama pada variabel {guru}: ${settings.teacher_name || 'Belum diisi'}`}
        collapsed={collapsed.teacher}
        onToggle={() => toggleSection('teacher')}
      >
        <form onSubmit={handleSaveTeacher} className="space-y-3 pt-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Guru (menggantikan variabel {'{guru}'})
            </label>
            <input
              type="text"
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              placeholder="Mis. Kak Budi"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={savingSection === 'teacher'}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {savingSection === 'teacher' ? 'Menyimpan...' : 'Simpan Profil'}
          </button>
        </form>
      </CollapsibleSection>

      {/* 2. WhatsApp (Fonnte) */}
      <CollapsibleSection
        title="WhatsApp (Fonnte)"
        subtitle={
          settings.has_fonnte_token
            ? `Token tersimpan di server (${settings.fonnte_token_masked})`
            : 'Token belum diatur di server'
        }
        collapsed={collapsed.fonnte}
        onToggle={() => toggleSection('fonnte')}
      >
        <div className="space-y-5 pt-2">
          <form onSubmit={handleSaveFonnte} className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">
                  API Token Fonnte (disimpan di server)
                </label>
                {settings.has_fonnte_token && (
                  <span className="text-xs font-mono text-emerald-700">
                    Aktif ({settings.fonnte_token_masked})
                  </span>
                )}
              </div>
              <input
                type="password"
                value={fonnteTokenInput}
                onChange={(e) => setFonnteTokenInput(e.target.value)}
                placeholder={
                  settings.has_fonnte_token
                    ? 'Masukkan token baru untuk mengganti...'
                    : 'Tempel API Token dari dashboard Fonnte...'
                }
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-mono text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Token disimpan secara aman di database server, bukan di localStorage HP/browser.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={!fonnteTokenInput.trim() || savingSection === 'fonnte'}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
              >
                {savingSection === 'fonnte'
                  ? 'Menyimpan...'
                  : settings.has_fonnte_token
                  ? 'Ganti Token Server'
                  : 'Simpan Token Server'}
              </button>
              {settings.has_fonnte_token && (
                <button
                  type="button"
                  disabled={savingSection === 'fonnte_clear'}
                  onClick={handleClearFonnte}
                  className="min-h-[44px] px-4 rounded-xl border border-rose-200 text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  Hapus Token
                </button>
              )}
            </div>
          </form>

          <form onSubmit={handleSendTest} className="border-t border-slate-100 pt-4 space-y-3">
            <label className="block text-xs font-medium text-slate-700">
              Kirim Pesan Tes ke Nomor Tujuan
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="tel"
                required
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="081234567890"
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-mono tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingTest || !testPhone.trim() || !settings.has_fonnte_token}
                className="min-h-[44px] px-5 rounded-xl border border-slate-200 bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>{sendingTest ? 'Mengirim...' : 'Kirim Pesan Tes'}</span>
              </button>
            </div>
          </form>
        </div>
      </CollapsibleSection>

      {/* 3. Pengingat Harian */}
      <CollapsibleSection
        title="Pengingat Harian"
        subtitle={`${settings.reminder_enabled ? 'Aktif' : 'Nonaktif'} · Jam ${settings.reminder_time} WIB`}
        collapsed={collapsed.reminder}
        onToggle={() => toggleSection('reminder')}
      >
        <form onSubmit={handleSaveReminder} className="space-y-4 pt-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900">Pengingat Otomatis Harian</div>
              <div className="text-xs text-slate-500">
                Scheduler berjalan setiap menit dan mengirim maks. 1 kali per jadwal.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={reminderEnabled}
              onClick={() => setReminderEnabled((v) => !v)}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                reminderEnabled ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                  reminderEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="max-w-[200px]">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Jam Kirim (WIB)
            </label>
            <input
              type="time"
              required
              value={reminderTime}
              onChange={(e) => setReminderTime(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Template Pesan Pengingat Bawaan
            </label>
            <textarea
              rows={4}
              value={reminderTemplate}
              onChange={(e) => setReminderTemplate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {TEMPLATE_PLACEHOLDERS.map((ph) => (
                <button
                  key={ph.key}
                  type="button"
                  onClick={() =>
                    setReminderTemplate((prev) => (prev ? `${prev} ${ph.key}` : ph.key))
                  }
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-700 hover:bg-slate-100"
                  title={ph.label}
                >
                  {ph.key}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="submit"
              disabled={savingSection === 'reminder'}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
            >
              {savingSection === 'reminder' ? 'Menyimpan...' : 'Simpan Pengingat'}
            </button>

            <button
              type="button"
              disabled={sendingNow || !settings.has_fonnte_token}
              onClick={handleSendTodayNow}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4 text-emerald-600" />
              <span>
                {sendingNow ? 'Mengirim...' : 'Kirim pengingat hari ini sekarang'}
              </span>
            </button>
          </div>
        </form>
      </CollapsibleSection>

      {/* 4. Siklus dan Tagihan */}
      <CollapsibleSection
        title="Siklus dan Tagihan"
        subtitle={`${settings.cycle_length} pertemuan per siklus · Kirim tagihan otomatis ${
          settings.auto_bill_enabled ? 'Aktif' : 'Nonaktif'
        }`}
        collapsed={collapsed.cycle_billing}
        onToggle={() => toggleSection('cycle_billing')}
      >
        <form onSubmit={handleSaveCycleBilling} className="space-y-4 pt-2">
          <div className="max-w-[220px]">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Jumlah Pertemuan per Siklus
            </label>
            <input
              type="number"
              min={1}
              max={100}
              required
              value={cycleLength}
              onChange={(e) => setCycleLength(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-mono tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900">Kirim Tagihan Otomatis</div>
              <div className="text-xs text-slate-500">
                Otomatis kirim pesan tagihan WA saat siklus selesai & dipilih Belum Dibayar.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoBillEnabled}
              onClick={() => setAutoBillEnabled((v) => !v)}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                autoBillEnabled ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                  autoBillEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Template Pesan Tagihan
            </label>
            <textarea
              rows={4}
              value={billTemplate}
              onChange={(e) => setBillTemplate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {TEMPLATE_PLACEHOLDERS.map((ph) => (
                <button
                  key={ph.key}
                  type="button"
                  onClick={() => setBillTemplate((prev) => (prev ? `${prev} ${ph.key}` : ph.key))}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-700 hover:bg-slate-100"
                  title={ph.label}
                >
                  {ph.key}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSection === 'cycle'}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {savingSection === 'cycle' ? 'Menyimpan...' : 'Simpan Siklus & Tagihan'}
          </button>
        </form>
      </CollapsibleSection>

      {/* 5. Riwayat Pesan WA */}
      <CollapsibleSection
        title="Riwayat Pesan WA"
        subtitle={`${waLogs.length} catatan pengiriman pesan`}
        collapsed={collapsed.wa_history}
        onToggle={() => toggleSection('wa_history')}
      >
        <div className="space-y-3 pt-2">
          {waLogs.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setConfirmClearAllLogs(true)}
                className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Semua Riwayat</span>
              </button>
            </div>
          )}

          {waLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              Belum ada riwayat pengiriman pesan WhatsApp.
            </p>
          ) : (
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
              {waLogs.map((log) => (
                <div key={log.id} className="p-3.5 bg-white space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {log.student_name}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          {log.phone}
                        </span>
                        {log.status === 'sent' ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" />
                            Terkirim
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                            <XCircle className="w-3 h-3" />
                            Gagal
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {messageTypeLabel[log.message_type]} ·{' '}
                        <span className="font-mono tabular-nums">
                          {log.created_at.replace('T', ' ').slice(0, 16)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteWaLog(log.id);
                        await onRefresh();
                        onNotify('Riwayat pesan dihapus.');
                      }}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                      title="Hapus log"
                      aria-label="Hapus log"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs text-slate-700 whitespace-pre-wrap bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                    {log.message}
                  </p>
                  {log.provider_response && (
                    <p className="text-[11px] text-slate-500">
                      Respon Fonnte: {log.provider_response}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </CollapsibleSection>

      <ConfirmModal
        open={confirmClearAllLogs}
        onClose={() => setConfirmClearAllLogs(false)}
        title="Hapus Semua Riwayat Pesan WA?"
        description="Seluruh catatan pengiriman pesan WhatsApp akan dihapus permanen."
        confirmLabel="Ya, Hapus Semua"
        variant="danger"
        onConfirm={async () => {
          await api.clearWaLogs();
          await onRefresh();
          onNotify('Semua riwayat pesan WA telah dihapus.');
        }}
      />
    </div>
  );
}
