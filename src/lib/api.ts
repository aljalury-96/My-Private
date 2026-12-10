import type {
  CollapsedSectionsState,
  DashboardSummary,
  Invoice,
  PublicSettings,
  Schedule,
  Student,
  WaLog,
} from '../shared/types.ts';
import { localStore } from './localStore.ts';

let staticFallbackActive = false;

export function isStaticFallbackMode(): boolean {
  return staticFallbackActive;
}

async function request<T>(
  url: string,
  options: RequestInit | undefined,
  fallbackFn: () => T | Promise<T>
): Promise<T> {
  if (staticFallbackActive) {
    return fallbackFn();
  }

  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers ?? {}),
      },
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    // If deployed as static site (GitHub Pages / Netlify / Vercel static / vite preview),
    // /api/* either returns 404/405 or falls back to index.html (text/html).
    if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
      staticFallbackActive = true;
      return fallbackFn();
    }

    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (!res.ok) {
      const errObj = data as { error?: string; detail?: string } | null;
      throw new Error(errObj?.error || errObj?.detail || `Permintaan gagal (${res.status})`);
    }

    return data as T;
  } catch (err) {
    // Only fall back on network errors if we haven't confirmed a live backend error
    if (err instanceof TypeError) {
      staticFallbackActive = true;
      return fallbackFn();
    }
    throw err;
  }
}

export interface StudentDetailResponse {
  student: Student;
  schedules: Schedule[];
  invoices: Invoice[];
  sample_reminder: string;
}

export interface PresentResponse {
  ok: boolean;
  cycleCompleted: boolean;
  cycleLength: number;
  student: Student;
  scheduleId: number;
}

