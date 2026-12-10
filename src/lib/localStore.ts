import type {
  CollapsedSectionsState,
  DashboardSummary,
  Installment,
  Invoice,
  PublicSettings,
  Schedule,
  Student,
  TemplateVariables,
  WaLog,
  WaMessageType,
} from '../shared/types.ts';
import {
  DAY_NAMES_ID,
  addDaysToDateStr,
  formatIndonesianDate,
  formatRupiah,
  formatWhatsAppNumber,
  getWeekdayFromDateStr,
  getWibNow,
  renderMessageTemplate,
} from '../shared/types.ts';

const STORAGE_KEY = 'myprivat_static_store_v1';

const DEFAULT_REMINDER_TEMPLATE =
  'Halo {nama}, pengingat les privat hari {hari}, {tanggal} pukul {jam} WIB (pertemuan ke-{pertemuan} dari {siklus}, siklus ke-{siklus_ke}). Sampai jumpa!\n— {guru}';

const DEFAULT_BILL_TEMPLATE =
  'Halo {nama}, siklus ke-{siklus_ke} ({pertemuan}/{siklus} pertemuan) telah selesai. Total tarif {tarif}, sudah dibayar {dibayar}, sisa tagihan {sisa}. Terima kasih.\n— {guru}';

const DEFAULT_COLLAPSED: CollapsedSectionsState = {
  teacher: false,
  fonnte: false,
  reminder: false,
  cycle_billing: false,
  wa_history: false,
};

interface StoredSettings {
  teacher_name: string;
  fonnte_token: string;
  reminder_enabled: boolean;
  reminder_time: string;
  reminder_template: string;
  cycle_length: number;
  auto_bill_enabled: boolean;
  bill_template: string;
  ui_collapsed_sections: CollapsedSectionsState;
}

interface LocalDbState {
  nextIds: {
    student: number;
    schedule: number;
    invoice: number;
    installment: number;
    waLog: number;
  };
  settings: StoredSettings;
  students: Student[];
  schedules: Schedule[];
  invoices: Invoice[];
  installments: Installment[];
  waLogs: WaLog[];
}

function defaultState(): LocalDbState {
  return {
    nextIds: { student: 1, schedule: 1, invoice: 1, installment: 1, waLog: 1 },
    settings: {
      teacher_name: 'Kak Guru',
      fonnte_token: '',
      reminder_enabled: true,
      reminder_time: '07:00',
      reminder_template: DEFAULT_REMINDER_TEMPLATE,
      cycle_length: 8,
      auto_bill_enabled: true,
      bill_template: DEFAULT_BILL_TEMPLATE,
      ui_collapsed_sections: { ...DEFAULT_COLLAPSED },
    },
    students: [],
    schedules: [],
    invoices: [],
    installments: [],
    waLogs: [],
  };
}

function loadState(): LocalDbState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as Partial<LocalDbState>;
    const def = defaultState();
    return {
      nextIds: { ...def.nextIds, ...(parsed.nextIds ?? {}) },
      settings: {
        ...def.settings,
        ...(parsed.settings ?? {}),
        ui_collapsed_sections: {
          ...DEFAULT_COLLAPSED,
          ...(parsed.settings?.ui_collapsed_sections ?? {}),
        },
      },
      students: Array.isArray(parsed.students) ? parsed.students : [],
      schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
      installments: Array.isArray(parsed.installments) ? parsed.installments : [],
      waLogs: Array.isArray(parsed.waLogs) ? parsed.waLogs : [],
    };
  } catch {
    return defaultState();
  }
}

