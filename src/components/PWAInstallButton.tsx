import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState<'ios' | 'android' | null>(null);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="flex items-center gap-1.5 rounded-xl bg-[#FBBF24] px-3.5 py-2 text-xs font-bold text-[#111815] shadow-sm hover:bg-[#FCD34D] active:scale-[0.98] transition whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
      >
        <Download className="w-4 h-4" />
        <span>Instalar App</span>
      </button>
    );
  }

  if (isIOS || isAndroid) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(isIOS ? 'ios' : 'android')}
          className="flex items-center gap-1.5 rounded-xl bg-[#FBBF24] px-3.5 py-2 text-xs font-bold text-[#111815] shadow-sm hover:bg-[#FCD34D] transition whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
        >
          {isIOS ? (
            <Share className="w-4 h-4" />
          ) : (
            <Smartphone className="w-4 h-4" />
          )}
          <span>Instalar App</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111815]/55 backdrop-blur-sm p-4 kiosko-fade-in">
            <div className="w-full max-w-sm rounded-3xl border border-[#124E3F]/15 bg-white p-6 text-[#111815] shadow-2xl kiosko-slide-up">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-extrabold">
                  {showGuide === 'ios'
                    ? 'Abrir sin barra en iPhone / iPad'
                    : 'Abrir sin barra de Chrome'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-[#E6F2EC] transition cursor-pointer shrink-0"
                  aria-label="Cerrar guía"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {showGuide === 'ios' ? (
                <ol className="mt-3 space-y-2 text-sm text-[#111815]/80">
                  <li>
                    1. Toca el botón <strong>Compartir</strong> en Safari.
                  </li>
                  <li>
                    2. Baja y elige <strong>Agregar a inicio</strong>.
                  </li>
                  <li>
                    3. Abre KioskoGT desde el ícono nuevo para verla en pantalla completa.
                  </li>
                </ol>
              ) : (
                <ol className="mt-3 space-y-2 text-sm text-[#111815]/80">
                  <li>
                    1. Toca el menú de Chrome (<strong>⋮</strong> arriba a la derecha).
                  </li>
                  <li>
                    2. Elige <strong>Instalar app</strong> o <strong>Agregar a pantalla principal</strong>.
                  </li>
                  <li>
                    3. Ábrela desde el ícono de <strong>KioskoGT</strong> en tu teléfono para usarla sin la barra de Chrome.
                  </li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(null)}
                className="mt-5 w-full min-h-[44px] rounded-2xl bg-[#124E3F] py-3 text-sm font-bold text-white hover:bg-[#0C3A2E] transition cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
