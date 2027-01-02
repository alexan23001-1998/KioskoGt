import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Menu, Sun, Volume2, VolumeX } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import {
  getBrowserNotificationPermission,
  isPushAlertsEnabled,
  isSoundAlertsEnabled,
  isWakeLockSupported,
  playNewOrderSound,
  requestBrowserNotificationPermission,
  sendTestPushNotification,
  setPushAlertsEnabled,
  setScreenWakeLock,
  setSoundAlertsEnabled,
} from '../utils/alerts';

interface TopBarProps {
  onOpenMenu: () => void;
  onGoHome: () => void;
  activeSectionLabel?: string;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenMenu,
  onGoHome,
  activeSectionLabel,
}) => {
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => isSoundAlertsEnabled());
  const [pushOn, setPushOn] = useState(() => isPushAlertsEnabled());
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission()
  );
  const [wakeOn, setWakeOn] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const toggleWake = async () => {
    const next = !wakeOn;
    const active = await setScreenWakeLock(next);
    setWakeOn(active);
    setPushFeedback(
      active
        ? 'Pantalla activa mientras tengas KioskoGT abierta (ideal en turno).'
        : 'Modo de pantalla activa desactivado.'
    );
  };

  useEffect(() => {
    if (!alertsOpen) return;
    setPerm(getBrowserNotificationPermission());
    setPushFeedback(null);
    const onOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [alertsOpen]);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundAlertsEnabled(next);
    if (next) playNewOrderSound();
  };

  const togglePush = async () => {
    if (perm === 'unsupported') return;
    setPushFeedback(null);
    if (pushOn && perm === 'granted') {
      setPushOn(false);
      setPushAlertsEnabled(false);
      setPushFeedback('Notificaciones push pausadas.');
      return;
    }
    const result = await requestBrowserNotificationPermission();
    setPerm(result);
    setPushOn(result === 'granted');
    if (result === 'granted') {
      const sent = await sendTestPushNotification();
      setPushFeedback(
        sent === 'sent'
          ? '¡Listo! Te enviamos una notificación de prueba.'
          : 'Permiso concedido.'
      );
    } else if (result === 'denied') {
      setPushFeedback(
        'Permiso bloqueado. Actívalo desde los ajustes de tu navegador o teléfono.'
      );
    }
  };

  const handleTestPush = async () => {
    setPushFeedback(null);
    const result = await sendTestPushNotification();
    setPerm(getBrowserNotificationPermission());
    if (result === 'sent') {
      setPushOn(true);
      setPushFeedback('Notificación de prueba enviada.');
    } else if (result === 'denied') {
      setPushFeedback(
        'Permiso bloqueado. Habilítalo en los ajustes del sitio.'
      );
    } else {
      setPushFeedback(
        'Instala la app en tu pantalla de inicio para recibir notificaciones push.'
      );
    }
  };

  const anyAlertActive = soundOn || (pushOn && perm === 'granted');

  return (
    <header className="sticky top-0 z-30 w-full bg-[#124E3F]/95 backdrop-blur-md text-white border-b border-white/10 shadow-[0_4px_20px_-6px_rgba(12,58,46,0.35)] pt-[env(safe-area-inset-top)]">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Abrir menú lateral"
            className="min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center rounded-xl text-white/90 hover:text-white hover:bg-white/10 active:scale-95 transition duration-150 shrink-0 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-2 font-display text-xl sm:text-2xl font-extrabold tracking-tight text-[#FCD34D] whitespace-nowrap shrink-0 text-left cursor-pointer hover:opacity-90 transition"
          >
            <img
              src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
              alt="KioskoGT"
              className="w-8 h-8 rounded-lg object-cover shadow-xs ring-1 ring-white/15 shrink-0"
            />
            <span>KioskoGT</span>
          </button>

          {activeSectionLabel && (
            <span className="hidden sm:inline-block text-xs font-medium text-white/75 truncate border-l border-white/20 pl-3 ml-0.5">
              {activeSectionLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative" ref={panelRef}>
            <button
              type="button"
              onClick={() => setAlertsOpen((v) => !v)}
              aria-label="Configurar alertas y notificaciones"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/90 hover:text-[#FCD34D] hover:bg-white/10 active:scale-95 transition cursor-pointer"
            >
              {anyAlertActive ? (
                <Bell className="w-5 h-5" />
              ) : (
                <BellOff className="w-5 h-5 opacity-70" />
              )}
            </button>

            {alertsOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-[#124E3F]/15 bg-white text-[#111815] p-4 shadow-2xl space-y-3 z-50">
                <p className="font-display text-sm font-extrabold text-[#124E3F]">
                  Alertas y notificaciones
                </p>

                <button
                  type="button"
                  onClick={toggleSound}
                  className="w-full min-h-[42px] rounded-xl border border-[#124E3F]/15 px-3 py-2 flex items-center justify-between text-xs font-bold hover:bg-[#F4F7F4] transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    {soundOn ? (
                      <Volume2 className="w-4 h-4 text-[#124E3F]" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-[#111815]/50" />
                    )}
                    <span>Alertas sonoras</span>
                  </span>
                  <span
                    className={
                      soundOn ? 'text-emerald-700' : 'text-[#111815]/50'
                    }
                  >
                    {soundOn ? 'Activas' : 'Silencio'}
                  </span>
                </button>

                {perm !== 'unsupported' ? (
                  <button
                    type="button"
                    onClick={() => void togglePush()}
                    className="w-full min-h-[42px] rounded-xl border border-[#124E3F]/15 px-3 py-2 flex items-center justify-between text-xs font-bold hover:bg-[#F4F7F4] transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      {pushOn && perm === 'granted' ? (
                        <Bell className="w-4 h-4 text-[#124E3F]" />
                      ) : (
                        <BellOff className="w-4 h-4 text-[#111815]/50" />
                      )}
                      <span>Notificaciones push</span>
                    </span>
                    <span
                      className={
                        perm === 'denied'
                          ? 'text-red-700'
                          : pushOn && perm === 'granted'
                            ? 'text-emerald-700'
                            : 'text-[#111815]/50'
                      }
                    >
                      {perm === 'denied'
                        ? 'Bloqueado'
                        : pushOn && perm === 'granted'
                          ? 'Activas'
                          : 'Activar'}
                    </span>
                  </button>
                ) : (
                  <p className="text-[11px] text-[#111815]/60 leading-snug">
                    En este navegador no están disponibles las notificaciones push; instala la app o usa los avisos sonoros y en pantalla.
                  </p>
                )}

                {pushFeedback && (
                  <p className="text-[11px] font-medium text-[#124E3F] bg-[#E6F2EC] rounded-xl px-3 py-2 leading-snug">
                    {pushFeedback}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-2">
                  {perm !== 'unsupported' && perm !== 'denied' && (
                    <button
                      type="button"
                      onClick={() => void handleTestPush()}
                      className="w-full min-h-[36px] rounded-xl bg-[#124E3F] text-white text-xs font-bold hover:bg-[#0C3A2E] transition cursor-pointer"
                    >
                      Probar notificación push
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (!soundOn) {
                        setSoundOn(true);
                        setSoundAlertsEnabled(true);
                      }
                      playNewOrderSound();
                    }}
                    className="w-full min-h-[36px] rounded-xl bg-[#E6F2EC] text-[#124E3F] text-xs font-bold hover:bg-[#124E3F] hover:text-white transition cursor-pointer"
                  >
                    Probar sonido de alerta
                  </button>

                  {isWakeLockSupported() && (
                    <button
                      type="button"
                      onClick={() => void toggleWake()}
                      className="w-full min-h-[40px] rounded-xl border border-[#124E3F]/15 px-3 py-2 flex items-center justify-between text-xs font-bold hover:bg-[#F4F7F4] transition cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Sun
                          className={`w-4 h-4 ${
                            wakeOn ? 'text-amber-500' : 'text-[#111815]/50'
                          }`}
                        />
                        <span>Mantener pantalla activa</span>
                      </span>
                      <span
                        className={
                          wakeOn ? 'text-emerald-700' : 'text-[#111815]/50'
                        }
                      >
                        {wakeOn ? 'Activa' : 'No'}
                      </span>
                    </button>
                  )}
                </div>

                {pushOn && perm === 'granted' && (
                  <p className="text-[10px] text-[#111815]/60 leading-snug border-t border-[#124E3F]/10 pt-2">
                    Para recibir alertas flotantes fuera de la app en Android: Ajustes → Apps → KioskoGT → Batería → <strong>Sin restricciones</strong> y activa notificaciones emergentes.
                  </p>
                )}
              </div>
            )}
          </div>

          <PWAInstallButton />
        </div>
      </div>
    </header>
  );
};
