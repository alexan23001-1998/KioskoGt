import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  // Solicitar almacenamiento persistente para evitar que Android borre el caché/SW en segundo plano
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    void navigator.storage.persist().catch(() => {});
  }

  // Limpiar insignia de la app al volver a primer plano
  const clearBadge = () => {
    try {
      const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
      if (typeof nav.clearAppBadge === 'function') {
        void nav.clearAppBadge().catch(() => {});
      }
    } catch {
      // Ignore
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) clearBadge();
  });
  window.addEventListener('focus', clearBadge);
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const updateSW = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;

      // Registrar sincronización periódica en segundo plano si el navegador la soporta
      const regWithPeriodic = registration as ServiceWorkerRegistration & {
        periodicSync?: {
          register: (tag: string, opts: { minInterval: number }) => Promise<void>;
        };
      };
      if (regWithPeriodic.periodicSync) {
        void regWithPeriodic.periodicSync
          .register('kioskogt-bg-sync', { minInterval: 15 * 60 * 1000 })
          .catch(() => {});
      }

      // Comprobar actualizaciones periódicamente cuando haya conexión
      let lastUpdateCheck = Date.now();
      const checkForSwUpdate = () => {
        if (!navigator.onLine) return;
        const now = Date.now();
        if (now - lastUpdateCheck < 60 * 1000) return;
        lastUpdateCheck = now;
        void registration.update().catch(() => {});
      };

      window.setInterval(checkForSwUpdate, 30 * 60 * 1000);

      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkForSwUpdate();
      });

      window.addEventListener('online', () => {
        lastUpdateCheck = Date.now();
        void registration.update().catch(() => {});
      });
    },
    onNeedRefresh() {
      void updateSW(true);
    },
    onRegisterError() {
      // Silenciar en entornos restringidos (p. ej. iframe sin SW)
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
