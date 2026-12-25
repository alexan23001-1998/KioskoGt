import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Gift,
  Plus,
  Tag,
  Trash2,
  ToggleLeft,
  ToggleRight,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  deleteStallPromotion,
  subscribeStallPromotions,
  upsertStallPromotion,
} from '../../services/kioskoService';
import {
  formatQuetzales,
  formatShortDate,
  type DiscountType,
  type PromotionKind,
  type Stall,
  type StallPromotion,
} from '../../types/kiosko';

interface PromotionsTabProps {
  stall: Stall;
  onAuditEvent?: (action: string, summary: string) => void;
}

const KIND_LABELS: Record<PromotionKind, { label: string; cls: string }> = {
  coupon: { label: 'Cupón', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  combo: { label: 'Combo', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  promo: { label: 'Promoción', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
};

export const PromotionsTab: React.FC<PromotionsTabProps> = ({ stall, onAuditEvent }) => {
  const [promos, setPromos] = useState<StallPromotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [kind, setKind] = useState<PromotionKind>('coupon');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('percent');
  const [discountValue, setDiscountValue] = useState('10');
  const [minOrderAmount, setMinOrderAmount] = useState('0');
  const [bundlePrice, setBundlePrice] = useState('');
  const [expiresAtIso, setExpiresAtIso] = useState('');
  const [active, setActive] = useState(true);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeStallPromotions(
      stall.id,
      (list) => {
        setPromos(list);
        setLoading(false);
      },
      () => setLoading(false),
    );
    return () => unsub();
  }, [stall.id]);

  const resetForm = () => {
    setEditingId(null);
    setKind('coupon');
    setTitle('');
    setDescription('');
    setCode('');
    setDiscountType('percent');
    setDiscountValue('10');
    setMinOrderAmount('0');
    setBundlePrice('');
    setExpiresAtIso('');
    setActive(true);
    setShowForm(false);
  };

  const openEdit = (p: StallPromotion) => {
    setEditingId(p.id);
    setKind(p.kind);
    setTitle(p.title);
    setDescription(p.description || '');
    setCode(p.code || '');
    setDiscountType(p.discountType);
    setDiscountValue(String(p.discountValue));
    setMinOrderAmount(String(p.minOrderAmount || 0));
    setBundlePrice(p.bundlePrice !== undefined ? String(p.bundlePrice) : '');
    setExpiresAtIso(
      p.expiresAt?.toDate ? p.expiresAt.toDate().toISOString().slice(0, 10) : '',
    );
    setActive(p.active);
    setShowForm(true);
    setMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      await upsertStallPromotion({
        stallId: stall.id,
        ownerId: stall.ownerId,
        promoId: editingId || undefined,
        kind,
        title,
        description,
        code: kind === 'coupon' ? code || title.slice(0, 10) : code,
        discountType,
        discountValue: Number(discountValue) || 0,
        minOrderAmount: Number(minOrderAmount) || 0,
        bundlePrice: bundlePrice.trim() ? Number(bundlePrice) : undefined,
        active,
        expiresAtIso,
      });
      onAuditEvent?.(
        editingId ? 'promocion_actualizada' : 'promocion_creada',
        `${editingId ? 'Actualizó' : 'Creó'} ${KIND_LABELS[kind].label.toLowerCase()}: "${title.trim()}"${code.trim() ? ` (${code.trim().toUpperCase()})` : ''}`,
      );
      setMsg({
        type: 'ok',
        text: editingId
          ? 'Promoción actualizada correctamente.'
          : 'Promoción creada y sincronizada con tu tienda.',
      });
      resetForm();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar la promoción.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (p: StallPromotion) => {
    setMsg(null);
    try {
      await upsertStallPromotion({
        stallId: stall.id,
        ownerId: stall.ownerId,
        promoId: p.id,
        kind: p.kind,
        title: p.title,
        description: p.description,
        code: p.code,
        discountType: p.discountType,
        discountValue: p.discountValue,
        minOrderAmount: p.minOrderAmount,
        bundlePrice: p.bundlePrice,
        active: !p.active,
        expiresAtIso: p.expiresAt?.toDate
          ? p.expiresAt.toDate().toISOString().slice(0, 10)
          : '',
      });
      onAuditEvent?.(
        'promocion_estado',
        `${!p.active ? 'Activó' : 'Pausó'} la promoción "${p.title}"`,
      );
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo cambiar el estado.',
      });
    }
  };

  const handleDelete = async (p: StallPromotion) => {
    setMsg(null);
    try {
      await deleteStallPromotion(stall.id, p.id);
      onAuditEvent?.('promocion_eliminada', `Eliminó la promoción "${p.title}"`);
      setMsg({ type: 'ok', text: `Se eliminó "${p.title}".` });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la promoción.',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-extrabold text-[#111815] flex items-center gap-2">
            <Gift className="w-5 h-5 text-[#124E3F]" />
            Promociones, combos y cupones
          </h3>
          <p className="text-xs text-[#111815]/65 mt-0.5">
            Los clientes podrán tocar tus ofertas o aplicar códigos directamente en el carrito.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (showForm) {
              resetForm();
            } else {
              setMsg(null);
              setShowForm(true);
            }
          }}
          className="min-h-[40px] px-4 rounded-xl bg-[#124E3F] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#0C3A2E] transition cursor-pointer"
        >
          {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showForm ? 'Cancelar' : 'Nueva promoción'}
        </button>
      </div>

      {msg && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 border ${
            msg.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {msg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{msg.text}</span>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-[#124E3F]/15 bg-[#F4F7F4] p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as PromotionKind)}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
              >
                <option value="coupon">Cupón con código</option>
                <option value="promo">Promoción directa</option>
                <option value="combo">Combo especial</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Título visible *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                minLength={2}
                maxLength={80}
                placeholder="Ej: 15% en tu primera compra"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Descripción breve
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={200}
              placeholder="Ej: Aplica en compras mayores a Q100"
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Código {kind === 'coupon' ? '*' : '(opcional)'}
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={32}
                placeholder="BIENVENIDO10"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tipo de descuento
              </label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
              >
                <option value="percent">Porcentaje (%)</option>
                <option value="fixed">Monto fijo (Q)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Valor ({discountType === 'percent' ? 'máx 95%' : 'Q'})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max={discountType === 'percent' ? 95 : 100000}
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                required
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Compra mínima (Q)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100000"
                value={minOrderAmount}
                onChange={(e) => setMinOrderAmount(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            {kind === 'combo' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Precio combo ref. (Q)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={bundlePrice}
                  onChange={(e) => setBundlePrice(e.target.value)}
                  placeholder="Opcional"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-mono-num"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Vence (opcional)
              </label>
              <input
                type="date"
                value={expiresAtIso}
                onChange={(e) => setExpiresAtIso(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 min-h-[40px] cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="rounded border-slate-300 text-[#124E3F]"
              />
              Activa y visible para clientes
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[40px] px-4 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-5 rounded-xl bg-[#124E3F] text-white text-xs font-bold hover:bg-[#0C3A2E] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Guardando...' : editingId ? 'Actualizar' : 'Guardar promoción'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-slate-500 py-6 text-center">Cargando promociones...</p>
      ) : promos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
          <Tag className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            Aún no tienes promociones ni cupones creados.
          </p>
          <p className="text-xs text-slate-500">
            Crea un cupón de bienvenida o combo para destacar tu casilla en el inicio.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {promos.map((p) => {
            const k = KIND_LABELS[p.kind];
            const isExpired = Boolean(
              p.expiresAt?.toMillis && p.expiresAt.toMillis() < Date.now(),
            );
            return (
              <div
                key={p.id}
                className={`rounded-2xl border p-4 bg-white space-y-2.5 shadow-xs ${
                  p.active && !isExpired ? 'border-[#124E3F]/20' : 'border-slate-200 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${k.cls}`}
                      >
                        {k.label}
                      </span>
                      {p.code && (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                          {p.code}
                        </span>
                      )}
                      {isExpired && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          Vencida
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-sm text-slate-900 truncate">{p.title}</h4>
                  </div>
                  <span className="font-mono-num text-sm font-black text-[#124E3F] bg-[#FCD34D]/60 px-2 py-1 rounded-lg shrink-0">
                    {p.discountType === 'percent'
                      ? `-${p.discountValue}%`
                      : `-${formatQuetzales(p.discountValue)}`}
                  </span>
                </div>

                {p.description && (
                  <p className="text-xs text-slate-600 line-clamp-2">{p.description}</p>
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                  <span>
                    Mínimo:{' '}
                    <strong className="text-slate-700">
                      {p.minOrderAmount > 0 ? formatQuetzales(p.minOrderAmount) : 'Sin mínimo'}
                    </strong>
                  </span>
                  {p.expiresAt && (
                    <span>
                      Vence: <strong className="text-slate-700">{formatShortDate(p.expiresAt)}</strong>
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(p)}
                    className={`inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer ${
                      p.active ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {p.active ? (
                      <ToggleRight className="w-5 h-5" />
                    ) : (
                      <ToggleLeft className="w-5 h-5" />
                    )}
                    {p.active ? 'Activa' : 'Pausada'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                      aria-label="Editar promoción"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(p)}
                      className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                      aria-label="Eliminar promoción"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
