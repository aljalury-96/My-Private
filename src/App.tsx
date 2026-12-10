import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarCheck,
  Settings,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  DashboardSummary,
  Invoice,
  PublicSettings,
  Student,
  WaLog,
} from './shared/types.ts';
import { api } from './lib/api.ts';
import { DashboardTab } from './components/DashboardTab.tsx';
import { StudentsTab } from './components/StudentsTab.tsx';
import { InvoicesTab } from './components/InvoicesTab.tsx';
import { SettingsTab } from './components/SettingsTab.tsx';
import { OfflineIndicator } from './components/PWAInstall.tsx';

type NavTab = 'today' | 'students' | 'invoices' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [openAddStudentSignal, setOpenAddStudentSignal] = useState(0);

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [waLogs, setWaLogs] = useState<WaLog[]>([]);
  const [loading, setLoading] = useState(true);

  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const notify = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshAll = useCallback(async () => {
    try {
      const [dashData, studentList, invoiceList, settingsData, logsData] = await Promise.all([
        api.getDashboard(),
        api.getStudents(),
        api.getInvoices(),
        api.getSettings(),
        api.getWaLogs(),
      ]);
      setDashboard(dashData);
      setStudents(studentList);
      setInvoices(invoiceList);
      setSettings(settingsData);
      setWaLogs(logsData);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat data aplikasi.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleOpenStudent = (studentId: number) => {
    setSelectedStudentId(studentId);
    setActiveTab('students');
  };

  const handleQuickAddStudent = () => {
    setSelectedStudentId(null);
    setActiveTab('students');
    setOpenAddStudentSignal((n) => n + 1);
  };

  const unpaidBadgeCount = invoices.filter(
    (i) => i.status === 'unpaid' || i.status === 'partial'
  ).length;

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'today', label: 'Hari Ini', icon: CalendarCheck },
    { id: 'students', label: 'Murid', icon: Users },
    { id: 'invoices', label: 'Tagihan', icon: Wallet },
    { id: 'settings', label: 'Pengaturan', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F7FAF7] text-slate-900 pb-20 md:pb-10">
      <OfflineIndicator />

      {/* Top Bar Contract: Brand wordmark + logo — 4 concise single-line nav links — 1 primary CTA */}
      <header className="sticky top-0 z-30 h-[56px] md:h-16 bg-white/95 backdrop-blur-md border-b border-emerald-100/80">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#today"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('today');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <img
              src="./pwa-192x192.png"
              alt="Logo My Privat"
              className="w-8 h-8 rounded-xl shadow-xs object-cover shrink-0"
            />
            <span className="text-lg font-bold tracking-tight text-emerald-700">
              My Privat
            </span>
          </a>

          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium"
            aria-label="Navigasi Utama"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id !== 'students') setSelectedStudentId(null);
                    setActiveTab(item.id);
                  }}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'border-emerald-600 text-emerald-800 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-emerald-700'
                  }`}
                >
                  {item.label}
                  {item.id === 'invoices' && unpaidBadgeCount > 0
                    ? ` (${unpaidBadgeCount})`
                    : ''}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleQuickAddStudent}
              aria-label="Tambah Murid"
              className="min-h-[40px] min-w-[40px] sm:px-3.5 sm:py-1.5 rounded-full sm:rounded-xl bg-emerald-100 sm:bg-emerald-600 text-emerald-800 sm:text-white text-xs font-semibold hover:bg-emerald-200 sm:hover:bg-emerald-700 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span className="hidden sm:inline">Tambah Murid</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-7">
        {activeTab === 'today' && (
          <DashboardTab
            data={dashboard}
            settings={settings}
            loading={loading}
            autoBillEnabled={settings?.auto_bill_enabled ?? true}
            onRefresh={refreshAll}
            onGoToSettings={() => setActiveTab('settings')}
            onOpenStudent={handleOpenStudent}
            onNotify={notify}
          />
        )}

        {activeTab === 'students' && (
          <StudentsTab
            students={students}
            cycleLength={settings?.cycle_length ?? 8}
            hasFonnteToken={settings?.has_fonnte_token ?? false}
            selectedStudentId={selectedStudentId}
            openAddModalSignal={openAddStudentSignal}
            onSelectStudent={setSelectedStudentId}
            onRefresh={refreshAll}
            onNotify={notify}
          />
        )}

        {activeTab === 'invoices' && (
          <InvoicesTab
            invoices={invoices}
            loading={loading}
            hasFonnteToken={settings?.has_fonnte_token ?? false}
            onRefresh={refreshAll}
            onOpenStudent={handleOpenStudent}
            onNotify={notify}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            settings={settings}
            waLogs={waLogs}
            onRefresh={refreshAll}
            onNotify={notify}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-emerald-100 pb-safe"
        aria-label="Navigasi Bawah"
      >
        <div className="grid grid-cols-4 h-14">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id !== 'students') setSelectedStudentId(null);
                  setActiveTab(item.id);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className={`text-[10px] sm:text-[11px] whitespace-nowrap ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                  {item.id === 'invoices' && unpaidBadgeCount > 0
                    ? ` (${unpaidBadgeCount})`
                    : ''}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Non-blocking Toast Feedback */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-50">
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
              toast.type === 'error'
                ? 'bg-rose-950 border-rose-800 text-white'
                : 'bg-emerald-950 border-emerald-800 text-white'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}
