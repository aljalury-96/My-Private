import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  MessageCircle,
  MessageSquare,
  RotateCcw,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { DashboardSummary, PublicSettings, Schedule, Student } from '../shared/types.ts';
import { formatIndonesianFullDate, formatRupiah } from '../shared/types.ts';
import { api } from '../lib/api.ts';
import {
  AbsentModal,
  CycleCompletedModal,
  RescheduleModal,
  WaPreviewModal,
} from './Modals.tsx';

interface DashboardTabProps {
  data: DashboardSummary | null;
  settings: PublicSettings | null;
  loading: boolean;
  autoBillEnabled: boolean;
  onRefresh: () => Promise<void>;
  onGoToSettings: () => void;
  onOpenStudent: (studentId: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function DashboardTab({
  data,
  settings,
  loading,
  autoBillEnabled,
  onRefresh,
  onGoToSettings,
  onOpenStudent,
  onNotify,
}: DashboardTabProps) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [waSchedule, setWaSchedule] = useState<Schedule | null>(null);
  const [absentSchedule, setAbsentSchedule] = useState<Schedule | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<Schedule | null>(null);
  const [cycleStudent, setCycleStudent] = useState<Student | null>(null);

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="h-36 rounded-3xl bg-emerald-900/15 animate-pulse" />
        <div className="grid grid-cols-3 gap-2.5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-slate-800">
          Data Hari Ini belum berhasil dimuat.
        </p>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  const totalToday = data.today_schedules.length;
  const confirmedToday = data.today_schedules.filter(
    (s) => s.status === 'present' || s.status === 'holiday'
  ).length;
  const progressPct = totalToday > 0 ? Math.round((confirmedToday / totalToday) * 100) : 0;
  const teacherGreeting = settings?.teacher_name?.trim() || 'Guru';

  const handlePresent = async (sched: Schedule) => {
    setBusyId(sched.id);
    try {
      const res = await api.markSchedulePresent(sched.id);
      await onRefresh();
      if (res.cycleCompleted) {
        setCycleStudent(res.student);
      } else {
        onNotify(
          `Kehadiran ${res.student.name} dicatat (${res.student.cycle_count}/${res.cycleLength}).`
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mencatat hadir.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUndo = async (sched: Schedule) => {
    setBusyId(sched.id);
    try {
      await api.undoSchedule(sched.id);
      await onRefresh();
      onNotify('Status jadwal berhasil dikembalikan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membatalkan status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveCycle = async (studentId: number, paymentStatus: 'paid' | 'unpaid') => {
    try {
      const res = await api.completeStudentCycle(studentId, paymentStatus);
      await onRefresh();
      if (paymentStatus === 'paid') {
        onNotify('Siklus selesai & tagihan ditandai Lunas.');
      } else if (res.autoBillResult) {
        onNotify(
          res.autoBillResult.ok
            ? 'Siklus selesai, tagihan Nunggak dicatat & WA tagihan terkirim.'
            : `Siklus selesai & dicatat Nunggak. WA gagal: ${res.autoBillResult.detail}`,
          res.autoBillResult.ok ? 'success' : 'error'
        );
      } else {
        onNotify('Siklus selesai & tagihan dicatat Nunggak.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyelesaikan siklus.', 'error');
    }
  };

  const handleAbsentReplace = async (scheduleId: number, date: string, time: string) => {
    try {
      await api.rescheduleSchedule(scheduleId, {
        date,
        time,
        reason: 'absent_replacement',
      });
      await onRefresh();
      onNotify('Jadwal pengganti berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan jadwal pengganti.', 'error');
    }
  };

  const handleAbsentHoliday = async (scheduleId: number) => {
    try {
      await api.markScheduleHoliday(scheduleId);
      await onRefresh();
      onNotify('Pertemuan ditandai libur tanpa pengganti.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menandai libur.', 'error');
    }
  };

  const handleReschedule = async (scheduleId: number, date: string, time: string) => {
    try {
      await api.rescheduleSchedule(scheduleId, {
        date,
        time,
        reason: 'manual_reschedule',
      });
      await onRefresh();
      onNotify('Jadwal berhasil dipindahkan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memindahkan jadwal.', 'error');
    }
  };

  const handleSendWa = async (message: string) => {
    if (!waSchedule) return;
    try {
      const res = await api.sendScheduleWa(waSchedule.id, message);
      await onRefresh();
      onNotify(
        res.ok ? 'Pengingat WhatsApp berhasil dikirim.' : `Gagal: ${res.detail}`,
        res.ok ? 'success' : 'error'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim pesan WA.', 'error');
    }
  };

  const groupedUpcoming = data.upcoming_7_days.reduce<Record<string, Schedule[]>>((acc, item) => {
    if (!acc[item.scheduled_date]) acc[item.scheduled_date] = [];
    acc[item.scheduled_date].push(item);
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      {/* Date subtitle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-500">
          {formatIndonesianFullDate(data.today_wib)} ·{' '}
          <span className="font-mono tabular-nums">{data.current_time_wib} WIB</span>
        </p>
      </div>

      {/* Hero Greeting Card matching screenshot */}
      <section
        aria-label="Ringkasan Hari Ini"
        className="rounded-3xl bg-gradient-to-br from-[#6B6E43] via-[#3A5B36] to-[#174627] p-5 sm:p-6 text-white shadow-sm"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Halo, {teacherGreeting}!
            </h1>
            <p className="text-sm text-white/90 font-medium">
              <span className="font-mono tabular-nums font-semibold">
                {confirmedToday}/{totalToday}
              </span>{' '}
              jadwal hari ini sudah dikonfirmasi
            </p>
          </div>
        </div>

        <div className="mt-4 h-2.5 w-full rounded-full bg-white/25 overflow-hidden">
          <div
            className="h-full rounded-full bg-white transition-all duration-300"
            style={{ width: `${totalToday === 0 ? 100 : Math.max(4, progressPct)}%` }}
          />
        </div>

        <div className="mt-3.5 flex items-center gap-2 text-xs text-white/90 font-medium">
          <MessageCircle className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>
            {settings?.reminder_enabled
              ? `Pengingat otomatis pukul ${settings.reminder_time} WIB`
              : 'Pengingat otomatis sedang nonaktif'}
          </span>
        </div>
      </section>

      {/* Warning Banner when Fonnte Token is empty */}
      {!data.has_fonnte_token && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-amber-950">
                API Token Fonnte belum diisi
              </h2>
              <p className="text-xs text-amber-800 mt-0.5">
                Simpan token Fonnte di server melalui menu Pengaturan agar pengingat dan tagihan WhatsApp dapat terkirim otomatis.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToSettings}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-900 text-white text-xs font-semibold hover:bg-amber-800 transition-colors flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
          >
            <Settings className="w-4 h-4" />
            <span>Isi Token di Pengaturan</span>
          </button>
        </div>
      )}

      {/* Colorful 5 Summary Metric Cards matching screenshot */}
      <section aria-label="Ringkasan Metrik" className="space-y-3">
        {/* Top 3 pastel metric cards */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-2xl bg-[#DCFCE7] border border-emerald-200/80 p-3.5 sm:p-4">
            <Users className="w-4 h-4 text-emerald-700" />
            <div className="text-2xl font-bold text-emerald-800 font-mono tabular-nums mt-1.5">
              {data.metrics.active_students}
            </div>
            <div className="text-xs font-medium text-emerald-800 mt-0.5 truncate">
              Murid aktif
            </div>
          </div>

          <div className="rounded-2xl bg-[#F4F2EC] border border-stone-200/80 p-3.5 sm:p-4">
            <CheckCheck className="w-4 h-4 text-slate-700" />
            <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
              {data.metrics.monthly_attendance}
            </div>
            <div className="text-xs font-medium text-slate-600 mt-0.5 truncate">
              Hadir bulan ini
            </div>
          </div>

          <div className="rounded-2xl bg-[#FEE2E2] border border-rose-200/80 p-3.5 sm:p-4">
            <AlertCircle className="w-4 h-4 text-rose-600" />
            <div className="text-2xl font-bold text-rose-700 font-mono tabular-nums mt-1.5">
              {data.metrics.unpaid_invoices_count}
            </div>
            <div className="text-xs font-medium text-rose-700 mt-0.5 truncate">
              Nunggak
            </div>
          </div>
        </div>

        {/* Bottom 2 financial summary cards */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <div className="rounded-2xl bg-white border border-emerald-100 shadow-xs p-4">
            <div className="text-xs font-medium text-slate-500">Pemasukan bulan ini</div>
            <div className="text-lg sm:text-2xl font-bold text-emerald-600 font-mono tabular-nums mt-1 truncate">
              {formatRupiah(data.metrics.monthly_income)}
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-rose-100 shadow-xs p-4">
            <div className="text-xs font-medium text-slate-500">Total tunggakan</div>
            <div className="text-lg sm:text-2xl font-bold text-rose-600 font-mono tabular-nums mt-1 truncate">
              {formatRupiah(data.metrics.total_arrears)}
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-column split on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Jadwal Hari Ini (7 cols) */}
        <section className="lg:col-span-7 space-y-3">
          <h2 className="text-lg font-bold text-slate-900">
            Jadwal Hari Ini ({data.today_schedules.length})
          </h2>

          {data.today_schedules.length === 0 && data.today_moved_away.length === 0 ? (
            <div className="rounded-2xl border border-emerald-100 bg-white p-8 text-center shadow-xs">
              <p className="text-sm font-semibold text-slate-800">Tidak ada jadwal les hari ini.</p>
              <p className="text-xs text-slate-500 mt-1">
                Jadwal otomatis terbentuk dari hari belajar murid aktif atau jadwal pengganti.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {data.today_schedules.map((sched) => {
                const isBusy = busyId === sched.id;
                const countDisplay =
                  sched.status === 'present' && sched.meeting_number
                    ? sched.meeting_number
                    : (sched.student_cycle_count ?? 0) + (sched.status === 'scheduled' ? 1 : 0);

                return (
                  <div
                    key={sched.id}
                    className="rounded-2xl border border-slate-200/80 bg-white shadow-xs p-4 space-y-3.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-3 py-2 text-sm font-bold font-mono tabular-nums text-emerald-700 shrink-0">
                          {sched.scheduled_time}
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenStudent(sched.student_id)}
                          className="text-left min-w-0 group"
                        >
                          <div className="text-base font-bold text-slate-900 group-hover:text-emerald-700 transition-colors truncate">
                            {sched.student_name}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                            <span>
                              Pertemuan ke-{countDisplay} dari {data.cycle_length}
                            </span>
                            {sched.is_rescheduled && (
                              <span className="text-emerald-700 font-medium">
                                · Pengganti {formatIndonesianFullDate(sched.original_date)}
                              </span>
                            )}
                            {sched.reminder_sent_at && (
                              <span className="text-emerald-700 font-medium">· WA terkirim</span>
                            )}
                          </div>
                        </button>
                      </div>

                      {sched.status === 'scheduled' ? (
                        <button
                          type="button"
                          onClick={() => setWaSchedule(sched)}
                          className="w-11 h-11 rounded-full bg-emerald-50 border border-emerald-100 text-emerald-700 hover:bg-emerald-100 transition-colors flex items-center justify-center shrink-0"
                          title="Pratinjau & kirim pengingat WA"
                          aria-label="Kirim pengingat WhatsApp"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                      ) : sched.status === 'present' ? (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                          <Check className="w-3.5 h-3.5" />
                          Hadir
                        </span>
                      ) : (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                          Libur
                        </span>
                      )}
                    </div>

                    {/* Action Buttons */}
                    {sched.status === 'scheduled' ? (
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePresent(sched)}
                          className="min-h-[44px] px-4 py-2 rounded-full bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shadow-xs"
                        >
                          <Check className="w-4 h-4" />
                          <span>Hadir</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setAbsentSchedule(sched)}
                          className="min-h-[44px] px-4 py-2 rounded-full bg-rose-50 border border-rose-200/70 text-rose-700 text-sm font-semibold hover:bg-rose-100 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <X className="w-4 h-4" />
                          <span>Tidak Hadir</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUndo(sched)}
                        className="w-full min-h-[44px] px-4 py-2 rounded-full border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Batalkan Status</span>
                      </button>
                    )}
                  </div>
                );
              })}

              {data.today_moved_away.map((sched) => (
                <div
                  key={sched.id}
                  className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-800 truncate">
                      {sched.student_name}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Dipindah ke {formatIndonesianFullDate(sched.scheduled_date)} ·{' '}
                      <span className="font-mono tabular-nums">{sched.scheduled_time} WIB</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === sched.id}
                    onClick={() => handleUndo(sched)}
                    className="min-h-[44px] px-3.5 py-2 rounded-full border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Batalkan</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right Column (5 cols): Hampir Selesai Siklus + 7 Hari Ke Depan */}
        <div className="lg:col-span-5 space-y-6">
          {/* Hampir Selesai Siklus */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">
              Hampir Selesai Siklus ({data.near_completion_students.length})
            </h2>
            {data.near_completion_students.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 text-xs text-slate-500 shadow-xs">
                Belum ada murid yang tersisa 1–2 pertemuan menuju batas siklus ({data.cycle_length} pertemuan).
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-200/80 bg-white divide-y divide-amber-100/70 overflow-hidden shadow-xs">
                {data.near_completion_students.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onOpenStudent(st.id)}
                    className="w-full text-left p-4 hover:bg-amber-50/40 transition-colors flex items-center justify-between gap-3 min-h-[60px]"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{st.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Siklus ke-{st.current_cycle_number} ·{' '}
                        <span className="font-mono tabular-nums">{formatRupiah(st.rate_per_cycle)}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-amber-800 bg-amber-100 rounded-full px-2.5 py-1">
                        Sisa {st.remaining_meetings}x
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                        {st.cycle_count}/{data.cycle_length}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* 7 Hari Ke Depan */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">7 Hari ke Depan</h2>
            {data.upcoming_7_days.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 text-xs text-slate-500 shadow-xs">
                Belum ada jadwal aktif untuk 7 hari ke depan.
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 overflow-hidden shadow-xs">
                {Object.entries(groupedUpcoming).map(([dateKey, items]) => (
                  <div key={dateKey} className="p-4 space-y-2.5">
                    <div className="text-xs font-bold text-emerald-800">
                      {formatIndonesianFullDate(dateKey)}
                    </div>
                    <div className="space-y-2">
                      {items.map((sched) => (
                        <div
                          key={sched.id}
                          className="flex items-center justify-between gap-2 py-1"
                        >
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenStudent(sched.student_id)}
                              className="text-sm font-semibold text-slate-900 hover:text-emerald-700 truncate block text-left"
                            >
                              {sched.student_name}
                            </button>
                            <div className="text-xs text-slate-500 flex items-center gap-1.5">
                              <Clock className="w-3 h-3 text-emerald-600" />
                              <span className="font-mono tabular-nums">{sched.scheduled_time} WIB</span>
                              {sched.is_rescheduled && (
                                <span className="text-emerald-700 font-medium">· Pindahan</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setWaSchedule(sched)}
                              className="min-h-[40px] min-w-[40px] px-2.5 rounded-full bg-emerald-50 border border-emerald-100 text-emerald-700 hover:bg-emerald-100 transition-colors flex items-center justify-center"
                              title="Pratinjau pesan pengingat"
                              aria-label="Pratinjau pesan pengingat"
                            >
                              <MessageSquare className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRescheduleTarget(sched)}
                              className="min-h-[40px] px-3 rounded-full border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <CalendarClock className="w-3.5 h-3.5 text-slate-500" />
                              <span>Pindah</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Modals */}
      <WaPreviewModal
        open={waSchedule !== null}
        onClose={() => setWaSchedule(null)}
        title="Pratinjau Pengingat WhatsApp"
        recipientName={waSchedule?.student_name ?? ''}
        phone={waSchedule?.student_whatsapp ?? ''}
        initialMessage={waSchedule?.rendered_reminder_preview ?? ''}
        hasFonnteToken={data.has_fonnte_token}
        onSend={handleSendWa}
      />

      <AbsentModal
        open={absentSchedule !== null}
        onClose={() => setAbsentSchedule(null)}
        schedule={absentSchedule}
        onChooseReplacement={handleAbsentReplace}
        onChooseHoliday={handleAbsentHoliday}
      />

      <RescheduleModal
        open={rescheduleTarget !== null}
        onClose={() => setRescheduleTarget(null)}
        schedule={rescheduleTarget}
        onConfirm={handleReschedule}
      />

      <CycleCompletedModal
        open={cycleStudent !== null}
        onClose={() => setCycleStudent(null)}
        student={cycleStudent}
        cycleLength={data.cycle_length}
        autoBillEnabled={autoBillEnabled}
        onResolve={handleResolveCycle}
      />
    </div>
  );
}
