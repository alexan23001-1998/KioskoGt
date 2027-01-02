import React from 'react';
import { ArrowUpRight, ShieldCheck, ShoppingBag, Store } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface WelcomeScreenProps {
  onLogin: () => void;
  loading: boolean;
  errorMsg: string | null;
  pendingStallTarget?: boolean;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  onLogin,
  loading,
  errorMsg,
  pendingStallTarget = false,
}) => {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[#F4F7F4] text-[#111815] flex flex-col justify-between px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] md:px-10 md:py-10">
      {/* Subtle Ambient Background Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 right-[-10%] h-[480px] w-[480px] rounded-full bg-[#124E3F]/8 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 left-[-8%] h-[360px] w-[360px] rounded-full bg-[#FBBF24]/15 blur-3xl"
      />

      {/* Top Header */}
      <header className="relative z-10 w-full max-w-6xl mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#124E3F] flex items-center justify-center text-[#FCD34D] shadow-sm">
            <Store className="w-5 h-5" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-[#111815]">
            KioskoGT
          </span>
        </div>
        <PWAInstallButton />
      </header>

      {/* Main Editorial Split */}
      <main className="relative z-10 w-full max-w-6xl mx-auto my-auto py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-semibold tracking-wide text-[#124E3F]">
              Comercio local de Guatemala · Pagos exclusivos Zigi
            </p>
            <h1 className="font-display text-5xl sm:text-6xl lg:text-[4.25rem] font-extrabold tracking-tight text-[#111815] leading-[1.02]">
              KioskoGT
            </h1>
            <p className="text-xl sm:text-2xl font-semibold text-[#111815]/90 max-w-xl leading-snug">
              Aquí encontrarás todo lo que necesitas en un solo lugar
            </p>
            <p className="text-base text-[#111815]/70 max-w-lg leading-relaxed">
              Explora micro negocios, tiendas de barrio, abarroterías, distribuidoras y comercios locales en nuestra plaza de casillas, o alquila tu propio espacio en minutos.
            </p>
          </div>

          {/* Clean Hairline Pricing Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 rounded-2xl bg-white/85 backdrop-blur-sm border border-[#124E3F]/12 shadow-[0_1px_2px_rgba(17,24,21,0.04),0_10px_28px_-12px_rgba(18,78,63,0.12)] divide-y sm:divide-y-0 sm:divide-x divide-[#124E3F]/10 overflow-hidden">
            <div className="p-3.5 bg-amber-50/75 col-span-2 sm:col-span-1">
              <p className="text-xs font-semibold text-amber-900">Micro negocios</p>
              <p className="font-mono-num text-base font-bold text-[#111815] mt-1">
                Desde Q20/sem
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-xs font-medium text-[#124E3F]">Tiendas</p>
              <p className="font-mono-num text-base font-bold text-[#111815] mt-1">
                Q300/mes
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-xs font-medium text-[#124E3F]">Abarroterías</p>
              <p className="font-mono-num text-base font-bold text-[#111815] mt-1">
                Q500/mes
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-xs font-medium text-[#124E3F]">Distribuidoras</p>
              <p className="font-mono-num text-base font-bold text-[#111815] mt-1">
                Q700/mes
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-xs font-medium text-[#124E3F]">Otros rubros</p>
              <p className="font-mono-num text-base font-bold text-[#111815] mt-1">
                Tarifa IA
              </p>
            </div>
          </div>

          {/* Primary Google Auth CTA */}
          <div className="pt-1 space-y-3 max-w-md">
            {pendingStallTarget && (
              <div className="rounded-2xl border border-[#124E3F]/20 bg-[#E6F2EC] px-4 py-3 text-xs sm:text-sm font-semibold text-[#124E3F]">
                Escaneaste el QR de una casilla en KioskoGT. Inicia sesión con Google para entrar directo al catálogo de ese negocio.
              </div>
            )}
            {errorMsg && (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
                {errorMsg}
              </div>
            )}
            <button
              type="button"
              onClick={onLogin}
              disabled={loading}
              className="w-full min-h-[54px] flex items-center justify-center gap-3 rounded-2xl bg-[#124E3F] px-6 py-3.5 text-base font-semibold text-white shadow-[0_12px_28px_-8px_rgba(18,78,63,0.45)] hover:bg-[#0C3A2E] active:scale-[0.99] transition-all duration-200 disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                />
              </svg>
              <span>
                {loading ? 'Conectando...' : 'Iniciar sesión con Google'}
              </span>
              <ArrowUpRight className="w-4 h-4 opacity-75" />
            </button>
          </div>
        </div>

        {/* Right Showcase Visual Card */}
        <div className="lg:col-span-5">
          <div className="relative h-full min-h-[300px] lg:min-h-[420px] rounded-3xl overflow-hidden bg-[#027A40] shadow-[0_20px_50px_-15px_rgba(2,122,64,0.32)] border border-[#027A40]/15">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/K_20261225_191547_0000_d7fbb561.png`}
              alt="Logo oficial de KioskoGT"
              className="w-full h-full object-contain p-4"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0C3A2E]/95 via-[#0C3A2E]/35 to-transparent" />
            <div className="absolute bottom-0 left-0 right-0 p-6 text-white space-y-2.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-[#FCD34D]">
                <span className="inline-flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Pedidos a domicilio
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Cobros y alquiler con Zigi
                </span>
              </div>
              <p className="text-sm sm:text-base font-medium text-white/95 leading-relaxed">
                Compra fácil con entrega local o administra tu catálogo, repartidores y órdenes en tiempo real desde cualquier dispositivo.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 w-full max-w-6xl mx-auto pt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#111815]/60">
        <span>KioskoGT · Plaza Comercial Digital</span>
        <div className="flex flex-wrap items-center gap-4">
          <a
            href="/politica-de-privacidad"
            className="font-semibold hover:text-[#124E3F] underline underline-offset-2"
          >
            Política de privacidad
          </a>
          <a
            href="/eliminacion-de-cuenta"
            className="font-semibold hover:text-[#124E3F] underline underline-offset-2"
          >
            Eliminación de cuenta
          </a>
          <span className="hidden sm:inline">PWA iOS y Android</span>
        </div>
      </footer>
    </div>
  );
};
