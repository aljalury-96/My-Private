import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import type {
  CollapsedSectionsState,
  Invoice,
  Installment,
  PublicSettings,
  Schedule,
  Student,
  WaLog,
} from '../src/shared/types.ts';
import { getWibNow } from '../src/shared/types.ts';

const DB_PATH = path.resolve(process.cwd(), 'myprivat.db');

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    days_of_week TEXT NOT NULL DEFAULT '[]',
    lesson_time TEXT NOT NULL,
    rate_per_cycle INTEGER NOT NULL DEFAULT 0,
    custom_reminder_template TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    cycle_count INTEGER NOT NULL DEFAULT 0,
    current_cycle_number INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS schedules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    original_date TEXT NOT NULL,
    original_time TEXT NOT NULL,
    scheduled_date TEXT NOT NULL,
    scheduled_time TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'present', 'holiday')),
    is_rescheduled INTEGER NOT NULL DEFAULT 0,
    rescheduled_from_reason TEXT,
    cycle_number INTEGER,
    meeting_number INTEGER,
    reminder_sent_at TEXT,
    auto_attempted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(student_id, original_date)
  );

  CREATE INDEX IF NOT EXISTS idx_schedules_scheduled_date ON schedules(scheduled_date);
  CREATE INDEX IF NOT EXISTS idx_schedules_student_id ON schedules(student_id);

  CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    cycle_number INTEGER NOT NULL,
    sessions_completed INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    paid_amount INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid')),
    due_date TEXT NOT NULL,
    paid_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_invoices_student_status ON invoices(student_id, status);

  CREATE TABLE IF NOT EXISTS installments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    paid_at TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_installments_invoice_id ON installments(invoice_id);

  CREATE TABLE IF NOT EXISTS wa_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
    student_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    message_type TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
    provider_response TEXT NOT NULL DEFAULT '',
    schedule_id INTEGER REFERENCES schedules(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_wa_logs_created_at ON wa_logs(created_at DESC);
`);

export const DEFAULT_REMINDER_TEMPLATE =
  'Halo {nama}, pengingat les privat hari {hari}, {tanggal} pukul {jam} WIB (pertemuan ke-{pertemuan} dari {siklus}, siklus ke-{siklus_ke}). Sampai jumpa!\n— {guru}';

export const DEFAULT_BILL_TEMPLATE =
  'Halo {nama}, siklus ke-{siklus_ke} ({pertemuan}/{siklus} pertemuan) telah selesai. Total tarif {tarif}, sudah dibayar {dibayar}, sisa tagihan {sisa}. Terima kasih.\n— {guru}';

const DEFAULT_COLLAPSED: CollapsedSectionsState = {
  teacher: false,
  fonnte: false,
  reminder: false,
  cycle_billing: false,
  wa_history: false,
};

const DEFAULT_SETTINGS: Record<string, string> = {
  teacher_name: 'Kak Guru',
  fonnte_token: '',
  reminder_enabled: 'true',
  reminder_time: '07:00',
  reminder_template: DEFAULT_REMINDER_TEMPLATE,
  cycle_length: '8',
  auto_bill_enabled: 'true',
  bill_template: DEFAULT_BILL_TEMPLATE,
  ui_collapsed_sections: JSON.stringify(DEFAULT_COLLAPSED),
};

const insertSettingStmt = db.prepare(
  'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
);
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  insertSettingStmt.run(k, v);
}

export function getRawSetting(key: string): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : (DEFAULT_SETTINGS[key] ?? '');
}

export function setRawSetting(key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

export function getFonnteTokenServer(): string {
  return getRawSetting('fonnte_token').trim();
}

export function getPublicSettings(): PublicSettings {
  const rawToken = getFonnteTokenServer();
  const masked =
    rawToken.length > 4
      ? '••••' + rawToken.slice(-4)
      : rawToken.length > 0
      ? '••••'
      : '';

  let collapsed = DEFAULT_COLLAPSED;
  try {
    const parsed = JSON.parse(getRawSetting('ui_collapsed_sections'));
    collapsed = { ...DEFAULT_COLLAPSED, ...parsed };
  } catch {
    collapsed = DEFAULT_COLLAPSED;
  }

  const cycleLengthNum = parseInt(getRawSetting('cycle_length'), 10);

  return {
    teacher_name: getRawSetting('teacher_name'),
    has_fonnte_token: rawToken.length > 0,
    fonnte_token_masked: masked,
    reminder_enabled: getRawSetting('reminder_enabled') === 'true',
    reminder_time: getRawSetting('reminder_time') || '07:00',
    reminder_template: getRawSetting('reminder_template') || DEFAULT_REMINDER_TEMPLATE,
    cycle_length: Number.isFinite(cycleLengthNum) && cycleLengthNum > 0 ? cycleLengthNum : 8,
    auto_bill_enabled: getRawSetting('auto_bill_enabled') === 'true',
    bill_template: getRawSetting('bill_template') || DEFAULT_BILL_TEMPLATE,
    ui_collapsed_sections: collapsed,
  };
}

export function mapStudentRow(row: Record<string, unknown>): Student {
  let days: number[] = [];
  try {
    const parsed = JSON.parse(String(row.days_of_week ?? '[]'));
    if (Array.isArray(parsed)) {
      days = parsed.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    }
  } catch {
    days = [];
  }

  const unpaidCount = Number(row.unpaid_count ?? 0);
  const unpaidTotal = Number(row.unpaid_total ?? 0);
  const status = (row.status === 'inactive' ? 'inactive' : 'active') as 'active' | 'inactive';

  const computed_status =
    status === 'inactive' ? 'inactive' : unpaidCount > 0 ? 'overdue' : 'active';

  return {
    id: Number(row.id),
    name: String(row.name),
    whatsapp: String(row.whatsapp),
    days_of_week: days,
    lesson_time: String(row.lesson_time),
    rate_per_cycle: Number(row.rate_per_cycle),
    custom_reminder_template: String(row.custom_reminder_template ?? ''),
    notes: String(row.notes ?? ''),
    status,
    cycle_count: Number(row.cycle_count),
    current_cycle_number: Number(row.current_cycle_number),
    unpaid_count: unpaidCount,
    unpaid_total: unpaidTotal,
    computed_status,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function mapScheduleRow(row: Record<string, unknown>): Schedule {
  return {
    id: Number(row.id),
    student_id: Number(row.student_id),
    student_name: row.student_name !== undefined ? String(row.student_name) : undefined,
    student_whatsapp: row.student_whatsapp !== undefined ? String(row.student_whatsapp) : undefined,
    student_status:
      row.student_status !== undefined
        ? (String(row.student_status) as 'active' | 'inactive')
        : undefined,
    student_cycle_count:
      row.student_cycle_count !== undefined ? Number(row.student_cycle_count) : undefined,
    student_current_cycle_number:
      row.student_current_cycle_number !== undefined
        ? Number(row.student_current_cycle_number)
        : undefined,
    student_rate_per_cycle:
      row.student_rate_per_cycle !== undefined ? Number(row.student_rate_per_cycle) : undefined,
    student_custom_reminder_template:
      row.student_custom_reminder_template !== undefined
        ? String(row.student_custom_reminder_template ?? '')
        : undefined,
    original_date: String(row.original_date),
    original_time: String(row.original_time),
    scheduled_date: String(row.scheduled_date),
    scheduled_time: String(row.scheduled_time),
    status: String(row.status) as 'scheduled' | 'present' | 'holiday',
    is_rescheduled: Number(row.is_rescheduled) === 1,
    rescheduled_from_reason:
      row.rescheduled_from_reason != null ? String(row.rescheduled_from_reason) : null,
    cycle_number: row.cycle_number != null ? Number(row.cycle_number) : null,
    meeting_number: row.meeting_number != null ? Number(row.meeting_number) : null,
    reminder_sent_at: row.reminder_sent_at != null ? String(row.reminder_sent_at) : null,
    auto_attempted_at: row.auto_attempted_at != null ? String(row.auto_attempted_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function recomputeInvoiceTotals(invoiceId: number): Invoice | null {
  const invRow = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId) as
    | Record<string, unknown>
    | undefined;
  if (!invRow) return null;

  const agg = db
    .prepare(
      'SELECT COALESCE(SUM(amount), 0) AS total_paid, MAX(paid_at) AS last_paid_at FROM installments WHERE invoice_id = ?'
    )
    .get(invoiceId) as { total_paid: number; last_paid_at: string | null };

  const amount = Number(invRow.amount);
  const paidAmount = Math.max(0, Number(agg.total_paid ?? 0));
  const status = paidAmount >= amount ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
  const paidAt = status === 'paid' ? agg.last_paid_at || new Date().toISOString() : null;
  const nowIso = new Date().toISOString();

  db.prepare(
    'UPDATE invoices SET paid_amount = ?, status = ?, paid_at = ?, updated_at = ? WHERE id = ?'
  ).run(paidAmount, status, paidAt, nowIso, invoiceId);

  return getInvoiceById(invoiceId);
}

export function getInvoiceById(invoiceId: number): Invoice | null {
  const row = db
    .prepare(
      `SELECT i.*, s.name AS student_name, s.whatsapp AS student_whatsapp
       FROM invoices i
       JOIN students s ON s.id = i.student_id
       WHERE i.id = ?`
    )
    .get(invoiceId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const installments = db
    .prepare('SELECT * FROM installments WHERE invoice_id = ? ORDER BY paid_at DESC, id DESC')
    .all(invoiceId) as unknown as Installment[];

  const amount = Number(row.amount);
  const paidAmount = Number(row.paid_amount);

  return {
    id: Number(row.id),
    student_id: Number(row.student_id),
    student_name: String(row.student_name),
    student_whatsapp: String(row.student_whatsapp),
    cycle_number: Number(row.cycle_number),
    sessions_completed: Number(row.sessions_completed),
    amount,
    paid_amount: paidAmount,
    remaining_amount: Math.max(0, amount - paidAmount),
    status: String(row.status) as 'unpaid' | 'partial' | 'paid',
    due_date: String(row.due_date),
    paid_at: row.paid_at != null ? String(row.paid_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    installments,
  };
}

export function getAllStudents(): Student[] {
  const rows = db
    .prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM invoices i WHERE i.student_id = s.id AND i.status IN ('unpaid', 'partial')) AS unpaid_count,
        (SELECT COALESCE(SUM(i.amount - i.paid_amount), 0) FROM invoices i WHERE i.student_id = s.id AND i.status IN ('unpaid', 'partial')) AS unpaid_total
       FROM students s
       ORDER BY CASE WHEN s.status = 'active' THEN 0 ELSE 1 END, s.name COLLATE NOCASE ASC`
    )
    .all() as Record<string, unknown>[];
  return rows.map(mapStudentRow);
}

export function getStudentById(studentId: number): Student | null {
  const row = db
    .prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM invoices i WHERE i.student_id = s.id AND i.status IN ('unpaid', 'partial')) AS unpaid_count,
        (SELECT COALESCE(SUM(i.amount - i.paid_amount), 0) FROM invoices i WHERE i.student_id = s.id AND i.status IN ('unpaid', 'partial')) AS unpaid_total
       FROM students s
       WHERE s.id = ?`
    )
    .get(studentId) as Record<string, unknown> | undefined;
  return row ? mapStudentRow(row) : null;
}

export function getWaLogs(limit = 100): WaLog[] {
  const rows = db
    .prepare('SELECT * FROM wa_logs ORDER BY id DESC LIMIT ?')
    .all(limit) as unknown as WaLog[];
  return rows;
}

export function getWibTimestampIso(): string {
  const { dateStr, timeStr } = getWibNow();
  return `${dateStr}T${timeStr}:00+07:00`;
}
