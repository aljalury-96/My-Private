import React, { useState } from 'react';
import {
  CheckCircle2,
  History,
  MessageSquare,
  Wallet,
} from 'lucide-react';
import type { Invoice } from '../shared/types.ts';
import { formatIndonesianDate, formatRupiah } from '../shared/types.ts';
import { api } from '../lib/api.ts';
import { ConfirmModal, InstallmentModal, WaPreviewModal } from './Modals.tsx';

interface InvoicesTabProps {
  invoices: Invoice[];
  loading: boolean;
  hasFonnteToken: boolean;
  onRefresh: () => Promise<void>;
  onOpenStudent: (studentId: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

function InvoiceStatusBadge({ status }: { status: Invoice['status'] }) {
  if (status === 'paid') {
    return (
      <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
        Lunas
      </span>
    );
  }
  if (status === 'partial') {
    return (
      <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
        Dicicil
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
      Nunggak
    </span>
  );
}

export function InvoicesTab({
  invoices,
  loading,
  hasFonnteToken,
  onRefresh,
  onOpenStudent,
  onNotify,
}: InvoicesTabProps) {
  const [activeTab, setActiveTab] = useState<'unpaid' | 'paid'>('unpaid');
  const [cicilInvoice, setCicilInvoice] = useState<Invoice | null>(null);
  const [payFullTarget, setPayFullTarget] = useState<Invoice | null>(null);
  const [waInvoice, setWaInvoice] = useState<Invoice | null>(null);

  const unpaidList = invoices.filter((i) => i.status === 'unpaid' || i.status === 'partial');
  const paidList = invoices.filter((i) => i.status === 'paid');
  const displayed = activeTab === 'unpaid' ? unpaidList : paidList;

  const totalUnpaidAmount = unpaidList.reduce(
    (sum, i) => sum + Math.max(0, i.amount - i.paid_amount),
    0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Tagihan</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pantau tagihan siklus, catat cicilan, dan kirim pengingat tagihan WhatsApp.
          </p>
        </div>

        {unpaidList.length > 0 && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-right">
            <div className="text-[11px] font-medium text-rose-700">Total Sisa Tunggakan</div>
            <div className="text-sm font-bold font-mono tabular-nums text-rose-800">
              {formatRupiah(totalUnpaidAmount)}
            </div>
          </div>
        )}
      </div>

      {/* Segmented Tabs */}
      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70">
        <button
          type="button"
          onClick={() => setActiveTab('unpaid')}
          className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'unpaid'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Belum Dibayar ({unpaidList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('paid')}
          className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'paid'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Lunas ({paidList.length})
        </button>
      </div>

      {loading && invoices.length === 0 ? (
        <div className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      ) : displayed.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-800">
            {activeTab === 'unpaid'
              ? 'Tidak ada tagihan yang belum dibayar'
              : 'Belum ada riwayat tagihan lunas'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Tagihan otomatis dibuat ketika siklus pertemuan murid selesai.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {displayed.map((inv) => {
            const remaining = Math.max(0, inv.amount - inv.paid_amount);
            return (
              <div key={inv.id} className="p-4 sm:p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenStudent(inv.student_id)}
                      className="text-base font-semibold text-slate-900 hover:text-emerald-700 transition-colors text-left truncate block"
                    >
                      {inv.student_name}
                    </button>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Siklus ke-{inv.cycle_number} · {inv.sessions_completed} pertemuan ·{' '}
                      {formatIndonesianDate(inv.due_date)}
                    </div>
                  </div>
                  <InvoiceStatusBadge status={inv.status} />
                </div>

                {/* Financial breakdown */}
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-100 p-3 text-xs">
                  <div>
                    <div className="text-slate-500">Tarif</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                      {formatRupiah(inv.amount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Dibayar</div>
                    <div className="font-mono tabular-nums font-semibold text-emerald-700 mt-0.5">
                      {formatRupiah(inv.paid_amount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Sisa</div>
                    <div
                      className={`font-mono tabular-nums font-semibold mt-0.5 ${
                        remaining > 0 ? 'text-rose-600' : 'text-slate-900'
                      }`}
                    >
                      {formatRupiah(remaining)}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  {inv.status !== 'paid' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setCicilInvoice(inv)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Wallet className="w-4 h-4 text-slate-500" />
                        <span>Cicil</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPayFullTarget(inv)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Lunasi</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setWaInvoice(inv)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>Tagih Sisa via WA</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCicilInvoice(inv)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Riwayat Pembayaran ({inv.installments?.length ?? 0})</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <InstallmentModal
        open={cicilInvoice !== null}
        onClose={() => setCicilInvoice(null)}
        invoice={cicilInvoice}
        onAddInstallment={async (invoiceId, amount, note) => {
          const res = await api.addInstallment(invoiceId, amount, note);
          setCicilInvoice(res.invoice);
          await onRefresh();
          onNotify('Pembayaran cicilan berhasil dicatat.');
        }}
        onDeleteInstallment={async (installmentId) => {
          const res = await api.deleteInstallment(installmentId);
          setCicilInvoice(res.invoice);
          await onRefresh();
          onNotify('Cicilan berhasil dihapus dan status tagihan diperbarui.');
        }}
      />

      <ConfirmModal
        open={payFullTarget !== null}
        onClose={() => setPayFullTarget(null)}
        title="Lunasi Tagihan?"
        description={
          payFullTarget
            ? `Catat pelunasan sisa tagihan ${payFullTarget.student_name} sebesar ${formatRupiah(
                Math.max(0, payFullTarget.amount - payFullTarget.paid_amount)
              )}?`
            : ''
        }
        confirmLabel="Ya, Tandai Lunas"
        variant="primary"
        onConfirm={async () => {
          if (!payFullTarget) return;
          await api.payFullInvoice(payFullTarget.id);
          await onRefresh();
          onNotify(`Tagihan ${payFullTarget.student_name} ditandai Lunas.`);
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
          await onRefresh();
          onNotify(
            res.ok ? 'Pesan tagihan WA berhasil dikirim.' : `Gagal: ${res.detail}`,
            res.ok ? 'success' : 'error'
          );
        }}
      />
    </div>
  );
}