export const api = {
  getDashboard: () =>
    request<DashboardSummary>('./api/dashboard', undefined, () => localStore.getDashboard()),

  getStudents: () =>
    request<Student[]>('./api/students', undefined, () => localStore.getStudents()),

  getStudentDetail: (id: number) =>
    request<StudentDetailResponse>(`./api/students/${id}`, undefined, () =>
      localStore.getStudentDetail(id)
    ),

  createStudent: (payload: {
    name: string;
    whatsapp: string;
    days_of_week: number[];
    lesson_time: string;
    rate_per_cycle: number;
    custom_reminder_template: string;
    notes: string;
  }) =>
    request<Student>(
      './api/students',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      () => localStore.createStudent(payload)
    ),

  updateStudent: (
    id: number,
    payload: {
      name: string;
      whatsapp: string;
      days_of_week: number[];
      lesson_time: string;
      rate_per_cycle: number;
      custom_reminder_template: string;
      notes: string;
    }
  ) =>
    request<Student>(
      `./api/students/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      () => localStore.updateStudent(id, payload)
    ),

  toggleStudentStatus: (id: number, status: 'active' | 'inactive') =>
    request<Student>(
      `./api/students/${id}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
      () => localStore.toggleStudentStatus(id, status)
    ),

  deleteStudent: (id: number) =>
    request<{ ok: boolean }>(`./api/students/${id}`, { method: 'DELETE' }, () =>
      localStore.deleteStudent(id)
    ),

  markSchedulePresent: (scheduleId: number) =>
    request<PresentResponse>(`./api/schedules/${scheduleId}/present`, { method: 'POST' }, () =>
      localStore.markSchedulePresent(scheduleId)
    ),

  completeStudentCycle: (studentId: number, paymentStatus: 'paid' | 'unpaid') =>
    request<{
      ok: boolean;
      invoice: Invoice;
      student: Student;
      autoBillResult: { ok: boolean; detail: string } | null;
    }>(
      `./api/students/${studentId}/complete-cycle`,
      {
        method: 'POST',
        body: JSON.stringify({ paymentStatus }),
      },
      () => localStore.completeStudentCycle(studentId, paymentStatus)
    ),

  markScheduleHoliday: (scheduleId: number) =>
    request<{ ok: boolean }>(
      `./api/schedules/${scheduleId}/absent-holiday`,
      { method: 'POST' },
      () => localStore.markScheduleHoliday(scheduleId)
    ),

  rescheduleSchedule: (
    scheduleId: number,
    payload: { date: string; time: string; reason?: 'absent_replacement' | 'manual_reschedule' }
  ) =>
    request<{ ok: boolean }>(
      `./api/schedules/${scheduleId}/reschedule`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      () => localStore.rescheduleSchedule(scheduleId, payload)
    ),

  undoSchedule: (scheduleId: number) =>
    request<{ ok: boolean; student: Student }>(
      `./api/schedules/${scheduleId}/undo`,
      { method: 'POST' },
      () => localStore.undoSchedule(scheduleId)
    ),

  sendScheduleWa: (scheduleId: number, message: string) =>
    request<{ ok: boolean; status: string; detail: string }>(
      `./api/schedules/${scheduleId}/send-wa`,
      {
        method: 'POST',
        body: JSON.stringify({ message }),
      },
      () => localStore.sendScheduleWa(scheduleId, message)
    ),

  getInvoices: () =>
    request<Invoice[]>('./api/invoices', undefined, () => localStore.getInvoices()),

  addInstallment: (invoiceId: number, amount: number, note: string) =>
    request<{ ok: boolean; invoice: Invoice }>(
      `./api/invoices/${invoiceId}/installments`,
      {
        method: 'POST',
        body: JSON.stringify({ amount, note }),
      },
      () => localStore.addInstallment(invoiceId, amount, note)
    ),

  deleteInstallment: (installmentId: number) =>
    request<{ ok: boolean; invoice: Invoice }>(
      `./api/installments/${installmentId}`,
      { method: 'DELETE' },
      () => localStore.deleteInstallment(installmentId)
    ),

  payFullInvoice: (invoiceId: number) =>
    request<{ ok: boolean; invoice: Invoice }>(
      `./api/invoices/${invoiceId}/pay-full`,
      { method: 'POST' },
      () => localStore.payFullInvoice(invoiceId)
    ),

  sendInvoiceWa: (invoiceId: number, message: string) =>
    request<{ ok: boolean; status: string; detail: string }>(
      `./api/invoices/${invoiceId}/send-wa`,
      {
        method: 'POST',
        body: JSON.stringify({ message }),
      },
      () => localStore.sendInvoiceWa(invoiceId, message)
    ),

  getSettings: () =>
    request<PublicSettings>('./api/settings', undefined, () => localStore.getSettings()),

  updateSettings: (payload: {
    teacher_name?: string;
    fonnte_token?: string;
    clear_fonnte_token?: boolean;
    reminder_enabled?: boolean;
    reminder_time?: string;
    reminder_template?: string;
    cycle_length?: number;
    auto_bill_enabled?: boolean;
    bill_template?: string;
    ui_collapsed_sections?: Partial<CollapsedSectionsState>;
  }) =>
    request<PublicSettings>(
      './api/settings',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      () => localStore.updateSettings(payload)
    ),

  testFonnte: (phone: string, message?: string) =>
    request<{ ok: boolean; detail: string }>(
      './api/fonnte/test',
      {
        method: 'POST',
        body: JSON.stringify({ phone, message }),
      },
      () => localStore.testFonnte(phone, message)
    ),

  sendTodayRemindersNow: () =>
    request<{
      ok: boolean;
      totalTargeted: number;
      sentCount: number;
      failedCount: number;
      skippedAlreadySent: number;
    }>('./api/reminders/send-today', { method: 'POST' }, () =>
      localStore.sendTodayRemindersNow()
    ),

  getWaLogs: () => request<WaLog[]>('./api/wa-logs', undefined, () => localStore.getWaLogs()),

  deleteWaLog: (id: number) =>
    request<{ ok: boolean }>(`./api/wa-logs/${id}`, { method: 'DELETE' }, () =>
      localStore.deleteWaLog(id)
    ),

  clearWaLogs: () =>
    request<{ ok: boolean }>('./api/wa-logs', { method: 'DELETE' }, () =>
      localStore.clearWaLogs()
    ),
};
