import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  getAllStudents,
  getInvoiceById,
  getPublicSettings,
  getRawSetting,
  getStudentById,
  getWaLogs,
  mapScheduleRow,
  recomputeInvoiceTotals,
  setRawSetting,
} from './server/db.ts';
import {
  renderInvoiceBillingPreview,
  renderScheduleReminderPreview,
  renderStudentSampleReminder,
  sendAutoBillingForInvoice,
  sendFonnteMessage,
} from './server/fonnte.ts';
import {
  dispatchTodayReminders,
  resyncStudentFutureSchedules,
  startBackgroundScheduler,
  syncSchedulesWindow,
} from './server/scheduler.ts';
import {
  addDaysToDateStr,
  formatWhatsAppNumber,
  getWibNow,
} from './src/shared/types.ts';
import type { DashboardSummary, Invoice, Schedule } from './src/shared/types.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '1mb' }));

function enrichSchedules(rows: Record<string, unknown>[]): Schedule[] {
  return rows.map((row) => {
    const sched = mapScheduleRow(row);
    const student = getStudentById(sched.student_id);
    if (student) {
      sched.rendered_reminder_preview = renderScheduleReminderPreview(student, sched);
    }
    return sched;
  });
}

// ---------------------------------------------------------------------------
// Dashboard ("Hari Ini")
// ---------------------------------------------------------------------------
app.get('/api/dashboard', (_req, res) => {
  try {
    syncSchedulesWindow(14);
    const { dateStr: todayWib, timeStr: currentTimeWib, monthStr } = getWibNow();
    const settings = getPublicSettings();
    const allStudents = getAllStudents();

    const activeStudents = allStudents.filter((s) => s.status === 'active');

    const monthlyAttendanceRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM schedules
         WHERE status = 'present' AND substr(scheduled_date, 1, 7) = ?`
      )
      .get(monthStr) as { cnt: number };

    const unpaidAggRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount - paid_amount), 0) AS total_arrears
         FROM invoices
         WHERE status IN ('unpaid', 'partial')`
      )
      .get() as { cnt: number; total_arrears: number };

    const monthlyIncomeRow = db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total_income
         FROM installments
         WHERE substr(paid_at, 1, 7) = ?`
      )
      .get(monthStr) as { total_income: number };

    const todayScheduleRows = db
      .prepare(
        `SELECT sc.*, s.name AS student_name, s.whatsapp AS student_whatsapp,
                s.status AS student_status, s.cycle_count AS student_cycle_count,
                s.current_cycle_number AS student_current_cycle_number,
                s.rate_per_cycle AS student_rate_per_cycle,
                s.custom_reminder_template AS student_custom_reminder_template
         FROM schedules sc
         JOIN students s ON s.id = sc.student_id
         WHERE sc.scheduled_date = ?
           AND (s.status = 'active' OR sc.status != 'scheduled')
         ORDER BY sc.scheduled_time ASC, s.name ASC`
      )
      .all(todayWib) as Record<string, unknown>[];

    const todayMovedAwayRows = db
      .prepare(
        `SELECT sc.*, s.name AS student_name, s.whatsapp AS student_whatsapp,
                s.status AS student_status, s.cycle_count AS student_cycle_count,
                s.current_cycle_number AS student_current_cycle_number,
                s.rate_per_cycle AS student_rate_per_cycle,
                s.custom_reminder_template AS student_custom_reminder_template
         FROM schedules sc
         JOIN students s ON s.id = sc.student_id
         WHERE sc.original_date = ?
           AND sc.scheduled_date != ?
           AND sc.is_rescheduled = 1
         ORDER BY sc.original_time ASC`
      )
      .all(todayWib, todayWib) as Record<string, unknown>[];

    const tomorrowWib = addDaysToDateStr(todayWib, 1);
    const sevenDaysAheadWib = addDaysToDateStr(todayWib, 7);

    const upcomingRows = db
      .prepare(
        `SELECT sc.*, s.name AS student_name, s.whatsapp AS student_whatsapp,
                s.status AS student_status, s.cycle_count AS student_cycle_count,
                s.current_cycle_number AS student_current_cycle_number,
                s.rate_per_cycle AS student_rate_per_cycle,
                s.custom_reminder_template AS student_custom_reminder_template
         FROM schedules sc
         JOIN students s ON s.id = sc.student_id
         WHERE sc.scheduled_date >= ?
           AND sc.scheduled_date <= ?
           AND s.status = 'active'
           AND sc.status = 'scheduled'
         ORDER BY sc.scheduled_date ASC, sc.scheduled_time ASC, s.name ASC`
      )
      .all(tomorrowWib, sevenDaysAheadWib) as Record<string, unknown>[];

    const nearCompletionStudents = activeStudents
      .map((s) => ({
        ...s,
        remaining_meetings: Math.max(0, settings.cycle_length - s.cycle_count),
      }))
      .filter((s) => s.remaining_meetings >= 1 && s.remaining_meetings <= 2)
      .sort((a, b) => a.remaining_meetings - b.remaining_meetings);

    const summary: DashboardSummary = {
      today_wib: todayWib,
      current_time_wib: currentTimeWib,
      has_fonnte_token: settings.has_fonnte_token,
      cycle_length: settings.cycle_length,
      metrics: {
        active_students: activeStudents.length,
        monthly_attendance: Number(monthlyAttendanceRow.cnt ?? 0),
        unpaid_invoices_count: Number(unpaidAggRow.cnt ?? 0),
        monthly_income: Number(monthlyIncomeRow.total_income ?? 0),
        total_arrears: Math.max(0, Number(unpaidAggRow.total_arrears ?? 0)),
      },
      today_schedules: enrichSchedules(todayScheduleRows),
      today_moved_away: enrichSchedules(todayMovedAwayRows),
      near_completion_students: nearCompletionStudents,
      upcoming_7_days: enrichSchedules(upcomingRows),
    };

    res.json(summary);
  } catch (err) {
    console.error('[GET /api/dashboard]', err);
    res.status(500).json({ error: 'Gagal memuat data dashboard.' });
  }
});

// ---------------------------------------------------------------------------
// Students ("Murid")
// ---------------------------------------------------------------------------
app.get('/api/students', (_req, res) => {
  try {
    res.json(getAllStudents());
  } catch (err) {
    console.error('[GET /api/students]', err);
    res.status(500).json({ error: 'Gagal memuat daftar murid.' });
  }
});

app.get('/api/students/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'ID murid tidak valid.' });
      return;
    }

    syncSchedulesWindow(14);
    const student = getStudentById(id);
    if (!student) {
      res.status(404).json({ error: 'Murid tidak ditemukan.' });
      return;
    }

    const scheduleRows = db
      .prepare(
        `SELECT sc.*, s.name AS student_name, s.whatsapp AS student_whatsapp,
                s.status AS student_status, s.cycle_count AS student_cycle_count,
                s.current_cycle_number AS student_current_cycle_number,
                s.rate_per_cycle AS student_rate_per_cycle,
                s.custom_reminder_template AS student_custom_reminder_template
         FROM schedules sc
         JOIN students s ON s.id = sc.student_id
         WHERE sc.student_id = ?
         ORDER BY sc.scheduled_date DESC, sc.scheduled_time DESC`
      )
      .all(id) as Record<string, unknown>[];

    const schedules = enrichSchedules(scheduleRows);

    const invoiceIds = db
      .prepare('SELECT id FROM invoices WHERE student_id = ? ORDER BY id DESC')
      .all(id) as { id: number }[];
    const invoices = invoiceIds
      .map((r) => getInvoiceById(r.id))
      .filter((inv): inv is Invoice => inv !== null)
      .map((inv) => ({
        ...inv,
        rendered_billing_preview: renderInvoiceBillingPreview(inv),
      }));

    const { dateStr: todayWib } = getWibNow();
    const nextUpcoming =
      schedules
        .filter((sc) => sc.scheduled_date >= todayWib && sc.status === 'scheduled')
        .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))[0] ?? null;

    const sampleReminder = renderStudentSampleReminder(student, nextUpcoming);

    res.json({
      student,
      schedules,
      invoices,
      sample_reminder: sampleReminder,
    });
  } catch (err) {
    console.error('[GET /api/students/:id]', err);
    res.status(500).json({ error: 'Gagal memuat detail murid.' });
  }
});

app.post('/api/students', (req, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const name = String(body.name ?? '').trim();
    const whatsapp = formatWhatsAppNumber(String(body.whatsapp ?? ''));
    const lessonTime = String(body.lesson_time ?? '').trim();
    const ratePerCycle = Math.max(0, Math.round(Number(body.rate_per_cycle ?? 0)));
    const customTemplate = String(body.custom_reminder_template ?? '').trim();
    const notes = String(body.notes ?? '').trim();
    const rawDays = Array.isArray(body.days_of_week) ? body.days_of_week : [];
    const daysOfWeek = Array.from(
      new Set(rawDays.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
    ).sort((a, b) => a - b);

    if (!name) {
      res.status(400).json({ error: 'Nama murid wajib diisi.' });
      return;
    }
    if (!whatsapp || whatsapp.length < 8) {
      res.status(400).json({ error: 'Nomor WhatsApp wajib diisi dengan benar.' });
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(lessonTime)) {
      res.status(400).json({ error: 'Jam les harus berformat HH:MM.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const result = db
      .prepare(
        `INSERT INTO students (
          name, whatsapp, days_of_week, lesson_time, rate_per_cycle,
          custom_reminder_template, notes, status, cycle_count, current_cycle_number,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 0, 1, ?, ?)`
      )
      .run(
        name,
        whatsapp,
        JSON.stringify(daysOfWeek),
        lessonTime,
        ratePerCycle,
        customTemplate,
        notes,
        nowIso,
        nowIso
      );

    const newId = Number(result.lastInsertRowid);
    syncSchedulesWindow(14);
    res.status(201).json(getStudentById(newId));
  } catch (err) {
    console.error('[POST /api/students]', err);
    res.status(500).json({ error: 'Gagal menambahkan murid.' });
  }
});

app.put('/api/students/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = getStudentById(id);
    if (!existing) {
      res.status(404).json({ error: 'Murid tidak ditemukan.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const name = String(body.name ?? existing.name).trim();
    const whatsapp = formatWhatsAppNumber(String(body.whatsapp ?? existing.whatsapp));
    const lessonTime = String(body.lesson_time ?? existing.lesson_time).trim();
    const ratePerCycle = Math.max(
      0,
      Math.round(Number(body.rate_per_cycle ?? existing.rate_per_cycle))
    );
    const customTemplate =
      body.custom_reminder_template !== undefined
        ? String(body.custom_reminder_template ?? '').trim()
        : existing.custom_reminder_template;
    const notes =
      body.notes !== undefined ? String(body.notes ?? '').trim() : existing.notes;
    const rawDays = Array.isArray(body.days_of_week) ? body.days_of_week : existing.days_of_week;
    const daysOfWeek = Array.from(
      new Set(rawDays.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
    ).sort((a, b) => a - b);

    if (!name) {
      res.status(400).json({ error: 'Nama murid wajib diisi.' });
      return;
    }
    if (!whatsapp || whatsapp.length < 8) {
      res.status(400).json({ error: 'Nomor WhatsApp tidak valid.' });
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(lessonTime)) {
      res.status(400).json({ error: 'Jam les harus berformat HH:MM.' });
      return;
    }

    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE students
       SET name = ?, whatsapp = ?, days_of_week = ?, lesson_time = ?,
           rate_per_cycle = ?, custom_reminder_template = ?, notes = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      name,
      whatsapp,
      JSON.stringify(daysOfWeek),
      lessonTime,
      ratePerCycle,
      customTemplate,
      notes,
      nowIso,
      id
    );

    resyncStudentFutureSchedules(id);
    res.json(getStudentById(id));
  } catch (err) {
    console.error('[PUT /api/students/:id]', err);
    res.status(500).json({ error: 'Gagal memperbarui data murid.' });
  }
});

app.patch('/api/students/:id/status', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = getStudentById(id);
    if (!existing) {
      res.status(404).json({ error: 'Murid tidak ditemukan.' });
      return;
    }

    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
    const nowIso = new Date().toISOString();
    db.prepare('UPDATE students SET status = ?, updated_at = ? WHERE id = ?').run(
      status,
      nowIso,
      id
    );

    resyncStudentFutureSchedules(id);
    res.json(getStudentById(id));
  } catch (err) {
    console.error('[PATCH /api/students/:id/status]', err);
    res.status(500).json({ error: 'Gagal mengubah status murid.' });
  }
});

app.delete('/api/students/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = getStudentById(id);
    if (!existing) {
      res.status(404).json({ error: 'Murid tidak ditemukan.' });
      return;
    }

    db.prepare('DELETE FROM students WHERE id = ?').run(id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /api/students/:id]', err);
    res.status(500).json({ error: 'Gagal menghapus murid.' });
  }
});

// ---------------------------------------------------------------------------
// Schedules & Attendance ("Jadwal Hari Ini", "7 Hari Ke Depan", "Riwayat")
// ---------------------------------------------------------------------------
app.post('/api/schedules/:id/present', (req, res) => {
  try {
    const scheduleId = Number(req.params.id);
    const rawSched = db.prepare('SELECT * FROM schedules WHERE id = ?').get(scheduleId) as
      | Record<string, unknown>
      | undefined;
    if (!rawSched) {
      res.status(404).json({ error: 'Jadwal tidak ditemukan.' });
      return;
    }

    const sched = mapScheduleRow(rawSched);
    if (sched.status === 'present') {
      res.status(400).json({ error: 'Pertemuan ini sudah dicatat hadir.' });
      return;
    }

    const student = getStudentById(sched.student_id);
    if (!student) {
      res.status(404).json({ error: 'Murid tidak ditemukan.' });
      return;
    }

    const settings = getPublicSettings();
    const newCount = student.cycle_count + 1;
    const nowIso = new Date().toISOString();

    db.prepare(
      `UPDATE schedules
       SET status = 'present', cycle_number = ?, meeting_number = ?, updated_at = ?
       WHERE id = ?`
    ).run(student.current_cycle_number, newCount, nowIso, scheduleId);

    db.prepare('UPDATE students SET cycle_count = ?, updated_at = ? WHERE id = ?').run(
      newCount,
      nowIso,
      student.id
    );

    const updatedStudent = getStudentById(student.id)!;
    const cycleCompleted = newCount >= settings.cycle_length;

    res.json({
      ok: true,
      cycleCompleted,
      cycleLength: settings.cycle_length,
      student: updatedStudent,
      scheduleId,
    });
  } catch (err) {
    console.error('[POST /api/schedules/:id/present]', err);
    res.status(500).json({ error: 'Gagal mencatat kehadiran.' });
  }
});

app.post('/api/students/:id/complete-cycle', async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    const student = getStudentById(studentId);
    if (!student) {
      res.status(404).json({ error: 'Murid tidak ditemukan.' });
      return;
    }

    const paymentStatus = req.body?.paymentStatus === 'paid' ? 'paid' : 'unpaid';
    const { dateStr: todayWib } = getWibNow();
    const nowIso = new Date().toISOString();
    const settings = getPublicSettings();
    const sessionsCompleted =
      student.cycle_count > 0 ? student.cycle_count : settings.cycle_length;

    const invRes = db
      .prepare(
        `INSERT INTO invoices (
          student_id, cycle_number, sessions_completed, amount, paid_amount,
          status, due_date, paid_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        student.id,
        student.current_cycle_number,
        sessionsCompleted,
        student.rate_per_cycle,
        paymentStatus === 'paid' ? student.rate_per_cycle : 0,
        paymentStatus === 'paid' ? 'paid' : 'unpaid',
        todayWib,
        paymentStatus === 'paid' ? nowIso : null,
        nowIso,
        nowIso
      );

    const invoiceId = Number(invRes.lastInsertRowid);

    if (paymentStatus === 'paid' && student.rate_per_cycle > 0) {
      db.prepare(
        `INSERT INTO installments (invoice_id, amount, paid_at, note, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(
        invoiceId,
        student.rate_per_cycle,
        nowIso,
        'Pelunasan saat siklus selesai',
        nowIso
      );
    }

    db.prepare(
      `UPDATE students
       SET cycle_count = 0, current_cycle_number = current_cycle_number + 1, updated_at = ?
       WHERE id = ?`
    ).run(nowIso, student.id);

    let autoBillResult = null;
    if (paymentStatus === 'unpaid') {
      autoBillResult = await sendAutoBillingForInvoice(invoiceId);
    }

    res.json({
      ok: true,
      invoice: getInvoiceById(invoiceId),
      student: getStudentById(student.id),
      autoBillResult,
    });
  } catch (err) {
    console.error('[POST /api/students/:id/complete-cycle]', err);
    res.status(500).json({ error: 'Gagal menyelesaikan siklus.' });
  }
});

app.post('/api/schedules/:id/absent-holiday', (req, res) => {
  try {
    const scheduleId = Number(req.params.id);
    const rawSched = db.prepare('SELECT * FROM schedules WHERE id = ?').get(scheduleId) as
      | Record<string, unknown>
      | undefined;
    if (!rawSched) {
      res.status(404).json({ error: 'Jadwal tidak ditemukan.' });
      return;
    }

    const sched = mapScheduleRow(rawSched);
    if (sched.status === 'present') {
      res.status(400).json({ error: 'Batalkan status Hadir terlebih dahulu.' });
      return;
    }

    const nowIso = new Date().toISOString();
    db.prepare(`UPDATE schedules SET status = 'holiday', updated_at = ? WHERE id = ?`).run(
      nowIso,
      scheduleId
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/schedules/:id/absent-holiday]', err);
    res.status(500).json({ error: 'Gagal menandai libur.' });
  }
});

app.post('/api/schedules/:id/reschedule', (req, res) => {
  try {
    const scheduleId = Number(req.params.id);
    const rawSched = db.prepare('SELECT * FROM schedules WHERE id = ?').get(scheduleId) as
      | Record<string, unknown>
      | undefined;
    if (!rawSched) {
      res.status(404).json({ error: 'Jadwal tidak ditemukan.' });
      return;
    }

    const sched = mapScheduleRow(rawSched);
    if (sched.status === 'present') {
      res.status(400).json({ error: 'Pertemuan yang sudah hadir tidak dapat dipindah.' });
      return;
    }

    const newDate = String(req.body?.date ?? '').trim();
    const newTime = String(req.body?.time ?? '').trim();
    const reason =
      req.body?.reason === 'absent_replacement' ? 'absent_replacement' : 'manual_reschedule';

    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
      res.status(400).json({ error: 'Tanggal pengganti tidak valid.' });
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(newTime)) {
      res.status(400).json({ error: 'Jam pengganti harus berformat HH:MM.' });
      return;
    }

    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE schedules
       SET scheduled_date = ?, scheduled_time = ?, status = 'scheduled',
           is_rescheduled = 1, rescheduled_from_reason = ?,
           reminder_sent_at = NULL, auto_attempted_at = NULL, updated_at = ?
       WHERE id = ?`
    ).run(newDate, newTime, reason, nowIso, scheduleId);

    res.json({ ok: true });
  } catch (err) {
    console.error('[POST /api/schedules/:id/reschedule]', err);
    res.status(500).json({ error: 'Gagal memindahkan jadwal.' });
  }
});

