export type StudentStatus = 'active' | 'inactive';
export type ComputedStudentStatus = 'active' | 'inactive' | 'overdue';
export type ScheduleStatus = 'scheduled' | 'present' | 'holiday';
export type InvoiceStatus = 'unpaid' | 'partial' | 'paid';
export type WaMessageType =
  | 'reminder_auto'
  | 'reminder_manual'
  | 'billing_auto'
  | 'billing_manual'
  | 'test';

export interface Student {
  id: number;
  name: string;
  whatsapp: string;
  days_of_week: number[]; // 0=Minggu .. 6=Sabtu
  lesson_time: string; // HH:MM
  rate_per_cycle: number;
  custom_reminder_template: string;
  notes: string;
  status: StudentStatus;
  cycle_count: number;
  current_cycle_number: number;
  unpaid_count?: number;
  unpaid_total?: number;
  computed_status?: ComputedStudentStatus;
  created_at: string;
  updated_at: string;
}

export interface Schedule {
  id: number;
  student_id: number;
  student_name?: string;
  student_whatsapp?: string;
  student_status?: StudentStatus;
  student_cycle_count?: number;
  student_current_cycle_number?: number;
  student_rate_per_cycle?: number;
  student_custom_reminder_template?: string;
  original_date: string; // YYYY-MM-DD
  original_time: string; // HH:MM
  scheduled_date: string; // YYYY-MM-DD
  scheduled_time: string; // HH:MM
  status: ScheduleStatus;
  is_rescheduled: boolean;
  rescheduled_from_reason: string | null;
  cycle_number: number | null;
  meeting_number: number | null;
  reminder_sent_at: string | null;
  auto_attempted_at: string | null;
  created_at: string;
  updated_at: string;
  rendered_reminder_preview?: string;
}

export interface Installment {
  id: number;
  invoice_id: number;
  amount: number;
  paid_at: string;
  note: string;
  created_at: string;
}

export interface Invoice {
  id: number;
  student_id: number;
  student_name?: string;
  student_whatsapp?: string;
  cycle_number: number;
  sessions_completed: number;
  amount: number;
  paid_amount: number;
  remaining_amount: number;
  status: InvoiceStatus;
  due_date: string;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
  installments?: Installment[];
  rendered_billing_preview?: string;
}

export interface WaLog {
  id: number;
  student_id: number | null;
  student_name: string;
  phone: string;
  message_type: WaMessageType;
  message: string;
  status: 'sent' | 'failed';
  provider_response: string;
  schedule_id: number | null;
  created_at: string;
}

export interface CollapsedSectionsState {
  teacher: boolean;
  fonnte: boolean;
  reminder: boolean;
  cycle_billing: boolean;
  wa_history: boolean;
}

export interface PublicSettings {
  teacher_name: string;
  has_fonnte_token: boolean;
  fonnte_token_masked: string;
  reminder_enabled: boolean;
  reminder_time: string;
  reminder_template: string;
  cycle_length: number;
  auto_bill_enabled: boolean;
  bill_template: string;
  ui_collapsed_sections: CollapsedSectionsState;
}

export interface DashboardSummary {
  today_wib: string;
  current_time_wib: string;
  has_fonnte_token: boolean;
  cycle_length: number;
  metrics: {
    active_students: number;
    monthly_attendance: number;
    unpaid_invoices_count: number;
    monthly_income: number;
    total_arrears: number;
  };
  today_schedules: Schedule[];
  today_moved_away: Schedule[];
  near_completion_students: Array<Student & { remaining_meetings: number }>;
  upcoming_7_days: Schedule[];
}

export interface TemplateVariables {
  nama: string;
  hari: string;
  tanggal: string;
  jam: string;
  pertemuan: string;
  siklus: string;
  siklus_ke: string;
  tarif: string;
  dibayar: string;
  sisa: string;
  guru: string;
}

export const DAY_NAMES_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

export const DAY_SHORT_NAMES_ID = [
  'Min',
  'Sen',
  'Sel',
  'Rab',
  'Kam',
  'Jum',
  'Sab',
] as const;

export const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export const TEMPLATE_PLACEHOLDERS = [
  { key: '{nama}', label: 'Nama Murid' },
  { key: '{hari}', label: 'Hari Les' },
  { key: '{tanggal}', label: 'Tanggal Les' },
  { key: '{jam}', label: 'Jam Les' },
  { key: '{pertemuan}', label: 'Pertemuan Ke' },
  { key: '{siklus}', label: 'Total Siklus' },
  { key: '{siklus_ke}', label: 'Siklus Ke' },
  { key: '{tarif}', label: 'Tarif Siklus' },
  { key: '{dibayar}', label: 'Sudah Dibayar' },
  { key: '{sisa}', label: 'Sisa Tagihan' },
  { key: '{guru}', label: 'Nama Guru' },
] as const;

export function formatWhatsAppNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('08')) {
    return '62' + digits.slice(1);
  }
  if (digits.startsWith('0')) {
    return '62' + digits.slice(1);
  }
  if (digits.startsWith('8')) {
    return '62' + digits;
  }
  return digits;
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function getWibNow(): { dateStr: string; timeStr: string; monthStr: string } {
  const now = new Date();
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const dateStr = dateFmt.format(now); // YYYY-MM-DD
  const rawTime = timeFmt.format(now); // HH:MM (or 24:xx edge case)
  const timeStr = rawTime.startsWith('24:') ? '00:' + rawTime.slice(3) : rawTime;
  return {
    dateStr,
    timeStr,
    monthStr: dateStr.slice(0, 7),
  };
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getWeekdayFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function formatIndonesianDate(dateStr: string): string {
  if (!dateStr || !dateStr.includes('-')) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return `${d} ${MONTH_SHORT_ID[m - 1]} ${y}`;
}

export function formatIndonesianFullDate(dateStr: string): string {
  if (!dateStr || !dateStr.includes('-')) return dateStr;
  const wd = getWeekdayFromDateStr(dateStr);
  return `${DAY_NAMES_ID[wd]}, ${formatIndonesianDate(dateStr)}`;
}

export function renderMessageTemplate(template: string, vars: TemplateVariables): string {
  return template
    .replaceAll('{nama}', vars.nama)
    .replaceAll('{hari}', vars.hari)
    .replaceAll('{tanggal}', vars.tanggal)
    .replaceAll('{jam}', vars.jam)
    .replaceAll('{pertemuan}', vars.pertemuan)
    .replaceAll('{siklus}', vars.siklus)
    .replaceAll('{siklus_ke}', vars.siklus_ke)
    .replaceAll('{tarif}', vars.tarif)
    .replaceAll('{dibayar}', vars.dibayar)
    .replaceAll('{sisa}', vars.sisa)
    .replaceAll('{guru}', vars.guru);
}
