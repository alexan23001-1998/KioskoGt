import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const updateSW = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      // Comprobar actualizaciones periódicamente cuando haya conexión
      window.setInterval(() => {
        if (navigator.onLine) {
          void registration.update().catch(() => {});
        }
      }, 30 * 60 * 1000);

      window.addEventListener('online', () => {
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