app.post('/api/schedules/:id/undo', (req, res) => {
  try {
    const scheduleId = Number(req.params.id);
    const rawSched = db.prepare('SELECT * FROM schedules WHERE id = ?').get(scheduleId) as
      | Record<string, unknown>
      | undefined;
    if (!rawSched) {
      res.status(404).json({ error: 'Jadwal tidak ditemukan.' });
      return;
    }

    const sched = mapScheduleRow(rawSched);
    const student = getStudentById(sched.student_id);
    if (!student) {
      res.status(404).json({ error: 'Murid tidak ditemukan.' });
      return;
    }

    const nowIso = new Date().toISOString();

    if (sched.status === 'present') {
      if (sched.cycle_number === student.current_cycle_number && student.cycle_count > 0) {
        db.prepare(
          'UPDATE students SET cycle_count = MAX(0, cycle_count - 1), updated_at = ? WHERE id = ?'
        ).run(nowIso, student.id);
      } else if (
        sched.cycle_number === student.current_cycle_number - 1 &&
        student.cycle_count === 0
      ) {
        const cycleInv = db
          .prepare(
            'SELECT id FROM invoices WHERE student_id = ? AND cycle_number = ? ORDER BY id DESC LIMIT 1'
          )
          .get(student.id, sched.cycle_number) as { id: number } | undefined;

        if (cycleInv) {
          const instCount = db
            .prepare('SELECT COUNT(*) AS cnt FROM installments WHERE invoice_id = ?')
            .get(cycleInv.id) as { cnt: number };
          if (Number(instCount.cnt) > 1) {
            res.status(400).json({
              error:
                'Tagihan siklus ini sudah memiliki beberapa riwayat cicilan. Hapus cicilan terlebih dahulu.',
            });
            return;
          }
          db.prepare('DELETE FROM invoices WHERE id = ?').run(cycleInv.id);
        }

        const restoredCount = Math.max(0, (sched.meeting_number ?? 1) - 1);
        db.prepare(
          `UPDATE students
           SET current_cycle_number = MAX(1, current_cycle_number - 1),
               cycle_count = ?, updated_at = ?
           WHERE id = ?`
        ).run(restoredCount, nowIso, student.id);
      } else {
        res.status(400).json({
          error: 'Pertemuan dari siklus lama tidak dapat dibatalkan langsung.',
        });
        return;
      }

      db.prepare(
        `UPDATE schedules
         SET status = 'scheduled', cycle_number = NULL, meeting_number = NULL, updated_at = ?
         WHERE id = ?`
      ).run(nowIso, scheduleId);
    } else {
      // Revert holiday or reschedule back to original schedule
      db.prepare(
        `UPDATE schedules
         SET scheduled_date = original_date,
             scheduled_time = original_time,
             status = 'scheduled',
             is_rescheduled = 0,
             rescheduled_from_reason = NULL,
             reminder_sent_at = NULL,
             auto_attempted_at = NULL,
             updated_at = ?
         WHERE id = ?`
      ).run(nowIso, scheduleId);
    }

    res.json({ ok: true, student: getStudentById(student.id) });
  } catch (err) {
    console.error('[POST /api/schedules/:id/undo]', err);
    res.status(500).json({ error: 'Gagal membatalkan status jadwal.' });
  }
});

