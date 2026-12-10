import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';
import { ModalShell } from './Modals.tsx';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'min-h-[38px] px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0'
            : 'min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors flex items-center gap-2 whitespace-nowrap'
        }
      >
        <Download className="w-4 h-4" />
        <span>Instal Aplikasi</span>
      </button>
    );
  }

  // Guide for iOS Safari or browsers where prompt isn't triggered yet
  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={
          compact
            ? 'min-h-[38px] px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors hidden sm:flex items-center gap-1.5 whitespace-nowrap shrink-0'
            : 'min-h-[44px] px-4 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm font-semibold hover:bg-emerald-100 transition-colors flex items-center gap-2 whitespace-nowrap'
        }
      >
        <Smartphone className="w-4 h-4" />
        <span>{isIOS ? 'Instal di iPhone' : 'Cara Instal di HP'}</span>
      </button>

      <ModalShell
        open={showGuide}
        onClose={() => setShowGuide(false)}
        title="Instal My Privat di HP"
        subtitle="Gunakan logo My Privat langsung di layar utama HP Anda"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3.5 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-3.5">
            <img
              src="./pwa-192x192.png"
              alt="Logo My Privat"
              className="w-14 h-14 rounded-2xl shadow-sm shrink-0 object-cover"
            />
            <div>
              <div className="text-sm font-bold text-slate-900">My Privat</div>
              <div className="text-xs text-slate-600 mt-0.5">
                Aplikasi manajemen les privat dengan tampilan penuh tanpa bilah browser.
              </div>
            </div>
          </div>

          {isIOS ? (
            <ol className="text-sm text-slate-700 space-y-2 list-decimal list-inside">
              <li>
                Ketuk ikon <span className="inline-flex items-center gap-1 font-semibold"><Share className="w-3.5 h-3.5" /> Bagikan (Share)</span> di bar Safari.
              </li>
              <li>
                Gulir ke bawah lalu ketuk <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.
              </li>
              <li>
                Ketuk <strong>Tambah</strong> — logo My Privat akan muncul di layar utama HP Anda.
              </li>
            </ol>
          ) : (
            <ol className="text-sm text-slate-700 space-y-2 list-decimal list-inside">
              <li>
                Buka menu titik tiga (<strong>⋮</strong>) di pojok kanan atas Chrome Android.
              </li>
              <li>
                Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
              </li>
              <li>
                Konfirmasi instalasi — aplikasi My Privat beserta logonya akan terpasang di HP.
              </li>
            </ol>
          )}

          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="w-full min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors"
          >
            Mengerti
          </button>
        </div>
      </ModalShell>
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-md">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Mode Offline — Koneksi internet terputus</span>
    </div>
  );
};
