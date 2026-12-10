import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CalendarOff,
  CheckCircle2,
  ExternalLink,
  MessageSquare,
  Send,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { Invoice, Schedule, Student } from '../shared/types.ts';
import {
  addDaysToDateStr,
  formatIndonesianFullDate,
  formatRupiah,
  getWibNow,
} from '../shared/types.ts';

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function ModalShell({ open, onClose, title, subtitle, children }: ModalShellProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 truncate">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 -my-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. WA Message Preview & Send Modal
// ---------------------------------------------------------------------------
interface WaPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  recipientName: string;
  phone: string;
  initialMessage: string;
  hasFonnteToken: boolean;
  onSend: (message: string) => Promise<void>;
}

export function WaPreviewModal({
  open,
  onClose,
  title,
  recipientName,
  phone,
  initialMessage,
  hasFonnteToken,
  onSend,
}: WaPreviewModalProps) {
  const [message, setMessage] = useState(initialMessage);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) setMessage(initialMessage);
  }, [open, initialMessage]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    setSending(true);
    try {
      await onSend(message.trim());
      onClose();
    } finally {
      setSending(false);
    }
  };

  const waMeUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={title}
      subtitle={`${recipientName} · ${phone}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!hasFonnteToken && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Token Fonnte belum diisi di menu <strong>Pengaturan</strong>. Anda tetap bisa mengedit pesan lalu membuka WhatsApp manual, atau isi token agar terkirim otomatis via Fonnte.
            </span>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Isi Pesan WhatsApp (bisa diubah sebelum dikirim)
          </label>
          <textarea
            rows={6}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:outline-none transition-colors"
            placeholder="Tulis pesan pengingat..."
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="submit"
            disabled={sending || !message.trim() || !hasFonnteToken}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span>{sending ? 'Mengirim...' : 'Kirim via Fonnte'}</span>
          </button>
          <a
            href={waMeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Buka wa.me</span>
          </a>
        </div>
      </form>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// 2. Absent Modal (Pilih Pengganti vs Libur Tanpa Pengganti)
// ---------------------------------------------------------------------------
interface AbsentModalProps {
  open: boolean;
  onClose: () => void;
  schedule: Schedule | null;
  onChooseReplacement: (scheduleId: number, date: string, time: string) => Promise<void>;
  onChooseHoliday: (scheduleId: number) => Promise<void>;
}

export function AbsentModal({
  open,
  onClose,
  schedule,
  onChooseReplacement,
  onChooseHoliday,
}: AbsentModalProps) {
  const { dateStr: todayWib } = getWibNow();
  const [date, setDate] = useState(addDaysToDateStr(todayWib, 1));
  const [time, setTime] = useState('16:00');
  const [loading, setLoading] = useState<'replace' | 'holiday' | null>(null);

  useEffect(() => {
    if (open && schedule) {
      setDate(addDaysToDateStr(schedule.scheduled_date || todayWib, 1));
      setTime(schedule.scheduled_time || '16:00');
    }
  }, [open, schedule, todayWib]);

  if (!schedule) return null;

  const handleReplacement = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading('replace');
    try {
      await onChooseReplacement(schedule.id, date, time);
      onClose();
    } finally {
      setLoading(null);
    }
  };

  const handleHoliday = async () => {
    setLoading('holiday');
    try {
      await onChooseHoliday(schedule.id);
      onClose();
    } finally {
      setLoading(null);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Murid Tidak Hadir"
      subtitle={`${schedule.student_name ?? 'Murid'} · ${formatIndonesianFullDate(schedule.scheduled_date)} (${schedule.scheduled_time})`}
    >
      <div className="space-y-5">
        <form
          onSubmit={handleReplacement}
          className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/50"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <CalendarClock className="w-4 h-4 text-emerald-600" />
            <span>Pilih Hari & Jam Pengganti</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Tanggal Pengganti</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Jam Pengganti</label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading !== null}
            className="w-full min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {loading === 'replace' ? 'Menyimpan...' : 'Simpan Jadwal Pengganti'}
          </button>
        </form>

        <div className="border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={loading !== null}
            onClick={handleHoliday}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            <CalendarOff className="w-4 h-4 text-slate-500" />
            <span>
              {loading === 'holiday' ? 'Menandai...' : 'Tandai Libur Tanpa Pengganti'}
            </span>
          </button>
          <p className="text-xs text-slate-500 text-center mt-2">
            Libur tanpa pengganti tidak menambah hitungan siklus pertemuan.
          </p>
        </div>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// 3. Reschedule Modal (Pindah Jadwal Sebelum Hari H)
// ---------------------------------------------------------------------------
interface RescheduleModalProps {
  open: boolean;
  onClose: () => void;
  schedule: Schedule | null;
  onConfirm: (scheduleId: number, date: string, time: string) => Promise<void>;
}

export function RescheduleModal({ open, onClose, schedule, onConfirm }: RescheduleModalProps) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && schedule) {
      setDate(schedule.scheduled_date);
      setTime(schedule.scheduled_time);
    }
  }, [open, schedule]);

  if (!schedule) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onConfirm(schedule.id, date, time);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Pindah Jadwal Les"
      subtitle={`${schedule.student_name ?? 'Murid'} · Asal: ${formatIndonesianFullDate(schedule.original_date)} (${schedule.original_time})`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tanggal Baru</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Jam Baru</label>
            <input
              type="time"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none tabular-nums"
            />
          </div>
        </div>
        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {saving ? 'Menyimpan...' : 'Simpan Jadwal Baru'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// 4. Cycle Completed Modal (Sudah Dibayar vs Belum Dibayar)
// ---------------------------------------------------------------------------
interface CycleCompletedModalProps {
  open: boolean;
  onClose: () => void;
  student: Student | null;
  cycleLength: number;
  autoBillEnabled: boolean;
  onResolve: (studentId: number, paymentStatus: 'paid' | 'unpaid') => Promise<void>;
}

export function CycleCompletedModal({
  open,
  onClose,
  student,
  cycleLength,
  autoBillEnabled,
  onResolve,
}: CycleCompletedModalProps) {
  const [submitting, setSubmitting] = useState<'paid' | 'unpaid' | null>(null);

  if (!student) return null;

  const handleChoice = async (choice: 'paid' | 'unpaid') => {
    setSubmitting(choice);
    try {
      await onResolve(student.id, choice);
      onClose();
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Siklus Pertemuan Selesai"
      subtitle={`${student.name} · Siklus ke-${student.current_cycle_number}`}
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-1">
          <div className="text-sm font-semibold text-emerald-900">
            {student.cycle_count}/{cycleLength} Pertemuan Tercapai
          </div>
          <p className="text-xs text-emerald-800">
            Tarif siklus: <span className="font-mono font-semibold tabular-nums">{formatRupiah(student.rate_per_cycle)}</span>. Hitungan pertemuan akan di-reset ke 0 untuk memulai siklus ke-{student.current_cycle_number + 1}.
          </p>
        </div>

        <p className="text-sm text-slate-600">
          Apakah pembayaran untuk siklus ke-{student.current_cycle_number} ini sudah diterima?
        </p>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => handleChoice('paid')}
            className="w-full min-h-[48px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{submitting === 'paid' ? 'Memproses...' : 'Sudah Dibayar (Tandai Lunas)'}</span>
          </button>

          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => handleChoice('unpaid')}
            className="w-full min-h-[48px] rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-sm font-semibold hover:bg-amber-100 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            <Wallet className="w-4 h-4 text-amber-700" />
            <span>
              {submitting === 'unpaid'
                ? 'Memproses...'
                : 'Belum Dibayar (Catat Nunggak)'}
            </span>
          </button>

          {autoBillEnabled && (
            <p className="text-xs text-slate-500 text-center flex items-center justify-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
              <span>Memilih Belum Dibayar akan otomatis mengirim pesan tagihan WA.</span>
            </p>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// 5. Installment Modal (Cicilan + Riwayat + Hapus Cicilan)
// ---------------------------------------------------------------------------
interface InstallmentModalProps {
  open: boolean;
  onClose: () => void;
  invoice: Invoice | null;
  onAddInstallment: (invoiceId: number, amount: number, note: string) => Promise<void>;
  onDeleteInstallment: (installmentId: number) => Promise<void>;
}

export function InstallmentModal({
  open,
  onClose,
  invoice,
  onAddInstallment,
  onDeleteInstallment,
}: InstallmentModalProps) {
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (open && invoice) {
      setAmountInput('');
      setNote('');
      setConfirmDeleteId(null);
    }
  }, [open, invoice?.id]);

  if (!invoice) return null;

  const remaining = Math.max(0, invoice.amount - invoice.paid_amount);

  const setQuickPercentage = (pct: number) => {
    const val = pct === 1 ? remaining : Math.round((remaining * pct) / 1000) * 1000 || Math.round(remaining * pct);
    setAmountInput(String(Math.min(remaining, Math.max(1, val))));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.round(Number(amountInput));
    if (!Number.isFinite(num) || num <= 0) return;
    setSaving(true);
    try {
      await onAddInstallment(invoice.id, num, note.trim());
      setAmountInput('');
      setNote('');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    setDeleting(true);
    try {
      await onDeleteInstallment(id);
      setConfirmDeleteId(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Cicilan Tagihan"
      subtitle={`${invoice.student_name ?? 'Murid'} · Siklus ke-${invoice.cycle_number}`}
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
          <div>
            <div className="text-[11px] text-slate-500">Total Tarif</div>
            <div className="text-xs sm:text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {formatRupiah(invoice.amount)}
            </div>
          </div>
          <div className="border-x border-slate-200">
            <div className="text-[11px] text-slate-500">Sudah Dibayar</div>
            <div className="text-xs sm:text-sm font-semibold text-emerald-700 font-mono tabular-nums mt-0.5">
              {formatRupiah(invoice.paid_amount)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Sisa Tagihan</div>
            <div className="text-xs sm:text-sm font-semibold text-rose-600 font-mono tabular-nums mt-0.5">
              {formatRupiah(remaining)}
            </div>
          </div>
        </div>

        {remaining > 0 && (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700">Nominal Pembayaran (Rp)</label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQuickPercentage(0.25)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    25%
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickPercentage(0.5)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickPercentage(1)}
                    className="px-2.5 py-1 rounded-lg border border-teal-200 bg-teal-50 text-xs font-medium text-teal-800 hover:bg-teal-100"
                  >
                    Lunasi Sisa
                  </button>
                </div>
              </div>
              <input
                type="number"
                min={1}
                max={remaining}
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder={`Maksimal ${formatRupiah(remaining)}`}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catatan (opsional)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Mis. Transfer BCA / Tunai"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={saving || !amountInput}
              className="w-full min-h-[44px] rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Menyimpan...' : 'Catat Pembayaran Cicilan'}
            </button>
          </form>
        )}

        <div className="border-t border-slate-100 pt-4">
          <h4 className="text-xs font-semibold text-slate-700 mb-2.5">
            Riwayat Cicilan ({invoice.installments?.length ?? 0})
          </h4>
          {!invoice.installments || invoice.installments.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">Belum ada riwayat pembayaran cicilan.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {invoice.installments.map((inst) => (
                <div key={inst.id} className="px-3.5 py-2.5 bg-white">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                        {formatRupiah(inst.amount)}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {inst.paid_at.slice(0, 10)} · {inst.note || 'Pembayaran'}
                      </div>
                    </div>
                    {confirmDeleteId === inst.id ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => handleDelete(inst.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 disabled:opacity-50"
                        >
                          {deleting ? '...' : 'Hapus'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(inst.id)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        title="Hapus cicilan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// 6. Generic Confirm Modal
// ---------------------------------------------------------------------------
interface ConfirmModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  variant?: 'danger' | 'primary';
  onConfirm: () => Promise<void>;
}

export function ConfirmModal({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  variant = 'danger',
  onConfirm,
}: ConfirmModalProps) {
  const [loading, setLoading] = useState(false);

  const handleConfirm = async () => {
    setLoading(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} title={title}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleConfirm}
            className={`flex-1 min-h-[44px] rounded-xl text-white text-sm font-semibold disabled:opacity-50 transition-colors ${
              variant === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-teal-600 hover:bg-teal-700'
            }`}
          >
            {loading ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