app.post('/api/schedules/:id/send-wa', async (req, res) => {
  try {
    const scheduleId = Number(req.params.id);
    const rawSched = db.prepare('SELECT * FROM schedules WHERE id = ?').get(scheduleId) as
      | Record<string, unknown>
      | undefined;
    if (!rawSched) {
      res.status(404).json({ error: 'Jadwal tidak ditemukan.' });
      return;
    }

    const sched = mapScheduleRow(rawSched);
    const student = getStudentById(sched.student_id);
    if (!student) {
      res.status(404).json({ error: 'Murid tidak ditemukan.' });
      return;
    }

    const customMsg = String(req.body?.message ?? '').trim();
    const message = customMsg || renderScheduleReminderPreview(student, sched);

    const result = await sendFonnteMessage({
      studentId: student.id,
      studentName: student.name,
      phone: student.whatsapp,
      message,
      messageType: 'reminder_manual',
      scheduleId: sched.id,
    });

    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    console.error('[POST /api/schedules/:id/send-wa]', err);
    res.status(500).json({ error: 'Gagal mengirim pesan WhatsApp.' });
  }
});

// ---------------------------------------------------------------------------
// Invoices & Installments ("Tagihan")
// ---------------------------------------------------------------------------
app.get('/api/invoices', (_req, res) => {
  try {
    const rows = db
      .prepare('SELECT id FROM invoices ORDER BY CASE WHEN status = \'paid\' THEN 1 ELSE 0 END, id DESC')
      .all() as { id: number }[];
    const list = rows
      .map((r) => getInvoiceById(r.id))
      .filter((inv): inv is Invoice => inv !== null)
      .map((inv) => ({
        ...inv,
        rendered_billing_preview: renderInvoiceBillingPreview(inv),
      }));
    res.json(list);
  } catch (err) {
    console.error('[GET /api/invoices]', err);
    res.status(500).json({ error: 'Gagal memuat daftar tagihan.' });
  }
});

