import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-2xl border border-white/10 bg-[#111815]/95 backdrop-blur-md px-4 py-2.5 text-xs font-semibold text-[#FCD34D] shadow-xl kiosko-slide-up">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Sin conexión — Mostrando datos guardados</span>
    </div>
  );
};
