import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  ExternalLink,
  Flag,
  Radio,
  Store,
  X,
  CheckCircle2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  getLivePlatformLabel,
  getSafeLiveUrl,
  hasActiveLivePlan,
  isStallLiveNow,
  isStallPubliclyActive,
  type Stall,
} from '../types/kiosko';
import { submitLiveReport } from '../services/kioskoService';

interface LiveStreamsSectionProps {
  stalls: Stall[];
  currentUser: User;
  onSelectStall: (stall: Stall) => void;
}

export const LiveStreamsSection: React.FC<LiveStreamsSectionProps> = ({
  stalls,
  currentUser,
  onSelectStall,
}) => {
  const [reportTarget, setReportTarget] = useState<Stall | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const { liveNow, upcoming } = useMemo(() => {
    const now = Date.now();
    const active: Stall[] = [];
    const scheduled: Stall[] = [];

    for (const stall of stalls) {
      if (!isStallPubliclyActive(stall)) continue;
      if (!hasActiveLivePlan(stall, now)) continue;
      if (isStallLiveNow(stall, now)) {
        active.push(stall);
      } else if (stall.liveScheduledFor && stall.liveScheduledFor.trim().length > 0) {
        scheduled.push(stall);
      }
    }

    active.sort(
      (a, b) => (b.liveStartedAt?.toMillis() || 0) - (a.liveStartedAt?.toMillis() || 0)
    );
    return { liveNow: active, upcoming: scheduled };
  }, [stalls]);

  if (liveNow.length === 0 && upcoming.length === 0) {
    return null;
  }

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    setReporting(true);
    setReportFeedback(null);
    try {
      await submitLiveReport({
        stall: reportTarget,
        user: currentUser,
        reason: reportReason,
      });
      setReportFeedback({
        type: 'ok',
        text: 'Gracias por reportar. El equipo de KioskoGT revisará este enlace.',
      });
      setReportReason('');
      window.setTimeout(() => {
        setReportTarget(null);
        setReportFeedback(null);
      }, 1800);
    } catch (err) {
      setReportFeedback({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'No se pudo enviar el reporte.',
      });
    } finally {
      setReporting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Radio className="w-4 h-4 animate-pulse" />
          </span>
          <div>
            <h2 className="font-display text-sm sm:text-base font-extrabold text-[#111815] leading-tight">
              {liveNow.length > 0
                ? 'Locales En Vivo ahora'
                : 'Próximas transmisiones En Vivo'}
            </h2>
            <p className="text-[11px] font-medium text-[#111815]/60">
              {liveNow.length > 0
                ? `${liveNow.length} transmisión(es) activa(s) · Abre el live o visita su tienda`
                : 'Comercios con Plan Live Plus programados'}
            </p>
          </div>
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wide text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-lg">
          Live Plus
        </span>
      </div>

      {/* Horizontal cards strip */}
      <div className="overflow-x-auto pb-1.5 kiosko-scroll">
        <div className="flex items-stretch gap-3 min-w-max">
          {liveNow.map((stall) => {
            const safeUrl = getSafeLiveUrl(stall.liveUrl);
            const platformLabel = getLivePlatformLabel(stall.livePlatform);

            return (
              <article
                key={stall.id}
                className="w-[276px] sm:w-[304px] rounded-2xl border border-red-200 bg-gradient-to-br from-white via-white to-red-50/45 p-4 flex flex-col justify-between gap-3 shadow-xs shrink-0"
              >
                <div className="space-y-2.5">
                  {/* Top row: avatar + badges */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl p-0.5 bg-gradient-to-tr from-red-600 via-rose-500 to-amber-400 shrink-0">
                        <div className="w-full h-full rounded-[10px] bg-white overflow-hidden flex items-center justify-center">
                          {stall.logoUrl ? (
                            <img
                              src={stall.logoUrl}
                              alt={stall.businessName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Store className="w-5 h-5 text-[#124E3F]" />
                          )}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <p className="font-display text-sm font-extrabold text-[#111815] truncate">
                          {stall.businessName}
                        </p>
                        <p className="text-[11px] font-semibold text-[#124E3F] font-mono-num truncate">
                          Casilla #{String(stall.stallNumber).padStart(2, '0')} · {platformLabel}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2 py-0.5 text-[10px] font-extrabold text-white uppercase tracking-wide shrink-0 shadow-xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                      En Vivo
                    </span>
                  </div>

                  {/* Title & Highlight */}
                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm font-bold text-[#111815] line-clamp-2 leading-snug">
                      {stall.liveTitle || `¡${stall.businessName} está transmitiendo en vivo!`}
                    </p>
                    {stall.liveHighlightText && (
                      <p className="text-[11px] font-semibold text-[#124E3F] bg-[#FCD34D]/30 border border-[#FCD34D]/60 rounded-lg px-2 py-1 line-clamp-1">
                        {stall.liveHighlightText}
                      </p>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-2 border-t border-red-100">
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-h-[38px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Ver En Vivo</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectStall(stall)}
                    className="min-h-[38px] px-3 rounded-xl bg-[#124E3F] hover:bg-[#0C3A2E] text-white text-xs font-bold transition cursor-pointer shrink-0"
                  >
                    Tienda
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportTarget(stall);
                      setReportReason('');
                      setReportFeedback(null);
                    }}
                    title="Reportar transmisión"
                    aria-label={`Reportar transmisión de ${stall.businessName}`}
                    className="min-h-[38px] w-9 rounded-xl border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 flex items-center justify-center transition cursor-pointer shrink-0"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}

          {upcoming.map((stall) => {
            const platformLabel = getLivePlatformLabel(stall.livePlatform);
            return (
              <article
                key={`upcoming-${stall.id}`}
                className="w-[248px] sm:w-[268px] rounded-2xl border border-[#124E3F]/15 bg-white p-4 flex flex-col justify-between gap-3 shadow-xs shrink-0"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-10 h-10 rounded-xl border border-[#124E3F]/12 bg-[#E6F2EC] overflow-hidden flex items-center justify-center shrink-0">
                        {stall.logoUrl ? (
                          <img
                            src={stall.logoUrl}
                            alt={stall.businessName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Store className="w-4 h-4 text-[#124E3F]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-display text-sm font-extrabold text-[#111815] truncate">
                          {stall.businessName}
                        </p>
                        <p className="text-[11px] font-semibold text-[#111815]/60 truncate">
                          {platformLabel}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#E6F2EC] text-[#124E3F] px-2 py-0.5 text-[10px] font-bold shrink-0">
                      <CalendarClock className="w-3 h-3" />
                      Pronto
                    </span>
                  </div>

                  <p className="text-xs font-bold text-[#124E3F]">
                    {stall.liveScheduledFor}
                  </p>
                  {stall.liveTitle && (
                    <p className="text-xs text-[#111815]/75 line-clamp-2">
                      {stall.liveTitle}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onSelectStall(stall)}
                  className="w-full min-h-[36px] rounded-xl border border-[#124E3F]/20 bg-[#F8FAF8] hover:bg-[#E6F2EC] text-[#124E3F] text-xs font-bold transition cursor-pointer"
                >
                  Ver tienda
                </button>
              </article>
            );
          })}
        </div>
      </div>

      {/* Report Modal (Google Play compliance for external live content) */}
      {reportTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setReportTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white p-5 space-y-4 shadow-2xl border border-[#124E3F]/10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-extrabold text-[#111815]">
                  Reportar transmisión externa
                </h3>
                <p className="text-xs text-[#111815]/65 mt-0.5">
                  {reportTarget.businessName} · Casilla #{reportTarget.stallNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                aria-label="Cerrar reporte"
                className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-[#111815]/65 leading-relaxed">
              Las transmisiones se realizan en plataformas externas propiedad de cada comercio. Si el enlace no funciona o contiene contenido inapropiado, repórtalo aquí.
            </p>

            {reportFeedback && (
              <div
                className={`rounded-xl p-3 text-xs font-semibold flex items-center gap-2 ${
                  reportFeedback.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    : 'bg-red-50 text-red-900 border border-red-200'
                }`}
              >
                {reportFeedback.type === 'ok' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>{reportFeedback.text}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmitReport(e)} className="space-y-3">
              <textarea
                required
                minLength={5}
                maxLength={400}
                rows={3}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Describe brevemente el problema (ej. enlace caído, contenido engañoso, etc.)"
                className="w-full rounded-xl border border-[#124E3F]/20 bg-[#F8FAF8] p-3 text-xs font-medium text-[#111815] focus:bg-white focus:border-[#124E3F] focus:outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={reporting}
                  className="flex-1 min-h-[40px] rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  {reporting ? 'Enviando...' : 'Enviar reporte'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
