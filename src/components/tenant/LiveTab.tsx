import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Lock,
  Power,
  QrCode,
  Radio,
  Save,
  Sparkles,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  LIVE_PLANS,
  LIVE_PLATFORM_OPTIONS,
  MICRO_LIVE_PLANS,
  ZIGI_ACCOUNT_INFO,
  formatQuetzales,
  formatShortDate,
  getLivePlanDaysRemaining,
  getSafeLiveUrl,
  hasActiveLivePlan,
  isStallLiveNow,
  type LivePlanOption,
  type LivePlanRequest,
  type LivePlatform,
  type Stall,
} from '../../types/kiosko';
import {
  submitLivePlanRequest,
  subscribeMyLivePlanRequests,
  updateStallLiveStream,
} from '../../services/kioskoService';
import { formatBytes, optimizeImageForCloud } from '../../utils/imageCompress';

interface LiveTabProps {
  stall: Stall;
  user: User;
  isOwnerMode: boolean;
  onAudit?: (action: string, summary: string) => void;
}

export const LiveTab: React.FC<LiveTabProps> = ({
  stall,
  user,
  isOwnerMode,
  onAudit,
}) => {
  const planActive = hasActiveLivePlan(stall);
  const liveActive = isStallLiveNow(stall);
  const daysLeft = getLivePlanDaysRemaining(stall);

  // Stream controls
  const [livePlatform, setLivePlatform] = useState<LivePlatform>(
    stall.livePlatform || 'tiktok'
  );
  const [liveUrl, setLiveUrl] = useState(stall.liveUrl || '');
  const [liveTitle, setLiveTitle] = useState(stall.liveTitle || '');
  const [liveHighlightText, setLiveHighlightText] = useState(
    stall.liveHighlightText || ''
  );
  const [liveScheduledFor, setLiveScheduledFor] = useState(
    stall.liveScheduledFor || ''
  );
  const [savingLive, setSavingLive] = useState(false);

  const isMicroBusiness = stall.businessType === 'ambulante';
  const availablePlans: LivePlanOption[] = isMicroBusiness
    ? [...MICRO_LIVE_PLANS, ...LIVE_PLANS]
    : LIVE_PLANS;

  // Plan request state
  const [selectedPlan, setSelectedPlan] = useState<LivePlanOption>(
    isMicroBusiness ? MICRO_LIVE_PLANS[1] : LIVE_PLANS[2]
  );
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [zigiRef, setZigiRef] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [receiptInfo, setReceiptInfo] = useState<string | null>(null);
  const [submittingReq, setSubmittingReq] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<
    'alias' | 'amount' | 'concept' | null
  >(null);
  const [requests, setRequests] = useState<LivePlanRequest[]>([]);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setLivePlatform(stall.livePlatform || 'tiktok');
    setLiveUrl(stall.liveUrl || '');
    setLiveTitle(stall.liveTitle || '');
    setLiveHighlightText(stall.liveHighlightText || '');
    setLiveScheduledFor(stall.liveScheduledFor || '');
    setSelectedPlan(
      stall.businessType === 'ambulante' ? MICRO_LIVE_PLANS[1] : LIVE_PLANS[2]
    );
  }, [stall.id, stall.businessType]);

  useEffect(() => {
    if (!isOwnerMode) return;
    const unsub = subscribeMyLivePlanRequests(user.uid, (list) => {
      setRequests(list.filter((r) => r.stallId === stall.id));
    });
    return unsub;
  }, [user.uid, stall.id, isOwnerMode]);

  const currentPlatformMeta =
    LIVE_PLATFORM_OPTIONS.find((p) => p.id === livePlatform) ||
    LIVE_PLATFORM_OPTIONS[0];
  const safePreviewUrl = getSafeLiveUrl(liveUrl);

  const handleSaveOrToggleLive = async (nextIsLive: boolean) => {
    setErrorMsg(null);
    setFeedback(null);

    if (!planActive) {
      if (!nextIsLive && stall.isLiveNow) {
        setSavingLive(true);
        try {
          await updateStallLiveStream({
            stallId: stall.id,
            isLiveNow: false,
            turnOffOnly: true,
          });
          setFeedback('Transmisión finalizada.');
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : 'No se pudo apagar EN VIVO.'
          );
        } finally {
          setSavingLive(false);
        }
      }
      return;
    }

    setSavingLive(true);
    try {
      await updateStallLiveStream({
        stallId: stall.id,
        isLiveNow: nextIsLive,
        liveTitle,
        livePlatform,
        liveUrl,
        liveScheduledFor,
        liveHighlightText,
      });
      onAudit?.(
        nextIsLive ? 'live_iniciado' : 'live_actualizado',
        nextIsLive
          ? `Activó EN VIVO en ${currentPlatformMeta.label}${liveTitle.trim() ? `: "${liveTitle.trim()}"` : ''}`
          : `Actualizó datos de transmisión En Vivo`
      );
      setFeedback(
        nextIsLive
          ? '¡Tu negocio ya aparece en la sección EN VIVO del inicio!'
          : 'Datos de transmisión guardados.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo actualizar la transmisión.'
      );
    } finally {
      setSavingLive(false);
    }
  };

  const handleOpenPayment = (plan: LivePlanOption) => {
    setSelectedPlan(plan);
    setPaymentError(null);
    setErrorMsg(null);
    setFeedback(null);
    setShowRequestForm(true);
  };

  const handleCopy = async (
    field: 'alias' | 'amount' | 'concept',
    text: string
  ) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const el = document.createElement('textarea');
        el.value = text;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failures in restricted browser contexts
    }
  };

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPaymentError(null);
    setErrorMsg(null);
    try {
      const optimized = await optimizeImageForCloud(file, {
        maxSize: 420,
        maxChars: 58000,
        preferWebP: true,
      });
      setReceiptUrl(optimized.dataUrl);
      setReceiptInfo(
        `Listo (${optimized.format.toUpperCase()} · ${formatBytes(optimized.optimizedBytes)})`
      );
    } catch (err) {
      setReceiptUrl('');
      setReceiptInfo(null);
      setPaymentError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la captura.'
      );
    }
  };

  const handleRequestPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError(null);
    setErrorMsg(null);
    setFeedback(null);

    if (stall.occupancyStatus !== 'occupied') {
      setPaymentError(
        'Tu casilla debe estar activa y ocupada antes de solicitar un plan En Vivo.'
      );
      return;
    }
    if (!zigiRef.trim() || zigiRef.trim().length < 2) {
      setPaymentError('Ingresa el número de referencia de tu pago Zigi.');
      return;
    }
    if (!receiptUrl || receiptUrl.length < 50) {
      setPaymentError(
        'Adjunta la captura de pantalla de tu comprobante de pago Zigi.'
      );
      return;
    }

    setSubmittingReq(true);
    try {
      await submitLivePlanRequest({
        stall,
        user,
        plan: selectedPlan,
        zigiReference: zigiRef,
        receiptUrl,
      });
      onAudit?.(
        'plan_live_solicitado',
        `Envió solicitud de ${selectedPlan.label} (${formatQuetzales(selectedPlan.price)}) · Ref: ${zigiRef.trim()}`
      );
      setZigiRef('');
      setReceiptUrl('');
      setReceiptInfo(null);
      setPaymentError(null);
      setShowRequestForm(false);
      setFeedback(
        `¡Pago enviado! Solicitud de ${selectedPlan.label} (${formatQuetzales(selectedPlan.price)}) en revisión. El administrador verificará tu comprobante Zigi y activará tu acceso.`
      );
    } catch (err) {
      setPaymentError(
        err instanceof Error
          ? err.message
          : 'No se pudo enviar la solicitud del plan.'
      );
    } finally {
      setSubmittingReq(false);
    }
  };

  const inputClass =
    'w-full min-h-[44px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-sm font-medium text-[#111815] focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition';

  return (
    <div className="space-y-5">
      {/* Plan Status Header */}
      <div
        className={`rounded-3xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs ${
          planActive
            ? 'border-red-200 bg-gradient-to-br from-white via-red-50/40 to-amber-50/40'
            : 'border-[#124E3F]/12 bg-white'
        }`}
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
              planActive
                ? 'bg-red-600 text-white shadow-sm'
                : 'bg-[#E6F2EC] text-[#124E3F]'
            }`}
          >
            <Radio className={`w-6 h-6 ${liveActive ? 'animate-pulse' : ''}`} />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#111815]">
                Sección En Vivo y Planes
              </h2>
              {planActive ? (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 text-emerald-900 px-2 py-0.5 text-[11px] font-bold">
                  <Sparkles className="w-3 h-3" />
                  Live Plus activo
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 text-slate-700 px-2 py-0.5 text-[11px] font-bold">
                  <Lock className="w-3 h-3" />
                  Plan Básico
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#111815]/70">
              {planActive
                ? `Tu acceso En Vivo está activo hasta el ${formatShortDate(stall.livePlanActiveUntil)} (${daysLeft} día(s) restante(s)).`
                : 'Activa un Pase Live o Plan Live Plus para aparecer destacado arriba en el inicio cuando transmitas por TikTok, Facebook, Instagram o YouTube.'}
            </p>
          </div>
        </div>

        {isOwnerMode && (
          <button
            type="button"
            onClick={() => handleOpenPayment(selectedPlan)}
            className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#124E3F] hover:bg-[#0C3A2E] text-white text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition cursor-pointer shadow-xs"
          >
            {planActive ? 'Extender plan Live' : 'Activar Plan Live'}
          </button>
        )}
      </div>

      {feedback && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm font-semibold text-red-950">
          {errorMsg}
        </div>
      )}

      {/* Emergency Turn-Off if plan expired while still flagged live */}
      {!planActive && stall.isLiveNow && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-semibold text-amber-950">
            Tu plan Live venció, pero tu casilla todavía tiene el indicador EN VIVO encendido.
          </p>
          <button
            type="button"
            disabled={savingLive}
            onClick={() => void handleSaveOrToggleLive(false)}
            className="min-h-[38px] px-4 rounded-xl bg-amber-900 text-white text-xs font-bold cursor-pointer"
          >
            Apagar EN VIVO
          </button>
        </div>
      )}

      {/* Live Stream Controls (Active plan required) */}
      {planActive && (
        <div className="rounded-3xl border border-[#124E3F]/12 bg-white p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-extrabold text-[#111815]">
                Control de transmisión
              </h3>
              <p className="text-xs text-[#111815]/65">
                Pega el enlace https:// de tu transmisión externa y enciende el botón cuando estés al aire.
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                liveActive
                  ? 'bg-red-600 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  liveActive ? 'bg-white animate-pulse' : 'bg-slate-400'
                }`}
              />
              {liveActive ? 'TRANSMITIENDO EN VIVO' : 'FUERA DE LÍNEA'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Plataforma de tu En Vivo
              </label>
              <select
                value={livePlatform}
                onChange={(e) => setLivePlatform(e.target.value as LivePlatform)}
                className={inputClass}
              >
                {LIVE_PLATFORM_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Enlace de transmisión (https://)
              </label>
              <input
                type="url"
                maxLength={300}
                value={liveUrl}
                onChange={(e) => setLiveUrl(e.target.value)}
                placeholder={currentPlatformMeta.placeholder}
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Título del En Vivo
              </label>
              <input
                type="text"
                maxLength={80}
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                placeholder="Ej. Ofertas relámpago de canasta básica"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Próximo horario programado (opcional)
              </label>
              <input
                type="text"
                maxLength={60}
                value={liveScheduledFor}
                onChange={(e) => setLiveScheduledFor(e.target.value)}
                placeholder="Ej. Hoy 7:00 PM · Viernes 6:30 PM"
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Oferta o cupón destacado durante el Live (opcional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={liveHighlightText}
                onChange={(e) => setLiveHighlightText(e.target.value)}
                placeholder="Ej. Usa el cupón LIVE15 para Q15 de descuento durante la transmisión"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {liveActive ? (
              <button
                type="button"
                disabled={savingLive}
                onClick={() => void handleSaveOrToggleLive(false)}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#111815] hover:bg-black text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Power className="w-4 h-4 text-red-400" />
                <span>{savingLive ? 'Guardando...' : 'Finalizar En Vivo'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={savingLive}
                onClick={() => void handleSaveOrToggleLive(true)}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 shadow-sm"
              >
                <Radio className="w-4 h-4" />
                <span>{savingLive ? 'Activando...' : 'Activar EN VIVO ahora'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={savingLive}
              onClick={() => void handleSaveOrToggleLive(liveActive)}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-[#124E3F]/20 bg-white hover:bg-[#E6F2EC] text-[#124E3F] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>Guardar cambios</span>
            </button>

            {safePreviewUrl && (
              <a
                href={safePreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Probar enlace</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Plans Catalog */}
      <div className="space-y-3">
        <div className="px-0.5">
          <h3 className="font-display text-base font-extrabold text-[#111815]">
            Planes para acceder a En Vivo
          </h3>
          <p className="text-xs text-[#111815]/65">
            Elige el paquete que mejor se adapte a tu negocio. Al aprobarse tu pago Zigi, tu acceso se activa automáticamente.
          </p>
        </div>

        {isMicroBusiness && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50/75 p-4 space-y-3">
            <div>
              <p className="font-display text-sm font-extrabold text-amber-950">
                Tarifas solidarias En Vivo para Micro negocios
              </p>
              <p className="text-xs text-amber-900/80 mt-0.5">
                Precios especiales para que tus transmisiones sean accesibles y sin pagar de más.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {MICRO_LIVE_PLANS.map((plan) => {
                const isSelected = selectedPlan.id === plan.id;
                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition ${
                      isSelected
                        ? 'border-[#124E3F] bg-[#124E3F] text-white shadow-md'
                        : 'border-amber-300 bg-white text-[#111815]'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p
                            className={`font-display text-sm font-extrabold ${
                              isSelected ? 'text-white' : 'text-[#111815]'
                            }`}
                          >
                            {plan.label}
                          </p>
                          <p
                            className={`font-mono-num text-2xl font-extrabold mt-1 ${
                              isSelected ? 'text-[#FCD34D]' : 'text-[#124E3F]'
                            }`}
                          >
                            {formatQuetzales(plan.price)}
                          </p>
                        </div>
                        {plan.badge && (
                          <span className="rounded-lg bg-[#FCD34D] text-[#111815] px-2 py-0.5 text-[10px] font-extrabold shrink-0">
                            {plan.badge}
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-xs ${
                          isSelected ? 'text-white/80' : 'text-[#111815]/70'
                        }`}
                      >
                        {plan.description}
                      </p>
                      <ul
                        className={`space-y-1.5 text-xs ${
                          isSelected ? 'text-white/90' : 'text-[#111815]/80'
                        }`}
                      >
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-1.5">
                            <CheckCircle2
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                isSelected ? 'text-[#FCD34D]' : 'text-emerald-700'
                              }`}
                            />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {isOwnerMode && (
                      <button
                        type="button"
                        onClick={() => handleOpenPayment(plan)}
                        className={`w-full min-h-[42px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          isSelected
                            ? 'bg-[#FCD34D] text-[#111815] hover:bg-amber-300'
                            : 'bg-[#124E3F] text-[#FCD34D] hover:bg-[#0C3A2E]'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Pagar {plan.shortLabel} · {formatQuetzales(plan.price)}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {LIVE_PLANS.map((plan) => {
            const isSelected = selectedPlan.id === plan.id;
            return (
              <div
                key={plan.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition ${
                  isSelected
                    ? 'border-[#124E3F] bg-[#E6F2EC]/55 shadow-sm ring-1 ring-[#124E3F]/20'
                    : 'border-[#124E3F]/12 bg-white'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-extrabold text-[#111815]">
                        {plan.label}
                      </p>
                      <p className="font-mono-num text-2xl font-extrabold text-[#124E3F] mt-1">
                        {formatQuetzales(plan.price)}
                      </p>
                    </div>
                    {plan.badge && (
                      <span className="rounded-lg bg-[#FCD34D] text-[#111815] px-2 py-0.5 text-[10px] font-extrabold shrink-0">
                        {plan.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#111815]/70">{plan.description}</p>
                  <ul className="space-y-1.5 text-xs text-[#111815]/80">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {isOwnerMode && (
                  <button
                    type="button"
                    onClick={() => handleOpenPayment(plan)}
                    className={`w-full min-h-[42px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#124E3F] text-[#FCD34D] hover:bg-[#0C3A2E]'
                        : 'bg-[#F4F7F4] text-[#124E3F] hover:bg-[#E6F2EC] border border-[#124E3F]/15'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Pagar {plan.shortLabel} · {formatQuetzales(plan.price)}
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Direct Zigi Payment Modal */}
      {isOwnerMode && showRequestForm && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => {
            if (!submittingReq) setShowRequestForm(false);
          }}
        >
          <div
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl bg-white shadow-2xl border border-[#124E3F]/15"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 bg-[#124E3F] text-white px-5 py-4 rounded-t-3xl">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 text-[#FCD34D] text-[11px] font-extrabold uppercase tracking-wide">
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Pago directo por Zigi</span>
                </div>
                <h3 className="font-display text-base sm:text-lg font-extrabold leading-tight truncate">
                  {selectedPlan.label}
                </h3>
                <p className="text-xs text-white/80 font-mono-num">
                  Casilla #{stall.stallNumber} · {selectedPlan.durationDays}{' '}
                  {selectedPlan.durationDays === 1 ? 'día' : 'días'} ·{' '}
                  <strong className="text-[#FCD34D]">
                    {formatQuetzales(selectedPlan.price)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                disabled={submittingReq}
                onClick={() => setShowRequestForm(false)}
                aria-label="Cerrar pago"
                className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0 disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleRequestPlan(e)}
              className="p-5 space-y-4"
            >
              {/* Quick plan switcher */}
              <div
                className={`grid gap-1.5 rounded-2xl bg-[#F4F7F4] p-1 border border-[#124E3F]/10 ${
                  isMicroBusiness ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-3'
                }`}
              >
                {availablePlans.map((plan) => {
                  const active = plan.id === selectedPlan.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => {
                        setSelectedPlan(plan);
                        setPaymentError(null);
                      }}
                      className={`min-h-[42px] rounded-xl px-2 py-1.5 text-[11px] font-bold transition cursor-pointer flex flex-col items-center justify-center leading-tight ${
                        active
                          ? 'bg-[#124E3F] text-white shadow-xs'
                          : 'text-[#111815]/75 hover:bg-white'
                      }`}
                    >
                      <span>{plan.shortLabel}</span>
                      <span
                        className={`font-mono-num text-[10px] ${
                          active ? 'text-[#FCD34D]' : 'text-[#124E3F]'
                        }`}
                      >
                        {formatQuetzales(plan.price)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Official Zigi QR Card */}
              <div className="rounded-2xl bg-[#F4F7F4] border border-[#124E3F]/12 p-4 flex flex-col items-center text-center space-y-3">
                <img
                  src={ZIGI_ACCOUNT_INFO.qrImageUrl}
                  alt="Código QR oficial Zigi KioskoGT"
                  referrerPolicy="no-referrer"
                  className="w-44 h-44 sm:w-48 sm:h-48 rounded-2xl object-contain bg-[#1D1D1D] shadow-md"
                />
                <a
                  href={ZIGI_ACCOUNT_INFO.qrImageUrl}
                  download="QR-Zigi-KioskoGT.png"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl bg-[#E6F2EC] border border-[#124E3F]/20 text-xs font-bold text-[#124E3F] hover:bg-[#D5E8DF] transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar QR de pago</span>
                </a>
              </div>

              {/* Copyable Payment Details */}
              <div className="space-y-2">
                {[
                  {
                    key: 'alias' as const,
                    label: 'Cuenta Zigi',
                    value: ZIGI_ACCOUNT_INFO.alias,
                    display: ZIGI_ACCOUNT_INFO.alias,
                  },
                  {
                    key: 'amount' as const,
                    label: 'Monto exacto',
                    value: selectedPlan.price.toFixed(2),
                    display: formatQuetzales(selectedPlan.price),
                  },
                  {
                    key: 'concept' as const,
                    label: 'Concepto sugerido',
                    value: `Live Casilla #${stall.stallNumber}`,
                    display: `Live Casilla #${stall.stallNumber}`,
                  },
                ].map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-[#111815]/55">
                        {row.label}
                      </p>
                      <p className="text-sm font-mono-num font-extrabold text-[#124E3F] truncate">
                        {row.display}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(row.key, row.value)}
                      className="min-h-[34px] px-3 rounded-lg bg-white border border-[#124E3F]/20 hover:bg-[#E6F2EC] text-[#124E3F] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 transition"
                    >
                      {copiedField === row.key ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="text-emerald-700">Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>

              {/* Steps */}
              <ol className="text-xs text-[#111815]/80 space-y-1 list-decimal list-inside rounded-2xl bg-[#E6F2EC]/55 border border-[#124E3F]/12 p-3.5">
                <li>
                  Abre tu app <strong>Zigi</strong> y escanea o carga el QR de{' '}
                  <strong>{ZIGI_ACCOUNT_INFO.alias}</strong>.
                </li>
                <li>
                  Envía{' '}
                  <strong className="font-mono-num text-[#124E3F]">
                    {formatQuetzales(selectedPlan.price)}
                  </strong>{' '}
                  con concepto{' '}
                  <strong className="font-mono-num">
                    Live Casilla #{stall.stallNumber}
                  </strong>
                  .
                </li>
                <li>Escribe tu referencia y adjunta la captura del comprobante.</li>
              </ol>

              {/* Proof Inputs */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[#124E3F] mb-1">
                    Número de referencia o boleta Zigi *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={zigiRef}
                    onChange={(e) => {
                      setZigiRef(e.target.value);
                      if (paymentError) setPaymentError(null);
                    }}
                    placeholder="Ej. ZG-98765"
                    className="w-full min-h-[44px] rounded-xl border border-[#124E3F]/20 bg-[#F8FAF8] px-3.5 text-sm font-mono-num font-semibold text-[#111815] focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#124E3F] mb-1">
                    Captura del comprobante Zigi *
                  </label>
                  <label className="min-h-[48px] flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#124E3F]/35 bg-[#F8FAF8] px-3 py-2 text-xs font-semibold cursor-pointer hover:bg-[#E6F2EC]/50 transition">
                    <Upload className="w-4 h-4 text-[#124E3F] shrink-0" />
                    <span className="truncate">
                      {receiptInfo || 'Seleccionar captura de pantalla'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleReceiptChange(e)}
                    />
                  </label>
                  {receiptUrl && (
                    <div className="mt-2 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2">
                      <img
                        src={receiptUrl}
                        alt="Vista previa del comprobante Zigi"
                        className="w-12 h-12 rounded-lg object-cover border border-emerald-300 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-emerald-900 truncate">
                          Comprobante adjunto
                        </p>
                        <p className="text-[11px] text-emerald-800/80">
                          {receiptInfo}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setReceiptUrl('');
                          setReceiptInfo(null);
                        }}
                        className="text-[11px] font-bold text-red-700 hover:underline px-2 cursor-pointer shrink-0"
                      >
                        Quitar
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {paymentError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-900">
                  {paymentError}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="submit"
                  disabled={submittingReq}
                  className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#124E3F] text-[#FCD34D] text-xs sm:text-sm font-extrabold hover:bg-[#0C3A2E] transition disabled:opacity-60 cursor-pointer shadow-xs"
                >
                  {submittingReq
                    ? 'Enviando comprobante...'
                    : `Enviar pago (${formatQuetzales(selectedPlan.price)})`}
                </button>
                <button
                  type="button"
                  disabled={submittingReq}
                  onClick={() => setShowRequestForm(false)}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[#124E3F]/20 bg-white text-xs font-bold text-[#111815] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner's Request History */}
      {isOwnerMode && requests.length > 0 && (
        <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 space-y-3 shadow-xs">
          <h3 className="font-display text-sm font-extrabold text-[#111815]">
            Historial de solicitudes Live
          </h3>
          <div className="space-y-2">
            {requests.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl border border-slate-100 bg-[#F8FAF8] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-bold text-[#111815]">
                    {req.planLabel} ·{' '}
                    <span className="font-mono-num text-[#124E3F]">
                      {formatQuetzales(req.amount)}
                    </span>
                  </p>
                  <p className="text-[#111815]/60 font-mono-num">
                    Ref: {req.zigiReference} · {formatShortDate(req.createdAt)}
                  </p>
                  {req.adminNote && (
                    <p className="text-[11px] font-medium text-[#124E3F]">
                      {req.adminNote}
                    </p>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                    req.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-900'
                      : req.status === 'rejected'
                        ? 'bg-red-100 text-red-900'
                        : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {req.status === 'approved' ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : req.status === 'rejected' ? (
                    <XCircle className="w-3 h-3" />
                  ) : (
                    <Clock className="w-3 h-3" />
                  )}
                  {req.status === 'approved'
                    ? 'Aprobado'
                    : req.status === 'rejected'
                      ? 'Rechazado'
                      : 'En revisión'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {!planActive && !isOwnerMode && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 flex items-center gap-2">
          <CalendarClock className="w-4 h-4 shrink-0" />
          <span>
            Pide al dueño de la casilla que active un Plan Live para habilitar las transmisiones en vivo.
          </span>
        </div>
      )}
    </div>
  );
};
