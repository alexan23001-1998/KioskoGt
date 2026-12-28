import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  FileCheck2,
  Landmark,
  Lock,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  QrCode,
  Radio,
  Receipt,
  ShoppingBag,
  Star,
  Store,
  Tag,
  Trash2,
  Truck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { User } from 'firebase/auth';
import {
  formatQuetzales,
  formatShortDate,
  getBusinessTypeLabel,
  getLivePlatformLabel,
  getSafeLiveUrl,
  getStallQrShareUrl,
  isStallLiveNow,
  parseProductVariants,
  requiresReceiptPaymentMethod,
  type Order,
  type OrderFulfillmentType,
  type OrderItem,
  type Product,
  type Stall,
  type StallPaymentQr,
  type StallPromotion,
  type StallReview,
  type UserProfile,
} from '../types/kiosko';
import {
  createOrder,
  fetchActiveStallPromotions,
  fetchStallReviews,
  subscribeStallProducts,
} from '../services/kioskoService';
import { isProductAgeRestricted } from '../utils/moderation';
import { formatBytes, optimizeImageForCloud } from '../utils/imageCompress';
import { OrderChatDrawer } from './OrderChatDrawer';
import { OrderReceiptModal } from './OrderReceiptModal';
import { AgeVerificationModal } from './AgeVerificationModal';

interface StorefrontModalProps {
  stall: Stall;
  user: User;
  userProfile?: UserProfile | null;
  onProfileUpdated?: (patch: Partial<UserProfile>) => void;
  defaultPhone?: string;
  initialCartItems?: OrderItem[];
  onClose: () => void;
}

interface CartEntry {
  productId: string;
  variant?: string;
  quantity: number;
}

function getCartKey(productId: string, variant?: string): string {
  return variant ? `${productId}::${variant}` : productId;
}

