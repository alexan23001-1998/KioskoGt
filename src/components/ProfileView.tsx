import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Camera,
  Clock,
  CreditCard,
  FileCheck2,
  Home,
  Lock,
  MapPin,
  MessageCircle,
  Plus,
  Radio,
  Receipt,
  RotateCcw,
  Save,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Trash2,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  formatQuetzales,
  formatShortDate,
  getEffectiveSubscriptionState,
  type Order,
  type SavedAddress,
  type Stall,
  type UserProfile,
  type ZigiPayment,
} from '../types/kiosko';
import {
  cancelOrderAsCustomer,
  deleteMyAccountAndData,
  resubmitOrderPaymentProof,
  submitOrderReview,
  subscribeCustomerOrders,
  subscribeUserPayments,
  updateUserIdentityProfile,
  updateUserPhone,
  updateUserPreferences,
} from '../services/kioskoService';
import { compressGalleryImage } from '../utils/imageCompress';
import { OrderChatDrawer } from './OrderChatDrawer';
import { OrderReceiptModal } from './OrderReceiptModal';
import { AgeVerificationModal } from './AgeVerificationModal';

interface ProfileViewProps {
  user: User;
  profile: UserProfile | null;
  isAdmin: boolean;
  ownedStalls: Stall[];
  stalls: Stall[];
  onReorder: (order: Order) => void;
  onOpenTenant: (stallId: string) => void;
  onOpenAdmin: () => void;
  onProfileUpdated?: (patch: Partial<UserProfile>) => void;
  onBack: () => void;
}

