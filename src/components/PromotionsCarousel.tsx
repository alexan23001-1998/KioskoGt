import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Gift,
  Pause,
  Play,
  Store,
  Tag,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import {
  formatQuetzales,
  formatShortDate,
  isStallPubliclyActive,
  type PromotionKind,
  type Stall,
  type StallPromotion,
} from '../types/kiosko';
import { fetchActiveStallPromotions } from '../services/kioskoService';

interface PromotionsCarouselProps {
  stalls: Stall[];
  onSelectStall: (stall: Stall) => void;
}

interface FeaturedPromoItem {
  promo: StallPromotion;
  stall: Stall;
}

const AUTO_SLIDE_MS = 4500;
const MAX_PROMO_STALLS = 12;

const KIND_META: Record<
  PromotionKind,
  { label: string; badgeCls: string; bgCls: string; accentCls: string }
> = {
  coupon: {
    label: 'Cupón',
    badgeCls: 'bg-[#FCD34D] text-[#111815]',
    bgCls: 'from-[#124E3F] via-[#0F4235] to-[#0A2F26]',
    accentCls: 'text-[#FCD34D]',
  },
  combo: {
    label: 'Combo especial',
    badgeCls: 'bg-amber-300 text-[#111815]',
    bgCls: 'from-[#0F3D31] via-[#124E3F] to-[#1A5E4B]',
    accentCls: 'text-amber-300',
  },
  promo: {
    label: 'Descuento',
    badgeCls: 'bg-emerald-300 text-[#0A2F26]',
    bgCls: 'from-[#0C3A2E] via-[#124E3F] to-[#0E4A3B]',
    accentCls: 'text-emerald-300',
  },
};

