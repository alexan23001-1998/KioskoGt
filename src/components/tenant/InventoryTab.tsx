import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardCheck,
  Download,
  Edit3,
  Minus,
  Package,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatQuetzales,
  formatShortDate,
  type InventoryReviewFrequency,
  type Product,
  type ProductAgeRestriction,
  type Stall,
} from '../../types/kiosko';
import {
  detectAgeRestrictedProduct,
  isProductAgeRestricted,
} from '../../utils/moderation';
import {
  completeInventoryReviewBatch,
  deleteProduct,
  quickUpdateProductStock,
  syncStallSearchKeywords,
  updateStallSettings,
  upsertProduct,
} from '../../services/kioskoService';
import { formatBytes, optimizeImageForCloud } from '../../utils/imageCompress';
import { downloadCsvFile, printTableReport } from '../../utils/exportReports';

interface InventoryTabProps {
  stall: Stall;
  ownerId: string;
  products: Product[];
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
  onAuditEvent?: (action: string, summary: string) => void;
}

export const InventoryTab: React.FC<InventoryTabProps> = ({
  stall,
  ownerId,
  products,
  onFeedback,
  onError,
  onAuditEvent,
}) => {
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodPres, setProdPres] = useState('');
  const [prodCategory, setProdCategory] = useState('');
  const [prodVariants, setProdVariants] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodCost, setProdCost] = useState('');
  const [prodStock, setProdStock] = useState('10');
  const [prodMinStock, setProdMinStock] = useState('3');
  const [prodImg, setProdImg] = useState('');
  const [prodImgSavings, setProdImgSavings] = useState<string | null>(null);
  const [prodAvailable, setProdAvailable] = useState(true);
  const [prodAgeRestriction, setProdAgeRestriction] =
    useState<ProductAgeRestriction>('all');
  const [ageManuallySet, setAgeManuallySet] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  const detectedRestricted = useMemo(
    () => detectAgeRestrictedProduct([prodName, prodCategory, prodVariants]),
    [prodName, prodCategory, prodVariants]
  );

  const effectiveAgeRestriction: ProductAgeRestriction = ageManuallySet
    ? prodAgeRestriction
    : detectedRestricted.isRestricted
      ? '18+'
      : prodAgeRestriction;

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Review checklist mode
  const [reviewMode, setReviewMode] = useState(false);
  const [reviewCounts, setReviewCounts] = useState<Record<string, string>>({});
  const [savingReview, setSavingReview] = useState(false);

  const frequency: InventoryReviewFrequency =
    stall.inventoryReviewFrequency || 'biweekly';

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category?.trim()) set.add(p.category.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && (p.category?.trim() || '') !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.presentation.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.variantsText || '').toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, searchTerm]);

  const lowStockProducts = useMemo(
    () =>
      products.filter((p) => {
        const stock = p.stock ?? 0;
        const min = p.minStock ?? 3;
        return typeof p.stock === 'number' && stock <= min;
      }),
    [products]
  );

  const reviewDueStatus = useMemo(() => {
    if (frequency === 'none') return { isDue: false, text: 'Desactivado' };
    if (!stall.nextInventoryReviewDueAt) {
      return {
        isDue: products.length > 0,
        text: 'Pendiente de primera revisión',
      };
    }
    const dueMs = stall.nextInventoryReviewDueAt.toMillis();
    const diffDays = Math.ceil((dueMs - Date.now()) / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) {
      return {
        isDue: true,
        text:
          diffDays === 0
            ? 'Toca revisión hoy'
            : `Atrasada por ${Math.abs(diffDays)} día(s)`,
      };
    }
    return {
      isDue: diffDays <= 2,
      text: `Próxima revisión en ${diffDays} día(s)`,
    };
  }, [frequency, stall.nextInventoryReviewDueAt, products.length]);

  const resetForm = () => {
    setEditingProductId(null);
    setProdName('');
    setProdPres('');
    setProdCategory('');
    setProdVariants('');
    setProdPrice('');
    setProdCost('');
    setProdStock('10');
    setProdMinStock('3');
    setProdImg('');
    setProdAvailable(true);
    setProdAgeRestriction('all');
    setAgeManuallySet(false);
  };

  const handleProdImgUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onError('');
    try {
      const optimized = await optimizeImageForCloud(file, {
        maxSize: 320,
        maxChars: 56000,
        preferWebP: true,
      });
      setProdImg(optimized.dataUrl);
      setProdImgSavings(
        `Optimizado ${optimized.format.toUpperCase()}: ${formatBytes(optimized.optimizedBytes)}${
          optimized.savingsPercent > 0 ? ` (-${optimized.savingsPercent}%)` : ''
        }`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Error al procesar la foto.');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    const numPrice = Number(prodPrice);
    if (!prodName.trim() || !prodPres.trim() || !(numPrice > 0)) {
      onError('Completa nombre, presentación y precio de venta en Quetzales.');
      return;
    }
    setSavingProduct(true);
    try {
      const savedName = prodName.trim();
      const savedCat = prodCategory.trim();
      await upsertProduct({
        stallId: stall.id,
        ownerId,
        productId: editingProductId || undefined,
        name: prodName,
        presentation: prodPres,
        category: prodCategory,
        variantsText: prodVariants,
        price: numPrice,
        costPrice: Number(prodCost) || 0,
        stock: Number(prodStock) || 0,
        minStock: Number(prodMinStock) || 0,
        imageUrl: prodImg,
        available: prodAvailable,
        ageRestriction: effectiveAgeRestriction,
      });
      const updatedIndex = [
        ...products.filter((p) => p.id !== editingProductId),
        { name: savedName, category: savedCat, available: prodAvailable },
      ];
      void syncStallSearchKeywords(stall.id, updatedIndex);
      onAuditEvent?.(
        editingProductId ? 'producto_actualizado' : 'producto_creado',
        `${editingProductId ? 'Actualizó' : 'Agregó'} "${savedName}" (${formatQuetzales(numPrice)}, stock: ${Number(prodStock) || 0})`
      );
      setProdImgSavings(null);
      resetForm();
      onFeedback('Producto e inventario guardados correctamente.');
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'No se pudo guardar el producto.'
      );
    } finally {
      setSavingProduct(false);
    }
  };

  const startEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    setProdName(p.name);
    setProdPres(p.presentation);
    setProdCategory(p.category || '');
    setProdVariants(p.variantsText || '');
    setProdPrice(String(p.price));
    setProdCost(p.costPrice !== undefined ? String(p.costPrice) : '');
    setProdStock(p.stock !== undefined ? String(p.stock) : '10');
    setProdMinStock(p.minStock !== undefined ? String(p.minStock) : '3');
    setProdImg(p.imageUrl);
    setProdAvailable(p.available);
    setProdAgeRestriction(p.ageRestriction === '18+' ? '18+' : 'all');
    setAgeManuallySet(Boolean(p.ageRestriction));
  };

  const openReviewChecklist = () => {
    const initial: Record<string, string> = {};
    products.forEach((p) => {
      initial[p.id] = String(p.stock ?? 0);
    });
    setReviewCounts(initial);
    setReviewMode(true);
  };

  const handleConfirmInventoryReview = async () => {
    setSavingReview(true);
    onError('');
    try {
      const updates = products.map((p) => ({
        productId: p.id,
        stock: Math.max(0, Math.round(Number(reviewCounts[p.id]) || 0)),
      }));
      await completeInventoryReviewBatch({
        stallId: stall.id,
        frequency,
        updates,
      });
      setReviewMode(false);
      onFeedback(
        `Revisión de inventario completada. Próximo aviso programado (${
          frequency === 'monthly' ? 'mensual' : 'quincenal'
        }).`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'No se pudo registrar la revisión de inventario.'
      );
    } finally {
      setSavingReview(false);
    }
  };

  const handleChangeFrequency = async (nextFreq: InventoryReviewFrequency) => {
    try {
      await updateStallSettings(stall.id, { inventoryReviewFrequency: nextFreq });
      onFeedback(
        nextFreq === 'none'
          ? 'Recordatorio de inventario desactivado.'
          : `Aviso de revisión configurado como ${
              nextFreq === 'biweekly' ? 'quincenal (15 días)' : 'mensual (30 días)'
            }.`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'No se pudo cambiar la frecuencia de revisión.'
      );
    }
  };

  const inputClass =
    'w-full min-h-[42px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3 text-sm font-medium text-[#111815] focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition';

  return (
    <div className="space-y-5">
      {/* Biweekly / Monthly Inventory Review Alert & Schedule Bar */}
      <div
        className={`rounded-3xl border p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs ${
          reviewDueStatus.isDue
            ? 'border-amber-300 bg-amber-50/90 text-amber-950'
            : 'border-[#124E3F]/12 bg-white text-[#111815]'
        }`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ClipboardCheck
              className={`w-5 h-5 shrink-0 ${
                reviewDueStatus.isDue ? 'text-amber-700' : 'text-[#124E3F]'
              }`}
            />
            <h3 className="font-display text-base font-extrabold">
              Control y revisión de inventario ({reviewDueStatus.text})
            </h3>
          </div>
          <p className="text-xs opacity-75 font-mono-num">
            Última revisión: {formatShortDate(stall.lastInventoryReviewAt)} ·{' '}
            Próxima fecha: {formatShortDate(stall.nextInventoryReviewDueAt)} ·{' '}
            {products.length} productos · {lowStockProducts.length} con stock bajo
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={frequency}
            onChange={(e) =>
              void handleChangeFrequency(
                e.target.value as InventoryReviewFrequency
              )
            }
            className="min-h-[42px] rounded-xl border border-[#124E3F]/20 bg-white px-3 text-xs font-semibold text-[#111815]"
          >
            <option value="biweekly">Aviso quincenal (cada 15 días)</option>
            <option value="monthly">Aviso mensual (cada 30 días)</option>
            <option value="none">Sin recordatorio automático</option>
          </select>

          {products.length > 0 && (
            <button
              type="button"
              onClick={() =>
                reviewMode ? setReviewMode(false) : openReviewChecklist()
              }
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#124E3F] text-white text-xs font-bold hover:bg-[#0C3A2E] transition cursor-pointer shadow-xs"
            >
              {reviewMode ? 'Cerrar conteo' : 'Hacer revisión ahora'}
            </button>
          )}
        </div>
      </div>

      {/* Interactive Bulk Stock Audit Panel */}
      {reviewMode && products.length > 0 && (
        <div className="rounded-3xl border border-[#124E3F]/15 bg-white p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-lg font-extrabold text-[#111815]">
                Conteo físico y actualización de inventario
              </h4>
              <p className="text-xs text-[#111815]/65">
                Ajusta las existencias reales de cada producto y guarda la revisión.
              </p>
            </div>
            <button
              type="button"
              disabled={savingReview}
              onClick={() => void handleConfirmInventoryReview()}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-700 text-white text-xs sm:text-sm font-bold hover:bg-emerald-800 transition cursor-pointer disabled:opacity-60"
            >
              {savingReview
                ? 'Guardando conteo...'
                : 'Confirmar revisión y actualizar stock'}
            </button>
          </div>

          <div className="divide-y divide-[#124E3F]/10 border border-[#124E3F]/10 rounded-2xl overflow-hidden">
            {products.map((prod) => (
              <div
                key={prod.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-3 bg-[#F8FAF8]/60"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-[#111815] truncate">
                    {prod.name}{' '}
                    <span className="text-xs text-[#111815]/60">
                      ({prod.presentation})
                    </span>
                  </p>
                  <p className="text-xs text-[#124E3F] font-mono-num">
                    Anterior: {prod.stock ?? 0} uds · Mínimo recomendado:{' '}
                    {prod.minStock ?? 3}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-semibold text-[#111815]/70">
                    Cantidad real:
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="1000000"
                    value={reviewCounts[prod.id] ?? '0'}
                    onChange={(e) =>
                      setReviewCounts((prev) => ({
                        ...prev,
                        [prod.id]: e.target.value,
                      }))
                    }
                    className="w-24 min-h-[40px] rounded-xl border border-[#124E3F]/20 bg-white px-3 text-sm font-mono-num font-bold text-center"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Low Stock Warning Strip */}
      {lowStockProducts.length > 0 && !reviewMode && (
        <div className="rounded-2xl border border-red-200 bg-red-50/80 px-4 py-3 flex items-start gap-2.5 text-xs font-semibold text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>
            Productos con inventario bajo o agotado:{' '}
            {lowStockProducts
              .slice(0, 6)
              .map((p) => `${p.name} (${p.stock ?? 0})`)
              .join(', ')}
            {lowStockProducts.length > 6 ? '...' : ''}
          </span>
        </div>
      )}

      {/* Product Form + Inventory List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleSaveProduct}
          className="lg:col-span-5 rounded-3xl border border-[#124E3F]/10 bg-white p-5 space-y-3.5 h-fit shadow-xs"
        >
          <h3 className="font-display text-lg font-extrabold text-[#111815]">
            {editingProductId ? 'Editar producto / stock' : 'Agregar producto al inventario'}
          </h3>

          <div>
            <label className="block text-xs font-semibold text-[#124E3F] mb-1">
              Nombre del producto *
            </label>
            <input
              type="text"
              required
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="Ej. Café Antigüeño"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Presentación *
              </label>
              <input
                type="text"
                required
                value={prodPres}
                onChange={(e) => setProdPres(e.target.value)}
                placeholder="Ej. Bolsa 1 lb"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Categoría del catálogo
              </label>
              <input
                type="text"
                list="kiosko-product-categories"
                maxLength={60}
                value={prodCategory}
                onChange={(e) => setProdCategory(e.target.value)}
                placeholder="Ej. Bebidas, Granos, Pan"
                className={inputClass}
              />
              <datalist id="kiosko-product-categories">
                {categories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
          </div>

          {categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 -mt-1">
              <span className="text-[11px] font-semibold text-[#124E3F]/75">
                Categorías existentes:
              </span>
              {categories.slice(0, 8).map((cat) => {
                const selected =
                  prodCategory.trim().toLowerCase() === cat.toLowerCase();
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setProdCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      selected
                        ? 'bg-[#124E3F] text-[#FCD34D] border-[#124E3F]'
                        : 'bg-[#F4F7F4] text-[#124E3F] border-[#124E3F]/20 hover:bg-[#E6F2EC]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#124E3F] mb-1">
              Opciones / Sabores / Tallas (opcional)
            </label>
            <input
              type="text"
              maxLength={160}
              value={prodVariants}
              onChange={(e) => setProdVariants(e.target.value)}
              placeholder="Ej. Molido fino, En grano, Tostado oscuro"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Precio venta (Q) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.5"
                required
                value={prodPrice}
                onChange={(e) => setProdPrice(e.target.value)}
                placeholder="25.00"
                className={`${inputClass} font-mono-num font-bold`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Costo compra (Q)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={prodCost}
                onChange={(e) => setProdCost(e.target.value)}
                placeholder="16.00"
                className={`${inputClass} font-mono-num font-bold`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Cantidad en stock *
              </label>
              <input
                type="number"
                min="0"
                max="1000000"
                required
                value={prodStock}
                onChange={(e) => setProdStock(e.target.value)}
                className={`${inputClass} font-mono-num font-bold`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Alerta stock mínimo
              </label>
              <input
                type="number"
                min="0"
                max="100000"
                value={prodMinStock}
                onChange={(e) => setProdMinStock(e.target.value)}
                className={`${inputClass} font-mono-num font-bold`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#124E3F] mb-1">
              Foto desde galería
            </label>
            <label className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#124E3F]/30 bg-[#E6F2EC]/60 px-3 text-xs font-semibold cursor-pointer hover:bg-[#E6F2EC] transition">
              <Upload className="w-4 h-4 text-[#124E3F]" />
              <span>
                {prodImg ? 'Cambiar foto' : 'Subir foto del producto'}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleProdImgUpload}
                className="hidden"
              />
            </label>
            {prodImg && (
              <div className="mt-2.5 flex items-center gap-3">
                <img
                  src={prodImg}
                  alt="Preview"
                  referrerPolicy="no-referrer"
                  className="h-20 w-20 rounded-2xl border border-[#124E3F]/15 object-cover shrink-0"
                />
                {prodImgSavings && (
                  <span className="text-[11px] font-bold text-[#124E3F] bg-[#E6F2EC] border border-[#124E3F]/15 px-2.5 py-1 rounded-lg">
                    {prodImgSavings}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-2xl border border-[#124E3F]/15 bg-[#F4F7F4]/70 p-3">
            <p className="text-xs font-bold text-[#124E3F]">
              Público permitido para este producto
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setProdAgeRestriction('all');
                  setAgeManuallySet(true);
                }}
                className={`min-h-[40px] rounded-xl text-xs font-bold border transition cursor-pointer ${
                  effectiveAgeRestriction === 'all'
                    ? 'bg-[#124E3F] text-white border-[#124E3F]'
                    : 'bg-white text-[#111815]/80 border-[#124E3F]/15 hover:bg-[#E6F2EC]'
                }`}
              >
                Todo público
              </button>
              <button
                type="button"
                onClick={() => {
                  setProdAgeRestriction('18+');
                  setAgeManuallySet(true);
                }}
                className={`min-h-[40px] rounded-xl text-xs font-bold border transition cursor-pointer ${
                  effectiveAgeRestriction === '18+'
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                }`}
              >
                Solo mayores de 18+
              </button>
            </div>
            {detectedRestricted.isRestricted &&
              effectiveAgeRestriction === '18+' && (
                <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 leading-snug">
                  {detectedRestricted.reason}
                </p>
              )}
          </div>

          <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={prodAvailable}
              onChange={(e) => setProdAvailable(e.target.checked)}
              className="w-4 h-4 accent-[#124E3F]"
            />
            <span>Producto disponible en escaparate</span>
          </label>

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={savingProduct}
              className="flex-1 min-h-[46px] rounded-2xl bg-[#124E3F] text-white font-semibold text-sm flex items-center justify-center gap-1.5 hover:bg-[#0C3A2E] transition cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>
                {savingProduct
                  ? 'Guardando...'
                  : editingProductId
                    ? 'Actualizar producto'
                    : 'Agregar al inventario'}
              </span>
            </button>
            {editingProductId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-4 rounded-2xl border border-[#124E3F]/20 text-sm font-semibold hover:bg-[#E6F2EC] transition cursor-pointer"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {/* Search & Variety Filter */}
          {products.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#124E3F]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar producto, variedad o sabor..."
                  className="w-full min-h-[42px] rounded-xl border border-[#124E3F]/15 bg-white pl-10 pr-3 text-sm font-medium focus:border-[#124E3F] focus:outline-none"
                />
              </div>
              {categories.length > 0 && (
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-[#124E3F]/15 bg-white px-3 text-xs font-semibold text-[#111815]"
                >
                  <option value="all">Todas las categorías</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    downloadCsvFile(
                      `inventario-casilla-${stall.stallNumber}`,
                      [
                        { header: 'Producto', value: (p) => p.name },
                        { header: 'Categoría', value: (p) => p.category || '' },
                        { header: 'Presentación', value: (p) => p.presentation },
                        { header: 'Variantes', value: (p) => p.variantsText || '' },
                        { header: 'Precio (Q)', value: (p) => p.price.toFixed(2) },
                        { header: 'Costo (Q)', value: (p) => (p.costPrice ?? 0).toFixed(2) },
                        { header: 'Stock', value: (p) => p.stock ?? 0 },
                        { header: 'Stock mínimo', value: (p) => p.minStock ?? 0 },
                        { header: 'Disponible', value: (p) => (p.available ? 'Sí' : 'No') },
                      ],
                      products
                    )
                  }
                  className="min-h-[42px] px-3 rounded-xl border border-[#124E3F]/20 bg-white text-[#124E3F] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#E6F2EC] cursor-pointer"
                  title="Exportar inventario CSV"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printTableReport({
                      title: `Inventario — ${stall.businessName || `Casilla #${stall.stallNumber}`}`,
                      subtitle: `Total de productos: ${products.length}`,
                      kpis: [
                        { label: 'Productos', value: String(products.length) },
                        {
                          label: 'Stock total',
                          value: String(
                            products.reduce((s, p) => s + (p.stock ?? 0), 0)
                          ),
                        },
                        {
                          label: 'Valor venta',
                          value: formatQuetzales(
                            products.reduce(
                              (s, p) => s + p.price * (p.stock ?? 0),
                              0
                            )
                          ),
                        },
                      ],
                      columns: [
                        { header: 'Producto', value: (p) => p.name },
                        { header: 'Categoría', value: (p) => p.category || '—' },
                        { header: 'Presentación', value: (p) => p.presentation },
                        {
                          header: 'Precio',
                          align: 'right',
                          value: (p) => formatQuetzales(p.price),
                        },
                        {
                          header: 'Costo',
                          align: 'right',
                          value: (p) => formatQuetzales(p.costPrice ?? 0),
                        },
                        { header: 'Stock', align: 'right', value: (p) => p.stock ?? 0 },
                        {
                          header: 'Edad',
                          value: (p) =>
                            isProductAgeRestricted(p) ? 'Solo +18' : 'Todo público',
                        },
                        {
                          header: 'Estado',
                          value: (p) => (p.available ? 'Activo' : 'Oculto'),
                        },
                      ],
                      rows: products,
                    })
                  }
                  className="min-h-[42px] px-3 rounded-xl bg-[#124E3F] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-[#0C3A2E] cursor-pointer"
                  title="Imprimir o guardar PDF"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            </div>
          )}

          {filteredProducts.length === 0 ? (
            <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-10 text-center text-sm font-medium text-[#111815]/65 shadow-xs">
              {products.length === 0
                ? 'Todavía no tienes productos registrados. Usa el formulario para agregar el primero.'
                : 'No hay productos que coincidan con tu búsqueda.'}
            </div>
          ) : (
            filteredProducts.map((prod) => {
              const stockVal = prod.stock ?? 0;
              const minVal = prod.minStock ?? 3;
              const hasStockField = typeof prod.stock === 'number';
              const isLow = hasStockField && stockVal <= minVal;
              const marginUnit =
                prod.costPrice && prod.costPrice > 0
                  ? prod.price - prod.costPrice
                  : null;

              return (
                <div
                  key={prod.id}
                  className="rounded-2xl border border-[#124E3F]/10 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center gap-3.5 shadow-xs"
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <div className="w-16 h-16 rounded-xl border border-black/8 bg-stone-100 overflow-hidden shrink-0 flex items-center justify-center">
                      {prod.imageUrl ? (
                        <img
                          src={prod.imageUrl}
                          alt={prod.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-stone-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <p className="font-display font-bold text-sm truncate">
                          {prod.name}
                        </p>
                        {prod.category && (
                          <span className="text-[11px] font-semibold text-[#124E3F]">
                            · {prod.category}
                          </span>
                        )}
                        {isProductAgeRestricted(prod) && (
                          <span className="px-1.5 py-0.5 rounded-md bg-rose-100 border border-rose-200 text-rose-800 text-[10px] font-extrabold">
                            +18
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#111815]/65 truncate">
                        {prod.presentation}
                        {prod.variantsText ? ` · ${prod.variantsText}` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1">
                        <span className="font-mono-num text-sm font-extrabold text-[#124E3F]">
                          {formatQuetzales(prod.price)}
                        </span>
                        {marginUnit !== null && (
                          <span className="font-mono-num text-[11px] font-semibold text-emerald-700">
                            Ganancia: {formatQuetzales(marginUnit)}/u
                          </span>
                        )}
                        <span
                          className={`font-mono-num text-[11px] font-bold ${
                            !prod.available
                              ? 'text-red-700'
                              : isLow
                                ? 'text-amber-700'
                                : 'text-[#111815]/70'
                          }`}
                        >
                          Stock: {hasStockField ? stockVal : 'Sin conteo'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1 bg-[#F4F7F4] rounded-xl p-1 border border-[#124E3F]/10">
                      <button
                        type="button"
                        onClick={() =>
                          void quickUpdateProductStock(
                            stall.id,
                            prod.id,
                            Math.max(0, stockVal - 1)
                          )
                        }
                        className="w-8 h-8 rounded-lg bg-white border border-black/10 flex items-center justify-center hover:bg-stone-100 cursor-pointer"
                        aria-label="Disminuir stock"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono-num text-xs font-bold w-8 text-center">
                        {stockVal}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void quickUpdateProductStock(
                            stall.id,
                            prod.id,
                            stockVal + 1
                          )
                        }
                        className="w-8 h-8 rounded-lg bg-[#124E3F] text-white flex items-center justify-center hover:bg-[#0C3A2E] cursor-pointer"
                        aria-label="Aumentar stock"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => startEditProduct(prod)}
                      className="min-h-[40px] min-w-[40px] rounded-xl border border-[#124E3F]/15 flex items-center justify-center hover:bg-[#E6F2EC] transition cursor-pointer"
                      aria-label="Editar producto"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const remaining = products.filter((p) => p.id !== prod.id);
                        onAuditEvent?.(
                          'producto_eliminado',
                          `Eliminó "${prod.name}" del inventario`
                        );
                        void deleteProduct(stall.id, prod.id).then(() =>
                          syncStallSearchKeywords(stall.id, remaining)
                        );
                      }}
                      className="min-h-[40px] min-w-[40px] rounded-xl border border-red-200 text-red-700 flex items-center justify-center hover:bg-red-50 transition cursor-pointer"
                      aria-label="Eliminar producto"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
