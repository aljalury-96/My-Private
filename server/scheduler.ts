import {
  db,
  getAllStudents,
  getFonnteTokenServer,
  getPublicSettings,
  getStudentById,
  mapScheduleRow,
} from './db.ts';
import { renderScheduleReminderPreview, sendFonnteMessage } from './fonnte.ts';
import {
  addDaysToDateStr,
  getWeekdayFromDateStr,
  getWibNow,
} from '../src/shared/types.ts';

let schedulerTimer: NodeJS.Timeout | null = null;
let isTickRunning = false;

/**
 * Automatically ensures daily schedule rows exist for every active student
 * from today (WIB) through `daysAhead` days ahead.
 * Idempotent: uses UNIQUE(student_id, original_date) and never overwrites
 * already recorded/rescheduled rows.
 */
export function syncSchedulesWindow(daysAhead = 14): void {
  const { dateStr: todayWib } = getWibNow();
  const students = getAllStudents().filter((s) => s.status === 'active');
  const nowIso = new Date().toISOString();

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO schedules (
      student_id, original_date, original_time,
      scheduled_date, scheduled_time, status,
      is_rescheduled, rescheduled_from_reason,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'scheduled', 0, NULL, ?, ?)
  `);

  for (const student of students) {
    if (!student.days_of_week.length) continue;
    for (let offset = 0; offset <= daysAhead; offset++) {
      const targetDate = addDaysToDateStr(todayWib, offset);
      const weekday = getWeekdayFromDateStr(targetDate);
      if (student.days_of_week.includes(weekday)) {
        insertStmt.run(
          student.id,
          targetDate,
          student.lesson_time,
          targetDate,
          student.lesson_time,
          nowIso,
          nowIso
        );
      }
    }
  }
}

/**
 * Syncs future uncompleted, non-rescheduled schedules when a student's
 * days_of_week or lesson_time is edited.
 */
export function resyncStudentFutureSchedules(studentId: number): void {
  const { dateStr: todayWib } = getWibNow();
  const student = getStudentById(studentId);
  if (!student) return;

  const futureUnmodified = db
    .prepare(
      `SELECT * FROM schedules
       WHERE student_id = ?
         AND original_date >= ?
         AND status = 'scheduled'
         AND is_rescheduled = 0`
    )
    .all(studentId, todayWib) as Record<string, unknown>[];

  const nowIso = new Date().toISOString();
  for (const raw of futureUnmodified) {
    const sched = mapScheduleRow(raw);
    const wd = getWeekdayFromDateStr(sched.original_date);
    if (student.status !== 'active' || !student.days_of_week.includes(wd)) {
      db.prepare('DELETE FROM schedules WHERE id = ?').run(sched.id);
    } else if (sched.scheduled_time !== student.lesson_time) {
      db.prepare(
        'UPDATE schedules SET original_time = ?, scheduled_time = ?, updated_at = ? WHERE id = ?'
      ).run(student.lesson_time, student.lesson_time, nowIso, sched.id);
    }
  }

  syncSchedulesWindow(14);
}

/**
 * Sends today's reminders.
 * - Automatic mode (`isManual = false`): sends max 1 time per schedule (`auto_attempted_at IS NULL`).
 * - Manual mode (`isManual = true`, "Kirim pengingat hari ini sekarang"): sends to all scheduled today
 *   whose `reminder_sent_at IS NULL` (allows retrying previously failed reminders).
 */
export async function dispatchTodayReminders(isManual: boolean): Promise<{
  totalTargeted: number;
  sentCount: number;
  failedCount: number;
  skippedAlreadySent: number;
}> {
  syncSchedulesWindow(14);
  const { dateStr: todayWib } = getWibNow();

  const allTodayScheduled = db
    .prepare(
      `SELECT sc.*, s.name AS student_name, s.whatsapp AS student_whatsapp,
              s.status AS student_status, s.cycle_count AS student_cycle_count,
              s.current_cycle_number AS student_current_cycle_number,
              s.rate_per_cycle AS student_rate_per_cycle,
              s.custom_reminder_template AS student_custom_reminder_template
       FROM schedules sc
       JOIN students s ON s.id = sc.student_id
       WHERE sc.scheduled_date = ?
         AND sc.status = 'scheduled'
         AND s.status = 'active'
       ORDER BY sc.scheduled_time ASC, s.name ASC`
    )
    .all(todayWib) as Record<string, unknown>[];

  let sentCount = 0;
  let failedCount = 0;
  let skippedAlreadySent = 0;
  let totalTargeted = 0;

  for (const row of allTodayScheduled) {
    const schedule = mapScheduleRow(row);
    const student = getStudentById(schedule.student_id);
    if (!student) continue;

    if (schedule.reminder_sent_at) {
      skippedAlreadySent++;
      continue;
    }

    if (!isManual && schedule.auto_attempted_at) {
      continue;
    }

    totalTargeted++;
    const nowIso = new Date().toISOString();

    if (!isManual) {
      db.prepare('UPDATE schedules SET auto_attempted_at = ?, updated_at = ? WHERE id = ?').run(
        nowIso,
        nowIso,
        schedule.id
      );
    }

    const message = renderScheduleReminderPreview(student, schedule);
    const res = await sendFonnteMessage({
      studentId: student.id,
      studentName: student.name,
      phone: student.whatsapp,
      message,
      messageType: isManual ? 'reminder_manual' : 'reminder_auto',
      scheduleId: schedule.id,
    });

    if (res.ok) {
      sentCount++;
    } else {
      failedCount++;
    }
  }

  return {
    totalTargeted,
    sentCount,
    failedCount,
    skippedAlreadySent,
  };
}

export async function runSchedulerTick(): Promise<void> {
  if (isTickRunning) return;
  isTickRunning = true;
  try {
    syncSchedulesWindow(14);

    const settings = getPublicSettings();
    const token = getFonnteTokenServer();
    if (!settings.reminder_enabled || !token) {
      return;
    }

    const { timeStr } = getWibNow();
    if (timeStr >= settings.reminder_time) {
      await dispatchTodayReminders(false);
    }
  } catch (err) {
    console.error('[Scheduler] Error during tick:', err);
  } finally {
    isTickRunning = false;
  }
}

export function startBackgroundScheduler(): void {
  if (schedulerTimer) return;
  syncSchedulesWindow(14);
  void runSchedulerTick();
  schedulerTimer = setInterval(() => {
    void runSchedulerTick();
  }, 60_000);
}