export const PromotionsCarousel: React.FC<PromotionsCarouselProps> = ({
  stalls,
  onSelectStall,
}) => {
  const [items, setItems] = useState<FeaturedPromoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  const promoStalls = useMemo(
    () =>
      stalls
        .filter((s) => isStallPubliclyActive(s) && Boolean(s.hasActivePromotions))
        .slice(0, MAX_PROMO_STALLS),
    [stalls],
  );

  // Stable primitive key so we don't refetch on unrelated stall edits
  const promoStallsKey = useMemo(
    () => promoStalls.map((s) => s.id).sort().join('|'),
    [promoStalls],
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  useEffect(() => {
    if (!promoStallsKey) {
      setItems([]);
      setCurrentIndex(0);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const targetIds = promoStallsKey.split('|').filter(Boolean);
    const stallMap = new Map(stalls.map((s) => [s.id, s]));

    void Promise.all(
      targetIds.map(async (id) => {
        const list = await fetchActiveStallPromotions(id);
        const stall = stallMap.get(id);
        if (!stall) return [];
        return list.map((promo) => ({ promo, stall }));
      }),
    )
      .then((results) => {
        if (cancelled) return;
        const flattened = results.flat();
        // Sort newest updates first, cap carousel length to keep dots clean
        flattened.sort(
          (a, b) =>
            (b.promo.updatedAt?.toMillis?.() || 0) -
            (a.promo.updatedAt?.toMillis?.() || 0),
        );
        const nextItems = flattened.slice(0, 15);
        setItems(nextItems);
        setCurrentIndex((prev) => (prev >= nextItems.length ? 0 : prev));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [promoStallsKey]);

  const count = items.length;
  const effectiveAutoSlide = count > 1 && !isPaused && !isHovered && !prefersReducedMotion;

  useEffect(() => {
    if (!effectiveAutoSlide) return;
    const timer = window.setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % count);
    }, AUTO_SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [effectiveAutoSlide, count]);

  if (loading && items.length === 0) return null;
  if (count === 0) return null;

  const goPrev = () => setCurrentIndex((prev) => (prev - 1 + count) % count);
  const goNext = () => setCurrentIndex((prev) => (prev + 1) % count);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    touchEndX.current = null;
    setIsHovered(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = () => {
    if (touchStartX.current !== null && touchEndX.current !== null) {
      const diff = touchStartX.current - touchEndX.current;
      if (Math.abs(diff) > 45) {
        if (diff > 0) goNext();
        else goPrev();
      }
    }
    touchStartX.current = null;
    touchEndX.current = null;
    setIsHovered(false);
  };

  const handleCopyCode = async (e: React.MouseEvent, id: string, code: string) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      // Ignore clipboard permission errors in restricted browsers
    }
  };

  return (
    <div
      className="space-y-2.5"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      aria-label="Promociones y descuentos destacados"
    >
      {/* Header row */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-xl bg-[#124E3F] text-[#FCD34D] flex items-center justify-center shrink-0 shadow-xs">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-extrabold text-[#111815] leading-tight truncate">
              Promociones y descuentos activos
            </h2>
            <p className="text-[11px] font-medium text-[#111815]/60">
              {count} oferta{count === 1 ? '' : 's'} de casillas locales
              {count > 1 ? ' · desliza automáticamente' : ''}
            </p>
          </div>
        </div>

        {count > 1 && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              aria-label={isPaused ? 'Reanudar carrusel' : 'Pausar carrusel'}
              title={isPaused ? 'Reanudar' : 'Pausar'}
              className="w-8 h-8 rounded-xl border border-[#124E3F]/15 bg-white text-[#124E3F] flex items-center justify-center hover:bg-[#E6F2EC] transition cursor-pointer"
            >
              {isPaused ? (
                <Play className="w-3.5 h-3.5" />
              ) : (
                <Pause className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Promoción anterior"
              className="w-8 h-8 rounded-xl border border-[#124E3F]/15 bg-white text-[#124E3F] flex items-center justify-center hover:bg-[#E6F2EC] transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Siguiente promoción"
              className="w-8 h-8 rounded-xl border border-[#124E3F]/15 bg-white text-[#124E3F] flex items-center justify-center hover:bg-[#E6F2EC] transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Sliding viewport */}
      <div
        className="relative overflow-hidden rounded-3xl shadow-[0_14px_32px_-16px_rgba(18,78,63,0.45)] border border-[#124E3F]/15"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${currentIndex * 100}%)` }}
        >
          {items.map(({ promo, stall }) => {
            const meta = KIND_META[promo.kind] || KIND_META.promo;
            const liveStall = stalls.find((s) => s.id === stall.id) || stall;
            const discountText =
              promo.discountType === 'percent'
                ? `-${promo.discountValue}%`
                : `-${formatQuetzales(promo.discountValue)}`;
            const isCopied = copiedId === promo.id;

            return (
              <div
                key={`${stall.id}-${promo.id}`}
                role="button"
                tabIndex={0}
                onClick={() => onSelectStall(liveStall)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectStall(liveStall);
                  }
                }}
                className={`w-full shrink-0 bg-gradient-to-br ${meta.bgCls} text-white p-5 sm:p-6 cursor-pointer relative overflow-hidden group focus-visible:outline-2 focus-visible:outline-[#FCD34D]`}
              >
                {/* Decorative ambient glow */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-12 -top-12 w-44 h-44 rounded-full bg-[#FCD34D]/15 blur-2xl"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-10 -bottom-14 w-40 h-40 rounded-full bg-emerald-400/10 blur-2xl"
                />

                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  {/* Left: Stall + Promo details */}
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${meta.badgeCls}`}
                      >
                        {promo.kind === 'combo' ? (
                          <Gift className="w-3 h-3" />
                        ) : (
                          <Tag className="w-3 h-3" />
                        )}
                        {meta.label}
                      </span>

                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90">
                        <span className="w-5 h-5 rounded-md bg-white/15 overflow-hidden flex items-center justify-center shrink-0">
                          {liveStall.logoUrl ? (
                            <img
                              src={liveStall.logoUrl}
                              alt={liveStall.businessName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Store className="w-3 h-3 text-[#FCD34D]" />
                          )}
                        </span>
                        <span className="truncate max-w-[180px] sm:max-w-[260px]">
                          {liveStall.businessName}
                        </span>
                        <span className="font-mono-num text-[11px] text-white/65">
                          #{String(liveStall.stallNumber).padStart(2, '0')}
                        </span>
                      </span>

                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          liveStall.isOpen
                            ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-300/30'
                            : 'bg-white/10 text-white/75 border border-white/15'
                        }`}
                      >
                        {liveStall.isOpen ? 'Abierto ahora' : 'Cerrado'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-display text-lg sm:text-2xl font-extrabold leading-tight tracking-tight text-white">
                        {promo.title}
                      </h3>
                      {promo.description && (
                        <p className="text-xs sm:text-sm text-white/80 line-clamp-2 max-w-xl">
                          {promo.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-white/75">
                      <span>
                        {promo.minOrderAmount > 0
                          ? `Compra mínima: ${formatQuetzales(promo.minOrderAmount)}`
                          : 'Sin compra mínima'}
                      </span>
                      {promo.expiresAt && (
                        <span>· Vence: {formatShortDate(promo.expiresAt)}</span>
                      )}
                    </div>
                  </div>

                  {/* Right: Big discount + coupon copy + CTA */}
                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2.5 shrink-0">
                    <div className="text-left sm:text-right">
                      <p
                        className={`font-display font-mono-num text-3xl sm:text-4xl font-black leading-none ${meta.accentCls}`}
                      >
                        {discountText}
                      </p>
                      <p className="text-[11px] font-semibold text-white/70 mt-1">
                        {promo.kind === 'combo' && promo.bundlePrice
                          ? `Combo ${formatQuetzales(promo.bundlePrice)}`
                          : 'de descuento'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {promo.code && (
                        <button
                          type="button"
                          onClick={(e) => void handleCopyCode(e, promo.id, promo.code)}
                          className="min-h-[36px] px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-mono font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                          title="Copiar código"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#FCD34D]" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>{promo.code}</span>
                            </>
                          )}
                        </button>
                      )}

                      <span className="min-h-[36px] px-3.5 rounded-xl bg-[#FCD34D] group-hover:bg-amber-300 text-[#111815] text-xs font-extrabold inline-flex items-center gap-1 transition shadow-xs">
                        <span>Ver tienda</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Indicator dots */}
      {count > 1 && (
        <div className="flex items-center justify-center gap-1.5 pt-0.5">
          {items.map((entry, idx) => {
            const active = idx === currentIndex;
            return (
              <button
                key={`dot-${entry.stall.id}-${entry.promo.id}`}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Ir a promoción ${idx + 1}`}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  active
                    ? 'w-7 bg-[#124E3F]'
                    : 'w-2 bg-[#124E3F]/25 hover:bg-[#124E3F]/50'
                }`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