export const StorefrontModal: React.FC<StorefrontModalProps> = ({
  stall,
  user,
  userProfile = null,
  onProfileUpdated,
  defaultPhone = '',
  initialCartItems,
  onClose,
}) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [cart, setCart] = useState<Record<string, CartEntry>>({});
  const [showAgeModal, setShowAgeModal] = useState(false);
  const isAdult = userProfile?.isAdultVerified === true;
  const isMinor = userProfile?.isAdultVerified === false;
  const [reorderApplied, setReorderApplied] = useState(false);
  const [reorderNotice, setReorderNotice] = useState<string | null>(null);
  const [showReviews, setShowReviews] = useState(false);
  const [reviews, setReviews] = useState<StallReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(
    {}
  );
  const [selectedCatalogCategory, setSelectedCatalogCategory] = useState('all');
  const [showCheckout, setShowCheckout] = useState(false);
  const [showStoreQr, setShowStoreQr] = useState(false);
  const [storeQrTab, setStoreQrTab] = useState<'direct' | 'custom'>('direct');
  const [storeQrDataUrl, setStoreQrDataUrl] = useState('');
  const [copiedStoreLink, setCopiedStoreLink] = useState(false);

  const allowPickup = stall.allowPickup !== false;
  const minOrderAmount =
    typeof stall.minOrderAmount === 'number' && stall.minOrderAmount > 0
      ? stall.minOrderAmount
      : 0;

  const savedAddresses = userProfile?.savedAddresses || [];
  const defaultSavedAddress = useMemo(() => {
    if (savedAddresses.length === 0) return null;
    return (
      savedAddresses.find((a) => a.id === userProfile?.defaultAddressId) ||
      savedAddresses[0]
    );
  }, [savedAddresses, userProfile?.defaultAddressId]);

  const formatSavedAddress = (addr: { address: string; reference?: string }) =>
    addr.reference ? `${addr.address} (Ref.: ${addr.reference})` : addr.address;

  const [fulfillmentType, setFulfillmentType] =
    useState<OrderFulfillmentType>('delivery');
  const [customerName, setCustomerName] = useState(
    userProfile?.displayName || user.displayName || ''
  );
  const [customerPhone, setCustomerPhone] = useState(
    defaultPhone || userProfile?.phone || ''
  );
  const [deliveryAddress, setDeliveryAddress] = useState(
    defaultSavedAddress ? formatSavedAddress(defaultSavedAddress) : ''
  );
  const [paymentMethod, setPaymentMethod] = useState(
    stall.paymentMethods[0] || 'Efectivo contra entrega'
  );
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentReceiptUrl, setPaymentReceiptUrl] = useState('');
  const [processingReceipt, setProcessingReceipt] = useState(false);
  const [notes, setNotes] = useState(
    userProfile?.deliveryNotesPreference || ''
  );
  const [customerCoords, setCustomerCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsFeedback, setGpsFeedback] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [orderSuccessId, setOrderSuccessId] = useState<string | null>(null);
  const [createdOrderPreview, setCreatedOrderPreview] = useState<Order | null>(
    null
  );
  const [showTrackingModal, setShowTrackingModal] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [promotions, setPromotions] = useState<StallPromotion[]>([]);
  const [couponInput, setCouponInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<StallPromotion | null>(null);
  const [couponFeedback, setCouponFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [receiptSavingsText, setReceiptSavingsText] = useState<string | null>(null);
  const [copiedAccountId, setCopiedAccountId] = useState<string | null>(null);
  const [zoomedQr, setZoomedQr] = useState<StallPaymentQr | null>(null);

  const handleCopyAccount = async (id: string, accountNumber: string) => {
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopiedAccountId(id);
      window.setTimeout(() => {
        setCopiedAccountId((prev) => (prev === id ? null : prev));
      }, 2200);
    } catch {
      setCopiedAccountId(null);
    }
  };

  useEffect(() => {
    setLoadingProducts(true);
    const unsubscribe = subscribeStallProducts(stall.id, (items) => {
      setProducts(items);
      setLoadingProducts(false);
    });
    return unsubscribe;
  }, [stall.id]);

  const { hasProductCategories, catalogGroups } = useMemo(() => {
    const groupMap = new Map<
      string,
      { key: string; label: string; isOther: boolean; items: Product[] }
    >();
    let anyCategorized = false;

    for (const product of products) {
      const rawCat = (product.category || '').trim();
      if (rawCat) {
        anyCategorized = true;
        const normalizedKey = rawCat.toLocaleLowerCase('es-GT');
        const existing = groupMap.get(normalizedKey);
        if (existing) {
          existing.items.push(product);
        } else {
          groupMap.set(normalizedKey, {
            key: normalizedKey,
            label: rawCat,
            isOther: false,
            items: [product],
          });
        }
      } else {
        const otherKey = '__otros__';
        const existing = groupMap.get(otherKey);
        if (existing) {
          existing.items.push(product);
        } else {
          groupMap.set(otherKey, {
            key: otherKey,
            label: 'Otros',
            isOther: true,
            items: [product],
          });
        }
      }
    }

    const sortedGroups = Array.from(groupMap.values()).sort((a, b) => {
      if (a.isOther !== b.isOther) return a.isOther ? 1 : -1;
      return a.label.localeCompare(b.label, 'es', { sensitivity: 'base' });
    });

    return {
      hasProductCategories: anyCategorized,
      catalogGroups: sortedGroups,
    };
  }, [products]);

  const activeCatalogCategory =
    selectedCatalogCategory !== 'all' &&
    catalogGroups.some((g) => g.key === selectedCatalogCategory)
      ? selectedCatalogCategory
      : 'all';

  const visibleCatalogGroups = useMemo(
    () =>
      activeCatalogCategory === 'all'
        ? catalogGroups
        : catalogGroups.filter((g) => g.key === activeCatalogCategory),
    [activeCatalogCategory, catalogGroups]
  );

  // Pre-fill cart when opened via "Volver a pedir"
  useEffect(() => {
    if (
      !initialCartItems ||
      initialCartItems.length === 0 ||
      loadingProducts ||
      reorderApplied
    ) {
      return;
    }
    setReorderApplied(true);
    const nextCart: Record<string, CartEntry> = {};
    const productMap = new Map<string, Product>();
    products.forEach((p) => productMap.set(p.id, p));

    let skippedCount = 0;
    let addedCount = 0;

    for (const item of initialCartItems) {
      const prod = productMap.get(item.productId);
      const hasStock = prod && typeof prod.stock === 'number';
      if (
        !prod ||
        !prod.available ||
        (hasStock && (prod.stock ?? 0) <= 0) ||
        (isProductAgeRestricted(prod) && !isAdult)
      ) {
        skippedCount++;
        continue;
      }
      const key = getCartKey(prod.id, item.variant);
      const alreadyForProduct = Object.values(nextCart)
        .filter((e) => e.productId === prod.id)
        .reduce((sum, e) => sum + e.quantity, 0);
      const remaining = hasStock
        ? Math.max(0, (prod.stock ?? 0) - alreadyForProduct)
        : item.quantity;
      const qty = Math.min(item.quantity, remaining);
      if (qty <= 0) {
        skippedCount++;
        continue;
      }
      nextCart[key] = {
        productId: prod.id,
        ...(item.variant ? { variant: item.variant } : {}),
        quantity: (nextCart[key]?.quantity || 0) + qty,
      };
      addedCount += qty;
    }

    if (Object.keys(nextCart).length > 0) {
      setCart(nextCart);
      setReorderNotice(
        skippedCount > 0
          ? `Se cargaron ${addedCount} unidad(es) de tu pedido anterior (${skippedCount} producto(s) agotados o no disponibles fueron omitidos).`
          : `Se cargaron ${addedCount} unidad(es) de tu pedido anterior. Revisa tu carrito antes de enviar.`
      );
    } else {
      setReorderNotice(
        'Los productos de tu pedido anterior ya no están disponibles en este momento.'
      );
    }
  }, [initialCartItems, isAdult, loadingProducts, products, reorderApplied]);

  useEffect(() => {
    let active = true;
    void fetchActiveStallPromotions(stall.id).then((list) => {
      if (active) setPromotions(list);
    });
    return () => {
      active = false;
    };
  }, [stall.id]);

  const handleToggleReviews = async () => {
    const next = !showReviews;
    setShowReviews(next);
    if (next && !reviewsLoaded) {
      setLoadingReviews(true);
      try {
        const list = await fetchStallReviews(stall.id);
        setReviews(list);
        setReviewsLoaded(true);
      } finally {
        setLoadingReviews(false);
      }
    }
  };

  useEffect(() => {
    if (!allowPickup && fulfillmentType === 'pickup') {
      setFulfillmentType('delivery');
    }
  }, [allowPickup, fulfillmentType]);

  const productsById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const qtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of Object.values(cart)) {
      map.set(entry.productId, (map.get(entry.productId) || 0) + entry.quantity);
    }
    return map;
  }, [cart]);

  const cartItems: OrderItem[] = useMemo(() => {
    const result: OrderItem[] = [];
    for (const entry of Object.values(cart)) {
      if (entry.quantity <= 0) continue;
      const product = productsById.get(entry.productId);
      if (!product) continue;
      result.push({
        productId: product.id,
        name: product.name,
        presentation: product.presentation,
        ...(entry.variant ? { variant: entry.variant } : {}),
        price: product.price,
        quantity: entry.quantity,
      });
    }
    return result;
  }, [cart, productsById]);

  const subtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cartItems]
  );

  const discountAmount = useMemo(() => {
    if (!appliedPromo) return 0;
    if (subtotal < (appliedPromo.minOrderAmount || 0)) return 0;
    if (appliedPromo.discountType === 'percent') {
      return Number(
        Math.min(subtotal, (subtotal * Math.min(95, appliedPromo.discountValue)) / 100).toFixed(2)
      );
    }
    return Number(Math.min(subtotal, Math.max(0, appliedPromo.discountValue)).toFixed(2));
  }, [appliedPromo, subtotal]);

  const deliveryFee =
    fulfillmentType === 'pickup'
      ? 0
      : stall.deliveryType === 'paid'
        ? stall.deliveryFee
        : 0;
  const total = Math.max(0, subtotal - discountAmount) + deliveryFee;
  const totalCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const missingForMinDelivery =
    fulfillmentType === 'delivery' && minOrderAmount > 0 && subtotal < minOrderAmount
      ? Number((minOrderAmount - subtotal).toFixed(2))
      : 0;

  const applyPromotion = (promo: StallPromotion) => {
    if (promo.minOrderAmount > 0 && subtotal < promo.minOrderAmount) {
      setCouponFeedback({
        type: 'err',
        text: `Requiere compra mínima de ${formatQuetzales(promo.minOrderAmount)} para aplicar.`,
      });
      return;
    }
    setAppliedPromo(promo);
    setCouponInput(promo.code || promo.title);
    setCouponFeedback({
      type: 'ok',
      text: `Aplicado: ${promo.title} (${
        promo.discountType === 'percent'
          ? `${promo.discountValue}%`
          : formatQuetzales(promo.discountValue)
      } de descuento).`,
    });
  };

  const handleApplyCouponCode = () => {
    const cleaned = couponInput.trim().toUpperCase();
    if (!cleaned) {
      setCouponFeedback({ type: 'err', text: 'Escribe un código de cupón.' });
      return;
    }
    const found = promotions.find(
      (p) => p.code && p.code.trim().toUpperCase() === cleaned
    );
    if (!found) {
      setCouponFeedback({
        type: 'err',
        text: 'Cupón no válido o vencido para este negocio.',
      });
      return;
    }
    applyPromotion(found);
  };

  const needsReceipt = requiresReceiptPaymentMethod(paymentMethod);

  const updateQty = (productId: string, delta: number, variant?: string) => {
    const targetProduct = productsById.get(productId);
    if (delta > 0 && targetProduct && isProductAgeRestricted(targetProduct) && !isAdult) {
      if (!isMinor) {
        setShowAgeModal(true);
      }
      return;
    }
    const maxStock =
      targetProduct && typeof targetProduct.stock === 'number'
        ? Math.max(0, targetProduct.stock)
        : Number.MAX_SAFE_INTEGER;
    const key = getCartKey(productId, variant);

    setCart((prev) => {
      const currentEntry = prev[key];
      const currentQty = currentEntry?.quantity || 0;
      const otherVariantsQty = Object.values(prev)
        .filter((e) => e.productId === productId && getCartKey(e.productId, e.variant) !== key)
        .reduce((sum, e) => sum + e.quantity, 0);

      const allowedForThisKey = Math.max(0, maxStock - otherVariantsQty);
      const next = Math.min(allowedForThisKey, currentQty + delta);

      if (next <= 0) {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      }
      return {
        ...prev,
        [key]: { productId, ...(variant ? { variant } : {}), quantity: next },
      };
    });
  };

  const handleReceiptUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setProcessingReceipt(true);
    try {
      const optimized = await optimizeImageForCloud(file, {
        maxSize: 460,
        maxChars: 56000,
        preferWebP: true,
      });
      setPaymentReceiptUrl(optimized.dataUrl);
      setReceiptSavingsText(
        `Optimizado ${optimized.format.toUpperCase()}: ${formatBytes(optimized.optimizedBytes)}${
          optimized.savingsPercent > 0 ? ` (-${optimized.savingsPercent}%)` : ''
        }`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la captura del comprobante.'
      );
    } finally {
      setProcessingReceipt(false);
      e.target.value = '';
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!stall.isOpen) {
      setErrorMsg('Este local se encuentra cerrado en este momento.');
      return;
    }
    if (cartItems.length === 0) {
      setErrorMsg('Agrega al menos un producto a tu orden.');
      return;
    }
    if (missingForMinDelivery > 0) {
      setErrorMsg(
        `El pedido mínimo para envío a domicilio es ${formatQuetzales(
          minOrderAmount
        )}. Te faltan ${formatQuetzales(missingForMinDelivery)}${
          allowPickup ? ' o elige "Retiro en local".' : '.'
        }`
      );
      return;
    }
    if (customerPhone.trim().length < 6) {
      setErrorMsg('Ingresa tu teléfono o WhatsApp para coordinar la entrega.');
      return;
    }
    if (fulfillmentType === 'delivery' && deliveryAddress.trim().length < 4) {
      setErrorMsg('Ingresa la dirección de entrega.');
      return;
    }
    if (needsReceipt && !paymentReceiptUrl) {
      setErrorMsg(
        `Adjunta la captura de tu comprobante de ${paymentMethod} para que el negocio verifique tu pago.`
      );
      return;
    }

    const effectiveAddress =
      fulfillmentType === 'pickup'
        ? `Retiro en casilla #${stall.stallNumber}${
            stall.publicZone ? ` (${stall.publicZone})` : ''
          }`
        : deliveryAddress.trim();

    setSubmitting(true);
    try {
      const orderId = await createOrder({
        stall,
        customerId: user.uid,
        customerName,
        customerPhone,
        deliveryAddress: effectiveAddress,
        paymentMethod,
        notes,
        items: cartItems,
        fulfillmentType,
        ...(paymentReceiptUrl ? { paymentReceiptUrl } : {}),
        ...(paymentReference.trim()
          ? { paymentReference: paymentReference.trim() }
          : {}),
        ...(fulfillmentType === 'delivery' && customerCoords
          ? {
              customerLat: customerCoords.lat,
              customerLng: customerCoords.lng,
            }
          : {}),
        ...(appliedPromo && discountAmount > 0
          ? {
              couponCode: appliedPromo.code || appliedPromo.title.slice(0, 32),
              discountAmount,
              promotionTitle: appliedPromo.title,
            }
          : {}),
      });
      setOrderSuccessId(orderId);
      setCreatedOrderPreview({
        id: orderId,
        stallId: stall.id,
        stallName: stall.businessName,
        stallOwnerId: stall.ownerId,
        customerId: user.uid,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryAddress: effectiveAddress,
        paymentMethod,
        notes: notes.trim(),
        items: cartItems,
        subtotal,
        deliveryFee,
        total,
        ...(appliedPromo && discountAmount > 0
          ? {
              couponCode: appliedPromo.code || appliedPromo.title.slice(0, 32),
              discountAmount,
              promotionTitle: appliedPromo.title,
            }
          : {}),
        status: 'nueva',
        fulfillmentType,
        ...(paymentReceiptUrl ? { paymentReceiptUrl } : {}),
        ...(paymentReference.trim()
          ? { paymentReference: paymentReference.trim() }
          : {}),
        paymentProofStatus:
          paymentReceiptUrl || paymentReference.trim() ? 'pending' : 'none',
        inventoryDeducted: false,
        ...(fulfillmentType === 'delivery' && customerCoords
          ? {
              customerLat: customerCoords.lat,
              customerLng: customerCoords.lng,
            }
          : {}),
      });
      setCart({});
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo enviar tu orden. Intenta de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCaptureGps = () => {
    setGpsFeedback(null);
    if (!('geolocation' in navigator)) {
      setGpsFeedback('Tu navegador no admite GPS. Puedes fijarlo en el mapa luego.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCustomerCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocatingGps(false);
        setGpsFeedback('Ubicación GPS adjuntada para rastrear tu envío.');
      },
      () => {
        setLocatingGps(false);
        setGpsFeedback('No se pudo obtener GPS. Podrás fijar el pin desde Perfil.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const innerBg = stall.themeColor || '#FFFFFF';
  const innerAccent = stall.accentColor || '#124E3F';
  const innerText = stall.textColor || '#111815';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#111815]/60 backdrop-blur-sm p-0 sm:p-4 kiosko-fade-in">
      <div className="w-full max-w-2xl max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-white/15 overflow-hidden shadow-2xl bg-white kiosko-slide-up">
        {/* Outer KioskoGT Frame Bar */}
        <div className="bg-[#124E3F] text-white px-5 py-3.5 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display text-sm font-bold text-[#FCD34D] truncate">
              KioskoGT · Casilla #{String(stall.stallNumber).padStart(2, '0')}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setStoreQrTab('direct');
                setShowStoreQr(true);
                const url = getStallQrShareUrl(stall);
                void QRCode.toDataURL(url, {
                  width: 480,
                  margin: 2,
                  color: { dark: '#111815', light: '#FFFFFF' },
                  errorCorrectionLevel: 'M',
                }).then(setStoreQrDataUrl);
              }}
              aria-label="Ver QR de la casilla"
              className="min-h-[36px] px-3 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <QrCode className="w-4 h-4 text-[#FCD34D]" />
              <span>QR</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar tienda"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Storefront Interior (Owner's custom colors) */}
        <div
          className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5"
          style={{ backgroundColor: innerBg, color: innerText }}
        >
          <div
            aria-hidden="true"
            className="sm:hidden w-10 h-1 rounded-full bg-black/15 mx-auto -mt-1"
          />

          {/* Live Stream Banner if stall is currently live */}
          {isStallLiveNow(stall) && (() => {
            const safeUrl = getSafeLiveUrl(stall.liveUrl);
            if (!safeUrl) return null;
            return (
              <div className="rounded-2xl border border-red-200 bg-gradient-to-r from-red-600 to-rose-600 text-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    <Radio className="w-5 h-5 animate-pulse" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                      En Vivo ahora · {getLivePlatformLabel(stall.livePlatform)}
                    </p>
                    <p className="font-display text-sm font-extrabold truncate">
                      {stall.liveTitle || `Transmisión de ${stall.businessName}`}
                    </p>
                    {stall.liveHighlightText && (
                      <p className="text-[11px] text-white/90 truncate">
                        {stall.liveHighlightText}
                      </p>
                    )}
                  </div>
                </div>
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-4 rounded-xl bg-white text-red-700 hover:bg-red-50 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ver En Vivo</span>
                </a>
              </div>
            );
          })()}

          {/* Store Header */}
          <div
            className="rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 shadow-xs"
            style={{
              borderColor: `${innerAccent}28`,
              backgroundColor: 'rgba(255,255,255,0.75)',
            }}
          >
            <div
              className="w-20 h-20 rounded-2xl border overflow-hidden shrink-0 flex items-center justify-center bg-white shadow-xs"
              style={{ borderColor: `${innerAccent}30` }}
            >
              {stall.logoUrl ? (
                <img
                  src={stall.logoUrl}
                  alt={stall.businessName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Store className="w-8 h-8" style={{ color: innerAccent }} />
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-1.5 text-[#111815]">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-2xl font-extrabold leading-tight">
                  {stall.businessName}
                </h2>
                <span
                  className={`text-xs font-bold ${
                    stall.isOpen ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {stall.isOpen ? 'Abierto ahora' : 'Cerrado'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#111815]/75">
                <span>
                  {getBusinessTypeLabel(stall.businessType, stall.customCategory)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 opacity-75" />
                  {stall.scheduleText}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5 opacity-75" />
                  {stall.deliveryType === 'free'
                    ? 'Envío gratis'
                    : `Envío ${formatQuetzales(stall.deliveryFee)}`}
                </span>
                {stall.estimatedDeliveryText && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Aprox. {stall.estimatedDeliveryText}</span>
                  </>
                )}
                {allowPickup && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#124E3F] font-semibold">
                      Retiro en local
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 opacity-75" />
                  {stall.deliveryWorkersCount} repartidor
                  {stall.deliveryWorkersCount === 1 ? '' : 'es'}
                </span>
              </div>

              {(minOrderAmount > 0 || stall.coverageZones) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-[#124E3F]">
                  {minOrderAmount > 0 && (
                    <span>
                      Pedido mín. envío: {formatQuetzales(minOrderAmount)}
                    </span>
                  )}
                  {stall.coverageZones && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" />
                      Cobertura: {stall.coverageZones}
                    </span>
                  )}
                </div>
              )}

              <p className="text-xs font-medium text-[#111815]/70">
                Cobro aceptado: {stall.paymentMethods.join(' · ')}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void handleToggleReviews()}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#124E3F] hover:underline cursor-pointer"
                >
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                  {(stall.ratingCount ?? 0) > 0 ? (
                    <span>
                      {(stall.ratingAvg ?? 0).toFixed(1)} ({stall.ratingCount}{' '}
                      reseña{stall.ratingCount === 1 ? '' : 's'})
                    </span>
                  ) : (
                    <span>Ver reseñas (0)</span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {showReviews && (
            <div className="rounded-2xl border border-[#124E3F]/15 bg-white text-[#111815] p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-extrabold text-[#124E3F]">
                  Calificaciones y reseñas
                </h3>
                <button
                  type="button"
                  onClick={() => setShowReviews(false)}
                  className="text-xs font-semibold text-[#111815]/60 hover:text-[#111815] cursor-pointer"
                >
                  Ocultar
                </button>
              </div>

              {loadingReviews ? (
                <p className="text-xs text-[#111815]/60 py-2">
                  Cargando reseñas...
                </p>
              ) : reviews.length === 0 ? (
                <p className="text-xs text-[#111815]/65 py-2">
                  Este comercio aún no tiene reseñas. ¡Sé el primero en calificarlo después de recibir tu pedido!
                </p>
              ) : (
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {reviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-xl border border-black/8 bg-[#F8FAF8] p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#111815] truncate">
                          {rev.customerName}
                        </span>
                        <span className="inline-flex items-center gap-0.5 shrink-0">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-3 h-3 ${
                                star <= rev.rating
                                  ? 'fill-amber-400 text-amber-500'
                                  : 'text-stone-300'
                              }`}
                            />
                          ))}
                        </span>
                      </div>
                      {rev.comment && (
                        <p className="text-xs text-[#111815]/80">
                          {rev.comment}
                        </p>
                      )}
                      <p className="text-[10px] text-[#111815]/50">
                        {formatShortDate(rev.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {reorderNotice && !orderSuccessId && (
            <div className="rounded-2xl border border-[#124E3F]/20 bg-[#E6F2EC] p-3 text-xs font-semibold text-[#124E3F] flex items-center justify-between gap-2">
              <span>{reorderNotice}</span>
              <button
                type="button"
                onClick={() => setReorderNotice(null)}
                className="p-1 rounded hover:bg-black/5 cursor-pointer shrink-0"
                aria-label="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!stall.isOpen && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-900">
              Este comercio está cerrado en este momento. Puedes ver sus productos, pero no recibe pedidos hasta que vuelva a abrir.
            </div>
          )}

          {promotions.length > 0 && !orderSuccessId && (
            <div className="rounded-2xl border border-[#FCD34D]/80 bg-amber-50/75 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#124E3F]">
                <Tag className="w-3.5 h-3.5" />
                <span>Promociones y cupones activos</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {promotions.map((promo) => {
                  const isApplied = appliedPromo?.id === promo.id;
                  return (
                    <button
                      key={promo.id}
                      type="button"
                      onClick={() => {
                        if (isApplied) {
                          setAppliedPromo(null);
                          setCouponFeedback(null);
                        } else {
                          applyPromotion(promo);
                        }
                      }}
                      className={`min-w-[190px] rounded-xl border p-2.5 text-left transition shrink-0 cursor-pointer ${
                        isApplied
                          ? 'bg-[#124E3F] text-white border-[#124E3F]'
                          : 'bg-white text-[#111815] border-amber-300/80 hover:border-[#124E3F]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold truncate">
                          {promo.title}
                        </span>
                        <span
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded shrink-0 ${
                            isApplied
                              ? 'bg-[#FCD34D] text-[#111815]'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {promo.discountType === 'percent'
                            ? `-${promo.discountValue}%`
                            : `-${formatQuetzales(promo.discountValue)}`}
                        </span>
                      </div>
                      {promo.description && (
                        <p
                          className={`text-[10px] mt-0.5 line-clamp-1 ${
                            isApplied ? 'text-white/80' : 'text-slate-600'
                          }`}
                        >
                          {promo.description}
                        </p>
                      )}
                      <div className="flex items-center justify-between mt-1.5 text-[10px] font-bold">
                        <span>{promo.code ? `Código: ${promo.code}` : 'Tocar para aplicar'}</span>
                        <span>{isApplied ? 'Quitar' : 'Aplicar'}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {orderSuccessId ? (
            <div
              className="rounded-3xl border p-7 text-center space-y-4 bg-white text-[#111815] shadow-sm"
              style={{ borderColor: `${innerAccent}30` }}
            >
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <div className="space-y-1.5">
                <h3 className="font-display text-xl font-extrabold">
                  Orden enviada con éxito
                </h3>
                <p className="text-sm text-[#111815]/75 max-w-md mx-auto">
                  Tu pedido fue recibido por <strong>{stall.businessName}</strong>.{' '}
                  {createdOrderPreview?.fulfillmentType === 'pickup'
                    ? 'Te avisaremos cuando esté listo para recoger en el local.'
                    : 'Puedes ver dónde viene el repartidor en vivo, su tiempo estimado de llegada y chatear con él.'}
                </p>
                {createdOrderPreview?.paymentProofStatus === 'pending' && (
                  <p className="text-xs font-semibold text-amber-700 pt-1">
                    Tu comprobante de pago quedó en revisión por el comercio.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {createdOrderPreview && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowReceiptModal(true)}
                      className="min-h-[46px] px-4 py-2.5 rounded-2xl font-bold text-sm border border-[#124E3F]/25 bg-[#F4F7F4] text-[#124E3F] hover:bg-[#E6F2EC] transition cursor-pointer inline-flex items-center gap-2"
                    >
                      <Receipt className="w-4 h-4" />
                      <span>Ver recibo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTrackingModal(true)}
                      className="min-h-[46px] px-5 py-2.5 rounded-2xl font-bold text-sm bg-[#124E3F] text-[#FCD34D] shadow-sm hover:bg-[#0C3A2E] transition cursor-pointer inline-flex items-center gap-2"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>
                        {createdOrderPreview.fulfillmentType === 'pickup'
                          ? 'Chat con el negocio'
                          : 'Ver mapa en vivo y chat'}
                      </span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[46px] px-6 py-2.5 rounded-2xl font-semibold text-sm text-white shadow-sm hover:opacity-95 transition cursor-pointer"
                  style={{ backgroundColor: innerAccent }}
                >
                  Seguir explorando
                </button>
              </div>
            </div>
          ) : showCheckout ? (
            <form onSubmit={handleSubmitOrder} className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-extrabold">
                  Confirmar orden de compra
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCheckout(false)}
                  className="text-xs font-semibold underline underline-offset-4 cursor-pointer"
                >
                  Editar productos
                </button>
              </div>

              {errorMsg && (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-900">
                  {errorMsg}
                </div>
              )}

              {/* Order Summary */}
              <div className="rounded-2xl border border-black/10 bg-white text-[#111815] p-4 space-y-2.5 shadow-xs">
                {cartItems.map((item) => (
                  <div
                    key={getCartKey(item.productId, item.variant)}
                    className="flex items-center justify-between text-sm gap-2"
                  >
                    <span className="font-medium">
                      {item.quantity}x {item.name}{' '}
                      <span className="text-xs text-[#111815]/55">
                        ({item.presentation}
                        {item.variant ? ` · ${item.variant}` : ''})
                      </span>
                    </span>
                    <span className="font-mono-num font-semibold shrink-0">
                      {formatQuetzales(item.price * item.quantity)}
                    </span>
                  </div>
                ))}
                {promotions.length > 0 && (
                  <div className="border-t border-black/8 pt-2.5 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        placeholder="Código de cupón..."
                        maxLength={32}
                        className="flex-1 min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold uppercase tracking-wide focus:outline-none focus:border-[#124E3F]"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCouponCode}
                        className="min-h-[36px] px-3 rounded-xl bg-[#124E3F] text-white text-xs font-bold hover:bg-[#0C3A2E] transition cursor-pointer shrink-0"
                      >
                        Aplicar
                      </button>
                      {appliedPromo && (
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedPromo(null);
                            setCouponInput('');
                            setCouponFeedback(null);
                          }}
                          className="min-h-[36px] px-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                    {couponFeedback && (
                      <p
                        className={`text-[11px] font-semibold ${
                          couponFeedback.type === 'ok'
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {couponFeedback.text}
                      </p>
                    )}
                  </div>
                )}

                {discountAmount > 0 && appliedPromo && (
                  <div className="flex justify-between text-xs font-bold text-emerald-700">
                    <span>
                      Descuento ({appliedPromo.code || appliedPromo.title})
                    </span>
                    <span className="font-mono-num">
                      -{formatQuetzales(discountAmount)}
                    </span>
                  </div>
                )}

                <div className="border-t border-black/8 pt-2.5 flex justify-between text-xs font-medium text-[#111815]/70">
                  <span>
                    {fulfillmentType === 'pickup'
                      ? 'Retiro en local'
                      : 'Envío a domicilio'}
                  </span>
                  <span className="font-mono-num">
                    {deliveryFee === 0 ? 'Gratis' : formatQuetzales(deliveryFee)}
                  </span>
                </div>
                <div className="flex justify-between text-base font-extrabold pt-0.5">
                  <span>Total a pagar</span>
                  <span className="font-mono-num">{formatQuetzales(total)}</span>
                </div>
              </div>

              {/* Fulfillment Mode Selector */}
              {allowPickup && (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFulfillmentType('delivery');
                      setErrorMsg(null);
                    }}
                    className={`min-h-[54px] rounded-2xl border p-3 text-left transition cursor-pointer flex items-center gap-2.5 ${
                      fulfillmentType === 'delivery'
                        ? 'bg-[#124E3F] text-white border-[#124E3F] shadow-sm'
                        : 'bg-white text-[#111815] border-black/15 hover:bg-[#F4F7F4]'
                    }`}
                  >
                    <Truck className="w-5 h-5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold leading-tight">
                        Envío a domicilio
                      </p>
                      <p
                        className={`text-[10px] leading-tight mt-0.5 ${
                          fulfillmentType === 'delivery'
                            ? 'text-[#FCD34D]'
                            : 'text-[#111815]/60'
                        }`}
                      >
                        {stall.deliveryType === 'free'
                          ? 'Gratis'
                          : formatQuetzales(stall.deliveryFee)}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFulfillmentType('pickup');
                      setErrorMsg(null);
                    }}
                    className={`min-h-[54px] rounded-2xl border p-3 text-left transition cursor-pointer flex items-center gap-2.5 ${
                      fulfillmentType === 'pickup'
                        ? 'bg-[#124E3F] text-white border-[#124E3F] shadow-sm'
                        : 'bg-white text-[#111815] border-black/15 hover:bg-[#F4F7F4]'
                    }`}
                  >
                    <Store className="w-5 h-5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold leading-tight">
                        Retiro en local
                      </p>
                      <p
                        className={`text-[10px] leading-tight mt-0.5 ${
                          fulfillmentType === 'pickup'
                            ? 'text-[#FCD34D]'
                            : 'text-[#111815]/60'
                        }`}
                      >
                        Gratis · Casilla #{stall.stallNumber}
                      </p>
                    </div>
                  </button>
                </div>
              )}

              {missingForMinDelivery > 0 && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-semibold text-amber-900">
                  Pedido mínimo para envío a domicilio:{' '}
                  <strong>{formatQuetzales(minOrderAmount)}</strong>. Te faltan{' '}
                  <strong>{formatQuetzales(missingForMinDelivery)}</strong>
                  {allowPickup
                    ? '. Agrega más productos o selecciona "Retiro en local".'
                    : '. Agrega más productos para continuar.'}
                </div>
              )}

              <div className="rounded-2xl border border-black/10 bg-white text-[#111815] p-4 sm:p-5 space-y-3.5 shadow-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#111815]/75 mb-1">
                      Tu nombre *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-black/15 bg-[#F8FAF8] px-3.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#111815]/75 mb-1">
                      Teléfono / WhatsApp *
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="5555-0000"
                      className="w-full min-h-[44px] rounded-xl border border-black/15 bg-[#F8FAF8] px-3.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
                    />
                  </div>
                </div>

                {fulfillmentType === 'delivery' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#111815]/75 mb-1">
                      Dirección de entrega *
                    </label>
                    {savedAddresses.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {savedAddresses.map((addr) => {
                          const formatted = formatSavedAddress(addr);
                          const isSelected = deliveryAddress === formatted;
                          return (
                            <button
                              key={addr.id}
                              type="button"
                              onClick={() => setDeliveryAddress(formatted)}
                              className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer ${
                                isSelected
                                  ? 'border-[#124E3F] bg-[#124E3F] text-[#FCD34D]'
                                  : 'border-[#124E3F]/20 bg-[#E6F2EC]/70 text-[#124E3F] hover:bg-[#E6F2EC]'
                              }`}
                            >
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span>{addr.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <input
                      type="text"
                      required
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Dirección exacta y referencias"
                      className="w-full min-h-[44px] rounded-xl border border-black/15 bg-[#F8FAF8] px-3.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
                    />
                    {stall.coverageZones && (
                      <p className="text-[11px] font-medium text-[#124E3F] mt-1">
                        Zonas con cobertura: {stall.coverageZones}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={locatingGps}
                        onClick={handleCaptureGps}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#124E3F]/20 bg-[#E6F2EC]/70 text-xs font-bold text-[#124E3F] hover:bg-[#E6F2EC] transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span>
                          {locatingGps
                            ? 'Obteniendo GPS...'
                            : customerCoords
                              ? 'Actualizar mi ubicación GPS'
                              : 'Adjuntar mi ubicación GPS para rastreo'}
                        </span>
                      </button>
                      {customerCoords && (
                        <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          GPS listo
                        </span>
                      )}
                    </div>
                    {gpsFeedback && (
                      <p className="text-[11px] font-medium text-[#124E3F] mt-1">
                        {gpsFeedback}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#124E3F]/15 bg-[#F4F7F4] p-3.5 text-xs text-[#111815] space-y-1">
                    <p className="font-extrabold text-[#124E3F] flex items-center gap-1.5">
                      <Store className="w-4 h-4" />
                      <span>
                        Recogerás tu pedido en Casilla #{stall.stallNumber}
                      </span>
                    </p>
                    <p className="text-[#111815]/75">
                      Horario: {stall.scheduleText}
                      {stall.publicZone ? ` · ${stall.publicZone}` : ''}
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#111815]/75 mb-1">
                    Método de pago aceptado *
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => {
                      setPaymentMethod(e.target.value);
                      setErrorMsg(null);
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-black/15 bg-[#F8FAF8] px-3.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
                  >
                    {(stall.paymentMethods.length > 0
                      ? stall.paymentMethods
                      : ['Efectivo contra entrega']
                    ).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Stall Payment QRs (Zigi / Fri / etc.) */}
                {stall.paymentQrs && stall.paymentQrs.length > 0 && (
                  <div className="rounded-2xl border border-[#124E3F]/15 bg-[#F4F7F4] p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#124E3F]">
                      <QrCode className="w-4 h-4 shrink-0" />
                      <span>Códigos QR para pagar a {stall.businessName}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {stall.paymentQrs.map((qr) => (
                        <div
                          key={qr.id}
                          className="rounded-xl border border-[#124E3F]/12 bg-white p-2.5 flex items-center gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => setZoomedQr(qr)}
                            className="w-16 h-16 rounded-lg border border-black/10 bg-white overflow-hidden shrink-0 cursor-pointer hover:opacity-90 transition"
                            title="Toca para ampliar QR"
                          >
                            <img
                              src={qr.imageUrl}
                              alt={`QR ${qr.provider}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain p-0.5"
                            />
                          </button>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="text-xs font-extrabold text-[#111815] truncate">
                              {qr.provider}
                            </p>
                            {qr.alias && (
                              <p className="text-[11px] font-mono-num font-semibold text-[#124E3F] truncate">
                                {qr.alias}
                              </p>
                            )}
                            {qr.instructions && (
                              <p className="text-[10px] text-[#111815]/65 leading-snug">
                                {qr.instructions}
                              </p>
                            )}
                            <div className="flex items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => setZoomedQr(qr)}
                                className="text-[10px] font-bold text-[#124E3F] underline underline-offset-2 cursor-pointer"
                              >
                                Ampliar
                              </button>
                              <a
                                href={qr.imageUrl}
                                download={`QR-${qr.provider}-${stall.stallNumber}.png`}
                                className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#124E3F] hover:underline"
                              >
                                <Download className="w-3 h-3" />
                                <span>Descargar</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Stall Bank Accounts for Direct Transfer */}
                {stall.bankAccounts && stall.bankAccounts.length > 0 && (
                  <div className="rounded-2xl border border-[#124E3F]/15 bg-[#F4F7F4] p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#124E3F]">
                      <Landmark className="w-4 h-4 shrink-0" />
                      <span>Cuentas bancarias para transferencia</span>
                    </div>
                    <div className="space-y-2">
                      {stall.bankAccounts.map((acc) => {
                        const isCopied = copiedAccountId === acc.id;
                        return (
                          <div
                            key={acc.id}
                            className="rounded-xl border border-[#124E3F]/12 bg-white p-3 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0 space-y-0.5 text-xs">
                              <p className="font-extrabold text-[#111815]">
                                {acc.bankName} ·{' '}
                                <span className="font-semibold text-[#124E3F]">
                                  {acc.accountType}
                                </span>
                              </p>
                              <p className="font-mono-num font-bold text-sm text-[#111815]">
                                {acc.accountNumber}
                              </p>
                              <p className="text-[11px] text-[#111815]/75">
                                Titular: {acc.accountHolder}
                              </p>
                              {acc.notes && (
                                <p className="text-[10px] text-[#111815]/60">
                                  {acc.notes}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyAccount(acc.id, acc.accountNumber)
                              }
                              className="min-h-[34px] px-3 rounded-lg border border-[#124E3F]/20 bg-[#E6F2EC] text-[#124E3F] text-[11px] font-bold hover:bg-[#124E3F] hover:text-white transition inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Copiado</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copiar cuenta</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Customer Payment Proof Upload (shown for digital/transfer methods) */}
                {(needsReceipt || paymentReceiptUrl) && (
                  <div className="rounded-2xl border border-amber-300/80 bg-amber-50/70 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
                      <FileCheck2 className="w-4 h-4 shrink-0" />
                      <span>
                        Comprobante de pago {needsReceipt ? '*' : '(opcional)'}
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-900/80">
                      Realiza el pago de{' '}
                      <strong className="font-mono-num">
                        {formatQuetzales(total)}
                      </strong>{' '}
                      y sube la captura para que {stall.businessName} verifique tu pedido.
                    </p>

                    <input
                      type="text"
                      maxLength={80}
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder="No. de boleta o referencia (opcional)"
                      className="w-full min-h-[40px] rounded-xl border border-amber-300 bg-white px-3 text-xs font-medium text-[#111815] focus:border-[#124E3F] focus:outline-none"
                    />

                    {paymentReceiptUrl ? (
                      <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-white p-2.5">
                        <img
                          src={paymentReceiptUrl}
                          alt="Comprobante de pago"
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-lg object-cover border border-black/10 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs font-bold text-emerald-700">
                            Comprobante adjuntado
                          </p>
                          {receiptSavingsText && (
                            <p className="text-[10px] font-semibold text-[#124E3F]">
                              {receiptSavingsText}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="text-[11px] font-bold text-[#124E3F] underline underline-offset-2 cursor-pointer">
                              Cambiar imagen
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleReceiptUpload}
                                className="hidden"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setPaymentReceiptUrl('');
                                setReceiptSavingsText(null);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Quitar
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <label className="min-h-[44px] w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#124E3F]/40 bg-white px-3 text-xs font-bold text-[#124E3F] cursor-pointer hover:bg-[#E6F2EC]/60 transition">
                        <Upload className="w-4 h-4 shrink-0" />
                        <span>
                          {processingReceipt
                            ? 'Procesando imagen...'
                            : 'Subir captura del comprobante'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={processingReceipt}
                          onChange={handleReceiptUpload}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#111815]/75 mb-1">
                    Indicaciones adicionales (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={
                      fulfillmentType === 'pickup'
                        ? 'Ej. Paso a las 5:00 PM...'
                        : 'Ej. Tocar timbre, cambio de Q100...'
                    }
                    className="w-full min-h-[44px] rounded-xl border border-black/15 bg-[#F8FAF8] px-3.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={
                  submitting ||
                  !stall.isOpen ||
                  missingForMinDelivery > 0 ||
                  processingReceipt
                }
                className="w-full min-h-[50px] rounded-2xl font-bold text-base text-white shadow-md hover:opacity-95 active:scale-[0.99] transition disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: innerAccent }}
              >
                {submitting
                  ? 'Enviando orden...'
                  : `Enviar orden (${formatQuetzales(total)})`}
              </button>
            </form>
          ) : (
            /* Product Catalog */
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-extrabold">
                  Catálogo de productos
                </h3>
                {!loadingProducts && products.length > 0 && (
                  <span className="text-xs font-semibold opacity-65">
                    {products.length}{' '}
                    {products.length === 1 ? 'producto' : 'productos'}
                  </span>
                )}
              </div>

              {loadingProducts ? (
                <div className="py-10 text-center text-sm font-medium opacity-70">
                  Cargando productos...
                </div>
              ) : products.length === 0 ? (
                <div className="rounded-2xl border border-black/10 bg-white/85 text-[#111815] p-6 text-center text-sm font-medium">
                  Este comercio aún está cargando su catálogo de productos.
                </div>
              ) : (
                <>
                  {hasProductCategories && catalogGroups.length > 1 && (
                    <div
                      role="tablist"
                      aria-label="Filtrar productos por categoría"
                      className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeCatalogCategory === 'all'}
                        onClick={() => setSelectedCatalogCategory('all')}
                        className={`shrink-0 min-h-[34px] px-3.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          activeCatalogCategory === 'all'
                            ? 'text-white border-transparent shadow-xs'
                            : 'bg-white/90 text-[#111815] border-black/12 hover:bg-black/5'
                        }`}
                        style={
                          activeCatalogCategory === 'all'
                            ? { backgroundColor: innerAccent }
                            : undefined
                        }
                      >
                        Todas ({products.length})
                      </button>
                      {catalogGroups.map((group) => {
                        const isActive = activeCatalogCategory === group.key;
                        return (
                          <button
                            key={group.key}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            onClick={() => setSelectedCatalogCategory(group.key)}
                            className={`shrink-0 min-h-[34px] px-3.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              isActive
                                ? 'text-white border-transparent shadow-xs'
                                : 'bg-white/90 text-[#111815] border-black/12 hover:bg-black/5'
                            }`}
                            style={
                              isActive
                                ? { backgroundColor: innerAccent }
                                : undefined
                            }
                          >
                            {group.label} ({group.items.length})
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="space-y-5">
                    {visibleCatalogGroups.map((group) => (
                      <section key={group.key} className="space-y-2.5">
                        {hasProductCategories && (
                          <div className="flex items-center gap-2 pt-0.5">
                            <div
                              className="inline-flex items-center gap-1.5 text-sm font-display font-extrabold shrink-0"
                              style={{ color: innerAccent }}
                            >
                              <Tag className="w-3.5 h-3.5" />
                              <span>{group.label}</span>
                            </div>
                            <div className="flex-1 h-px bg-black/10" />
                            <span className="text-[11px] font-semibold opacity-60 shrink-0">
                              {group.items.length}{' '}
                              {group.items.length === 1 ? 'artículo' : 'artículos'}
                            </span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {group.items.map((product) => {
                            const variants = parseProductVariants(product.variantsText);
                            const hasVariants = variants.length > 0;
                            const activeVariant = hasVariants
                              ? selectedVariants[product.id] &&
                                variants.includes(selectedVariants[product.id])
                                ? selectedVariants[product.id]
                                : variants[0]
                              : undefined;

                            const activeKey = getCartKey(product.id, activeVariant);
                            const qtyForActiveVariant = cart[activeKey]?.quantity || 0;
                            const totalQtyForProduct =
                              qtyByProductId.get(product.id) || 0;

                            const hasStock = typeof product.stock === 'number';
                            const maxStock = hasStock
                              ? Math.max(0, product.stock!)
                              : Number.MAX_SAFE_INTEGER;
                            const isOutOfStock =
                              !product.available || (hasStock && maxStock <= 0);
                            const reachedMax =
                              hasStock && totalQtyForProduct >= maxStock;
                            const isRestricted18 = isProductAgeRestricted(product);
                            const isBlockedMinor = isRestricted18 && isMinor;
                            const needsAgeCheck = isRestricted18 && !isAdult && !isMinor;

                            return (
                              <div
                                key={product.id}
                                className={`rounded-2xl border bg-white text-[#111815] p-3.5 flex flex-col gap-2.5 shadow-xs hover:shadow-sm transition-shadow ${
                                  isRestricted18 ? 'border-rose-200' : 'border-black/10'
                                }`}
                              >
                                <div className="flex gap-3.5 items-start">
                                  <div className="relative w-20 h-20 rounded-xl bg-stone-100 border border-black/8 overflow-hidden shrink-0 flex items-center justify-center">
                                    {product.imageUrl ? (
                                      <img
                                        src={product.imageUrl}
                                        alt={
                                          isBlockedMinor
                                            ? 'Producto restringido +18'
                                            : product.name
                                        }
                                        referrerPolicy="no-referrer"
                                        className={`w-full h-full object-cover ${
                                          isBlockedMinor
                                            ? 'blur-md scale-110 opacity-60'
                                            : needsAgeCheck
                                              ? 'blur-xs opacity-80'
                                              : ''
                                        }`}
                                      />
                                    ) : (
                                      <ShoppingBag className="w-6 h-6 text-stone-400" />
                                    )}
                                    {isRestricted18 && (
                                      <span className="absolute top-1 left-1 rounded-md bg-rose-700 text-white px-1.5 py-0.5 text-[10px] font-extrabold leading-none shadow-sm">
                                        +18
                                      </span>
                                    )}
                                    {isBlockedMinor && (
                                      <div className="absolute inset-0 flex items-center justify-center bg-rose-950/35">
                                        <Lock className="w-5 h-5 text-white" />
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex-1 min-w-0">
                                    <p className="font-display font-bold text-sm leading-tight truncate">
                                      {isBlockedMinor
                                        ? 'Producto restringido (+18)'
                                        : product.name}
                                    </p>
                                    <p className="text-xs text-black/60 truncate mt-0.5">
                                      {isBlockedMinor
                                        ? 'Solo disponible para mayores de 18 años'
                                        : product.presentation}
                                    </p>
                                    {!isBlockedMinor && (
                                      <div className="flex flex-wrap items-baseline gap-x-2.5 mt-1">
                                        <p
                                          className="font-mono-num text-sm font-extrabold"
                                          style={{ color: innerAccent }}
                                        >
                                          {formatQuetzales(product.price)}
                                        </p>
                                        {hasStock && !isOutOfStock && (
                                          <span className="font-mono-num text-[11px] font-medium text-black/55">
                                            Disp: {maxStock}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    {isRestricted18 && isAdult && (
                                      <p className="text-[10px] font-semibold text-rose-700 mt-1">
                                        DPI físico opcional al entregar (según criterio del comercio)
                                      </p>
                                    )}

                                    {!isBlockedMinor &&
                                      !needsAgeCheck &&
                                      hasVariants &&
                                      !isOutOfStock && (
                                        <div className="mt-2 flex flex-wrap gap-1">
                                          {variants.map((variant) => {
                                            const isSelected = activeVariant === variant;
                                            const vQty =
                                              cart[getCartKey(product.id, variant)]
                                                ?.quantity || 0;
                                            return (
                                              <button
                                                key={variant}
                                                type="button"
                                                onClick={() =>
                                                  setSelectedVariants((prev) => ({
                                                    ...prev,
                                                    [product.id]: variant,
                                                  }))
                                                }
                                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                                                  isSelected
                                                    ? 'bg-[#124E3F] text-[#FCD34D] border-[#124E3F]'
                                                    : 'bg-[#F8FAF8] text-[#111815]/80 border-black/15 hover:bg-[#E6F2EC]'
                                                }`}
                                              >
                                                {variant}
                                                {vQty > 0 ? ` (${vQty})` : ''}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      )}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/6">
                                  {isBlockedMinor ? (
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700">
                                      <Lock className="w-3.5 h-3.5" />
                                      <span>Bloqueado para menores de 18 años</span>
                                    </span>
                                  ) : needsAgeCheck ? (
                                    <button
                                      type="button"
                                      onClick={() => setShowAgeModal(true)}
                                      className="min-h-[36px] px-3.5 py-1 rounded-xl bg-amber-600 text-xs font-bold text-white hover:bg-amber-700 transition inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <Lock className="w-3.5 h-3.5" />
                                      <span>Verificar edad (+18)</span>
                                    </button>
                                  ) : isOutOfStock ? (
                                    <span className="text-xs font-semibold text-red-700">
                                      Agotado
                                    </span>
                                  ) : qtyForActiveVariant === 0 ? (
                                    <button
                                      type="button"
                                      disabled={!stall.isOpen || reachedMax}
                                      onClick={() =>
                                        updateQty(product.id, 1, activeVariant)
                                      }
                                      className="min-h-[36px] px-3.5 py-1 rounded-xl text-xs font-semibold text-white hover:opacity-95 active:scale-95 transition disabled:opacity-40 cursor-pointer"
                                      style={{ backgroundColor: innerAccent }}
                                    >
                                      + Agregar{activeVariant ? ` (${activeVariant})` : ''}
                                    </button>
                                  ) : (
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateQty(product.id, -1, activeVariant)
                                        }
                                        className="min-h-[34px] min-w-[34px] rounded-xl border border-black/15 flex items-center justify-center hover:bg-black/5 transition cursor-pointer"
                                        aria-label="Restar"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <span className="font-mono-num text-sm font-bold min-w-[18px] text-center">
                                        {qtyForActiveVariant}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={reachedMax}
                                        onClick={() =>
                                          updateQty(product.id, 1, activeVariant)
                                        }
                                        className="min-h-[34px] min-w-[34px] rounded-xl text-white flex items-center justify-center hover:opacity-95 transition cursor-pointer disabled:opacity-40"
                                        style={{ backgroundColor: innerAccent }}
                                        aria-label="Sumar"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}

                                  {!isBlockedMinor &&
                                    !needsAgeCheck &&
                                    totalQtyForProduct > qtyForActiveVariant && (
                                      <span className="text-[10px] font-semibold text-[#124E3F]">
                                        {totalQtyForProduct} en carrito
                                      </span>
                                    )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Sticky Cart Summary Bar */}
        {!orderSuccessId && !showCheckout && totalCount > 0 && (
          <div className="bg-[#124E3F]/95 backdrop-blur-md text-white px-5 py-3.5 border-t border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div>
              <p className="text-xs text-white/75 font-medium">
                {totalCount} producto{totalCount === 1 ? '' : 's'} ·{' '}
                {deliveryFee === 0
                  ? 'Envío gratis'
                  : `Envío ${formatQuetzales(deliveryFee)}`}
              </p>
              <p className="font-mono-num text-lg font-extrabold text-[#FCD34D]">
                Subtotal {formatQuetzales(subtotal)}
              </p>
              {missingForMinDelivery > 0 && (
                <p className="text-[10px] font-semibold text-amber-200">
                  Mín. envío {formatQuetzales(minOrderAmount)}
                  {allowPickup ? ' · o retira gratis en local' : ''}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={!stall.isOpen}
              onClick={() => setShowCheckout(true)}
              className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#FBBF24] text-[#111815] font-bold text-sm hover:bg-[#FCD34D] active:scale-[0.98] transition disabled:opacity-50 cursor-pointer shadow-sm"
            >
              Continuar orden
            </button>
          </div>
        )}
      </div>

      {showTrackingModal && createdOrderPreview && (
        <OrderChatDrawer
          initialOrder={createdOrderPreview}
          currentUser={user}
          viewerRole="cliente"
          viewerDisplayName={customerName || user.displayName || 'Cliente'}
          onClose={() => setShowTrackingModal(false)}
        />
      )}

      {showReceiptModal && createdOrderPreview && (
        <OrderReceiptModal
          order={createdOrderPreview}
          stallNumber={stall.stallNumber}
          stallZone={stall.publicZone}
          onClose={() => setShowReceiptModal(false)}
        />
      )}

      {zoomedQr && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
          onClick={() => setZoomedQr(null)}
        >
          <div
            className="w-full max-w-xs rounded-3xl bg-white p-5 text-center space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-base font-extrabold text-[#124E3F]">
                QR {zoomedQr.provider}
              </span>
              <button
                type="button"
                onClick={() => setZoomedQr(null)}
                className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
                aria-label="Cerrar QR"
              >
                <X className="w-5 h-5 text-[#111815]" />
              </button>
            </div>
            <img
              src={zoomedQr.imageUrl}
              alt={`Código QR ${zoomedQr.provider}`}
              referrerPolicy="no-referrer"
              className="w-full max-h-72 object-contain rounded-2xl border border-black/10 bg-white p-2"
            />
            {zoomedQr.alias && (
              <p className="font-mono-num text-sm font-bold text-[#111815]">
                {zoomedQr.alias}
              </p>
            )}
            {zoomedQr.instructions && (
              <p className="text-xs text-[#111815]/70">
                {zoomedQr.instructions}
              </p>
            )}
            <a
              href={zoomedQr.imageUrl}
              download={`QR-${zoomedQr.provider}-${stall.stallNumber}.png`}
              className="w-full min-h-[42px] rounded-xl bg-[#124E3F] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#0C3A2E] transition"
            >
              <Download className="w-4 h-4" />
              <span>Descargar QR</span>
            </a>
          </div>
        </div>
      )}
      {showStoreQr && (() => {
        const directUrl = getStallQrShareUrl(stall);
        const hasCustomQr = Boolean(stall.storeQrUrl);
        const caption =
          stall.storeQrCaption?.trim() ||
          'Escanea para entrar directo a comprar en esta casilla';
        const waShareUrl = `https://wa.me/?text=${encodeURIComponent(
          `¡Visita ${stall.businessName} (Casilla #${stall.stallNumber}) en KioskoGT!\n${caption}\n${directUrl}`
        )}`;
        const showingCustom = hasCustomQr && storeQrTab === 'custom';
        const activeImg = showingCustom ? stall.storeQrUrl! : storeQrDataUrl;

        return (
          <div
            className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4"
            onClick={() => setShowStoreQr(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-white p-5 text-center space-y-4 shadow-2xl border border-[#124E3F]/10"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2 text-left">
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#124E3F]">
                    Casilla #{String(stall.stallNumber).padStart(2, '0')}
                  </p>
                  <h3 className="font-display text-base font-extrabold text-[#111815] truncate">
                    {stall.businessName}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowStoreQr(false)}
                  aria-label="Cerrar QR de casilla"
                  className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5 text-[#111815]" />
                </button>
              </div>

              {hasCustomQr && (
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F4F7F4] p-1 border border-[#124E3F]/10">
                  <button
                    type="button"
                    onClick={() => setStoreQrTab('direct')}
                    className={`min-h-[34px] rounded-lg text-xs font-bold transition cursor-pointer ${
                      !showingCustom
                        ? 'bg-[#124E3F] text-white'
                        : 'text-[#111815]/70 hover:bg-white'
                    }`}
                  >
                    QR Casilla
                  </button>
                  <button
                    type="button"
                    onClick={() => setStoreQrTab('custom')}
                    className={`min-h-[34px] rounded-lg text-xs font-bold transition cursor-pointer ${
                      showingCustom
                        ? 'bg-[#124E3F] text-white'
                        : 'text-[#111815]/70 hover:bg-white'
                    }`}
                  >
                    QR del negocio
                  </button>
                </div>
              )}

              <div className="rounded-2xl bg-[#F4F7F4] border border-[#124E3F]/12 p-4 flex flex-col items-center gap-2.5">
                {activeImg ? (
                  <img
                    src={activeImg}
                    alt={`QR de ${stall.businessName}`}
                    referrerPolicy="no-referrer"
                    className="w-52 h-52 object-contain rounded-xl bg-white p-2 shadow-xs"
                  />
                ) : (
                  <div className="w-52 h-52 flex items-center justify-center text-[#124E3F]">
                    <QrCode className="w-10 h-10 animate-pulse" />
                  </div>
                )}
                <p className="text-xs text-[#111815]/80 leading-snug">
                  {caption}
                </p>
                {!showingCustom && stall.qrToken && (
                  <p className="font-mono-num text-[10px] font-bold text-[#124E3F] bg-white border border-[#124E3F]/15 rounded-lg px-2 py-0.5">
                    Código único: {stall.qrToken}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {activeImg && (
                  <a
                    href={activeImg}
                    download={`QR-${stall.qrToken || stall.id}${showingCustom ? '-negocio' : ''}.png`}
                    className="min-h-[42px] rounded-xl bg-[#124E3F] hover:bg-[#0C3A2E] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <Download className="w-4 h-4 text-[#FCD34D]" />
                    <span>Descargar</span>
                  </a>
                )}
                <a
                  href={waShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void (async () => {
                      try {
                        await navigator.clipboard.writeText(directUrl);
                        setCopiedStoreLink(true);
                        window.setTimeout(() => setCopiedStoreLink(false), 2000);
                      } catch {
                        // Ignore clipboard errors
                      }
                    })();
                  }}
                  className="col-span-2 min-h-[40px] rounded-xl border border-[#124E3F]/20 bg-[#F8FAF8] hover:bg-[#E6F2EC] text-[#124E3F] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  {copiedStoreLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Enlace copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar enlace de la casilla</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {showAgeModal && (
        <AgeVerificationModal
          user={user}
          profile={userProfile}
          onVerified={(updated) => onProfileUpdated?.(updated)}
          onClose={() => setShowAgeModal(false)}
        />
      )}
    </div>
  );
};
