import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronRight,
  Edit3,
  ExternalLink,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  UserX,
  Wallet,
} from 'lucide-react';
import type { Invoice, Schedule, Student } from '../shared/types.ts';
import {
  DAY_SHORT_NAMES_ID,
  TEMPLATE_PLACEHOLDERS,
  formatIndonesianFullDate,
  formatRupiah,
  formatWhatsAppNumber,
  getWibNow,
} from '../shared/types.ts';
import { api, type StudentDetailResponse } from '../lib/api.ts';
import {
  ConfirmModal,
  InstallmentModal,
  ModalShell,
  RescheduleModal,
  WaPreviewModal,
} from './Modals.tsx';

interface StudentsTabProps {
  students: Student[];
  cycleLength: number;
  hasFonnteToken: boolean;
  selectedStudentId: number | null;
  openAddModalSignal: number;
  onSelectStudent: (id: number | null) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const ORDERED_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0]; // Sen..Min

function StatusBadge({ status }: { status: Student['computed_status'] }) {
  if (status === 'inactive') {
    return (
      <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
        Nonaktif
      </span>
    );
  }
  if (status === 'overdue') {
    return (
      <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
        Nunggak
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
      Aktif
    </span>
  );
}

// ---------------------------------------------------------------------------
// Add / Edit Student Modal
// ---------------------------------------------------------------------------
interface StudentFormModalProps {
  open: boolean;
  onClose: () => void;
  editing: Student | null;
  onSaved: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

function StudentFormModal({
  open,
  onClose,
  editing,
  onSaved,
  onNotify,
}: StudentFormModalProps) {
  const [name, setName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [days, setDays] = useState<number[]>([1, 4]);
  const [lessonTime, setLessonTime] = useState('16:00');
  const [rate, setRate] = useState('400000');
  const [customTemplate, setCustomTemplate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setWhatsapp(editing.whatsapp);
      setDays(editing.days_of_week);
      setLessonTime(editing.lesson_time);
      setRate(String(editing.rate_per_cycle));
      setCustomTemplate(editing.custom_reminder_template);
      setNotes(editing.notes);
    } else {
      setName('');
      setWhatsapp('');
      setDays([1, 4]);
      setLessonTime('16:00');
      setRate('400000');
      setCustomTemplate('');
      setNotes('');
    }
  }, [open, editing]);

  const formattedWaPreview = formatWhatsAppNumber(whatsapp);

  const toggleDay = (d: number) => {
    setDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)
    );
  };

  const insertPlaceholder = (key: string) => {
    setCustomTemplate((prev) => (prev ? `${prev} ${key}` : key));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        whatsapp: formattedWaPreview,
        days_of_week: days,
        lesson_time: lessonTime,
        rate_per_cycle: Math.max(0, Math.round(Number(rate) || 0)),
        custom_reminder_template: customTemplate.trim(),
        notes: notes.trim(),
      };
      if (editing) {
        await api.updateStudent(editing.id, payload);
        onNotify(`Data ${payload.name} berhasil diperbarui.`);
      } else {
        await api.createStudent(payload);
        onNotify(`Murid ${payload.name} berhasil ditambahkan.`);
      }
      await onSaved();
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data murid.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={editing ? 'Ubah Data Murid' : 'Tambah Murid Baru'}
      subtitle={editing ? editing.name : 'Jadwal harian akan terbentuk otomatis sesuai hari belajar'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Nama Murid</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Mis. Rafi Pratama"
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-medium text-slate-700">Nomor WhatsApp</label>
            {formattedWaPreview && (
              <span className="text-[11px] font-mono tabular-nums text-emerald-700">
                Format: {formattedWaPreview}
              </span>
            )}
          </div>
          <input
            type="tel"
            required
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            onBlur={() => {
              if (whatsapp.trim()) setWhatsapp(formatWhatsAppNumber(whatsapp));
            }}
            placeholder="081234567890"
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-mono tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Nomor berawalan 08 otomatis diformat menjadi 628.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-slate-700">Hari Belajar</label>
            <span className="text-xs font-semibold text-emerald-700 font-mono tabular-nums">
              {days.length}x / pekan
            </span>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {ORDERED_WEEKDAYS.map((wd) => {
              const active = days.includes(wd);
              return (
                <button
                  key={wd}
                  type="button"
                  onClick={() => toggleDay(wd)}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {DAY_SHORT_NAMES_ID[wd]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Jam Les (WIB)</label>
            <input
              type="time"
              required
              value={lessonTime}
              onChange={(e) => setLessonTime(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tarif per Siklus (Rp)
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              required
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Pesan Pengingat Khusus (opsional)
          </label>
          <textarea
            rows={3}
            value={customTemplate}
            onChange={(e) => setCustomTemplate(e.target.value)}
            placeholder="Kosongkan untuk memakai template bawaan dari menu Pengaturan"
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {TEMPLATE_PLACEHOLDERS.map((ph) => (
              <button
                key={ph.key}
                type="button"
                onClick={() => insertPlaceholder(ph.key)}
                className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-700 hover:bg-slate-100"
                title={ph.label}
              >
                {ph.key}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Catatan (opsional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Mis. Kelas 8 SMP · Fokus Matematika"
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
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
            disabled={saving || days.length === 0}
            className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Tambah Murid'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

// ---------------------------------------------------------------------------
// Main StudentsTab Component
// ---------------------------------------------------------------------------
export function StudentsTab({
  students,
  cycleLength,
  hasFonnteToken,
  selectedStudentId,
  openAddModalSignal,
  onSelectStudent,
  onRefresh,
  onNotify,
}: StudentsTabProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'overdue' | 'inactive'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);

  const [detail, setDetail] = useState<StudentDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] = useState<Schedule | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [waInvoice, setWaInvoice] = useState<Invoice | null>(null);
  const [cicilInvoice, setCicilInvoice] = useState<Invoice | null>(null);

  useEffect(() => {
    if (openAddModalSignal > 0) {
      setEditingStudent(null);
      setFormOpen(true);
    }
  }, [openAddModalSignal]);

  const loadDetail = async (id: number) => {
    setDetailLoading(true);
    try {
      const res = await api.getStudentDetail(id);
      setDetail(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat detail murid.', 'error');
      onSelectStudent(null);
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (selectedStudentId !== null) {
      void loadDetail(selectedStudentId);
    } else {
      setDetail(null);
    }
  }, [selectedStudentId]);

  const refreshAll = async () => {
    await onRefresh();
    if (selectedStudentId !== null) {
      await loadDetail(selectedStudentId);
    }
  };

  const filteredStudents = students.filter((st) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q || st.name.toLowerCase().includes(q) || st.whatsapp.includes(q) || st.notes.toLowerCase().includes(q);
    const matchesFilter =
      filter === 'all' ||
      (filter === 'active' && st.status === 'active') ||
      (filter === 'inactive' && st.status === 'inactive') ||
      (filter === 'overdue' && st.computed_status === 'overdue');
    return matchesSearch && matchesFilter;
  });

  // -------------------------------------------------------------------------
  // Detail View
  // -------------------------------------------------------------------------
  if (selectedStudentId !== null) {
    const { dateStr: todayWib } = getWibNow();
    const st = detail?.student;

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectStudent(null)}
            className="min-h-[44px] px-3 -ml-3 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Daftar Murid</span>
          </button>

          {st && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingStudent(st);
                  setFormOpen(true);
                }}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Ubah</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const next = st.status === 'active' ? 'inactive' : 'active';
                  await api.toggleStudentStatus(st.id, next);
                  await refreshAll();
                  onNotify(
                    next === 'inactive'
                      ? `${st.name} dinonaktifkan (data historis tetap tersimpan).`
                      : `${st.name} diaktifkan kembali.`
                  );
                }}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5"
              >
                {st.status === 'active' ? (
                  <>
                    <UserX className="w-3.5 h-3.5 text-amber-600" />
                    <span>Nonaktifkan</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Aktifkan</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="min-h-[44px] min-w-[44px] rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 transition-colors flex items-center justify-center"
                title="Hapus murid"
                aria-label="Hapus murid"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {detailLoading && !detail ? (
          <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        ) : st ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left column: Profile, WA shortcut, Cycle progress, Sample reminder */}
            <div className="lg:col-span-5 space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-xl font-bold text-slate-900 truncate">{st.name}</h2>
                    <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      {st.whatsapp} · {st.days_of_week.map((d) => DAY_SHORT_NAMES_ID[d]).join(', ')} ({st.days_of_week.length}x/pekan) · {st.lesson_time} WIB
                    </div>
                  </div>
                  <StatusBadge status={st.computed_status} />
                </div>

                {st.notes && (
                  <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2 border border-slate-100">
                    {st.notes}
                  </p>
                )}

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 font-medium">
                      Progres Siklus ke-{st.current_cycle_number}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {st.cycle_count}/{cycleLength} pertemuan
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((st.cycle_count / Math.max(1, cycleLength)) * 100))}%`,
                      }}
                    />
                  </div>
                  <div className="text-xs text-slate-500 flex justify-between pt-0.5">
                    <span>Tarif per siklus</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatRupiah(st.rate_per_cycle)}
                    </span>
                  </div>
                </div>

                <a
                  href={`https://wa.me/${st.whatsapp}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors flex items-center justify-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Chat WhatsApp Langsung</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                </a>
              </div>

              {/* Sample Reminder Preview */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Pratinjau Pesan Pengingat
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    {st.custom_reminder_template ? 'Template khusus' : 'Template bawaan'}
                  </span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-xl p-3.5 leading-relaxed">
                  {detail.sample_reminder}
                </pre>
              </div>
            </div>

            {/* Right column: Student Invoices + Meeting History */}
            <div className="lg:col-span-7 space-y-6">
              {/* Tagihan Khusus Murid */}
              <section className="space-y-3">
                <h3 className="text-base font-semibold text-slate-900">
                  Tagihan Murid ({detail.invoices.length})
                </h3>
                {detail.invoices.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-500">
                    Belum ada tagihan siklus untuk murid ini.
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                    {detail.invoices.map((inv) => {
                      const rem = Math.max(0, inv.amount - inv.paid_amount);
                      return (
                        <div key={inv.id} className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-semibold text-slate-900">
                                Siklus ke-{inv.cycle_number} ({inv.sessions_completed} pertemuan)
                              </div>
                              <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                                Tarif {formatRupiah(inv.amount)} · Dibayar {formatRupiah(inv.paid_amount)}
                                {rem > 0 && ` · Sisa ${formatRupiah(rem)}`}
                              </div>
                            </div>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                                inv.status === 'paid'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : inv.status === 'partial'
                                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                                  : 'bg-rose-50 border-rose-200 text-rose-700'
                              }`}
                            >
                              {inv.status === 'paid'
                                ? 'Lunas'
                                : inv.status === 'partial'
                                ? 'Dicicil'
                                : 'Nunggak'}
                            </span>
                          </div>

                          {inv.status !== 'paid' && (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setCicilInvoice(inv)}
                                className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                              >
                                <Wallet className="w-3.5 h-3.5 text-slate-500" />
                                <span>Cicil</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setWaInvoice(inv)}
                                className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-emerald-700 hover:bg-emerald-50 flex items-center gap-1.5"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Tagih Sisa via WA</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Riwayat Pertemuan */}
              <section className="space-y-3">
                <h3 className="text-base font-semibold text-slate-900">
                  Jadwal & Riwayat Pertemuan ({detail.schedules.length})
                </h3>
                {detail.schedules.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-500">
                    Belum ada catatan pertemuan.
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                    {detail.schedules.map((sc) => {
                      const canMove = sc.status === 'scheduled' && sc.scheduled_date >= todayWib;
                      const canRestore = sc.is_rescheduled || sc.status === 'holiday';

                      return (
                        <div
                          key={sc.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900">
                                {formatIndonesianFullDate(sc.scheduled_date)}
                              </span>
                              <span className="text-xs font-mono tabular-nums text-slate-600">
                                {sc.scheduled_time} WIB
                              </span>
                              {sc.status === 'present' && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                  <Check className="w-3 h-3" />
                                  Hadir ({sc.meeting_number}/{cycleLength})
                                </span>
                              )}
                              {sc.status === 'holiday' && (
                                <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                  Libur
                                </span>
                              )}
                              {sc.status === 'scheduled' && sc.is_rescheduled && (
                                <span className="rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700">
                                  Dipindah
                                </span>
                              )}
                            </div>

                            {sc.is_rescheduled && (
                              <div className="text-xs text-slate-500 mt-0.5">
                                Jadwal asal: {formatIndonesianFullDate(sc.original_date)} ({sc.original_time})
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {canMove && (
                              <button
                                type="button"
                                onClick={() => setRescheduleTarget(sc)}
                                className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                              >
                                <CalendarClock className="w-3.5 h-3.5 text-slate-500" />
                                <span>Pindah</span>
                              </button>
                            )}
                            {canRestore && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await api.undoSchedule(sc.id);
                                    await refreshAll();
                                    onNotify('Jadwal dikembalikan ke jadwal semula.');
                                  } catch (err) {
                                    onNotify(
                                      err instanceof Error
                                        ? err.message
                                        : 'Gagal mengembalikan jadwal.',
                                      'error'
                                    );
                                  }
                                }}
                                className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Kembalikan Semula</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        ) : null}

        <StudentFormModal
          open={formOpen}
          onClose={() => setFormOpen(false)}
          editing={editingStudent}
          onSaved={refreshAll}
          onNotify={onNotify}
        />

        <RescheduleModal
          open={rescheduleTarget !== null}
          onClose={() => setRescheduleTarget(null)}
          schedule={rescheduleTarget}
          onConfirm={async (scheduleId, date, time) => {
            await api.rescheduleSchedule(scheduleId, {
              date,
              time,
              reason: 'manual_reschedule',
            });
            await refreshAll();
            onNotify('Jadwal berhasil dipindahkan.');
          }}
        />

        <ConfirmModal
          open={confirmDeleteOpen}
          onClose={() => setConfirmDeleteOpen(false)}
          title="Hapus Data Murid?"
          description={`Seluruh data jadwal dan tagihan milik ${st?.name ?? 'murid ini'} akan dihapus permanen. Jika hanya ingin menghentikan les sementara, gunakan tombol Nonaktifkan.`}
          confirmLabel="Ya, Hapus Murid"
          variant="danger"
          onConfirm={async () => {
            if (!st) return;
            await api.deleteStudent(st.id);
            onSelectStudent(null);
            await onRefresh();
            onNotify(`Murid ${st.name} telah dihapus.`);
          }}
        />

        <InstallmentModal
          open={cicilInvoice !== null}
          onClose={() => setCicilInvoice(null)}
          invoice={cicilInvoice}
          onAddInstallment={async (invoiceId, amount, note) => {
            const res = await api.addInstallment(invoiceId, amount, note);
            setCicilInvoice(res.invoice);
            await refreshAll();
            onNotify('Pembayaran cicilan dicatat.');
          }}
          onDeleteInstallment={async (installmentId) => {
            const res = await api.deleteInstallment(installmentId);
            setCicilInvoice(res.invoice);
            await refreshAll();
            onNotify('Cicilan berhasil dihapus.');
          }}
        />

        <WaPreviewModal
          open={waInvoice !== null}
          onClose={() => setWaInvoice(null)}
          title="Tagih Sisa via WhatsApp"
          recipientName={waInvoice?.student_name ?? ''}
          phone={waInvoice?.student_whatsapp ?? ''}
          initialMessage={waInvoice?.rendered_billing_preview ?? ''}
          hasFonnteToken={hasFonnteToken}
          onSend={async (msg) => {
            if (!waInvoice) return;
            const res = await api.sendInvoiceWa(waInvoice.id, msg);
            onNotify(
              res.ok ? 'Pesan tagihan WA terkirim.' : `Gagal: ${res.detail}`,
              res.ok ? 'success' : 'error'
            );
          }}
        />
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // List View
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Murid</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Kelola jadwal rutin, progres siklus, dan data murid.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingStudent(null);
            setFormOpen(true);
          }}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 transition-colors flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Murid</span>
        </button>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, nomor WA, atau catatan..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'active', label: 'Aktif' },
              { id: 'overdue', label: 'Nunggak' },
              { id: 'inactive', label: 'Nonaktif' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Student List */}
      {filteredStudents.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800">
            {students.length === 0 ? 'Belum ada murid terdaftar' : 'Tidak ada murid yang cocok'}
          </p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {students.length === 0
              ? 'Tambahkan murid pertama Anda untuk mulai membentuk jadwal les dan pelacakan siklus otomatis.'
              : 'Coba ubah kata kunci pencarian atau filter status.'}
          </p>
          {students.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setEditingStudent(null);
                setFormOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Murid Pertama</span>
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {filteredStudents.map((st) => {
            const pct = Math.min(100, Math.round((st.cycle_count / Math.max(1, cycleLength)) * 100));
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onSelectStudent(st.id)}
                className="w-full text-left p-4 hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-4 min-h-[72px]"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-slate-900 truncate">
                      {st.name}
                    </span>
                    <StatusBadge status={st.computed_status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-mono tabular-nums">
                      {st.days_of_week.map((d) => DAY_SHORT_NAMES_ID[d]).join(', ')} ({st.days_of_week.length}x/pekan)
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{st.lesson_time} WIB</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatRupiah(st.rate_per_cycle)}</span>
                  </div>

                  {/* Mini Progress */}
                  <div className="flex items-center gap-2.5 max-w-xs pt-0.5">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-xs font-mono tabular-nums font-medium text-slate-700 shrink-0">
                      {st.cycle_count}/{cycleLength}
                    </span>
                  </div>
                </div>

                <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
              </button>
            );
          })}
        </div>
      )}

      <StudentFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editing={editingStudent}
        onSaved={refreshAll}
        onNotify={onNotify}
      />
    </div>
  );
}