type OrderFilterTab = 'all' | 'active' | 'delivered' | 'cancelled';

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  profile,
  isAdmin,
  ownedStalls,
  stalls,
  onReorder,
  onOpenTenant,
  onOpenAdmin,
  onProfileUpdated,
  onBack,
}) => {
  const [phone, setPhone] = useState(profile?.phone || '');
  const [showAgeModal, setShowAgeModal] = useState(false);
  const [savingPhone, setSavingPhone] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  // Identity & Trust state
  const [displayNameInput, setDisplayNameInput] = useState(
    profile?.displayName || user.displayName || 'Usuario KioskoGT'
  );
  const [customPhotoUrl, setCustomPhotoUrl] = useState(
    profile?.customPhotoUrl || ''
  );
  const [ownerBio, setOwnerBio] = useState(profile?.ownerBio || '');
  const [dpiNumber, setDpiNumber] = useState(profile?.dpiNumber || '');
  const [dpiDocumentUrl, setDpiDocumentUrl] = useState(
    profile?.dpiDocumentUrl || ''
  );
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [identityNotice, setIdentityNotice] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);

  // Shopping & Delivery Preferences state
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>(
    profile?.savedAddresses || []
  );
  const [defaultAddressId, setDefaultAddressId] = useState(
    profile?.defaultAddressId || ''
  );
  const [contactHoursStart, setContactHoursStart] = useState(
    profile?.contactHoursStart || ''
  );
  const [contactHoursEnd, setContactHoursEnd] = useState(
    profile?.contactHoursEnd || ''
  );
  const [deliveryNotesPreference, setDeliveryNotesPreference] = useState(
    profile?.deliveryNotesPreference || ''
  );
  const [newAddrLabel, setNewAddrLabel] = useState('');
  const [newAddrText, setNewAddrText] = useState('');
  const [newAddrRef, setNewAddrRef] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsNotice, setPrefsNotice] = useState<string | null>(null);
  const [prefsError, setPrefsError] = useState<string | null>(null);

  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [orderFilter, setOrderFilter] = useState<OrderFilterTab>('all');
  const [myPayments, setMyPayments] = useState<ZigiPayment[]>([]);
  const [activeTrackingOrder, setActiveTrackingOrder] = useState<Order | null>(
    null
  );
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [reuploadRef, setReuploadRef] = useState('');
  const [uploadingOrderId, setUploadingOrderId] = useState<string | null>(null);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);

  // Cancel order state
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancellingBusy, setCancellingBusy] = useState(false);

  // Review state
  const [reviewingOrderId, setReviewingOrderId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Self-service account deletion state
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(
    null
  );
  const isPrimaryAdminAccount =
    isAdmin || user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  const handleReuploadReceipt = async (
    orderId: string,
    file: File | undefined
  ) => {
    if (!file) return;
    setOrderNotice(null);
    setUploadingOrderId(orderId);
    try {
      const compressed = await compressGalleryImage(file, 420, 56000);
      await resubmitOrderPaymentProof({
        orderId,
        paymentReceiptUrl: compressed,
        paymentReference: reuploadRef,
      });
      setReuploadRef('');
      setOrderNotice('Nuevo comprobante enviado. El comercio lo revisará pronto.');
    } catch (err) {
      setOrderNotice(
        err instanceof Error
          ? err.message
          : 'No se pudo subir el nuevo comprobante.'
      );
    } finally {
      setUploadingOrderId(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setOrderNotice(null);
    setCancellingBusy(true);
    try {
      await cancelOrderAsCustomer(orderId, cancelReason);
      setCancellingOrderId(null);
      setCancelReason('');
      setOrderNotice('Tu pedido fue cancelado correctamente.');
    } catch (err) {
      setOrderNotice(
        err instanceof Error ? err.message : 'No se pudo cancelar tu pedido.'
      );
    } finally {
      setCancellingBusy(false);
    }
  };

  const handleSubmitReview = async (order: Order) => {
    setOrderNotice(null);
    setSubmittingReview(true);
    try {
      await submitOrderReview({
        order,
        customerId: user.uid,
        customerName: user.displayName || profile?.displayName || 'Cliente',
        rating: reviewRating,
        comment: reviewComment,
      });
      setReviewingOrderId(null);
      setReviewRating(5);
      setReviewComment('');
      setOrderNotice('¡Gracias por tu reseña! Ya se refleja en la casilla.');
    } catch (err) {
      setOrderNotice(
        err instanceof Error
          ? err.message
          : 'No se pudo enviar tu calificación.'
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  useEffect(() => {
    setPhone(profile?.phone || '');
    setDisplayNameInput(
      profile?.displayName || user.displayName || 'Usuario KioskoGT'
    );
    setCustomPhotoUrl(profile?.customPhotoUrl || '');
    setOwnerBio(profile?.ownerBio || '');
    setDpiNumber(profile?.dpiNumber || '');
    setDpiDocumentUrl(profile?.dpiDocumentUrl || '');
    setSavedAddresses(profile?.savedAddresses || []);
    setDefaultAddressId(profile?.defaultAddressId || '');
    setContactHoursStart(profile?.contactHoursStart || '');
    setContactHoursEnd(profile?.contactHoursEnd || '');
    setDeliveryNotesPreference(profile?.deliveryNotesPreference || '');
  }, [
    profile?.phone,
    profile?.displayName,
    profile?.customPhotoUrl,
    profile?.ownerBio,
    profile?.dpiNumber,
    profile?.dpiDocumentUrl,
    profile?.savedAddresses,
    profile?.defaultAddressId,
    profile?.contactHoursStart,
    profile?.contactHoursEnd,
    profile?.deliveryNotesPreference,
    user.displayName,
  ]);

  useEffect(() => {
    const unsubOrders = subscribeCustomerOrders(user.uid, setMyOrders);
    const unsubPayments = subscribeUserPayments(user.uid, setMyPayments);
    return () => {
      unsubOrders();
      unsubPayments();
    };
  }, [user.uid]);

  const filteredOrders = useMemo(() => {
    if (orderFilter === 'active') {
      return myOrders.filter(
        (o) => o.status !== 'entregada' && o.status !== 'cancelada'
      );
    }
    if (orderFilter === 'delivered') {
      return myOrders.filter((o) => o.status === 'entregada');
    }
    if (orderFilter === 'cancelled') {
      return myOrders.filter((o) => o.status === 'cancelada');
    }
    return myOrders;
  }, [myOrders, orderFilter]);

  const stallsById = useMemo(() => {
    const map = new Map<string, Stall>();
    stalls.forEach((s) => map.set(s.id, s));
    return map;
  }, [stalls]);

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPhone(true);
    setSavedNotice(false);
    setPhoneError(null);
    try {
      await updateUserPhone(user.uid, phone);
      onProfileUpdated?.({ phone: phone.trim().slice(0, 30) });
      setSavedNotice(true);
    } catch {
      setPhoneError('No se pudo guardar tu teléfono. Intenta de nuevo.');
    } finally {
      setSavingPhone(false);
    }
  };

  const handleUploadAvatar = async (file: File | undefined) => {
    if (!file) return;
    setIdentityError(null);
    try {
      const compressed = await compressGalleryImage(file, 260, 45000);
      setCustomPhotoUrl(compressed);
    } catch (err) {
      setIdentityError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la foto de perfil.'
      );
    }
  };

  const handleUploadDpi = async (file: File | undefined) => {
    if (!file) return;
    setIdentityError(null);
    try {
      const compressed = await compressGalleryImage(file, 720, 56000);
      setDpiDocumentUrl(compressed);
    } catch (err) {
      setIdentityError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la foto del documento.'
      );
    }
  };

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setIdentityError(null);
    setIdentityNotice(null);
    setSavingIdentity(true);
    try {
      const patch = await updateUserIdentityProfile(user.uid, {
        displayName: displayNameInput,
        customPhotoUrl,
        ownerBio,
        dpiNumber,
        dpiDocumentUrl,
        previousDpiNumber: profile?.dpiNumber,
        previousDpiDocumentUrl: profile?.dpiDocumentUrl,
        previousStatus: profile?.identityStatus,
      });
      onProfileUpdated?.(patch);
      setIdentityNotice(
        patch.identityStatus === 'pending' &&
          patch.identityStatus !== profile?.identityStatus
          ? 'Datos guardados. Tu DPI quedó en revisión privada por administración.'
          : 'Datos de identidad actualizados correctamente.'
      );
    } catch (err) {
      setIdentityError(
        err instanceof Error
          ? err.message
          : 'No se pudieron guardar los datos de identidad.'
      );
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleAddAddress = () => {
    setPrefsError(null);
    const label = newAddrLabel.trim();
    const address = newAddrText.trim();
    const reference = newAddrRef.trim();
    if (!label) {
      setPrefsError('Escribe una etiqueta (ej. Casa, Tienda o Trabajo).');
      return;
    }
    if (address.length < 4) {
      setPrefsError('Escribe una dirección válida (mínimo 4 caracteres).');
      return;
    }
    if (savedAddresses.length >= 5) {
      setPrefsError('Puedes guardar hasta 5 direcciones.');
      return;
    }
    const nextItem: SavedAddress = {
      id: `addr-${Date.now()}`,
      label: label.slice(0, 40),
      address: address.slice(0, 200),
      reference: reference.slice(0, 160),
    };
    const nextList = [...savedAddresses, nextItem];
    setSavedAddresses(nextList);
    if (!defaultAddressId) {
      setDefaultAddressId(nextItem.id);
    }
    setNewAddrLabel('');
    setNewAddrText('');
    setNewAddrRef('');
  };

  const handleRemoveAddress = (id: string) => {
    const nextList = savedAddresses.filter((a) => a.id !== id);
    setSavedAddresses(nextList);
    if (defaultAddressId === id) {
      setDefaultAddressId(nextList[0]?.id || '');
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setPrefsError(null);
    setPrefsNotice(null);
    setSavingPrefs(true);
    try {
      const patch = await updateUserPreferences(user.uid, {
        savedAddresses,
        defaultAddressId,
        contactHoursStart,
        contactHoursEnd,
        deliveryNotesPreference,
      });
      onProfileUpdated?.(patch);
      setPrefsNotice('Preferencias de compra y entrega guardadas.');
    } catch (err) {
      setPrefsError(
        err instanceof Error
          ? err.message
          : 'No se pudieron guardar tus preferencias.'
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const activeAvatarUrl = customPhotoUrl || user.photoURL || '';
  const activeDisplayName =
    profile?.displayName || user.displayName || 'Usuario KioskoGT';

  const filterTabs: Array<{ id: OrderFilterTab; label: string }> = [
    { id: 'all', label: `Todas (${myOrders.length})` },
    {
      id: 'active',
      label: `Activas (${
        myOrders.filter(
          (o) => o.status !== 'entregada' && o.status !== 'cancelada'
        ).length
      })`,
    },
    {
      id: 'delivered',
      label: `Entregadas (${
        myOrders.filter((o) => o.status === 'entregada').length
      })`,
    },
    {
      id: 'cancelled',
      label: `Canceladas (${
        myOrders.filter((o) => o.status === 'cancelada').length
      })`,
    },
  ];

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 rounded-2xl bg-white border border-[#124E3F]/15 px-4 py-2.5 text-sm font-semibold text-[#124E3F] hover:bg-[#E6F2EC] transition cursor-pointer shadow-xs"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Volver a la plaza</span>
      </button>

      {/* User Card */}
      <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 sm:p-6 space-y-4 shadow-[0_2px_10px_rgba(17,24,21,0.04),0_12px_32px_-12px_rgba(18,78,63,0.10)]">
        <div className="flex items-center gap-4">
          {activeAvatarUrl ? (
            <img
              src={activeAvatarUrl}
              alt={activeDisplayName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full ring-2 ring-[#124E3F]/20 object-cover shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-[#124E3F] text-[#FCD34D] flex items-center justify-center font-extrabold text-xl shrink-0">
              {activeDisplayName.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-extrabold text-[#111815] truncate">
                {activeDisplayName}
              </h1>
              {profile?.identityStatus === 'verified' && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                  <BadgeCheck className="w-4 h-4 shrink-0" />
                  <span>Verificado</span>
                </span>
              )}
            </div>
            <p className="text-sm text-[#111815]/65 truncate">{user.email}</p>
            {profile?.ownerBio && (
              <p className="text-xs text-[#111815]/75 mt-1 line-clamp-2">
                {profile.ownerBio}
              </p>
            )}
          </div>
        </div>

        <form
          onSubmit={handleSavePhone}
          className="flex flex-col sm:flex-row gap-2.5 pt-3 border-t border-[#124E3F]/10"
        >
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Tu teléfono / WhatsApp para pedidos"
            className="flex-1 min-h-[44px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
          />
          <button
            type="submit"
            disabled={savingPhone}
            className="min-h-[44px] px-5 rounded-xl bg-[#124E3F] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#0C3A2E] transition cursor-pointer shadow-xs"
          >
            <Save className="w-4 h-4" />
            <span>{savingPhone ? 'Guardando...' : 'Guardar teléfono'}</span>
          </button>
        </form>
        {savedNotice && (
          <p className="text-xs font-semibold text-emerald-700">
            Teléfono actualizado correctamente.
          </p>
        )}
        {phoneError && (
          <p className="text-xs font-semibold text-red-700 break-words">
            {phoneError}
          </p>
        )}

        <div className="pt-3 border-t border-[#124E3F]/10 flex flex-wrap items-center justify-between gap-2">
          {profile?.isAdultVerified === true ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <ShieldCheck className="w-4 h-4" />
              <span>Mayor de edad (+18) verificado en tu cuenta</span>
            </span>
          ) : profile?.isAdultVerified === false ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700">
              <Lock className="w-4 h-4" />
              <span>Menor de 18 años — productos +18 bloqueados</span>
            </span>
          ) : (
            <>
              <span className="text-xs text-[#111815]/65">
                Edad aún no verificada (requerido solo para productos +18)
              </span>
              <button
                type="button"
                onClick={() => setShowAgeModal(true)}
                className="min-h-[36px] px-3.5 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition cursor-pointer"
              >
                Verificar edad
              </button>
            </>
          )}
        </div>
      </div>

      {showAgeModal && (
        <AgeVerificationModal
          user={user}
          profile={profile}
          onVerified={(updated) => onProfileUpdated?.(updated)}
          onClose={() => setShowAgeModal(false)}
        />
      )}

      {/* Identity & Trust */}
      <form
        onSubmit={handleSaveIdentity}
        className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-[#124E3F]" />
            <h2 className="font-display text-lg font-extrabold text-[#111815]">
              Identidad y confianza
            </h2>
          </div>
          {profile?.identityStatus === 'verified' ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
              <BadgeCheck className="w-4 h-4" />
              <span>DPI verificado</span>
            </span>
          ) : profile?.identityStatus === 'pending' ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
              <Clock className="w-4 h-4" />
              <span>DPI en revisión</span>
            </span>
          ) : profile?.identityStatus === 'rejected' ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700">
              <XCircle className="w-4 h-4" />
              <span>DPI rechazado</span>
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Custom Avatar */}
          <div className="flex items-center gap-3.5 rounded-2xl border border-[#124E3F]/10 bg-[#F8FAF8] p-3.5">
            {activeAvatarUrl ? (
              <img
                src={activeAvatarUrl}
                alt={activeDisplayName}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover ring-2 ring-[#124E3F]/15 shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-[#124E3F] text-[#FCD34D] flex items-center justify-center font-extrabold text-lg shrink-0">
                {activeDisplayName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-bold text-[#111815]">
                Foto de perfil
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[34px] px-3 rounded-xl bg-white border border-[#124E3F]/20 text-[11px] font-bold text-[#124E3F] inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#E6F2EC] transition">
                  <Camera className="w-3.5 h-3.5" />
                  <span>Cambiar foto</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void handleUploadAvatar(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {customPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setCustomPhotoUrl('')}
                    className="text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    Usar foto de Google
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Display Name */}
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#111815]/75">
              Nombre completo o comercial *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={displayNameInput}
              onChange={(e) => setDisplayNameInput(e.target.value)}
              placeholder="Ej. María López · Tienda La Esquina"
              className="w-full min-h-[44px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
            />
          </div>

          {/* Owner Bio */}
          <div className="sm:col-span-2 space-y-1">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-[#111815]/75">
                Breve presentación o descripción (opcional)
              </label>
              <span className="text-[11px] text-[#111815]/50 font-mono-num">
                {ownerBio.length}/240
              </span>
            </div>
            <textarea
              rows={2}
              maxLength={240}
              value={ownerBio}
              onChange={(e) => setOwnerBio(e.target.value)}
              placeholder="Cuéntale brevemente a tus clientes o administración quién eres y tu experiencia..."
              className="w-full rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 py-2.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
            />
          </div>
        </div>

        {/* Private DPI Verification */}
        <div className="pt-4 border-t border-[#124E3F]/10 space-y-3">
          <div className="flex items-start gap-2">
            <Lock className="w-4 h-4 text-[#124E3F] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs sm:text-sm font-extrabold text-[#111815]">
                Verificación de identidad (DPI) — Privado
              </p>
              <p className="text-[11px] text-[#111815]/65">
                Solo tú y el administrador pueden ver este documento. Nunca se muestra a clientes ni otros negocios.
              </p>
            </div>
          </div>

          {profile?.identityNote && (
            <div
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                profile.identityStatus === 'rejected'
                  ? 'border border-red-200 bg-red-50 text-red-800'
                  : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              Nota de administración: {profile.identityNote}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#111815]/75">
                Número de DPI (13 dígitos)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={20}
                value={dpiNumber}
                onChange={(e) =>
                  setDpiNumber(e.target.value.replace(/[^0-9 \-]/g, ''))
                }
                placeholder="Ej. 2345 67890 0101"
                className="w-full min-h-[44px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-sm font-mono-num font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#111815]/75">
                Foto del DPI (frontal, opcional)
              </label>
              {dpiDocumentUrl ? (
                <div className="flex items-center gap-3 rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] p-2">
                  <img
                    src={dpiDocumentUrl}
                    alt="Documento de verificación"
                    className="w-16 h-12 rounded-lg object-cover border border-black/10 shrink-0"
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="font-bold text-[#124E3F] underline underline-offset-2 cursor-pointer">
                      Cambiar foto
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          void handleUploadDpi(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setDpiDocumentUrl('')}
                      className="inline-flex items-center gap-1 font-bold text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Quitar</span>
                    </button>
                  </div>
                </div>
              ) : (
                <label className="min-h-[44px] w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#124E3F]/35 bg-[#F8FAF8] px-3 text-xs font-bold text-[#124E3F] cursor-pointer hover:bg-[#E6F2EC] transition">
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Subir foto del DPI</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void handleUploadDpi(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>
          </div>
        </div>

        {identityError && (
          <p className="text-xs font-semibold text-red-700">{identityError}</p>
        )}
        {identityNotice && (
          <p className="text-xs font-semibold text-emerald-700">
            {identityNotice}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingIdentity}
            className="min-h-[44px] px-5 rounded-xl bg-[#124E3F] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#0C3A2E] transition cursor-pointer shadow-xs disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>
              {savingIdentity ? 'Guardando...' : 'Guardar identidad'}
            </span>
          </button>
        </div>
      </form>

      {/* Shopping & Delivery Preferences */}
      <form
        onSubmit={handleSavePreferences}
        className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <Home className="w-5 h-5 text-[#124E3F]" />
          <h2 className="font-display text-lg font-extrabold text-[#111815]">
            Preferencias de compra y entrega
          </h2>
        </div>
        <p className="text-xs text-[#111815]/65">
          Guarda tus direcciones para llenar tus pedidos en 1 toque cuando compres en otras casillas de KioskoGT.
        </p>

        {/* Saved Addresses List */}
        {savedAddresses.length > 0 && (
          <div className="space-y-2">
            {savedAddresses.map((addr) => {
              const isDefault = addr.id === defaultAddressId;
              return (
                <div
                  key={addr.id}
                  className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isDefault
                      ? 'border-[#124E3F]/30 bg-[#E6F2EC]/60'
                      : 'border-[#124E3F]/12 bg-[#F8FAF8]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#124E3F] shrink-0" />
                      <p className="text-xs font-extrabold text-[#111815]">
                        {addr.label}
                      </p>
                      {isDefault && (
                        <span className="text-[11px] font-bold text-[#124E3F]">
                          · Principal
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#111815]/80 mt-0.5 break-words">
                      {addr.address}
                    </p>
                    {addr.reference && (
                      <p className="text-[11px] text-[#111815]/60 mt-0.5">
                        Ref.: {addr.reference}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!isDefault && (
                      <button
                        type="button"
                        onClick={() => setDefaultAddressId(addr.id)}
                        className="min-h-[34px] px-3 rounded-lg border border-[#124E3F]/20 bg-white text-[11px] font-bold text-[#124E3F] hover:bg-[#E6F2EC] transition cursor-pointer"
                      >
                        Usar principal
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveAddress(addr.id)}
                      aria-label={`Quitar ${addr.label}`}
                      className="min-h-[34px] px-2.5 rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Add New Address */}
        {savedAddresses.length < 5 && (
          <div className="rounded-2xl border border-dashed border-[#124E3F]/25 bg-[#F8FAF8] p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-[#124E3F]">
              Agregar nueva dirección ({savedAddresses.length}/5)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                maxLength={40}
                value={newAddrLabel}
                onChange={(e) => setNewAddrLabel(e.target.value)}
                placeholder="Etiqueta (ej. Casa, Tienda)"
                className="min-h-[40px] rounded-xl border border-[#124E3F]/15 bg-white px-3 text-xs font-medium focus:border-[#124E3F] focus:outline-none"
              />
              <input
                type="text"
                maxLength={200}
                value={newAddrText}
                onChange={(e) => setNewAddrText(e.target.value)}
                placeholder="Dirección exacta y zona"
                className="sm:col-span-2 min-h-[40px] rounded-xl border border-[#124E3F]/15 bg-white px-3 text-xs font-medium focus:border-[#124E3F] focus:outline-none"
              />
              <input
                type="text"
                maxLength={160}
                value={newAddrRef}
                onChange={(e) => setNewAddrRef(e.target.value)}
                placeholder="Referencia (ej. portón verde, frente a farmacia)"
                className="sm:col-span-2 min-h-[40px] rounded-xl border border-[#124E3F]/15 bg-white px-3 text-xs font-medium focus:border-[#124E3F] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddAddress}
                className="min-h-[40px] px-4 rounded-xl border border-[#124E3F]/25 bg-white text-xs font-bold text-[#124E3F] hover:bg-[#E6F2EC] transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar</span>
              </button>
            </div>
          </div>
        )}

        {/* Default Delivery Note & Preferred Contact Hours */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#124E3F]/10">
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-xs font-semibold text-[#111815]/75">
              Indicación general para tus entregas (opcional)
            </label>
            <input
              type="text"
              maxLength={200}
              value={deliveryNotesPreference}
              onChange={(e) => setDeliveryNotesPreference(e.target.value)}
              placeholder="Ej. Llamar al llegar, tocar timbre dos veces..."
              className="w-full min-h-[44px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#111815]/75">
              Horario preferido para avisos — Desde
            </label>
            <input
              type="time"
              value={contactHoursStart}
              onChange={(e) => setContactHoursStart(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#111815]/75">
              Horario preferido para avisos — Hasta
            </label>
            <input
              type="time"
              value={contactHoursEnd}
              onChange={(e) => setContactHoursEnd(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-sm font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
            />
          </div>
        </div>

        {prefsError && (
          <p className="text-xs font-semibold text-red-700">{prefsError}</p>
        )}
        {prefsNotice && (
          <p className="text-xs font-semibold text-emerald-700">
            {prefsNotice}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPrefs}
            className="min-h-[44px] px-5 rounded-xl bg-[#124E3F] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#0C3A2E] transition cursor-pointer shadow-xs disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>
              {savingPrefs ? 'Guardando...' : 'Guardar preferencias'}
            </span>
          </button>
        </div>
      </form>

      {isAdmin && (
        <div className="rounded-3xl border border-[#124E3F]/15 bg-[#E6F2EC]/80 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#124E3F] text-[#FCD34D] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[#111815]">
                Administrador y Dueño de KioskoGT
              </h2>
              <p className="text-xs text-[#111815]/75 mt-0.5">
                Cuenta autorizada: {ADMIN_EMAIL} · Control total de pagos Zigi, liberación de casillas y vencimientos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#124E3F] text-white text-sm font-semibold hover:bg-[#0C3A2E] transition shrink-0 cursor-pointer shadow-xs"
          >
            Abrir Panel de Administrador
          </button>
        </div>
      )}

      {/* My Stalls */}
      <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 sm:p-6 space-y-3.5 shadow-xs">
        <div className="flex items-center gap-2">
          <Store className="w-5 h-5 text-[#124E3F]" />
          <h2 className="font-display text-lg font-extrabold text-[#111815]">
            Mis casillas alquiladas ({ownedStalls.length})
          </h2>
        </div>

        {ownedStalls.length === 0 ? (
          <p className="text-sm text-[#111815]/65">
            No tienes casillas alquiladas todavía. Selecciona un Espacio Disponible en la cuadrícula principal para abrir tu negocio.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ownedStalls.map((stall) => {
              const state = getEffectiveSubscriptionState(stall);
              return (
                <div
                  key={stall.id}
                  className="rounded-2xl border border-[#124E3F]/12 bg-[#F8FAF8] p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-display font-bold text-sm truncate text-[#111815]">
                      {stall.businessName || `Casilla #${stall.stallNumber}`}
                    </p>
                    <p className="text-xs font-medium text-[#124E3F] mt-0.5">
                      Casilla #{stall.stallNumber} ·{' '}
                      {stall.occupancyStatus === 'pending'
                        ? 'En revisión Zigi'
                        : state === 'suspended'
                          ? 'Suspendida'
                          : stall.rentExempt
                            ? 'Activa · Sin renta'
                            : 'Activa'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenTenant(stall.id)}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#124E3F] text-white text-xs font-semibold hover:bg-[#0C3A2E] transition shrink-0 cursor-pointer"
                  >
                    Gestionar
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* My Customer Orders & History */}
      <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 sm:p-6 space-y-3.5 shadow-xs">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-5 h-5 text-[#124E3F]" />
          <h2 className="font-display text-lg font-extrabold text-[#111815]">
            Mis órdenes e historial ({myOrders.length})
          </h2>
        </div>

        {myOrders.length > 0 && (
          <div className="overflow-x-auto pb-1">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#E6F2EC]/80 min-w-max">
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOrderFilter(tab.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    orderFilter === tab.id
                      ? 'bg-[#124E3F] text-[#FCD34D] shadow-xs'
                      : 'text-[#111815]/75 hover:bg-white/70'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {orderNotice && (
          <div className="rounded-xl border border-[#124E3F]/20 bg-[#E6F2EC] px-3.5 py-2.5 text-xs font-semibold text-[#124E3F]">
            {orderNotice}
          </div>
        )}

        {filteredOrders.length === 0 ? (
          <p className="text-sm text-[#111815]/65">
            {myOrders.length === 0
              ? 'Aún no has realizado pedidos en los locales de KioskoGT.'
              : 'No hay órdenes en esta categoría.'}
          </p>
        ) : (
          <div className="divide-y divide-[#124E3F]/10">
            {filteredOrders.map((order) => {
              const isPickup = order.fulfillmentType === 'pickup';
              const isCancelled = order.status === 'cancelada';
              const isDelivered = order.status === 'entregada';
              const targetStall = stallsById.get(order.stallId);
              const canReorder =
                Boolean(targetStall) &&
                targetStall?.occupancyStatus === 'occupied' &&
                getEffectiveSubscriptionState(targetStall) !== 'suspended';
              const statusLabel =
                isPickup && order.status === 'en_camino'
                  ? 'Listo para recoger'
                  : order.status.replace('_', ' ');

              return (
                <div
                  key={order.id}
                  className="py-4 first:pt-0 last:pb-0 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display font-bold text-sm text-[#111815]">
                          {order.stallName}
                        </p>
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                            isPickup
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-[#E6F2EC] text-[#124E3F]'
                          }`}
                        >
                          {isPickup ? 'Retiro en local' : 'Envío a domicilio'}
                        </span>
                        {!isPickup &&
                          !isCancelled &&
                          !isDelivered &&
                          order.trackingActive && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                              <Radio className="w-3 h-3 animate-pulse" />
                              <span>GPS en vivo</span>
                            </span>
                          )}
                      </div>
                      <p className="text-xs text-[#111815]/65 mt-0.5">
                        {order.items
                          .map(
                            (i) =>
                              `${i.quantity}x ${i.name}${
                                i.variant ? ` (${i.variant})` : ''
                              }`
                          )
                          .join(' · ')}
                      </p>
                      <p className="text-[11px] text-[#111815]/60 mt-0.5">
                        {order.paymentMethod} · {formatShortDate(order.createdAt)}
                      </p>

                      {isCancelled && (
                        <p className="text-[11px] font-bold text-red-700 mt-0.5">
                          Cancelado por{' '}
                          {order.cancelledByRole === 'negocio'
                            ? 'el comercio'
                            : 'ti'}
                          {order.cancelReason ? `: ${order.cancelReason}` : ''}
                        </p>
                      )}

                      {order.paymentProofStatus &&
                        order.paymentProofStatus !== 'none' && (
                          <p
                            className={`text-[11px] font-bold mt-0.5 inline-flex items-center gap-1 ${
                              order.paymentProofStatus === 'approved'
                                ? 'text-emerald-700'
                                : order.paymentProofStatus === 'rejected'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            <FileCheck2 className="w-3 h-3" />
                            <span>
                              {order.paymentProofStatus === 'approved'
                                ? 'Pago verificado'
                                : order.paymentProofStatus === 'rejected'
                                  ? `Comprobante rechazado${
                                      order.paymentRejectionReason
                                        ? `: ${order.paymentRejectionReason}`
                                        : ''
                                    }`
                                  : 'Comprobante en revisión'}
                            </span>
                          </p>
                        )}

                      {!isPickup &&
                        !isDelivered &&
                        !isCancelled &&
                        order.etaText && (
                          <p className="text-xs font-semibold text-[#124E3F] mt-0.5 flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Llega en aprox. {order.etaText}
                              {order.distanceText ? ` (${order.distanceText})` : ''}
                              {order.driverName ? ` · ${order.driverName}` : ''}
                            </span>
                          </p>
                        )}
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <div className="text-left sm:text-right">
                        <p className="font-mono-num font-bold text-sm text-[#111815]">
                          {formatQuetzales(order.total)}
                        </p>
                        {(order.discountAmount ?? 0) > 0 && (
                          <p className="text-[10px] font-bold text-emerald-700">
                            -{formatQuetzales(order.discountAmount ?? 0)}
                            {order.couponCode ? ` (${order.couponCode})` : ''}
                          </p>
                        )}
                        <p
                          className={`text-xs font-semibold capitalize ${
                            isCancelled ? 'text-red-700' : 'text-[#124E3F]'
                          }`}
                        >
                          {statusLabel}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    {!isCancelled && (
                      <button
                        type="button"
                        onClick={() => setActiveTrackingOrder(order)}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#124E3F] text-[#FCD34D] text-xs font-bold hover:bg-[#0C3A2E] transition inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{isPickup ? 'Chat' : 'Mapa y chat'}</span>
                      </button>
                    )}

                    {canReorder && (
                      <button
                        type="button"
                        onClick={() => onReorder(order)}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-xl border border-[#124E3F]/20 bg-[#E6F2EC] text-[#124E3F] text-xs font-bold hover:bg-[#124E3F] hover:text-white transition inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Volver a pedir</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setReceiptOrder(order)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 transition inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Recibo</span>
                    </button>

                    {order.status === 'nueva' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancellingOrderId(
                            cancellingOrderId === order.id ? null : order.id
                          );
                          setCancelReason('');
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl border border-red-200 bg-white text-red-700 text-xs font-bold hover:bg-red-50 transition inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancelar pedido</span>
                      </button>
                    )}

                    {isDelivered && !order.hasReview && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewingOrderId(
                            reviewingOrderId === order.id ? null : order.id
                          );
                          setReviewRating(5);
                          setReviewComment('');
                        }}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold hover:bg-amber-100 transition inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                        <span>Calificar pedido</span>
                      </button>
                    )}

                    {isDelivered && order.hasReview && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 px-2">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                        <span>Reseña enviada</span>
                      </span>
                    )}
                  </div>

                  {/* Cancel Order Form */}
                  {cancellingOrderId === order.id && (
                    <div className="rounded-xl border border-red-200 bg-red-50/80 p-3 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={200}
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Motivo de cancelación (ej. me equivoqué de producto...)"
                        className="flex-1 min-h-[38px] rounded-lg border border-red-200 bg-white px-3 text-xs focus:outline-none focus:border-red-500"
                      />
                      <button
                        type="button"
                        disabled={cancellingBusy}
                        onClick={() => void handleCancelOrder(order.id)}
                        className="min-h-[38px] px-4 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {cancellingBusy
                          ? 'Cancelando...'
                          : 'Confirmar cancelación'}
                      </button>
                    </div>
                  )}

                  {/* Rate & Review Order Form */}
                  {reviewingOrderId === order.id && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2.5">
                      <p className="text-xs font-extrabold text-amber-900">
                        Califica tu experiencia con {order.stallName}
                      </p>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setReviewRating(star)}
                            aria-label={`${star} estrellas`}
                            className="p-1 cursor-pointer hover:scale-110 transition"
                          >
                            <Star
                              className={`w-6 h-6 ${
                                star <= reviewRating
                                  ? 'fill-amber-400 text-amber-500'
                                  : 'text-stone-300'
                              }`}
                            />
                          </button>
                        ))}
                        <span className="text-xs font-bold text-amber-900 ml-2">
                          {reviewRating}/5
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        maxLength={400}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Cuéntanos qué tal estuvo el producto y la entrega (opcional)..."
                        className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#124E3F]"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setReviewingOrderId(null)}
                          className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-[#111815]/70 hover:bg-black/5 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={submittingReview}
                          onClick={() => void handleSubmitReview(order)}
                          className="min-h-[36px] px-4 rounded-lg bg-[#124E3F] text-[#FCD34D] text-xs font-bold hover:bg-[#0C3A2E] transition cursor-pointer disabled:opacity-50"
                        >
                          {submittingReview ? 'Enviando...' : 'Publicar reseña'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Re-upload rejected payment proof */}
                  {order.paymentProofStatus === 'rejected' &&
                    !isDelivered &&
                    !isCancelled && (
                      <div className="rounded-xl border border-red-200 bg-red-50/70 p-3 flex flex-col sm:flex-row gap-2 sm:items-center">
                        <input
                          type="text"
                          maxLength={80}
                          value={reuploadRef}
                          onChange={(e) => setReuploadRef(e.target.value)}
                          placeholder="No. de referencia (opcional)"
                          className="flex-1 min-h-[38px] rounded-lg border border-red-200 bg-white px-3 text-xs focus:outline-none focus:border-[#124E3F]"
                        />
                        <label className="min-h-[38px] px-3.5 rounded-lg bg-[#124E3F] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#0C3A2E] transition shrink-0">
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {uploadingOrderId === order.id
                              ? 'Subiendo...'
                              : 'Subir nuevo comprobante'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingOrderId === order.id}
                            onChange={(e) => {
                              void handleReuploadReceipt(
                                order.id,
                                e.target.files?.[0]
                              );
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>
                    )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* My Zigi Payments */}
      {myPayments.length > 0 && (
        <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 sm:p-6 space-y-3.5 shadow-xs">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#124E3F]" />
            <h2 className="font-display text-lg font-extrabold text-[#111815]">
              Historial de pagos Zigi
            </h2>
          </div>
          <div className="divide-y divide-[#124E3F]/10">
            {myPayments.map((pay) => (
              <div
                key={pay.id}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-bold text-sm text-[#111815]">
                    {pay.businessName} · Casilla #{pay.stallNumber}
                  </p>
                  <p className="text-[#111815]/65 mt-0.5">
                    Ref Zigi:{' '}
                    <span className="font-mono-num">{pay.zigiReference}</span> ·{' '}
                    {pay.paymentKind === 'initial_rental'
                      ? 'Alquiler inicial'
                      : 'Renovación mensual'}
                  </p>
                  {pay.adminNote && (
                    <p className="text-[#124E3F] font-medium mt-0.5">
                      {pay.adminNote}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="font-mono-num font-bold text-sm text-[#111815]">
                    {formatQuetzales(pay.amount)}
                  </p>
                  <p
                    className={`font-semibold mt-0.5 ${
                      pay.status === 'approved'
                        ? 'text-emerald-700'
                        : pay.status === 'rejected'
                          ? 'text-red-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {pay.status === 'approved'
                      ? 'Aprobado'
                      : pay.status === 'rejected'
                        ? 'Rechazado'
                        : 'Pendiente'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Self-service Account Deletion */}
      <div className="rounded-3xl border border-red-200 bg-red-50/70 p-5 sm:p-6 space-y-3.5">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-1">
            <h2 className="font-display text-base sm:text-lg font-extrabold text-red-900">
              Eliminar mi cuenta
            </h2>
            <p className="text-xs sm:text-sm text-red-900/80 leading-relaxed">
              Puedes eliminar tu cuenta de KioskoGT tú mismo en cualquier momento. Si tienes alguna casilla alquilada, se liberará automáticamente y se borrarán los datos privados de tu negocio y tu perfil de forma permanente.
            </p>
          </div>
        </div>

        {isPrimaryAdminAccount ? (
          <p className="rounded-2xl border border-red-200 bg-white px-4 py-3 text-xs sm:text-sm font-medium text-red-900/85">
            Esta es la cuenta principal de administración de la plataforma ({ADMIN_EMAIL}), por lo que está protegida contra eliminación accidental desde este botón.
          </p>
        ) : (
          <div className="space-y-2.5">
            {deleteAccountError && (
              <p className="rounded-2xl border border-red-300 bg-white px-4 py-2.5 text-xs font-semibold text-red-800 break-words">
                {deleteAccountError}
              </p>
            )}

            {confirmDeleteAccount ? (
              <div className="rounded-2xl border border-red-300 bg-white p-4 space-y-3">
                <p className="text-xs sm:text-sm font-bold text-red-900">
                  ¿Estás seguro de que deseas eliminar tu cuenta definitivamente? Esta acción no se puede deshacer y es posible que Google te pida confirmar tu identidad.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={async () => {
                      setDeletingAccount(true);
                      setDeleteAccountError(null);
                      try {
                        await deleteMyAccountAndData(user, ownedStalls);
                      } catch (err) {
                        const code =
                          err && typeof err === 'object' && 'code' in err
                            ? String((err as { code?: unknown }).code || '')
                            : '';
                        if (
                          code === 'auth/popup-closed-by-user' ||
                          code === 'auth/cancelled-popup-request'
                        ) {
                          setDeleteAccountError(
                            'Se canceló la confirmación de Google. Vuelve a intentarlo cuando estés listo.'
                          );
                        } else if (code === 'auth/requires-recent-login') {
                          setDeleteAccountError(
                            'Por seguridad, cierra sesión, vuelve a entrar con Google y luego intenta eliminar tu cuenta.'
                          );
                        } else {
                          setDeleteAccountError(
                            'No se pudo eliminar tu cuenta en este momento. Intenta de nuevo o cierra sesión y vuelve a entrar.'
                          );
                        }
                      } finally {
                        setDeletingAccount(false);
                      }
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-red-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 hover:bg-red-800 transition cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>
                      {deletingAccount
                        ? 'Eliminando cuenta...'
                        : 'Sí, eliminar definitivamente'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={() => {
                      setConfirmDeleteAccount(false);
                      setDeleteAccountError(null);
                    }}
                    className="min-h-[42px] px-4 rounded-xl border border-red-200 bg-red-50 text-red-900 text-xs sm:text-sm font-semibold hover:bg-red-100 transition cursor-pointer disabled:opacity-60"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteAccount(true);
                  setDeleteAccountError(null);
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl border border-red-300 bg-white text-red-700 text-xs sm:text-sm font-bold inline-flex items-center gap-2 hover:bg-red-100 transition cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Eliminar mi cuenta</span>
              </button>
            )}
          </div>
        )}
      </div>
      {activeTrackingOrder && (
        <OrderChatDrawer
          initialOrder={activeTrackingOrder}
          currentUser={user}
          viewerRole="cliente"
          viewerDisplayName={user.displayName || profile?.displayName || 'Cliente'}
          onClose={() => setActiveTrackingOrder(null)}
        />
      )}
      {receiptOrder && (() => {
        const st = stalls.find((s) => s.id === receiptOrder.stallId);
        return (
          <OrderReceiptModal
            order={receiptOrder}
            stallNumber={st?.stallNumber}
            stallZone={st?.publicZone}
            onClose={() => setReceiptOrder(null)}
          />
        );
      })()}
    </section>
  );
};