function saveState(state: LocalDbState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function toPublicSettings(s: StoredSettings): PublicSettings {
  const token = s.fonnte_token.trim();
  const masked =
    token.length > 4 ? '••••' + token.slice(-4) : token.length > 0 ? '••••' : '';
  return {
    teacher_name: s.teacher_name,
    has_fonnte_token: token.length > 0,
    fonnte_token_masked: masked,
    reminder_enabled: s.reminder_enabled,
    reminder_time: s.reminder_time || '07:00',
    reminder_template: s.reminder_template || DEFAULT_REMINDER_TEMPLATE,
    cycle_length: s.cycle_length > 0 ? s.cycle_length : 8,
    auto_bill_enabled: s.auto_bill_enabled,
    bill_template: s.bill_template || DEFAULT_BILL_TEMPLATE,
    ui_collapsed_sections: s.ui_collapsed_sections,
  };
}

function enrichStudent(state: LocalDbState, st: Student): Student {
  const unpaid = state.invoices.filter(
    (inv) => inv.student_id === st.id && (inv.status === 'unpaid' || inv.status === 'partial')
  );
  const unpaidTotal = unpaid.reduce(
    (sum, inv) => sum + Math.max(0, inv.amount - inv.paid_amount),
    0
  );
  return {
    ...st,
    unpaid_count: unpaid.length,
    unpaid_total: unpaidTotal,
    computed_status:
      st.status === 'inactive' ? 'inactive' : unpaid.length > 0 ? 'overdue' : 'active',
  };
}

function buildVarsForSchedule(
  state: LocalDbState,
  student: Student,
  sched: Schedule
): TemplateVariables {
  const wd = getWeekdayFromDateStr(sched.scheduled_date);
  const nextMeetingNum =
    sched.status === 'present' && sched.meeting_number
      ? sched.meeting_number
      : student.cycle_count + 1;

  const unpaid = state.invoices.filter(
    (i) => i.student_id === student.id && (i.status === 'unpaid' || i.status === 'partial')
  );
  const paidDisplay = unpaid.reduce((s, i) => s + i.paid_amount, 0);
  const sisaDisplay = unpaid.reduce((s, i) => s + Math.max(0, i.amount - i.paid_amount), 0);

  return {
    nama: student.name,
    hari: DAY_NAMES_ID[wd] ?? '',
    tanggal: formatIndonesianDate(sched.scheduled_date),
    jam: sched.scheduled_time,
    pertemuan: String(nextMeetingNum),
    siklus: String(state.settings.cycle_length),
    siklus_ke: String(sched.cycle_number ?? student.current_cycle_number),
    tarif: formatRupiah(student.rate_per_cycle),
    dibayar: formatRupiah(paidDisplay),
    sisa: formatRupiah(sisaDisplay),
    guru: state.settings.teacher_name || 'Guru',
  };
}

function enrichSchedule(state: LocalDbState, sched: Schedule): Schedule {
  const st = state.students.find((s) => s.id === sched.student_id);
  if (!st) return sched;
  const tpl =
    st.custom_reminder_template.trim().length > 0
      ? st.custom_reminder_template
      : state.settings.reminder_template;
  return {
    ...sched,
    student_name: st.name,
    student_whatsapp: st.whatsapp,
    student_status: st.status,
    student_cycle_count: st.cycle_count,
    student_current_cycle_number: st.current_cycle_number,
    student_rate_per_cycle: st.rate_per_cycle,
    student_custom_reminder_template: st.custom_reminder_template,
    rendered_reminder_preview: renderMessageTemplate(tpl, buildVarsForSchedule(state, st, sched)),
  };
}

function enrichInvoice(state: LocalDbState, inv: Invoice): Invoice {
  const st = state.students.find((s) => s.id === inv.student_id);
  const installments = state.installments
    .filter((ins) => ins.invoice_id === inv.id)
    .sort((a, b) => b.id - a.id);

  const wd = getWeekdayFromDateStr(inv.due_date);
  const vars: TemplateVariables = {
    nama: st?.name || 'Murid',
    hari: DAY_NAMES_ID[wd] ?? '',
    tanggal: formatIndonesianDate(inv.due_date),
    jam: st?.lesson_time || '',
    pertemuan: String(inv.sessions_completed),
    siklus: String(state.settings.cycle_length),
    siklus_ke: String(inv.cycle_number),
    tarif: formatRupiah(inv.amount),
    dibayar: formatRupiah(inv.paid_amount),
    sisa: formatRupiah(Math.max(0, inv.amount - inv.paid_amount)),
    guru: state.settings.teacher_name || 'Guru',
  };

  return {
    ...inv,
    student_name: st?.name || 'Murid',
    student_whatsapp: st?.whatsapp || '',
    remaining_amount: Math.max(0, inv.amount - inv.paid_amount),
    installments,
    rendered_billing_preview: renderMessageTemplate(state.settings.bill_template, vars),
  };
}

function syncSchedulesWindow(state: LocalDbState, daysAhead = 14): boolean {
  const { dateStr: todayWib } = getWibNow();
  const nowIso = new Date().toISOString();
  let changed = false;

  for (const student of state.students) {
    if (student.status !== 'active' || !student.days_of_week.length) continue;
    for (let offset = 0; offset <= daysAhead; offset++) {
      const targetDate = addDaysToDateStr(todayWib, offset);
      const wd = getWeekdayFromDateStr(targetDate);
      if (!student.days_of_week.includes(wd)) continue;

      const exists = state.schedules.some(
        (sc) => sc.student_id === student.id && sc.original_date === targetDate
      );
      if (!exists) {
        state.schedules.push({
          id: state.nextIds.schedule++,
          student_id: student.id,
          original_date: targetDate,
          original_time: student.lesson_time,
          scheduled_date: targetDate,
          scheduled_time: student.lesson_time,
          status: 'scheduled',
          is_rescheduled: false,
          rescheduled_from_reason: null,
          cycle_number: null,
          meeting_number: null,
          reminder_sent_at: null,
          auto_attempted_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
        changed = true;
      }
    }
  }
  return changed;
}

function resyncStudentFutureSchedules(state: LocalDbState, student: Student): void {
  const { dateStr: todayWib } = getWibNow();
  const nowIso = new Date().toISOString();

  state.schedules = state.schedules.filter((sc) => {
    if (
      sc.student_id === student.id &&
      sc.original_date >= todayWib &&
      sc.status === 'scheduled' &&
      !sc.is_rescheduled
    ) {
      const wd = getWeekdayFromDateStr(sc.original_date);
      if (student.status !== 'active' || !student.days_of_week.includes(wd)) {
        return false;
      }
      if (sc.scheduled_time !== student.lesson_time) {
        sc.original_time = student.lesson_time;
        sc.scheduled_time = student.lesson_time;
        sc.updated_at = nowIso;
      }
    }
    return true;
  });

  syncSchedulesWindow(state, 14);
}

function recomputeInvoice(state: LocalDbState, invoiceId: number): Invoice | null {
  const inv = state.invoices.find((i) => i.id === invoiceId);
  if (!inv) return null;
  const insts = state.installments.filter((x) => x.invoice_id === invoiceId);
  const totalPaid = insts.reduce((s, x) => s + x.amount, 0);
  const lastPaid = insts.length > 0 ? insts[insts.length - 1].paid_at : null;

  inv.paid_amount = Math.max(0, totalPaid);
  inv.remaining_amount = Math.max(0, inv.amount - inv.paid_amount);
  inv.status =
    inv.paid_amount >= inv.amount ? 'paid' : inv.paid_amount > 0 ? 'partial' : 'unpaid';
  inv.paid_at = inv.status === 'paid' ? lastPaid || new Date().toISOString() : null;
  inv.updated_at = new Date().toISOString();
  return enrichInvoice(state, inv);
}

async function sendFonnteFromBrowser(
  state: LocalDbState,
  params: {
    studentId: number | null;
    studentName: string;
    phone: string;
    message: string;
    messageType: WaMessageType;
    scheduleId?: number | null;
  }
) {
  const token = state.settings.fonnte_token.trim();
  const formattedPhone = formatWhatsAppNumber(params.phone);
  const nowIso = new Date().toISOString();

  let status: 'sent' | 'failed' = 'failed';
  let detail = '';

  if (!token) {
    detail = 'Token Fonnte belum diatur di menu Pengaturan.';
  } else if (!formattedPhone) {
    detail = 'Nomor WhatsApp tujuan tidak valid.';
  } else {
    try {
      const body = new URLSearchParams();
      body.append('target', formattedPhone);
      body.append('message', params.message);
      body.append('countryCode', '62');

      const resp = await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: token,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
      const text = await resp.text();
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
      if (resp.ok && parsed && parsed.status === true) {
        status = 'sent';
        detail = String(parsed.detail ?? 'Pesan berhasil dikirim via Fonnte.');
      } else {
        detail = parsed
          ? String(parsed.reason ?? parsed.detail ?? text)
          : `HTTP ${resp.status}: ${text.slice(0, 150)}`;
      }
    } catch {
      detail = 'Pengiriman otomatis dari browser dibatasi CORS. Gunakan tombol "Buka wa.me" atau jalankan server Node.';
    }
  }

  state.waLogs.unshift({
    id: state.nextIds.waLog++,
    student_id: params.studentId,
    student_name: params.studentName,
    phone: formattedPhone || params.phone,
    message_type: params.messageType,
    message: params.message,
    status,
    provider_response: detail,
    schedule_id: params.scheduleId ?? null,
    created_at: nowIso,
  });

  if (status === 'sent' && params.scheduleId) {
    const sc = state.schedules.find((s) => s.id === params.scheduleId);
    if (sc) {
      sc.reminder_sent_at = nowIso;
      sc.updated_at = nowIso;
    }
  }
  saveState(state);

  return { ok: status === 'sent', status, detail };
}

export const localStore = {
  getDashboard(): DashboardSummary {
    const state = loadState();
    if (syncSchedulesWindow(state, 14)) {
      saveState(state);
    }

    const { dateStr: todayWib, timeStr: currentTimeWib, monthStr } = getWibNow();
    const activeStudents = state.students.filter((s) => s.status === 'active');

    const monthlyAttendance = state.schedules.filter(
      (sc) => sc.status === 'present' && sc.scheduled_date.startsWith(monthStr)
    ).length;

    const unpaidInvoices = state.invoices.filter(
      (i) => i.status === 'unpaid' || i.status === 'partial'
    );
    const totalArrears = unpaidInvoices.reduce(
      (sum, i) => sum + Math.max(0, i.amount - i.paid_amount),
      0
    );
    const monthlyIncome = state.installments
      .filter((ins) => ins.paid_at.startsWith(monthStr))
      .reduce((sum, ins) => sum + ins.amount, 0);

    const todaySchedules = state.schedules
      .filter((sc) => {
        if (sc.scheduled_date !== todayWib) return false;
        const st = state.students.find((s) => s.id === sc.student_id);
        return st && (st.status === 'active' || sc.status !== 'scheduled');
      })
      .map((sc) => enrichSchedule(state, sc))
      .sort((a, b) => a.scheduled_time.localeCompare(b.scheduled_time));

    const todayMovedAway = state.schedules
      .filter(
        (sc) =>
          sc.original_date === todayWib && sc.scheduled_date !== todayWib && sc.is_rescheduled
      )
      .map((sc) => enrichSchedule(state, sc));

    const tomorrowWib = addDaysToDateStr(todayWib, 1);
    const sevenDaysAheadWib = addDaysToDateStr(todayWib, 7);
    const upcoming7Days = state.schedules
      .filter((sc) => {
        if (sc.scheduled_date < tomorrowWib || sc.scheduled_date > sevenDaysAheadWib) return false;
        if (sc.status !== 'scheduled') return false;
        const st = state.students.find((s) => s.id === sc.student_id);
        return st?.status === 'active';
      })
      .map((sc) => enrichSchedule(state, sc))
      .sort((a, b) =>
        `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(
          `${b.scheduled_date} ${b.scheduled_time}`
        )
      );

    const nearCompletion = activeStudents
      .map((s) => ({
        ...enrichStudent(state, s),
        remaining_meetings: Math.max(0, state.settings.cycle_length - s.cycle_count),
      }))
      .filter((s) => s.remaining_meetings >= 1 && s.remaining_meetings <= 2)
      .sort((a, b) => a.remaining_meetings - b.remaining_meetings);

    return {
      today_wib: todayWib,
      current_time_wib: currentTimeWib,
      has_fonnte_token: state.settings.fonnte_token.trim().length > 0,
      cycle_length: state.settings.cycle_length,
      metrics: {
        active_students: activeStudents.length,
        monthly_attendance: monthlyAttendance,
        unpaid_invoices_count: unpaidInvoices.length,
        monthly_income: monthlyIncome,
        total_arrears: totalArrears,
      },
      today_schedules: todaySchedules,
      today_moved_away: todayMovedAway,
      near_completion_students: nearCompletion,
      upcoming_7_days: upcoming7Days,
    };
  },

  getStudents(): Student[] {
    const state = loadState();
    return state.students
      .map((s) => enrichStudent(state, s))
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return a.name.localeCompare(b.name, 'id');
      });
  },

  getStudentDetail(id: number) {
    const state = loadState();
    if (syncSchedulesWindow(state, 14)) {
      saveState(state);
    }
    const raw = state.students.find((s) => s.id === id);
    if (!raw) throw new Error('Murid tidak ditemukan.');
    const student = enrichStudent(state, raw);

    const schedules = state.schedules
      .filter((sc) => sc.student_id === id)
      .map((sc) => enrichSchedule(state, sc))
      .sort((a, b) =>
        `${b.scheduled_date} ${b.scheduled_time}`.localeCompare(
          `${a.scheduled_date} ${a.scheduled_time}`
        )
      );

    const invoices = state.invoices
      .filter((i) => i.student_id === id)
      .sort((a, b) => b.id - a.id)
      .map((i) => enrichInvoice(state, i));

    const { dateStr: todayWib } = getWibNow();
    const nextUpcoming =
      schedules
        .filter((sc) => sc.scheduled_date >= todayWib && sc.status === 'scheduled')
        .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))[0] ?? null;

    let sampleReminder = '';
    if (nextUpcoming?.rendered_reminder_preview) {
      sampleReminder = nextUpcoming.rendered_reminder_preview;
    } else {
      const tpl =
        student.custom_reminder_template.trim() || state.settings.reminder_template;
      const firstDay = student.days_of_week[0] ?? 1;
      sampleReminder = renderMessageTemplate(tpl, {
        nama: student.name,
        hari: DAY_NAMES_ID[firstDay] ?? 'Senin',
        tanggal: 'Contoh Tanggal',
        jam: student.lesson_time,
        pertemuan: String(student.cycle_count + 1),
        siklus: String(state.settings.cycle_length),
        siklus_ke: String(student.current_cycle_number),
        tarif: formatRupiah(student.rate_per_cycle),
        dibayar: formatRupiah(0),
        sisa: formatRupiah(student.unpaid_total ?? 0),
        guru: state.settings.teacher_name || 'Guru',
      });
    }

    return { student, schedules, invoices, sample_reminder: sampleReminder };
  },

  createStudent(payload: {
    name: string;
    whatsapp: string;
    days_of_week: number[];
    lesson_time: string;
    rate_per_cycle: number;
    custom_reminder_template: string;
    notes: string;
  }): Student {
    const state = loadState();
    const nowIso = new Date().toISOString();
    const student: Student = {
      id: state.nextIds.student++,
      name: payload.name.trim(),
      whatsapp: formatWhatsAppNumber(payload.whatsapp),
      days_of_week: payload.days_of_week,
      lesson_time: payload.lesson_time,
      rate_per_cycle: Math.max(0, Math.round(payload.rate_per_cycle)),
      custom_reminder_template: payload.custom_reminder_template.trim(),
      notes: payload.notes.trim(),
      status: 'active',
      cycle_count: 0,
      current_cycle_number: 1,
      created_at: nowIso,
      updated_at: nowIso,
    };
    state.students.push(student);
    syncSchedulesWindow(state, 14);
    saveState(state);
    return enrichStudent(state, student);
  },

  updateStudent(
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
  ): Student {
    const state = loadState();
    const student = state.students.find((s) => s.id === id);
    if (!student) throw new Error('Murid tidak ditemukan.');

    student.name = payload.name.trim();
    student.whatsapp = formatWhatsAppNumber(payload.whatsapp);
    student.days_of_week = payload.days_of_week;
    student.lesson_time = payload.lesson_time;
    student.rate_per_cycle = Math.max(0, Math.round(payload.rate_per_cycle));
    student.custom_reminder_template = payload.custom_reminder_template.trim();
    student.notes = payload.notes.trim();
    student.updated_at = new Date().toISOString();

    resyncStudentFutureSchedules(state, student);
    saveState(state);
    return enrichStudent(state, student);
  },

  toggleStudentStatus(id: number, status: 'active' | 'inactive'): Student {
    const state = loadState();
    const student = state.students.find((s) => s.id === id);
    if (!student) throw new Error('Murid tidak ditemukan.');
    student.status = status;
    student.updated_at = new Date().toISOString();
    resyncStudentFutureSchedules(state, student);
    saveState(state);
    return enrichStudent(state, student);
  },

  deleteStudent(id: number) {
    const state = loadState();
    state.students = state.students.filter((s) => s.id !== id);
    state.schedules = state.schedules.filter((sc) => sc.student_id !== id);
    const invIds = new Set(
      state.invoices.filter((i) => i.student_id === id).map((i) => i.id)
    );
    state.invoices = state.invoices.filter((i) => i.student_id !== id);
    state.installments = state.installments.filter((ins) => !invIds.has(ins.invoice_id));
    saveState(state);
    return { ok: true };
  },

  markSchedulePresent(scheduleId: number) {
    const state = loadState();
    const sched = state.schedules.find((s) => s.id === scheduleId);
    if (!sched) throw new Error('Jadwal tidak ditemukan.');
    const student = state.students.find((s) => s.id === sched.student_id);
    if (!student) throw new Error('Murid tidak ditemukan.');

    const nowIso = new Date().toISOString();
    const newCount = student.cycle_count + 1;
    sched.status = 'present';
    sched.cycle_number = student.current_cycle_number;
    sched.meeting_number = newCount;
    sched.updated_at = nowIso;

    student.cycle_count = newCount;
    student.updated_at = nowIso;

    saveState(state);
    return {
      ok: true,
      cycleCompleted: newCount >= state.settings.cycle_length,
      cycleLength: state.settings.cycle_length,
      student: enrichStudent(state, student),
      scheduleId,
    };
  },

  async completeStudentCycle(studentId: number, paymentStatus: 'paid' | 'unpaid') {
    const state = loadState();
    const student = state.students.find((s) => s.id === studentId);
    if (!student) throw new Error('Murid tidak ditemukan.');

    const { dateStr: todayWib } = getWibNow();
    const nowIso = new Date().toISOString();
    const sessionsCompleted =
      student.cycle_count > 0 ? student.cycle_count : state.settings.cycle_length;

    const inv: Invoice = {
      id: state.nextIds.invoice++,
      student_id: student.id,
      cycle_number: student.current_cycle_number,
      sessions_completed: sessionsCompleted,
      amount: student.rate_per_cycle,
      paid_amount: paymentStatus === 'paid' ? student.rate_per_cycle : 0,
      remaining_amount: paymentStatus === 'paid' ? 0 : student.rate_per_cycle,
      status: paymentStatus === 'paid' ? 'paid' : 'unpaid',
      due_date: todayWib,
      paid_at: paymentStatus === 'paid' ? nowIso : null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    state.invoices.push(inv);

    if (paymentStatus === 'paid' && student.rate_per_cycle > 0) {
      state.installments.push({
        id: state.nextIds.installment++,
        invoice_id: inv.id,
        amount: student.rate_per_cycle,
        paid_at: nowIso,
        note: 'Pelunasan saat siklus selesai',
        created_at: nowIso,
      });
    }

    student.cycle_count = 0;
    student.current_cycle_number += 1;
    student.updated_at = nowIso;
    saveState(state);

    let autoBillResult: { ok: boolean; detail: string } | null = null;
    if (paymentStatus === 'unpaid' && state.settings.auto_bill_enabled) {
      const enriched = enrichInvoice(state, inv);
      autoBillResult = await sendFonnteFromBrowser(state, {
        studentId: student.id,
        studentName: student.name,
        phone: student.whatsapp,
        message: enriched.rendered_billing_preview || '',
        messageType: 'billing_auto',
      });
    }

    return {
      ok: true,
      invoice: enrichInvoice(state, inv),
      student: enrichStudent(state, student),
      autoBillResult,
    };
  },

  markScheduleHoliday(scheduleId: number) {
    const state = loadState();
    const sched = state.schedules.find((s) => s.id === scheduleId);
    if (!sched) throw new Error('Jadwal tidak ditemukan.');
    sched.status = 'holiday';
    sched.updated_at = new Date().toISOString();
    saveState(state);
    return { ok: true };
  },

  rescheduleSchedule(
    scheduleId: number,
    payload: { date: string; time: string; reason?: 'absent_replacement' | 'manual_reschedule' }
  ) {
    const state = loadState();
    const sched = state.schedules.find((s) => s.id === scheduleId);
    if (!sched) throw new Error('Jadwal tidak ditemukan.');
    sched.scheduled_date = payload.date;
    sched.scheduled_time = payload.time;
    sched.status = 'scheduled';
    sched.is_rescheduled = true;
    sched.rescheduled_from_reason = payload.reason ?? 'manual_reschedule';
    sched.reminder_sent_at = null;
    sched.auto_attempted_at = null;
    sched.updated_at = new Date().toISOString();
    saveState(state);
    return { ok: true };
  },

  undoSchedule(scheduleId: number) {
    const state = loadState();
    const sched = state.schedules.find((s) => s.id === scheduleId);
    if (!sched) throw new Error('Jadwal tidak ditemukan.');
    const student = state.students.find((s) => s.id === sched.student_id);
    if (!student) throw new Error('Murid tidak ditemukan.');

    const nowIso = new Date().toISOString();
    if (sched.status === 'present') {
      if (sched.cycle_number === student.current_cycle_number && student.cycle_count > 0) {
        student.cycle_count = Math.max(0, student.cycle_count - 1);
      } else if (
        sched.cycle_number === student.current_cycle_number - 1 &&
        student.cycle_count === 0
      ) {
        const inv = state.invoices
          .filter((i) => i.student_id === student.id && i.cycle_number === sched.cycle_number)
          .sort((a, b) => b.id - a.id)[0];
        if (inv) {
          const insts = state.installments.filter((ins) => ins.invoice_id === inv.id);
          if (insts.length > 1) {
            throw new Error(
              'Tagihan siklus ini sudah memiliki beberapa riwayat cicilan. Hapus cicilan terlebih dahulu.'
            );
          }
          state.invoices = state.invoices.filter((i) => i.id !== inv.id);
          state.installments = state.installments.filter((ins) => ins.invoice_id !== inv.id);
        }
        student.current_cycle_number = Math.max(1, student.current_cycle_number - 1);
        student.cycle_count = Math.max(0, (sched.meeting_number ?? 1) - 1);
      }
      student.updated_at = nowIso;
      sched.status = 'scheduled';
      sched.cycle_number = null;
      sched.meeting_number = null;
      sched.updated_at = nowIso;
    } else {
      sched.scheduled_date = sched.original_date;
      sched.scheduled_time = sched.original_time;
      sched.status = 'scheduled';
      sched.is_rescheduled = false;
      sched.rescheduled_from_reason = null;
      sched.reminder_sent_at = null;
      sched.auto_attempted_at = null;
      sched.updated_at = nowIso;
    }

    saveState(state);
    return { ok: true, student: enrichStudent(state, student) };
  },

  async sendScheduleWa(scheduleId: number, message: string) {
    const state = loadState();
    const sched = state.schedules.find((s) => s.id === scheduleId);
    if (!sched) throw new Error('Jadwal tidak ditemukan.');
    const student = state.students.find((s) => s.id === sched.student_id);
    if (!student) throw new Error('Murid tidak ditemukan.');
    return sendFonnteFromBrowser(state, {
      studentId: student.id,
      studentName: student.name,
      phone: student.whatsapp,
      message,
      messageType: 'reminder_manual',
      scheduleId: sched.id,
    });
  },

  getInvoices(): Invoice[] {
    const state = loadState();
    return [...state.invoices]
      .sort((a, b) => {
        if ((a.status === 'paid') !== (b.status === 'paid')) {
          return a.status === 'paid' ? 1 : -1;
        }
        return b.id - a.id;
      })
      .map((i) => enrichInvoice(state, i));
  },

  addInstallment(invoiceId: number, amount: number, note: string) {
    const state = loadState();
    const inv = state.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error('Tagihan tidak ditemukan.');
    const remaining = Math.max(0, inv.amount - inv.paid_amount);
    const { dateStr, timeStr } = getWibNow();
    const paidAtIso = `${dateStr}T${timeStr}:00+07:00`;

    state.installments.push({
      id: state.nextIds.installment++,
      invoice_id: invoiceId,
      amount: Math.min(amount, remaining > 0 ? remaining : amount),
      paid_at: paidAtIso,
      note: note || 'Cicilan pembayaran',
      created_at: new Date().toISOString(),
    });
    const updated = recomputeInvoice(state, invoiceId)!;
    saveState(state);
    return { ok: true, invoice: updated };
  },

  deleteInstallment(installmentId: number) {
    const state = loadState();
    const inst = state.installments.find((x) => x.id === installmentId);
    if (!inst) throw new Error('Cicilan tidak ditemukan.');
    state.installments = state.installments.filter((x) => x.id !== installmentId);
    const updated = recomputeInvoice(state, inst.invoice_id)!;
    saveState(state);
    return { ok: true, invoice: updated };
  },

  payFullInvoice(invoiceId: number) {
    const state = loadState();
    const inv = state.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error('Tagihan tidak ditemukan.');
    const remaining = Math.max(0, inv.amount - inv.paid_amount);
    if (remaining > 0) {
      const { dateStr, timeStr } = getWibNow();
      state.installments.push({
        id: state.nextIds.installment++,
        invoice_id: invoiceId,
        amount: remaining,
        paid_at: `${dateStr}T${timeStr}:00+07:00`,
        note: 'Pelunasan sisa tagihan',
        created_at: new Date().toISOString(),
      });
    }
    const updated = recomputeInvoice(state, invoiceId)!;
    saveState(state);
    return { ok: true, invoice: updated };
  },

  async sendInvoiceWa(invoiceId: number, message: string) {
    const state = loadState();
    const inv = state.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error('Tagihan tidak ditemukan.');
    const student = state.students.find((s) => s.id === inv.student_id);
    return sendFonnteFromBrowser(state, {
      studentId: inv.student_id,
      studentName: student?.name || 'Murid',
      phone: student?.whatsapp || '',
      message,
      messageType: 'billing_manual',
    });
  },

  getSettings(): PublicSettings {
    const state = loadState();
    return toPublicSettings(state.settings);
  },

  updateSettings(payload: {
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
  }): PublicSettings {
    const state = loadState();
    if (payload.teacher_name !== undefined) state.settings.teacher_name = payload.teacher_name;
    if (payload.fonnte_token !== undefined) {
      const tok = payload.fonnte_token.trim();
      if (tok.length > 0 || payload.clear_fonnte_token) {
        state.settings.fonnte_token = tok;
      }
    }
    if (payload.reminder_enabled !== undefined) {
      state.settings.reminder_enabled = payload.reminder_enabled;
    }
    if (payload.reminder_time !== undefined) {
      state.settings.reminder_time = payload.reminder_time;
    }
    if (payload.reminder_template !== undefined) {
      state.settings.reminder_template = payload.reminder_template;
    }
    if (payload.cycle_length !== undefined) {
      state.settings.cycle_length = Math.max(1, Math.min(100, payload.cycle_length));
    }
    if (payload.auto_bill_enabled !== undefined) {
      state.settings.auto_bill_enabled = payload.auto_bill_enabled;
    }
    if (payload.bill_template !== undefined) {
      state.settings.bill_template = payload.bill_template;
    }
    if (payload.ui_collapsed_sections) {
      state.settings.ui_collapsed_sections = {
        ...state.settings.ui_collapsed_sections,
        ...payload.ui_collapsed_sections,
      };
    }
    saveState(state);
    return toPublicSettings(state.settings);
  },

  async testFonnte(phone: string, message?: string) {
    const state = loadState();
    const teacher = state.settings.teacher_name || 'Guru';
    const msg =
      message?.trim() ||
      `Tes koneksi WhatsApp Fonnte dari My Privat berhasil! (Pengirim: ${teacher})`;
    return sendFonnteFromBrowser(state, {
      studentId: null,
      studentName: 'Pesan Tes',
      phone,
      message: msg,
      messageType: 'test',
    });
  },

  async sendTodayRemindersNow() {
    const state = loadState();
    syncSchedulesWindow(state, 14);
    const { dateStr: todayWib } = getWibNow();
    const todayItems = state.schedules.filter((sc) => {
      if (sc.scheduled_date !== todayWib || sc.status !== 'scheduled') return false;
      const st = state.students.find((s) => s.id === sc.student_id);
      return st?.status === 'active';
    });

    let totalTargeted = 0;
    let sentCount = 0;
    let failedCount = 0;
    let skippedAlreadySent = 0;

    for (const sc of todayItems) {
      if (sc.reminder_sent_at) {
        skippedAlreadySent++;
        continue;
      }
      totalTargeted++;
      const enriched = enrichSchedule(state, sc);
      const res = await sendFonnteFromBrowser(state, {
        studentId: sc.student_id,
        studentName: enriched.student_name || 'Murid',
        phone: enriched.student_whatsapp || '',
        message: enriched.rendered_reminder_preview || '',
        messageType: 'reminder_manual',
        scheduleId: sc.id,
      });
      if (res.ok) sentCount++;
      else failedCount++;
    }

    return { ok: true, totalTargeted, sentCount, failedCount, skippedAlreadySent };
  },

  getWaLogs(): WaLog[] {
    return loadState().waLogs;
  },

  deleteWaLog(id: number) {
    const state = loadState();
    state.waLogs = state.waLogs.filter((l) => l.id !== id);
    saveState(state);
    return { ok: true };
  },

  clearWaLogs() {
    const state = loadState();
    state.waLogs = [];
    saveState(state);
    return { ok: true };
  },
};
