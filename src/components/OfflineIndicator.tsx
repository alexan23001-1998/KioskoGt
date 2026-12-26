import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [showReconnected, setShowReconnected] = useState(false);
  const [checking, setChecking] = useState(false);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setShowReconnected(true);
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      reconnectTimerRef.current = window.setTimeout(() => {
        setShowReconnected(false);
      }, 3500);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setShowReconnected(false);
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
    };
  }, []);

  const handleRetry = async () => {
    setChecking(true);
    try {
      const res = await fetch('/manifest.webmanifest', {
        method: 'HEAD',
        cache: 'no-store',
      });
      if (res.ok) {
        setIsOnline(true);
        setShowReconnected(true);
        window.dispatchEvent(new Event('online'));
        if (reconnectTimerRef.current) {
          window.clearTimeout(reconnectTimerRef.current);
        }
        reconnectTimerRef.current = window.setTimeout(() => {
          setShowReconnected(false);
        }, 3500);
      }
    } catch {
      setIsOnline(false);
    } finally {
      setChecking(false);
    }
  };

  if (isOnline && !showReconnected) return null;

  if (showReconnected) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 left-4 right-4 sm:right-auto max-w-sm z-50 flex items-center gap-2.5 rounded-2xl border border-emerald-400/30 bg-[#124E3F]/95 backdrop-blur-md px-4 py-2.5 text-xs font-semibold text-white shadow-xl kiosko-slide-up"
      >
        <Wifi className="w-4 h-4 text-[#FCD34D] shrink-0" />
        <span>Conexión restablecida — Sincronizando datos</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:right-auto max-w-sm z-50 flex items-center justify-between gap-3 rounded-2xl border border-amber-300/30 bg-[#111815]/95 backdrop-blur-md px-4 py-2.5 text-xs font-semibold text-[#FCD34D] shadow-xl kiosko-slide-up"
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-4 h-4 shrink-0" />
        <span className="truncate">
          Sin conexión — Usando datos guardados
        </span>
      </div>
      <button
        type="button"
        onClick={() => void handleRetry()}
        disabled={checking}
        className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-bold text-white transition cursor-pointer disabled:opacity-60"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
        <span>{checking ? 'Probando' : 'Reintentar'}</span>
      </button>
    </div>
  );
};