app.post('/api/invoices/:id/installments', (req, res) => {
  try {
    const invoiceId = Number(req.params.id);
    const invoice = getInvoiceById(invoiceId);
    if (!invoice) {
      res.status(404).json({ error: 'Tagihan tidak ditemukan.' });
      return;
    }

    const remaining = Math.max(0, invoice.amount - invoice.paid_amount);
    const rawAmount = Math.round(Number(req.body?.amount ?? 0));
    const note = String(req.body?.note ?? '').trim();

    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      res.status(400).json({ error: 'Nominal pembayaran harus lebih dari 0.' });
      return;
    }

    const amount = Math.min(rawAmount, remaining > 0 ? remaining : rawAmount);
    const { dateStr, timeStr } = getWibNow();
    const paidAtIso = `${dateStr}T${timeStr}:00+07:00`;
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO installments (invoice_id, amount, paid_at, note, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(invoiceId, amount, paidAtIso, note || 'Cicilan pembayaran', nowIso);

    const updated = recomputeInvoiceTotals(invoiceId);
    res.json({
      ok: true,
      invoice: updated
        ? { ...updated, rendered_billing_preview: renderInvoiceBillingPreview(updated) }
        : null,
    });
  } catch (err) {
    console.error('[POST /api/invoices/:id/installments]', err);
    res.status(500).json({ error: 'Gagal mencatat cicilan.' });
  }
});

