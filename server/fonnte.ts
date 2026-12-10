import { db, getFonnteTokenServer, getPublicSettings, getStudentById, getInvoiceById } from './db.ts';
import type { Invoice, Schedule, Student, TemplateVariables, WaMessageType } from '../src/shared/types.ts';
import {
  DAY_NAMES_ID,
  formatIndonesianDate,
  formatRupiah,
  formatWhatsAppNumber,
  getWeekdayFromDateStr,
  renderMessageTemplate,
} from '../src/shared/types.ts';

export interface SendWaResult {
  ok: boolean;
  status: 'sent' | 'failed';
  detail: string;
  logId: number;
}

export function buildScheduleTemplateVars(
  student: Student,
  schedule: Pick<Schedule, 'scheduled_date' | 'scheduled_time' | 'status' | 'meeting_number' | 'cycle_number'>
): TemplateVariables {
  const settings = getPublicSettings();
  const wd = getWeekdayFromDateStr(schedule.scheduled_date);
  const nextMeetingNum =
    schedule.status === 'present' && schedule.meeting_number
      ? schedule.meeting_number
      : student.cycle_count + 1;

  const unpaidAgg = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total_amount,
              COALESCE(SUM(paid_amount), 0) AS total_paid
       FROM invoices
       WHERE student_id = ? AND status IN ('unpaid', 'partial')`
    )
    .get(student.id) as { total_amount: number; total_paid: number };

  const unpaidTotal = Math.max(0, Number(unpaidAgg.total_amount ?? 0) - Number(unpaidAgg.total_paid ?? 0));
  const paidDisplay = Number(unpaidAgg.total_paid ?? 0);

  return {
    nama: student.name,
    hari: DAY_NAMES_ID[wd] ?? '',
    tanggal: formatIndonesianDate(schedule.scheduled_date),
    jam: schedule.scheduled_time,
    pertemuan: String(nextMeetingNum),
    siklus: String(settings.cycle_length),
    siklus_ke: String(schedule.cycle_number ?? student.current_cycle_number),
    tarif: formatRupiah(student.rate_per_cycle),
    dibayar: formatRupiah(paidDisplay),
    sisa: formatRupiah(unpaidTotal),
    guru: settings.teacher_name || 'Guru',
  };
}

export function renderScheduleReminderPreview(student: Student, schedule: Schedule): string {
  const settings = getPublicSettings();
  const template =
    student.custom_reminder_template.trim().length > 0
      ? student.custom_reminder_template
      : settings.reminder_template;
  const vars = buildScheduleTemplateVars(student, schedule);
  return renderMessageTemplate(template, vars);
}

export function renderStudentSampleReminder(student: Student, nextSchedule?: Schedule | null): string {
  const settings = getPublicSettings();
  const template =
    student.custom_reminder_template.trim().length > 0
      ? student.custom_reminder_template
      : settings.reminder_template;

  if (nextSchedule) {
    return renderMessageTemplate(template, buildScheduleTemplateVars(student, nextSchedule));
  }

  const firstDay = student.days_of_week[0] ?? 1;
  const vars: TemplateVariables = {
    nama: student.name,
    hari: DAY_NAMES_ID[firstDay] ?? 'Senin',
    tanggal: 'Contoh Tanggal',
    jam: student.lesson_time,
    pertemuan: String(student.cycle_count + 1),
    siklus: String(settings.cycle_length),
    siklus_ke: String(student.current_cycle_number),
    tarif: formatRupiah(student.rate_per_cycle),
    dibayar: formatRupiah(0),
    sisa: formatRupiah(student.unpaid_total ?? 0),
    guru: settings.teacher_name || 'Guru',
  };
  return renderMessageTemplate(template, vars);
}

export function renderInvoiceBillingPreview(invoice: Invoice): string {
  const settings = getPublicSettings();
  const student = getStudentById(invoice.student_id);
  const wd = getWeekdayFromDateStr(invoice.due_date);

  const vars: TemplateVariables = {
    nama: invoice.student_name || student?.name || 'Murid',
    hari: DAY_NAMES_ID[wd] ?? '',
    tanggal: formatIndonesianDate(invoice.due_date),
    jam: student?.lesson_time || '',
    pertemuan: String(invoice.sessions_completed),
    siklus: String(settings.cycle_length),
    siklus_ke: String(invoice.cycle_number),
    tarif: formatRupiah(invoice.amount),
    dibayar: formatRupiah(invoice.paid_amount),
    sisa: formatRupiah(Math.max(0, invoice.amount - invoice.paid_amount)),
    guru: settings.teacher_name || 'Guru',
  };

  return renderMessageTemplate(settings.bill_template, vars);
}

export async function sendFonnteMessage(params: {
  studentId: number | null;
  studentName: string;
  phone: string;
  message: string;
  messageType: WaMessageType;
  scheduleId?: number | null;
}): Promise<SendWaResult> {
  const token = getFonnteTokenServer();
  const formattedPhone = formatWhatsAppNumber(params.phone);
  const nowIso = new Date().toISOString();

  if (!token) {
    const detail = 'Token Fonnte belum diatur di menu Pengaturan.';
    const res = db
      .prepare(
        `INSERT INTO wa_logs (student_id, student_name, phone, message_type, message, status, provider_response, schedule_id, created_at)
         VALUES (?, ?, ?, ?, ?, 'failed', ?, ?, ?)`
      )
      .run(
        params.studentId,
        params.studentName,
        formattedPhone,
        params.messageType,
        params.message,
        detail,
        params.scheduleId ?? null,
        nowIso
      );
    return {
      ok: false,
      status: 'failed',
      detail,
      logId: Number(res.lastInsertRowid),
    };
  }

  if (!formattedPhone) {
    const detail = 'Nomor WhatsApp tujuan tidak valid.';
    const res = db
      .prepare(
        `INSERT INTO wa_logs (student_id, student_name, phone, message_type, message, status, provider_response, schedule_id, created_at)
         VALUES (?, ?, ?, ?, ?, 'failed', ?, ?, ?)`
      )
      .run(
        params.studentId,
        params.studentName,
        params.phone,
        params.messageType,
        params.message,
        detail,
        params.scheduleId ?? null,
        nowIso
      );
    return {
      ok: false,
      status: 'failed',
      detail,
      logId: Number(res.lastInsertRowid),
    };
  }

  let status: 'sent' | 'failed' = 'failed';
  let detail = '';

  try {
    const body = new URLSearchParams();
    body.append('target', formattedPhone);
    body.append('message', params.message);
    body.append('countryCode', '62');

    const response = await fetch('https://api.fonnte.com/send', {
      method: 'POST',
      headers: {
        Authorization: token,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const rawText = await response.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }

    if (response.ok && parsed && parsed.status === true) {
      status = 'sent';
      detail = String(parsed.detail ?? 'Pesan berhasil masuk antrean Fonnte.');
    } else {
      status = 'failed';
      detail = parsed
        ? String(parsed.reason ?? parsed.detail ?? rawText)
        : `HTTP ${response.status}: ${rawText.slice(0, 200)}`;
    }
  } catch (err) {
    status = 'failed';
    detail = err instanceof Error ? err.message : 'Gagal terhubung ke server Fonnte.';
  }

  const insertRes = db
    .prepare(
      `INSERT INTO wa_logs (student_id, student_name, phone, message_type, message, status, provider_response, schedule_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.studentId,
      params.studentName,
      formattedPhone,
      params.messageType,
      params.message,
      status,
      detail,
      params.scheduleId ?? null,
      nowIso
    );

  if (status === 'sent' && params.scheduleId) {
    db.prepare('UPDATE schedules SET reminder_sent_at = ?, updated_at = ? WHERE id = ?').run(
      nowIso,
      nowIso,
      params.scheduleId
    );
  }

  return {
    ok: status === 'sent',
    status,
    detail,
    logId: Number(insertRes.lastInsertRowid),
  };
}

export async function sendAutoBillingForInvoice(invoiceId: number): Promise<SendWaResult | null> {
  const settings = getPublicSettings();
  if (!settings.auto_bill_enabled) return null;

  const invoice = getInvoiceById(invoiceId);
  if (!invoice) return null;

  const message = renderInvoiceBillingPreview(invoice);
  return sendFonnteMessage({
    studentId: invoice.student_id,
    studentName: invoice.student_name || 'Murid',
    phone: invoice.student_whatsapp || '',
    message,
    messageType: 'billing_auto',
  });
}
