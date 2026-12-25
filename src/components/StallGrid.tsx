import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  Clock,
  Lock,
  Plus,
  Radio,
  Search,
  Sparkles,
  Star,
  Store,
  Tag,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  formatQuetzales,
  getBusinessTypeLabel,
  getEffectiveSubscriptionState,
  isStallLiveNow,
  type Stall,
} from '../types/kiosko';
import type { CategoryFilter } from './SideDrawer';
import { PromotionsCarousel } from './PromotionsCarousel';
import { LiveStreamsSection } from './LiveStreamsSection';

interface StallGridProps {
  stalls: Stall[];
  currentUser: User;
  currentUserId: string;
  isAdmin: boolean;
  categoryFilter: CategoryFilter;
  onChangeCategory: (cat: CategoryFilter) => void;
  onSelectStall: (stall: Stall) => void;
  onSeedMarketplace?: () => void;
  seeding?: boolean;
}

export const StallGrid: React.FC<StallGridProps> = ({
  stalls,
  currentUser,
  currentUserId,
  isAdmin,
  categoryFilter,
  onChangeCategory,
  onSelectStall,
  onSeedMarketplace,
  seeding,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [otherRubroFilter, setOtherRubroFilter] = useState<string>('all');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [onlyFreeDelivery, setOnlyFreeDelivery] = useState(false);
  const [onlyPickup, setOnlyPickup] = useState(false);
  const [onlyPromos, setOnlyPromos] = useState(false);
  const [onlyTopRated, setOnlyTopRated] = useState(false);
  const [onlyLive, setOnlyLive] = useState(false);
  const [sortBy, setSortBy] = useState<'number' | 'rating' | 'min_order' | 'open_first'>('number');

  const hasExtraFilters =
    onlyOpen ||
    onlyFreeDelivery ||
    onlyPickup ||
    onlyPromos ||
    onlyTopRated ||
    onlyLive ||
    Boolean(searchTerm.trim());

  const clearAllFilters = () => {
    setSearchTerm('');
    setOtherRubroFilter('all');
    setOnlyOpen(false);
    setOnlyFreeDelivery(false);
    setOnlyPickup(false);
    setOnlyPromos(false);
    setOnlyTopRated(false);
    setOnlyLive(false);
    setSortBy('number');
    onChangeCategory('all');
  };

  const otherRubros = useMemo(() => {
    const set = new Set<string>();
    stalls.forEach((s) => {
      if (s.occupancyStatus === 'occupied' && s.businessType === 'otro') {
        const label = s.customCategory.trim() || 'Varios';
        set.add(label);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [stalls]);

  const filteredStalls = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const anyQuickFilter =
      onlyOpen || onlyFreeDelivery || onlyPickup || onlyPromos || onlyTopRated || onlyLive;

    const list = stalls.filter((stall) => {
      if (categoryFilter !== 'all') {
        if (stall.occupancyStatus === 'available') return false;
        if (stall.businessType !== categoryFilter) return false;
        if (
          categoryFilter === 'otro' &&
          otherRubroFilter !== 'all' &&
          (stall.customCategory.trim() || 'Varios') !== otherRubroFilter
        ) {
          return false;
        }
      }

      if (anyQuickFilter) {
        if (stall.occupancyStatus !== 'occupied') return false;
        if (getEffectiveSubscriptionState(stall) === 'suspended') return false;
        if (onlyOpen && !stall.isOpen) return false;
        if (onlyFreeDelivery && stall.deliveryType !== 'free') return false;
        if (onlyPickup && !stall.allowPickup) return false;
        if (onlyPromos && !stall.hasActivePromotions) return false;
        if (onlyLive && !isStallLiveNow(stall)) return false;
        if (onlyTopRated && ((stall.ratingCount ?? 0) === 0 || (stall.ratingAvg ?? 0) < 4)) {
          return false;
        }
      }

      if (term) {
        const hay = [
          `casilla ${stall.stallNumber}`,
          `#${stall.stallNumber}`,
          stall.businessName,
          getBusinessTypeLabel(stall.businessType, stall.customCategory),
          stall.publicZone,
          stall.coverageZones || '',
          (stall.paymentMethods || []).join(' '),
          stall.searchKeywords || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(term)) return false;
      }

      return true;
    });

    if (sortBy === 'number') return list;

    return [...list].sort((a, b) => {
      const aOcc = a.occupancyStatus === 'occupied' && getEffectiveSubscriptionState(a) !== 'suspended';
      const bOcc = b.occupancyStatus === 'occupied' && getEffectiveSubscriptionState(b) !== 'suspended';
      if (aOcc !== bOcc) return aOcc ? -1 : 1;

      if (sortBy === 'rating') {
        const diff = (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0);
        if (Math.abs(diff) > 0.01) return diff;
        return (b.ratingCount ?? 0) - (a.ratingCount ?? 0);
      }
      if (sortBy === 'min_order') {
        return (a.minOrderAmount ?? 0) - (b.minOrderAmount ?? 0);
      }
      if (sortBy === 'open_first') {
        if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
      }
      return a.stallNumber - b.stallNumber;
    });
  }, [
    stalls,
    categoryFilter,
    otherRubroFilter,
    searchTerm,
    onlyOpen,
    onlyFreeDelivery,
    onlyPickup,
    onlyPromos,
    onlyTopRated,
    onlyLive,
    sortBy,
  ]);

  const stats = useMemo(() => {
    let active = 0;
    let available = 0;
    let suspended = 0;
    stalls.forEach((s) => {
      if (s.occupancyStatus === 'available') available++;
      else if (s.occupancyStatus === 'occupied') {
        if (getEffectiveSubscriptionState(s) === 'suspended') suspended++;
        else active++;
      }
    });
    return { active, available, suspended };
  }, [stalls]);

  const filterTabs: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: 'Todas las casillas' },
    { id: 'ambulante', label: 'Micro negocios' },
    { id: 'tienda', label: 'Tiendas' },
    { id: 'abarroteria', label: 'Abarroterías' },
    { id: 'distribuidora', label: 'Distribuidoras' },
    { id: 'otro', label: 'Otros negocios' },
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Header & Search */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#111815] tracking-tight">
            Plaza de Locales KioskoGT
          </h1>
          <p className="text-xs sm:text-sm font-medium text-[#111815]/65 mt-1 font-mono-num">
            {stats.active} activos · {stats.available} espacios disponibles ·{' '}
            {stats.suspended} suspendidos
          </p>
        </div>

        <div className="relative w-full lg:w-96">
          <Search className="w-4 h-4 text-[#124E3F]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar tienda, producto, zona, pago o #..."
            className="w-full min-h-[44px] rounded-2xl border border-[#124E3F]/15 bg-white pl-10 pr-9 text-sm font-medium text-[#111815] placeholder:text-[#111815]/45 shadow-xs focus:outline-none focus:border-[#124E3F] focus:ring-2 focus:ring-[#124E3F]/15 transition"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Live Streams Shortcut Section (Paid Live Plus) */}
      <LiveStreamsSection
        stalls={stalls}
        currentUser={currentUser}
        onSelectStall={onSelectStall}
      />

      {/* Auto-sliding Promotions & Discounts Carousel */}
      <PromotionsCarousel stalls={stalls} onSelectStall={onSelectStall} />

      {/* Quick Filters & Sort Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { active: onlyLive, toggle: () => setOnlyLive((v) => !v), label: 'En vivo' },
            { active: onlyOpen, toggle: () => setOnlyOpen((v) => !v), label: 'Solo abiertas' },
            { active: onlyFreeDelivery, toggle: () => setOnlyFreeDelivery((v) => !v), label: 'Envío gratis' },
            { active: onlyPickup, toggle: () => setOnlyPickup((v) => !v), label: 'Retiro en local' },
            { active: onlyPromos, toggle: () => setOnlyPromos((v) => !v), label: 'Con promociones' },
            { active: onlyTopRated, toggle: () => setOnlyTopRated((v) => !v), label: '4★ o más' },
          ].map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={f.toggle}
              className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition cursor-pointer ${
                f.active
                  ? 'bg-[#124E3F] border-[#124E3F] text-[#FCD34D] shadow-xs'
                  : 'bg-white border-[#124E3F]/15 text-[#111815]/75 hover:bg-[#E6F2EC]/70'
              }`}
            >
              {f.label}
            </button>
          ))}
          {hasExtraFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Limpiar
            </button>
          )}
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          aria-label="Ordenar negocios"
          className="min-h-[34px] rounded-xl border border-[#124E3F]/15 bg-white px-3 py-1 text-xs font-semibold text-[#111815] focus:outline-none focus:border-[#124E3F] cursor-pointer"
        >
          <option value="number">Orden: # Casilla</option>
          <option value="open_first">Abiertas primero</option>
          <option value="rating">Mejor calificadas</option>
          <option value="min_order">Menor pedido mínimo</option>
        </select>
      </div>

      {/* Segmented Interactive Filter Bar */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1 p-1.5 rounded-2xl bg-[#E6F2EC]/85 border border-[#124E3F]/8 min-w-max">
          {filterTabs.map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onChangeCategory(tab.id);
                  setOtherRubroFilter('all');
                }}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer ${
                  active
                    ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                    : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-filter for Otros negocios */}
      {categoryFilter === 'otro' && otherRubros.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <span className="text-xs font-semibold text-[#111815]/60 pr-1 shrink-0">
            Rubros:
          </span>
          <button
            type="button"
            onClick={() => setOtherRubroFilter('all')}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
              otherRubroFilter === 'all'
                ? 'bg-[#111815] text-[#FCD34D] shadow-xs'
                : 'bg-white border border-[#124E3F]/12 text-[#111815]/80 hover:bg-[#E6F2EC]'
            }`}
          >
            Todos
          </button>
          {otherRubros.map((rubro) => (
            <button
              key={rubro}
              type="button"
              onClick={() => setOtherRubroFilter(rubro)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                otherRubroFilter === rubro
                  ? 'bg-[#111815] text-[#FCD34D] shadow-xs'
                  : 'bg-white border border-[#124E3F]/12 text-[#111815]/80 hover:bg-[#E6F2EC]'
              }`}
            >
              {rubro}
            </button>
          ))}
        </div>
      )}

      {/* Empty states */}
      {stalls.length === 0 ? (
        <div className="rounded-3xl border border-[#124E3F]/12 bg-white p-10 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-[#E6F2EC] flex items-center justify-center mx-auto">
            <Store className="w-7 h-7 text-[#124E3F]" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-extrabold text-[#111815]">
              La plaza aún no tiene casillas creadas
            </h2>
            <p className="text-sm text-[#111815]/65 max-w-md mx-auto">
              {isAdmin
                ? 'Como administrador de KioskoGT, puedes inicializar las primeras 36 casillas conectadas con un clic.'
                : 'El administrador pronto habilitará las casillas comerciales de KioskoGT.'}
            </p>
          </div>
          {isAdmin && onSeedMarketplace && (
            <button
              type="button"
              onClick={onSeedMarketplace}
              disabled={seeding}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#124E3F] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0C3A2E] transition disabled:opacity-60 cursor-pointer shadow-sm"
            >
              <Sparkles className="w-4 h-4 text-[#FCD34D]" />
              <span>
                {seeding ? 'Creando casillas...' : 'Crear 36 casillas iniciales'}
              </span>
            </button>
          )}
        </div>
      ) : filteredStalls.length === 0 ? (
        <div className="rounded-3xl border border-[#124E3F]/12 bg-white p-10 text-center space-y-3 shadow-sm">
          <p className="font-semibold text-[#111815]">
            No hay locales que coincidan con este filtro.
          </p>
          <button
            type="button"
            onClick={clearAllFilters}
            className="min-h-[44px] rounded-2xl bg-[#124E3F] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0C3A2E] transition cursor-pointer"
          >
            Ver todas las casillas
          </button>
        </div>
      ) : (
        /* 3-Row Connected Marketplace Grid */
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-medium text-[#111815]/60 px-1">
            <span>Cuadrícula de locales · 3 filas desplazables</span>
            <span className="font-mono-num">
              {filteredStalls.length} casillas
            </span>
          </div>

          <div className="rounded-3xl bg-white p-2 border border-[#124E3F]/10 shadow-[0_2px_10px_rgba(17,24,21,0.04),0_18px_42px_-14px_rgba(18,78,63,0.12)]">
            <div className="overflow-x-auto kiosko-scroll rounded-2xl">
              <div className="grid grid-rows-3 grid-flow-col auto-cols-[204px] sm:auto-cols-[238px] gap-px bg-[#124E3F]/12 min-w-max">
                {filteredStalls.map((stall) => {
                  const subState = getEffectiveSubscriptionState(stall);
                  const isOwner = stall.ownerId === currentUserId;

                  if (stall.occupancyStatus === 'available') {
                    return (
                      <button
                        key={stall.id}
                        type="button"
                        onClick={() => onSelectStall(stall)}
                        className="h-[176px] sm:h-[192px] bg-[#E6F2EC]/60 hover:bg-[#E6F2EC] p-4 flex flex-col justify-between text-left transition-colors duration-150 group focus-visible:outline-2 focus-visible:outline-[#124E3F] cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="font-mono-num text-xs font-semibold text-[#124E3F]">
                            Casilla #{String(stall.stallNumber).padStart(2, '0')}
                          </span>
                          <span className="w-7 h-7 rounded-xl bg-white/90 text-[#124E3F] flex items-center justify-center shadow-xs group-hover:scale-105 group-hover:bg-[#124E3F] group-hover:text-[#FCD34D] transition-all duration-150">
                            <Plus className="w-4 h-4" />
                          </span>
                        </div>

                        <div>
                          <p className="font-display text-base sm:text-lg font-bold text-[#111815] leading-tight">
                            Espacio Disponible
                          </p>
                          <p className="text-xs text-[#111815]/65 mt-1">
                            Toca para alquilar este local
                          </p>
                        </div>

                        <div className="text-[11px] font-semibold text-[#124E3F] border-t border-[#124E3F]/12 pt-2">
                          Desde Q300/mes · Zigi
                        </div>
                      </button>
                    );
                  }

                  if (stall.occupancyStatus === 'pending') {
                    return (
                      <button
                        key={stall.id}
                        type="button"
                        onClick={() => onSelectStall(stall)}
                        className="h-[176px] sm:h-[192px] bg-amber-50/80 hover:bg-amber-50 p-4 flex flex-col justify-between text-left transition-colors duration-150 cursor-pointer"
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="font-mono-num text-xs font-semibold text-[#124E3F]">
                            Casilla #{String(stall.stallNumber).padStart(2, '0')}
                          </span>
                          <Clock className="w-4 h-4 text-amber-700" />
                        </div>

                        <div>
                          <p className="font-display text-base font-bold text-[#111815] line-clamp-2">
                            {stall.businessName || 'Solicitud recibida'}
                          </p>
                          <p className="text-xs font-semibold text-amber-800 mt-1">
                            Pago Zigi en revisión
                          </p>
                        </div>

                        <div className="text-[11px] font-medium text-[#111815]/65 border-t border-amber-900/10 pt-2 truncate">
                          {isOwner ? 'Tu solicitud está pendiente' : 'Reservado'}
                        </div>
                      </button>
                    );
                  }

                  if (subState === 'suspended') {
                    return (
                      <button
                        key={stall.id}
                        type="button"
                        onClick={() => onSelectStall(stall)}
                        className="h-[176px] sm:h-[192px] bg-[#ECEFED] hover:bg-[#E4E8E5] p-4 flex flex-col justify-between text-left transition-colors duration-150 cursor-pointer"
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="font-mono-num text-xs font-semibold text-[#111815]/60">
                            Casilla #{String(stall.stallNumber).padStart(2, '0')}
                          </span>
                          <Lock className="w-4 h-4 text-red-700" />
                        </div>

                        <div className="space-y-1">
                          <p className="font-display text-sm font-bold text-[#111815] line-clamp-1">
                            {stall.businessName}
                          </p>
                          <div className="flex items-start gap-1.5 text-red-800">
                            <AlertOctagon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <p className="text-xs font-medium leading-snug">
                              Local suspendido temporalmente por falta de pago
                            </p>
                          </div>
                        </div>

                        <div className="text-[11px] font-semibold text-[#111815]/65 border-t border-[#111815]/10 pt-2">
                          {isOwner ? 'Toca para renovar por Zigi' : 'Catálogo oculto'}
                        </div>
                      </button>
                    );
                  }

                  // Occupied & Active
                  const categoryLabel = getBusinessTypeLabel(
                    stall.businessType,
                    stall.customCategory
                  );
                  const deliveryLabel =
                    stall.deliveryType === 'free'
                      ? 'Envío gratis'
                      : `Envío ${formatQuetzales(stall.deliveryFee)}`;

                  return (
                    <button
                      key={stall.id}
                      type="button"
                      onClick={() => onSelectStall(stall)}
                      className="h-[176px] sm:h-[192px] bg-white hover:bg-[#F9FBFA] p-4 flex flex-col justify-between text-left transition-colors duration-150 group focus-visible:outline-2 focus-visible:outline-[#124E3F] cursor-pointer"
                    >
                      {/* Top: Logo + Status Text */}
                      <div className="flex items-start justify-between gap-2 w-full">
                        <div className="w-12 h-12 rounded-2xl border border-[#124E3F]/10 bg-[#E6F2EC]/70 overflow-hidden shrink-0 flex items-center justify-center shadow-xs">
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

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`text-xs font-bold whitespace-nowrap ${
                              stall.isOpen ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {stall.isOpen ? 'Abierto' : 'Cerrado'}
                          </span>
                          {isStallLiveNow(stall) && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-white bg-red-600 px-1.5 py-0.5 rounded-md shadow-xs">
                              <Radio className="w-2.5 h-2.5 animate-pulse" />
                              EN VIVO
                            </span>
                          )}
                          {stall.hasActivePromotions && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#124E3F] bg-[#FCD34D]/65 px-1.5 py-0.5 rounded-md">
                              <Tag className="w-2.5 h-2.5" />
                              Promo
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Middle: Business Name + Category + Rating */}
                      <div className="min-w-0 w-full">
                        <p className="font-display text-sm sm:text-base font-bold text-[#111815] line-clamp-2 leading-tight group-hover:text-[#124E3F] transition-colors">
                          {stall.businessName}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-[#111815]/60 mt-0.5 min-w-0">
                          <span className="truncate">{categoryLabel}</span>
                          {(stall.ratingCount ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 font-mono-num font-bold text-amber-600 shrink-0">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                              {(stall.ratingAvg ?? 0).toFixed(1)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Bottom: Delivery + Stall number */}
                      <div className="w-full flex items-center justify-between gap-1 text-[11px] font-semibold text-[#124E3F] border-t border-[#124E3F]/10 pt-2">
                        <span className="truncate">{deliveryLabel}</span>
                        <span className="font-mono-num shrink-0 text-[#111815]/50">
                          #{String(stall.stallNumber).padStart(2, '0')}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