app.delete('/api/installments/:id', (req, res) => {
  try {
    const installmentId = Number(req.params.id);
    const row = db.prepare('SELECT invoice_id FROM installments WHERE id = ?').get(installmentId) as
      | { invoice_id: number }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Riwayat cicilan tidak ditemukan.' });
      return;
    }

    db.prepare('DELETE FROM installments WHERE id = ?').run(installmentId);
    const updated = recomputeInvoiceTotals(row.invoice_id);
    res.json({
      ok: true,
      invoice: updated
        ? { ...updated, rendered_billing_preview: renderInvoiceBillingPreview(updated) }
        : null,
    });
  } catch (err) {
    console.error('[DELETE /api/installments/:id]', err);
    res.status(500).json({ error: 'Gagal menghapus cicilan.' });
  }
});

app.post('/api/invoices/:id/pay-full', (req, res) => {
  try {
    const invoiceId = Number(req.params.id);
    const invoice = getInvoiceById(invoiceId);
    if (!invoice) {
      res.status(404).json({ error: 'Tagihan tidak ditemukan.' });
      return;
    }

    const remaining = Math.max(0, invoice.amount - invoice.paid_amount);
    if (remaining <= 0) {
      res.json({ ok: true, invoice });
      return;
    }

    const { dateStr, timeStr } = getWibNow();
    const paidAtIso = `${dateStr}T${timeStr}:00+07:00`;
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO installments (invoice_id, amount, paid_at, note, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(invoiceId, remaining, paidAtIso, 'Pelunasan sisa tagihan', nowIso);

    const updated = recomputeInvoiceTotals(invoiceId);
    res.json({
      ok: true,
      invoice: updated
        ? { ...updated, rendered_billing_preview: renderInvoiceBillingPreview(updated) }
        : null,
    });
  } catch (err) {
    console.error('[POST /api/invoices/:id/pay-full]', err);
    res.status(500).json({ error: 'Gagal melunasi tagihan.' });
  }
});

app.post('/api/invoices/:id/send-wa', async (req, res) => {
  try {
    const invoiceId = Number(req.params.id);
    const invoice = getInvoiceById(invoiceId);
    if (!invoice) {
      res.status(404).json({ error: 'Tagihan tidak ditemukan.' });
      return;
    }

    const customMsg = String(req.body?.message ?? '').trim();
    const message = customMsg || renderInvoiceBillingPreview(invoice);

    const result = await sendFonnteMessage({
      studentId: invoice.student_id,
      studentName: invoice.student_name || 'Murid',
      phone: invoice.student_whatsapp || '',
      message,
      messageType: 'billing_manual',
    });

    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    console.error('[POST /api/invoices/:id/send-wa]', err);
    res.status(500).json({ error: 'Gagal mengirim tagihan WhatsApp.' });
  }
});

// ---------------------------------------------------------------------------
// Settings & WA Logs ("Atur")
// ---------------------------------------------------------------------------
app.get('/api/settings', (_req, res) => {
  try {
    res.json(getPublicSettings());
  } catch (err) {
    console.error('[GET /api/settings]', err);
    res.status(500).json({ error: 'Gagal memuat pengaturan.' });
  }
});

app.put('/api/settings', (req, res) => {
  try {
    const body = req.body as Record<string, unknown>;

    if (body.teacher_name !== undefined) {
      setRawSetting('teacher_name', String(body.teacher_name ?? '').trim());
    }
    if (body.fonnte_token !== undefined) {
      // Only update token when explicitly sent (allow clearing if empty string passed with clear_fonnte_token)
      const tokenVal = String(body.fonnte_token ?? '').trim();
      if (tokenVal.length > 0 || body.clear_fonnte_token === true) {
        setRawSetting('fonnte_token', tokenVal);
      }
    }
    if (body.reminder_enabled !== undefined) {
      setRawSetting('reminder_enabled', body.reminder_enabled ? 'true' : 'false');
    }
    if (body.reminder_time !== undefined) {
      const rt = String(body.reminder_time ?? '').trim();
      if (!/^\d{2}:\d{2}$/.test(rt)) {
        res.status(400).json({ error: 'Jam kirim harus berformat HH:MM.' });
        return;
      }
      setRawSetting('reminder_time', rt);
    }
    if (body.reminder_template !== undefined) {
      setRawSetting('reminder_template', String(body.reminder_template ?? ''));
    }
    if (body.cycle_length !== undefined) {
      const cl = Math.max(1, Math.min(100, Math.round(Number(body.cycle_length))));
      setRawSetting('cycle_length', String(cl));
    }
    if (body.auto_bill_enabled !== undefined) {
      setRawSetting('auto_bill_enabled', body.auto_bill_enabled ? 'true' : 'false');
    }
    if (body.bill_template !== undefined) {
      setRawSetting('bill_template', String(body.bill_template ?? ''));
    }
    if (body.ui_collapsed_sections !== undefined && typeof body.ui_collapsed_sections === 'object') {
      const prevRaw = getRawSetting('ui_collapsed_sections');
      let prevObj: Record<string, boolean> = {};
      try {
        prevObj = JSON.parse(prevRaw) as Record<string, boolean>;
      } catch {
        prevObj = {};
      }
      const nextObj = { ...prevObj, ...(body.ui_collapsed_sections as Record<string, boolean>) };
      setRawSetting('ui_collapsed_sections', JSON.stringify(nextObj));
    }

    res.json(getPublicSettings());
  } catch (err) {
    console.error('[PUT /api/settings]', err);
    res.status(500).json({ error: 'Gagal menyimpan pengaturan.' });
  }
});

app.post('/api/fonnte/test', async (req, res) => {
  try {
    const phone = formatWhatsAppNumber(String(req.body?.phone ?? ''));
    const teacher = getPublicSettings().teacher_name || 'Guru';
    const customMessage = String(req.body?.message ?? '').trim();
    const message =
      customMessage ||
      `Tes koneksi WhatsApp Fonnte dari My Privat berhasil! (Pengirim: ${teacher})`;

    if (!phone) {
      res.status(400).json({ error: 'Nomor WhatsApp tujuan wajib diisi.' });
      return;
    }

    const result = await sendFonnteMessage({
      studentId: null,
      studentName: 'Pesan Tes',
      phone,
      message,
      messageType: 'test',
    });

    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    console.error('[POST /api/fonnte/test]', err);
    res.status(500).json({ error: 'Gagal mengirim pesan tes.' });
  }
});

app.post('/api/reminders/send-today', async (_req, res) => {
  try {
    const summary = await dispatchTodayReminders(true);
    res.json({ ok: true, ...summary });
  } catch (err) {
    console.error('[POST /api/reminders/send-today]', err);
    res.status(500).json({ error: 'Gagal memproses pengiriman pengingat hari ini.' });
  }
});

app.get('/api/wa-logs', (_req, res) => {
  try {
    res.json(getWaLogs(150));
  } catch (err) {
    console.error('[GET /api/wa-logs]', err);
    res.status(500).json({ error: 'Gagal memuat riwayat pesan WA.' });
  }
});

app.delete('/api/wa-logs/:id', (req, res) => {
  try {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM wa_logs WHERE id = ?').run(id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /api/wa-logs/:id]', err);
    res.status(500).json({ error: 'Gagal menghapus riwayat pesan.' });
  }
});

app.delete('/api/wa-logs', (_req, res) => {
  try {
    db.prepare('DELETE FROM wa_logs').run();
    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /api/wa-logs]', err);
    res.status(500).json({ error: 'Gagal menghapus semua riwayat pesan.' });
  }
});

// ---------------------------------------------------------------------------
// Vite Middleware (dev) or Static Assets (production) + Background Scheduler
// ---------------------------------------------------------------------------
async function startServer() {
  startBackgroundScheduler();

  const distPath = path.resolve(process.cwd(), 'dist');
  const isProd =
    (process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start') &&
    fs.existsSync(distPath);

  if (isProd) {
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`My Privat server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
