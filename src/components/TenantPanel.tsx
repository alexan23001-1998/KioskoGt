import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileCheck2,
  Gift,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Palette,
  Printer,
  QrCode,
  Radio,
  Receipt,
  Save,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  Upload,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  BUSINESS_PLANS,
  MICRO_BUSINESS_BILLING_OPTIONS,
  formatQuetzales,
  formatShortDate,
  getDaysOverdue,
  getEffectiveSubscriptionState,
  isMarketSanJudas,
  ZIGI_ACCOUNT_INFO,
  type CashClosing,
  type MicroBillingOption,
  type Order,
  type OrderStatus,
  type Product,
  type RentableBusinessType,
  type StaffAssignment,
  type StaffRole,
  type Stall,
  type StallBankAccount,
  type StallExpense,
  type StallPaymentQr,
  type StallPrivateContact,
  type StallSecurityConfig,
  type StallStaffMember,
} from '../types/kiosko';
import {
  adminAssignMarketSanJudasOwner,
  adminUpdateStallSubscription,
  cancelOrderAsOwner,
  computeFileSha256,
  deleteMyAccountAndData,
  getStallPrivateContact,
  getStallSecurityConfig,
  logStallAuditEvent,
  saveOwnerSecurityPin,
  subscribeCashClosings,
  subscribeOwnerOrders,
  subscribeStallOrders,
  subscribeStallExpenses,
  subscribeStallProducts,
  subscribeStallStaff,
  reviewOrderPaymentProof,
  submitRenewalPayment,
  syncStallSuspension,
  updateOrderStatusWithInventory,
  updateStallSettings,
} from '../services/kioskoService';
import { compressGalleryImage, formatBytes, optimizeImageForCloud } from '../utils/imageCompress';
import { hashSecretPin, verifySecretPin } from '../utils/pinHash';
import { downloadCsvFile, printTableReport } from '../utils/exportReports';
import { getRentReminderInfo } from '../utils/rentReminder';
import { InventoryTab } from './tenant/InventoryTab';
import {
  STAFF_ROLE_LABELS,
  StaffAndSecurityTab,
} from './tenant/StaffAndSecurityTab';
import { CashAndProfitTab } from './tenant/CashAndProfitTab';
import { PromotionsTab } from './tenant/PromotionsTab';
import { LiveTab } from './tenant/LiveTab';
import { AuditLogTab } from './tenant/AuditLogTab';
import { StallQrTab } from './tenant/StallQrTab';
import { PaymentSettingsSection } from './tenant/PaymentSettingsSection';
import { OrderChatDrawer } from './OrderChatDrawer';
import { OrderReceiptModal } from './OrderReceiptModal';

interface TenantPanelProps {
  user: User;
  ownedStalls: Stall[];
  staffAssignments?: StaffAssignment[];
  initialStallId?: string | null;
  onBack: () => void;
  onPreviewStorefront?: (stall: Stall) => void;
}

type TenantTabId =
  | 'orders'
  | 'inventory'
  | 'promotions'
  | 'live'
  | 'cash'
  | 'staff'
  | 'audit'
  | 'settings'
  | 'qr';

type ActiveOperator =
  | { mode: 'owner'; name: string }
  | { mode: 'staff'; staff: StallStaffMember };

const ORDER_FLOW: OrderStatus[] = [
  'nueva',
  'preparando',
  'en_camino',
  'entregada',
];

const ORDER_LABELS: Record<OrderStatus, string> = {
  nueva: 'Nueva',
  preparando: 'Preparando',
  en_camino: 'En camino',
  entregada: 'Entregada',
  cancelada: 'Cancelada',
};

const ROLE_TABS: Record<StaffRole, TenantTabId[]> = {
  gerente: ['orders', 'inventory', 'promotions', 'live', 'cash', 'settings', 'qr'],
  cajero: ['orders', 'cash', 'qr'],
  bodega: ['inventory'],
  repartidor: ['orders', 'qr'],
};

const ALL_TABS: TenantTabId[] = [
  'orders',
  'inventory',
  'promotions',
  'live',
  'cash',
  'staff',
  'audit',
  'settings',
  'qr',
];

export const TenantPanel: React.FC<TenantPanelProps> = ({
  user,
  ownedStalls,
  staffAssignments = [],
  initialStallId,
  onBack,
  onPreviewStorefront,
}) => {
  const [selectedStallId, setSelectedStallId] = useState<string>(
    initialStallId || ownedStalls[0]?.id || ''
  );

  useEffect(() => {
    if (initialStallId) {
      setSelectedStallId(initialStallId);
    }
  }, [initialStallId]);

  const [activeTab, setActiveTab] = useState<TenantTabId>('orders');

  const selectedStall = useMemo(
    () =>
      ownedStalls.find((s) => s.id === selectedStallId) ||
      ownedStalls[0] ||
      null,
    [ownedStalls, selectedStallId]
  );

  const isAdminOwner =
    user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  const isActualStallOwner = Boolean(
    selectedStall && selectedStall.ownerId === user.uid
  );

  const matchedStaffAssignment = useMemo(() => {
    if (!selectedStall || isActualStallOwner) return null;
    return (
      staffAssignments.find(
        (a) =>
          a.active &&
          a.stallId === selectedStall.id &&
          a.ownerId === selectedStall.ownerId
      ) || null
    );
  }, [selectedStall, isActualStallOwner, staffAssignments]);

  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [privateContact, setPrivateContact] =
    useState<StallPrivateContact | null>(null);
  const [securityConfig, setSecurityConfig] =
    useState<StallSecurityConfig | null>(null);
  const [staffList, setStaffList] = useState<StallStaffMember[]>([]);
  const [closings, setClosings] = useState<CashClosing[]>([]);
  const [expenses, setExpenses] = useState<StallExpense[]>([]);

  // Operator & PIN Gate state
  const [activeOperator, setActiveOperator] = useState<ActiveOperator>({
    mode: 'owner',
    name: user.displayName || 'Dueño',
  });
  const [isPinLocked, setIsPinLocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinChecking, setPinChecking] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [showPinRecovery, setShowPinRecovery] = useState(false);
  const [recoveryEmailInput, setRecoveryEmailInput] = useState('');
  const [recoveryNewPin, setRecoveryNewPin] = useState('');
  const [recoveryPinSaving, setRecoveryPinSaving] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [logoSavingsText, setLogoSavingsText] = useState<string | null>(null);

  // Settings form state
  const [businessName, setBusinessName] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [isOpen, setIsOpen] = useState(true);
  const [scheduleText, setScheduleText] = useState('');
  const [deliveryType, setDeliveryType] = useState<'free' | 'paid'>('free');
  const [deliveryFee, setDeliveryFee] = useState('0');
  const [deliveryWorkersCount, setDeliveryWorkersCount] = useState('1');
  const [allowPickup, setAllowPickup] = useState(true);
  const [minOrderAmount, setMinOrderAmount] = useState('0');
  const [coverageZones, setCoverageZones] = useState('');
  const [estimatedDeliveryText, setEstimatedDeliveryText] = useState('');
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const [paymentQrs, setPaymentQrs] = useState<StallPaymentQr[]>([]);
  const [bankAccounts, setBankAccounts] = useState<StallBankAccount[]>([]);
  const [themeColor, setThemeColor] = useState('#FFFFFF');
  const [accentColor, setAccentColor] = useState('#124E3F');
  const [textColor, setTextColor] = useState('#111815');
  const [savingSettings, setSavingSettings] = useState(false);
  const [attachingZigi, setAttachingZigi] = useState(false);

  // Order receipt review & cancel state
  const [zoomedReceiptOrder, setZoomedReceiptOrder] = useState<Order | null>(null);
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [rejectReasonText, setRejectReasonText] = useState('');
  const [reviewingOrderId, setReviewingOrderId] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [cancellingBusy, setCancellingBusy] = useState(false);

  // Renewal Zigi modal state
  const [showRenewalForm, setShowRenewalForm] = useState(false);
  const [microRenewalOption, setMicroRenewalOption] =
    useState<MicroBillingOption>('mensual');
  const [zigiRef, setZigiRef] = useState('');
  const [zigiReceipt, setZigiReceipt] = useState('');
  const [zigiAnalysisUrl, setZigiAnalysisUrl] = useState('');
  const [zigiReceiptHash, setZigiReceiptHash] = useState('');
  const [sendingRenewal, setSendingRenewal] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sanJudasGmail, setSanJudasGmail] = useState('');
  const [assigningSanJudas, setAssigningSanJudas] = useState(false);
  const [confirmReleaseStall, setConfirmReleaseStall] = useState(false);
  const [releasingStall, setReleasingStall] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(
    null
  );
  const [activeOrderTracking, setActiveOrderTracking] = useState<Order | null>(
    null
  );

  useEffect(() => {
    if (!selectedStall) return;
    setConfirmReleaseStall(false);
    setBusinessName(selectedStall.businessName);
    setCustomCategory(selectedStall.customCategory);
    setLogoUrl(selectedStall.logoUrl);
    setIsOpen(selectedStall.isOpen);
    setScheduleText(selectedStall.scheduleText);
    setDeliveryType(selectedStall.deliveryType);
    setDeliveryFee(String(selectedStall.deliveryFee));
    setDeliveryWorkersCount(String(selectedStall.deliveryWorkersCount));
    setAllowPickup(selectedStall.allowPickup !== false);
    setMinOrderAmount(String(selectedStall.minOrderAmount ?? 0));
    setCoverageZones(selectedStall.coverageZones || '');
    setEstimatedDeliveryText(selectedStall.estimatedDeliveryText || '');
    setPaymentMethods(selectedStall.paymentMethods);
    setPaymentQrs(selectedStall.paymentQrs || []);
    setBankAccounts(selectedStall.bankAccounts || []);
    setThemeColor(selectedStall.themeColor || '#FFFFFF');
    setAccentColor(selectedStall.accentColor || '#124E3F');
    setTextColor(selectedStall.textColor || '#111815');

    if (!isActualStallOwner) {
      setPrivateContact(null);
      setSecurityConfig(null);
      return;
    }

    let cancelled = false;

    void getStallPrivateContact(selectedStall.id)
      .then((contact) => {
        if (cancelled) return;
        setPrivateContact(contact);
        if (contact?.managerName) {
          setActiveOperator((prev) =>
            prev.mode === 'owner'
              ? { mode: 'owner', name: contact.managerName }
              : prev
          );
        }
      })
      .catch(() => {
        if (cancelled) return;
        setPrivateContact(null);
      });

    void getStallSecurityConfig(selectedStall.id)
      .then((config) => {
        if (cancelled) return;
        setSecurityConfig(config);
      })
      .catch(() => {
        if (cancelled) return;
        setSecurityConfig(null);
        setErrorMsg(
          'No se pudo verificar el PIN de dueño. Recarga la página en unos segundos.'
        );
      });

    if (
      selectedStall.occupancyStatus === 'occupied' &&
      !selectedStall.rentExempt &&
      selectedStall.subscriptionStatus !== 'suspended' &&
      getDaysOverdue(selectedStall.nextPaymentDueAt) > 3
    ) {
      void syncStallSuspension(selectedStall.id).catch(() => {
        // Non-blocking background sync; UI already shows overdue status.
      });
    }

    return () => {
      cancelled = true;
    };
  }, [selectedStall?.id, isActualStallOwner]);

  // Reset operator lock when switching stalls or applying Gmail staff role
  useEffect(() => {
    setIsPinLocked(false);
    setPinInput('');
    setPinError(null);
    if (!isActualStallOwner && matchedStaffAssignment) {
      setActiveOperator({
        mode: 'staff',
        staff: {
          id: matchedStaffAssignment.staffId,
          stallId: matchedStaffAssignment.stallId,
          ownerId: matchedStaffAssignment.ownerId,
          name: matchedStaffAssignment.name,
          email: matchedStaffAssignment.email,
          role: matchedStaffAssignment.role,
          pinHash: '',
          active: true,
        },
      });
    } else if (isActualStallOwner) {
      setActiveOperator({
        mode: 'owner',
        name: user.displayName || 'Dueño',
      });
    } else {
      setIsPinLocked(true);
    }
  }, [
    selectedStall?.id,
    isActualStallOwner,
    matchedStaffAssignment?.staffId,
    matchedStaffAssignment?.role,
    matchedStaffAssignment?.name,
    user.displayName,
  ]);

  useEffect(() => {
    if (!selectedStall) return;
    const unsubProducts = subscribeStallProducts(selectedStall.id, setProducts);

    let unsubStaff = () => {};
    let unsubExpenses = () => {};
    let unsubClosings = () => {};

    if (isActualStallOwner) {
      unsubStaff = subscribeStallStaff(selectedStall.id, setStaffList);
      unsubExpenses = subscribeStallExpenses(selectedStall.id, setExpenses);
      unsubClosings = subscribeCashClosings(selectedStall.id, setClosings);
    } else {
      setStaffList([]);
      setExpenses([]);
      if (
        matchedStaffAssignment &&
        (matchedStaffAssignment.role === 'gerente' ||
          matchedStaffAssignment.role === 'cajero')
      ) {
        unsubClosings = subscribeCashClosings(selectedStall.id, setClosings);
      } else {
        setClosings([]);
      }
    }

    return () => {
      unsubProducts();
      unsubStaff();
      unsubClosings();
      unsubExpenses();
    };
  }, [selectedStall?.id, isActualStallOwner, matchedStaffAssignment?.role]);

  useEffect(() => {
    if (!selectedStall) return;
    if (isActualStallOwner) {
      const unsub = subscribeOwnerOrders(user.uid, setOrders);
      return unsub;
    }
    if (
      matchedStaffAssignment &&
      (matchedStaffAssignment.role === 'gerente' ||
        matchedStaffAssignment.role === 'cajero' ||
        matchedStaffAssignment.role === 'repartidor')
    ) {
      const unsub = subscribeStallOrders(selectedStall.id, setOrders);
      return unsub;
    }
    setOrders([]);
    return undefined;
  }, [
    user.uid,
    selectedStall?.id,
    isActualStallOwner,
    matchedStaffAssignment?.role,
  ]);

  const stallOrders = useMemo(
    () =>
      selectedStall
        ? orders.filter((o) => o.stallId === selectedStall.id)
        : [],
    [orders, selectedStall]
  );

  const allowedTabs = useMemo<TenantTabId[]>(() => {
    if (activeOperator.mode === 'owner') return ALL_TABS;
    return ROLE_TABS[activeOperator.staff.role] || ['orders'];
  }, [activeOperator]);

  useEffect(() => {
    if (!allowedTabs.includes(activeTab)) {
      setActiveTab(allowedTabs[0]);
    }
  }, [allowedTabs, activeTab]);

  const inventoryAlertBanner = useMemo(() => {
    if (!selectedStall || selectedStall.occupancyStatus !== 'occupied') {
      return null;
    }
    const freq = selectedStall.inventoryReviewFrequency || 'biweekly';
    if (freq === 'none' || products.length === 0) return null;

    if (!selectedStall.nextInventoryReviewDueAt) {
      return {
        label:
          freq === 'monthly'
            ? 'Primera revisión mensual de inventario recomendada'
            : 'Primera revisión quincenal de inventario recomendada',
      };
    }
    const diffDays = Math.ceil(
      (selectedStall.nextInventoryReviewDueAt.toMillis() - Date.now()) /
        (1000 * 60 * 60 * 24)
    );
    if (diffDays <= 2) {
      return {
        label:
          diffDays < 0
            ? `Revisión de inventario atrasada por ${Math.abs(diffDays)} día(s)`
            : diffDays === 0
              ? '¡Hoy toca revisión física de inventario!'
              : `Revisión de inventario en ${diffDays} día(s)`,
      };
    }
    return null;
  }, [selectedStall, products.length]);

  if (!selectedStall) {
    return (
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-2xl bg-white border border-[#124E3F]/15 px-4 py-2.5 text-sm font-semibold text-[#124E3F] hover:bg-[#E6F2EC] transition cursor-pointer shadow-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a la plaza</span>
        </button>
        <div className="rounded-3xl border border-[#124E3F]/12 bg-white p-10 text-center shadow-sm">
          <p className="font-semibold text-[#111815]">
            Aún no tienes un local asignado. Toca cualquier &ldquo;Espacio Disponible&rdquo; en la cuadrícula para alquilar tu casilla.
          </p>
        </div>
      </section>
    );
  }

  const effectiveState = getEffectiveSubscriptionState(selectedStall);
  const overdueDays = getDaysOverdue(selectedStall.nextPaymentDueAt);
  const bizType: RentableBusinessType =
    selectedStall.businessType === 'none'
      ? 'tienda'
      : selectedStall.businessType;
  const isMicroBiz = bizType === 'ambulante';
  const renewalAmount =
    selectedStall.monthlyFee > 0
      ? selectedStall.monthlyFee
      : BUSINESS_PLANS[bizType].monthlyFee;
  const selectedMicroRenewal = MICRO_BUSINESS_BILLING_OPTIONS[microRenewalOption];
  const effectiveRenewalAmount = isMicroBiz
    ? selectedMicroRenewal.amount
    : renewalAmount;
  const effectiveRenewalDays = isMicroBiz
    ? selectedMicroRenewal.durationDays
    : 30;

  const isOwnerMode = isActualStallOwner && activeOperator.mode === 'owner';
  const operatorName =
    activeOperator.mode === 'owner'
      ? activeOperator.name
      : activeOperator.staff.name;
  const operatorRoleLabel =
    activeOperator.mode === 'owner'
      ? 'Dueño'
      : STAFF_ROLE_LABELS[activeOperator.staff.role];

  const handleUnlockWithPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    const cleaned = pinInput.trim();
    if (cleaned.length < 4) {
      setPinError('Ingresa tu contraseña o PIN (mínimo 4 caracteres).');
      return;
    }
    setPinChecking(true);
    try {
      if (securityConfig?.ownerPinHash) {
        const isOwnerPin = await verifySecretPin(
          cleaned,
          securityConfig.ownerPinHash
        );
        if (isOwnerPin) {
          setActiveOperator({
            mode: 'owner',
            name: privateContact?.managerName || user.displayName || 'Dueño',
          });
          setIsPinLocked(false);
          setPinInput('');
          setFeedback('Acceso desbloqueado como propietario de la casilla.');
          return;
        }
      }

      for (const member of staffList) {
        if (!member.active) continue;
        const match = await verifySecretPin(cleaned, member.pinHash);
        if (match) {
          setActiveOperator({ mode: 'staff', staff: member });
          setIsPinLocked(false);
          setPinInput('');
          setFeedback(
            `Sesión iniciada como ${member.name} (${STAFF_ROLE_LABELS[member.role]}).`
          );
          return;
        }
      }

      setPinError(
        'Contraseña o PIN incorrecto, o el empleado se encuentra inactivo.'
      );
    } catch {
      setPinError(
        'No se pudo verificar el PIN en este momento. Intenta de nuevo.'
      );
    } finally {
      setPinChecking(false);
    }
  };

  const emitAudit = (action: string, summary: string) => {
    if (!selectedStall) return;
    void logStallAuditEvent({
      stallId: selectedStall.id,
      ownerId: selectedStall.ownerId || user.uid,
      actorName: operatorName,
      actorRole: operatorRoleLabel,
      action,
      summary,
    });
  };

  const rentReminderInfo = getRentReminderInfo(selectedStall);

  const handleRecoverOwnerGoogle = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (selectedStall.ownerId !== user.uid) return;
    setRecoveryError(null);

    const typedEmail = recoveryEmailInput.trim().toLowerCase();
    const verifiedEmail = (user.email || '').trim().toLowerCase();
    if (!typedEmail || typedEmail !== verifiedEmail) {
      setRecoveryError(
        'Ingresa exactamente el correo de tu cuenta Google verificada para confirmar tu identidad.'
      );
      return;
    }

    const newPin = recoveryNewPin.trim();
    if (newPin.length > 0 && newPin.length < 4) {
      setRecoveryError('El nuevo PIN debe tener al menos 4 caracteres.');
      return;
    }

    setRecoveryPinSaving(true);
    try {
      if (newPin.length >= 4) {
        const pinHash = await hashSecretPin(newPin);
        await saveOwnerSecurityPin({
          stallId: selectedStall.id,
          ownerId: selectedStall.ownerId || user.uid,
          ownerPinHash: pinHash,
          alreadyExists: Boolean(securityConfig),
        });
        setSecurityConfig((prev) =>
          prev
            ? { ...prev, ownerPinHash: pinHash }
            : {
                stallId: selectedStall.id,
                ownerId: selectedStall.ownerId || user.uid,
                ownerPinHash: pinHash,
              }
        );
      }

      const ownerName = privateContact?.managerName || user.displayName || 'Dueño';
      setActiveOperator({ mode: 'owner', name: ownerName });
      setIsPinLocked(false);
      setPinInput('');
      setPinError(null);
      setShowPinRecovery(false);
      setRecoveryEmailInput('');
      setRecoveryNewPin('');
      void logStallAuditEvent({
        stallId: selectedStall.id,
        ownerId: selectedStall.ownerId || user.uid,
        actorName: ownerName,
        actorRole: 'Dueño',
        action: 'pin_dueño_recuperado',
        summary:
          newPin.length >= 4
            ? 'El dueño recuperó el acceso y restableció su PIN con cuenta Google.'
            : 'El dueño desbloqueó la casilla mediante verificación de cuenta Google.',
      });
      setFeedback(
        newPin.length >= 4
          ? 'PIN de dueño restablecido y sesión desbloqueada.'
          : 'Acceso de propietario restaurado con tu cuenta Google verificada.'
      );
    } catch (err) {
      setRecoveryError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la recuperación del PIN.'
      );
    } finally {
      setRecoveryPinSaving(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    if (paymentMethods.length === 0) {
      setErrorMsg('Selecciona o agrega al menos una forma de pago.');
      return;
    }
    const incompleteQr = paymentQrs.find((q) => !q.imageUrl);
    if (incompleteQr) {
      setErrorMsg(
        `Sube la imagen del código QR de ${incompleteQr.provider} o quítalo antes de guardar.`
      );
      return;
    }
    const incompleteBank = bankAccounts.find(
      (b) =>
        !b.bankName.trim() ||
        !b.accountNumber.trim() ||
        !b.accountHolder.trim()
    );
    if (incompleteBank) {
      setErrorMsg(
        'Completa banco, número de cuenta y titular en cada cuenta bancaria antes de guardar.'
      );
      return;
    }

    setSavingSettings(true);
    try {
      await updateStallSettings(selectedStall.id, {
        businessName,
        customCategory,
        logoUrl,
        isOpen,
        scheduleText,
        deliveryType,
        deliveryFee: deliveryType === 'paid' ? Number(deliveryFee) || 0 : 0,
        deliveryWorkersCount: Number(deliveryWorkersCount) || 1,
        allowPickup,
        minOrderAmount: Math.max(0, Number(minOrderAmount) || 0),
        coverageZones,
        estimatedDeliveryText,
        paymentMethods,
        paymentQrs,
        bankAccounts,
        themeColor,
        accentColor,
        textColor,
      });
      emitAudit(
        'ajustes_actualizados',
        `Actualizó configuración de "${businessName.trim() || selectedStall.businessName}" (${isOpen ? 'abierto' : 'cerrado'})`
      );
      setFeedback('Configuración de tienda, envíos, pagos, QR y cuentas guardada.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al guardar configuración.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAdvanceOrder = async (order: Order, nextStatus: OrderStatus) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const { deductedUnits } = await updateOrderStatusWithInventory(
        order,
        nextStatus
      );
      const statusLabel =
        order.fulfillmentType === 'pickup' && nextStatus === 'en_camino'
          ? 'Listo para recoger'
          : ORDER_LABELS[nextStatus];
      emitAudit(
        'pedido_estado',
        `Cambió pedido #${order.id.slice(-6).toUpperCase()} (${order.customerName}) a "${statusLabel}"`
      );
      setFeedback(
        deductedUnits > 0
          ? `Pedido actualizado a "${statusLabel}". Se descontaron ${deductedUnits} unidad(es) del inventario.`
          : `Pedido actualizado a "${statusLabel}".`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo actualizar el estado del pedido.'
      );
    }
  };

  const handleReviewReceipt = async (
    orderId: string,
    decision: 'approved' | 'rejected'
  ) => {
    setErrorMsg(null);
    setFeedback(null);
    setReviewingOrderId(orderId);
    try {
      await reviewOrderPaymentProof({
        orderId,
        decision,
        rejectionReason: rejectReasonText,
      });
      setRejectingOrderId(null);
      setRejectReasonText('');
      setZoomedReceiptOrder((prev) =>
        prev && prev.id === orderId
          ? {
              ...prev,
              paymentProofStatus: decision,
              paymentRejectionReason:
                decision === 'rejected'
                  ? rejectReasonText.trim() ||
                    'Comprobante no legible o monto incorrecto.'
                  : '',
            }
          : prev
      );
      emitAudit(
        decision === 'approved' ? 'comprobante_aprobado' : 'comprobante_rechazado',
        `${decision === 'approved' ? 'Aprobó' : 'Rechazó'} comprobante del pedido #${orderId.slice(-6).toUpperCase()}`
      );
      setFeedback(
        decision === 'approved'
          ? 'Comprobante de pago aprobado.'
          : 'Comprobante rechazado. El cliente podrá subir una nueva captura.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo actualizar el estado del comprobante.'
      );
    } finally {
      setReviewingOrderId(null);
    }
  };

  const handleCancelOrder = async (order: Order) => {
    setErrorMsg(null);
    setFeedback(null);
    setCancellingBusy(true);
    try {
      const { restoredUnits } = await cancelOrderAsOwner(
        order,
        cancelReasonInput
      );
      setCancellingOrderId(null);
      setCancelReasonInput('');
      emitAudit(
        'pedido_cancelado',
        `Canceló pedido #${order.id.slice(-6).toUpperCase()} (${order.customerName})${cancelReasonInput.trim() ? `: ${cancelReasonInput.trim()}` : ''}`
      );
      setFeedback(
        restoredUnits > 0
          ? `Pedido cancelado. Se devolvieron ${restoredUnits} unidad(es) al inventario.`
          : 'Pedido cancelado correctamente.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo cancelar el pedido.'
      );
    } finally {
      setCancellingBusy(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const optimized = await optimizeImageForCloud(file, {
        maxSize: 280,
        maxChars: 56000,
        preferWebP: true,
      });
      setLogoUrl(optimized.dataUrl);
      setLogoSavingsText(
        `Optimizado ${optimized.format.toUpperCase()}: ${formatBytes(optimized.optimizedBytes)}${
          optimized.savingsPercent > 0 ? ` (-${optimized.savingsPercent}%)` : ''
        }`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al procesar el logo.'
      );
    }
  };

  const handleRenewalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (zigiRef.trim().length < 2) {
      setErrorMsg('Ingresa la referencia de tu pago Zigi.');
      return;
    }
    if (!zigiReceipt || !zigiAnalysisUrl || !zigiReceiptHash) {
      setErrorMsg(
        'Adjunta la captura de pantalla de tu comprobante Zigi para verificar el pago.'
      );
      return;
    }
    setSendingRenewal(true);
    try {
      const result = await submitRenewalPayment({
        stall: selectedStall,
        user,
        microBillingOption: isMicroBiz ? microRenewalOption : undefined,
        zigiReference: zigiRef,
        receiptUrl: zigiReceipt,
        receiptAnalysisUrl: zigiAnalysisUrl,
        receiptHash: zigiReceiptHash,
      });
      setShowRenewalForm(false);
      setZigiRef('');
      setZigiReceipt('');
      setZigiAnalysisUrl('');
      setZigiReceiptHash('');
      setFeedback(
        `${result.reason || 'Pago Zigi verificado.'} Tu casilla quedó renovada y activa automáticamente por ${effectiveRenewalDays} días.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo verificar la renovación. La casilla no se reactivará hasta completar el pago correcto.'
      );
    } finally {
      setSendingRenewal(false);
    }
  };


  const inputClass =
    'w-full min-h-[44px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-sm font-medium text-[#111815] focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition';

  const canSwitchOperator =
    isActualStallOwner &&
    (Boolean(securityConfig?.ownerPinHash) ||
      staffList.some((m) => m.active));

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Top Back + Stall Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-2xl bg-white border border-[#124E3F]/15 px-4 py-2.5 text-sm font-semibold text-[#124E3F] hover:bg-[#E6F2EC] transition cursor-pointer shadow-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a casillas</span>
        </button>

        {ownedStalls.length > 1 && (
          <select
            value={selectedStall.id}
            onChange={(e) => setSelectedStallId(e.target.value)}
            className="min-h-[44px] rounded-2xl border border-[#124E3F]/15 bg-white px-4 text-sm font-semibold text-[#111815] shadow-xs"
          >
            {ownedStalls.map((s) => {
              const staffMatch =
                s.ownerId !== user.uid
                  ? staffAssignments.find(
                      (a) =>
                        a.active &&
                        a.stallId === s.id &&
                        a.ownerId === s.ownerId
                    )
                  : undefined;
              return (
                <option key={s.id} value={s.id}>
                  Casilla #{s.stallNumber} — {s.businessName || 'Pendiente'}
                  {staffMatch ? ` (${STAFF_ROLE_LABELS[staffMatch.role]})` : ''}
                </option>
              );
            })}
          </select>
        )}
      </div>

      {/* Header & Subscription Card */}
      <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 sm:p-6 space-y-4 shadow-[0_2px_10px_rgba(17,24,21,0.04),0_12px_32px_-12px_rgba(18,78,63,0.10)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl border border-[#124E3F]/12 overflow-hidden bg-[#E6F2EC] flex items-center justify-center shrink-0">
              {selectedStall.logoUrl ? (
                <img
                  src={selectedStall.logoUrl}
                  alt={selectedStall.businessName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Store className="w-7 h-7 text-[#124E3F]" />
              )}
            </div>
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#111815]">
                {selectedStall.businessName}
              </h1>
              <p className="text-xs font-semibold text-[#124E3F] font-mono-num mt-0.5">
                Casilla #{String(selectedStall.stallNumber).padStart(2, '0')} ·{' '}
                {isMicroBiz
                  ? `${BUSINESS_PLANS[bizType].label} (Desde Q20/sem · Q${renewalAmount}/mes)`
                  : `${BUSINESS_PLANS[bizType].label} (Q${renewalAmount}/mes)`}
              </p>
              {privateContact && (
                <p className="text-xs text-[#111815]/65 mt-0.5">
                  Encargado: {privateContact.managerName} · Tel:{' '}
                  {privateContact.phone}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedStall.occupancyStatus === 'occupied' &&
              (isOwnerMode ||
                (activeOperator.mode === 'staff' &&
                  activeOperator.staff.role === 'gerente')) && (
                <button
                  type="button"
                  onClick={async () => {
                    const prevOpen = isOpen;
                    const nextOpen = !isOpen;
                    setIsOpen(nextOpen);
                    setErrorMsg(null);
                    try {
                      await updateStallSettings(selectedStall.id, {
                        isOpen: nextOpen,
                      });
                    } catch {
                      setIsOpen(prevOpen);
                      setErrorMsg(
                        'No se pudo actualizar el estado de la tienda. Intenta de nuevo.'
                      );
                    }
                  }}
                  className={`min-h-[44px] px-4 py-2 rounded-2xl font-bold text-xs sm:text-sm transition cursor-pointer shadow-xs ${
                    isOpen
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-red-600 hover:bg-red-700 text-white'
                  }`}
                >
                  Estado: {isOpen ? 'Abierto' : 'Cerrado'} · Cambiar
                </button>
              )}

            {isAdminOwner &&
              selectedStall.ownerId === user.uid &&
              selectedStall.occupancyStatus !== 'available' &&
              (confirmReleaseStall ? (
                <div className="inline-flex items-center gap-1.5 rounded-2xl border border-red-200 bg-red-50 px-2 py-1.5">
                  <button
                    type="button"
                    disabled={releasingStall}
                    onClick={async () => {
                      setReleasingStall(true);
                      setErrorMsg(null);
                      setFeedback(null);
                      try {
                        await adminUpdateStallSubscription({
                          stallId: selectedStall.id,
                          subscriptionStatus: 'none',
                          releaseToAvailable: true,
                        });
                        setConfirmReleaseStall(false);
                        onBack();
                      } catch (err) {
                        const raw =
                          err instanceof Error ? err.message : String(err ?? '');
                        setErrorMsg(
                          raw.toLowerCase().includes('insufficient permissions')
                            ? `No tienes permiso para liberar la Casilla #${selectedStall.stallNumber}. Cierra sesión y vuelve a entrar con ${ADMIN_EMAIL}.`
                            : raw ||
                                `No se pudo liberar la Casilla #${selectedStall.stallNumber}.`
                        );
                      } finally {
                        setReleasingStall(false);
                      }
                    }}
                    className="min-h-[34px] px-3 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition cursor-pointer disabled:opacity-60"
                  >
                    {releasingStall ? 'Liberando...' : 'Confirmar liberar'}
                  </button>
                  <button
                    type="button"
                    disabled={releasingStall}
                    onClick={() => setConfirmReleaseStall(false)}
                    className="min-h-[34px] px-2.5 rounded-xl border border-red-200 bg-white text-red-800 text-xs font-semibold hover:bg-red-100 transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReleaseStall(true)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 hover:bg-red-100 transition cursor-pointer shadow-xs"
                >
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>Liberar casilla</span>
                </button>
              ))}
          </div>
        </div>

        {/* Active Operator / Role Bar */}
        {selectedStall.occupancyStatus === 'occupied' && (
          <div className="rounded-2xl border border-[#124E3F]/12 bg-[#F8FAF8] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm">
              {isOwnerMode ? (
                <ShieldCheck className="w-4 h-4 text-[#124E3F] shrink-0" />
              ) : (
                <UserCheck className="w-4 h-4 text-amber-700 shrink-0" />
              )}
              <span className="font-semibold text-[#111815]">
                {isOwnerMode
                  ? `Propietario de la casilla (${operatorName})`
                  : matchedStaffAssignment
                    ? `Acceso por Gmail: ${operatorName} · Rol: ${operatorRoleLabel}`
                    : `Operador activo: ${operatorName} · Rol: ${operatorRoleLabel}`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isOwnerMode && selectedStall.ownerId === user.uid && (
                <button
                  type="button"
                  onClick={handleRecoverOwnerGoogle}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#124E3F]/20 bg-white text-xs font-bold text-[#124E3F] hover:bg-[#E6F2EC] transition cursor-pointer"
                >
                  Volver a Dueño (Google)
                </button>
              )}
              {canSwitchOperator && !isPinLocked && (
                <button
                  type="button"
                  onClick={() => {
                    setIsPinLocked(true);
                    setPinInput('');
                    setPinError(null);
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#111815] text-[#FCD34D] text-xs font-bold flex items-center gap-1.5 hover:bg-black transition cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Cambiar operador / Bloquear</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Subscription status bar */}
        {selectedStall.occupancyStatus === 'pending' ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-950">
            Tu alquiler está pendiente de validación de pago Zigi por el administrador. Cuando sea aprobado, se liberará toda la gestión de tu tienda.
          </div>
        ) : selectedStall.rentExempt ? (
          <div className="space-y-3">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-emerald-950">
              <div className="space-y-0.5 text-xs sm:text-sm">
                <p className="flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                  <span>Suscripción: Exenta de renta (Q0.00/mes)</span>
                </p>
                <p className="opacity-80 text-xs">
                  Esta casilla no paga alquiler mensual y permanece activa sin vencimiento.
                </p>
              </div>
            </div>

            {isMarketSanJudas(selectedStall) &&
              isAdminOwner &&
              selectedStall.ownerId === user.uid &&
              !selectedStall.ownershipClaimed && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setErrorMsg(null);
                    setFeedback(null);
                    setAssigningSanJudas(true);
                    try {
                      const res = await adminAssignMarketSanJudasOwner(
                        selectedStall,
                        sanJudasGmail
                      );
                      setSanJudasGmail('');
                      if (res.status === 'transferred') {
                        setFeedback(
                          `Propiedad de Market San Judas transferida a ${res.email}. Ya no la administras tú.`
                        );
                        onBack();
                      } else if (res.status === 'pending') {
                        setFeedback(
                          `Market San Judas reservada para ${res.email}. En cuanto ingrese con Google, tendrá acceso total.`
                        );
                      } else {
                        setFeedback('Asignación pendiente cancelada.');
                      }
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'No se pudo asignar el correo Gmail.'
                      );
                    } finally {
                      setAssigningSanJudas(false);
                    }
                  }}
                  className="rounded-2xl border border-[#124E3F]/20 bg-[#E6F2EC]/75 p-4 space-y-2.5"
                >
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#124E3F]">
                    <Mail className="w-4 h-4 shrink-0" />
                    <span>
                      Entregar propiedad de Market San Judas por Gmail
                    </span>
                  </div>
                  <p className="text-xs text-[#111815]/75">
                    {selectedStall.pendingOwnerEmail
                      ? `Esperando que ${selectedStall.pendingOwnerEmail} inicie sesión con Google para asumir el control total.`
                      : 'Ingresa el correo Gmail del dueño real. Una vez asignado e ingrese con su cuenta, tendrá acceso total y ya no la administrarás tú.'}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      required
                      value={sanJudasGmail}
                      onChange={(e) => setSanJudasGmail(e.target.value)}
                      placeholder={
                        selectedStall.pendingOwnerEmail || 'dueno@gmail.com'
                      }
                      className="flex-1 min-h-[42px] rounded-xl border border-[#124E3F]/20 bg-white px-3.5 text-sm font-medium focus:border-[#124E3F] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={assigningSanJudas}
                      className="min-h-[42px] px-4 rounded-xl bg-[#124E3F] text-[#FCD34D] text-xs font-bold hover:bg-[#0C3A2E] transition cursor-pointer shrink-0 disabled:opacity-60"
                    >
                      {assigningSanJudas ? 'Asignando...' : 'Ceder acceso total'}
                    </button>
                  </div>
                </form>
              )}
          </div>
        ) : (
          <div
            className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              effectiveState === 'suspended'
                ? 'border-red-200 bg-red-50/80 text-red-950'
                : effectiveState === 'overdue'
                  ? 'border-amber-200 bg-amber-50/80 text-amber-950'
                  : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
            }`}
          >
            <div className="space-y-0.5 text-xs sm:text-sm">
              <p className="flex items-center gap-1.5 font-bold">
                {effectiveState !== 'active' && (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  Suscripción:{' '}
                  {effectiveState === 'suspended'
                    ? `Suspendida por falta de pago (${overdueDays} días de atraso)`
                    : effectiveState === 'overdue'
                      ? `Atrasada (${overdueDays} día(s) de gracia antes de suspensión)`
                      : 'Activa y al día'}
                </span>
              </p>
              <p className="opacity-80 font-mono-num text-xs">
                Activada: {formatShortDate(selectedStall.activatedAt)} · Próximo pago:{' '}
                {formatShortDate(selectedStall.nextPaymentDueAt)}
              </p>
            </div>

            {isOwnerMode && (
              <button
                type="button"
                onClick={() => setShowRenewalForm((v) => !v)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#124E3F] text-white text-xs font-bold whitespace-nowrap shrink-0 hover:bg-[#0C3A2E] transition cursor-pointer shadow-xs"
              >
                Pagar renovación Zigi ({formatQuetzales(effectiveRenewalAmount)})
              </button>
            )}
          </div>
        )}

        {showRenewalForm && isOwnerMode && !selectedStall.rentExempt && (
          <form
            onSubmit={handleRenewalSubmit}
            className="rounded-2xl border border-[#124E3F]/15 bg-[#E6F2EC]/65 p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="shrink-0 flex flex-col items-center gap-2">
                <img
                  src={ZIGI_ACCOUNT_INFO.qrImageUrl}
                  alt="Código QR Zigi KioskoGt"
                  referrerPolicy="no-referrer"
                  className="w-36 h-36 rounded-2xl object-contain shadow-sm bg-[#1D1D1D]"
                />
                <a
                  href={ZIGI_ACCOUNT_INFO.qrImageUrl}
                  download="QR-Zigi-KioskoGT.png"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#124E3F] hover:underline"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar QR</span>
                </a>
              </div>

              <div className="space-y-2 flex-1">
                <div className="flex items-center gap-2 text-sm font-bold text-[#111815]">
                  <QrCode className="w-4 h-4 text-[#124E3F]" />
                  <span>
                    Renovación por Zigi —{' '}
                    <span className="font-mono-num">
                      {formatQuetzales(effectiveRenewalAmount)}
                    </span>
                    {isMicroBiz ? ` (${selectedMicroRenewal.periodLabel})` : ''}
                  </span>
                </div>
                <p className="text-xs text-[#111815]/80 leading-relaxed">
                  Escanea este código QR desde tu app <strong>Zigi</strong> para
                  pagar a <strong>{ZIGI_ACCOUNT_INFO.alias}</strong> con concepto{' '}
                  <span className="font-mono-num font-bold">
                    Renovación Casilla #{selectedStall.stallNumber}
                  </span>
                  . Luego ingresa tu referencia y sube la captura del comprobante para verificar tu pago y reactivar {effectiveRenewalDays} días.
                </p>
              </div>
            </div>
            {isMicroBiz && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  Object.keys(
                    MICRO_BUSINESS_BILLING_OPTIONS
                  ) as MicroBillingOption[]
                ).map((optKey) => {
                  const opt = MICRO_BUSINESS_BILLING_OPTIONS[optKey];
                  const active = microRenewalOption === optKey;
                  return (
                    <button
                      key={optKey}
                      type="button"
                      onClick={() => setMicroRenewalOption(optKey)}
                      className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                        active
                          ? 'border-[#124E3F] bg-[#124E3F] text-white shadow-sm'
                          : 'border-[#124E3F]/20 bg-white text-[#111815] hover:bg-[#F8FAF8]'
                      }`}
                    >
                      <p
                        className={`text-xs font-bold ${
                          active ? 'text-[#FCD34D]' : 'text-[#124E3F]'
                        }`}
                      >
                        {opt.shortLabel}
                      </p>
                      <p className="text-xs font-semibold leading-tight mt-0.5">
                        {opt.label}
                      </p>
                      <p
                        className={`text-[11px] leading-snug mt-0.5 ${
                          active ? 'text-white/80' : 'text-[#111815]/65'
                        }`}
                      >
                        {opt.periodLabel}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={zigiRef}
                onChange={(e) => setZigiRef(e.target.value)}
                placeholder="Referencia Zigi (ej. ZG-12345)"
                className="min-h-[44px] rounded-xl border border-[#124E3F]/20 bg-white px-3.5 text-sm font-mono-num font-semibold"
              />
              <label className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#124E3F]/35 bg-white px-3 text-xs font-semibold cursor-pointer hover:bg-[#F8FAF8] transition">
                <Upload className="w-4 h-4 text-[#124E3F]" />
                <span>
                  {zigiReceipt
                    ? 'Captura lista (cambiar)'
                    : 'Subir captura obligatoria *'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setErrorMsg(null);
                    try {
                      const [hash, analysisImg, thumbImg] = await Promise.all([
                        computeFileSha256(f),
                        compressGalleryImage(f, 960, 320000),
                        compressGalleryImage(f, 300, 56000),
                      ]);
                      setZigiReceiptHash(hash);
                      setZigiAnalysisUrl(analysisImg);
                      setZigiReceipt(thumbImg);
                    } catch (err) {
                      setZigiReceiptHash('');
                      setZigiAnalysisUrl('');
                      setZigiReceipt('');
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'No se pudo procesar la captura.'
                      );
                    }
                  }}
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={sendingRenewal}
              className="min-h-[44px] rounded-xl bg-[#124E3F] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0C3A2E] transition cursor-pointer disabled:opacity-60"
            >
              {sendingRenewal
                ? 'Verificando comprobante Zigi...'
                : 'Verificar pago y renovar +30 días'}
            </button>
          </form>
        )}
      </div>

      {feedback && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-950">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm font-semibold text-red-950 break-words whitespace-pre-wrap overflow-hidden">
          {errorMsg}
        </div>
      )}

      {/* PIN Lock Gate Screen */}
      {selectedStall.occupancyStatus === 'occupied' && isPinLocked && (
        <div className="rounded-3xl border border-[#124E3F]/15 bg-white p-6 sm:p-8 max-w-md mx-auto text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#124E3F] text-[#FCD34D] flex items-center justify-center mx-auto">
            <KeyRound className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-xl font-extrabold text-[#111815]">
              Control de acceso por contraseña
            </h2>
            <p className="text-xs text-[#111815]/70">
              Ingresa la contraseña privada del Dueño o el PIN asignado de un empleado para operar según su rol.
            </p>
          </div>

          {pinError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-900">
              {pinError}
            </div>
          )}

          <form onSubmit={handleUnlockWithPin} className="space-y-3">
            <input
              type="password"
              required
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Contraseña o PIN"
              className={`${inputClass} text-center font-mono-num tracking-widest font-bold`}
            />
            <button
              type="submit"
              disabled={pinChecking}
              className="w-full min-h-[46px] rounded-2xl bg-[#124E3F] text-white font-bold text-sm hover:bg-[#0C3A2E] transition cursor-pointer disabled:opacity-60"
            >
              {pinChecking ? 'Verificando...' : 'Ingresar a la casilla'}
            </button>
          </form>

          {selectedStall.ownerId === user.uid ? (
            <div className="pt-2 border-t border-slate-100 space-y-3 text-left">
              <button
                type="button"
                onClick={() => {
                  setShowPinRecovery((v) => !v);
                  setRecoveryError(null);
                }}
                className="w-full text-center text-xs font-semibold text-[#124E3F] underline underline-offset-4 cursor-pointer"
              >
                {showPinRecovery
                  ? 'Cancelar recuperación'
                  : '¿Olvidaste tu PIN de dueño? Recuperar con Google'}
              </button>

              {showPinRecovery && (
                <form
                  onSubmit={(e) => void handleRecoverOwnerGoogle(e)}
                  className="rounded-2xl border border-[#124E3F]/15 bg-[#F4F7F4] p-3.5 space-y-2.5"
                >
                  <p className="text-[11px] text-slate-600">
                    Confirma tu correo de Google (<strong>{user.email}</strong>) para
                    desbloquear la casilla y opcionalmente asignar un nuevo PIN.
                  </p>
                  <input
                    type="email"
                    required
                    value={recoveryEmailInput}
                    onChange={(e) => setRecoveryEmailInput(e.target.value)}
                    placeholder="Confirma tu correo Google"
                    className={inputClass}
                  />
                  <input
                    type="password"
                    value={recoveryNewPin}
                    onChange={(e) => setRecoveryNewPin(e.target.value)}
                    placeholder="Nuevo PIN de dueño (opcional, mín. 4)"
                    maxLength={24}
                    className={inputClass}
                  />
                  {recoveryError && (
                    <p className="text-[11px] font-semibold text-red-700">
                      {recoveryError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={recoveryPinSaving}
                    className="w-full min-h-[42px] rounded-xl bg-[#124E3F] text-white text-xs font-bold hover:bg-[#0C3A2E] disabled:opacity-50 cursor-pointer"
                  >
                    {recoveryPinSaving
                      ? 'Verificando...'
                      : recoveryNewPin.trim().length >= 4
                        ? 'Restablecer PIN y entrar'
                        : 'Verificar y desbloquear'}
                  </button>
                </form>
              )}
              <p className="text-[11px] text-slate-500 text-center">
                Si eres empleado y olvidaste tu PIN, pide al dueño que lo restablezca
                en la pestaña <strong>Personal y Roles</strong>.
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
              Si olvidaste tu PIN de empleado, solicita al dueño que lo restablezca
              desde la pestaña <strong>Personal y Roles</strong>.
            </p>
          )}
        </div>
      )}

      {selectedStall.occupancyStatus === 'occupied' && !isPinLocked && (
        <>
          {isActualStallOwner && rentReminderInfo.level !== 'ok' && (
            <div
              className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs ${
                rentReminderInfo.isUrgent
                  ? 'border-amber-400 bg-amber-100 text-amber-950'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
                <span>{rentReminderInfo.message}</span>
              </div>
              <span className="text-[11px] font-black uppercase tracking-wide px-2.5 py-1 rounded-lg bg-white/80 border border-amber-300">
                {rentReminderInfo.shortLabel}
              </span>
            </div>
          )}

          {/* Biweekly / Monthly Inventory Review Alert Banner */}
          {inventoryAlertBanner &&
            allowedTabs.includes('inventory') &&
            activeTab !== 'inventory' && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3 text-amber-950 shadow-xs">
                <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold">
                  <ClipboardCheck className="w-5 h-5 text-amber-700 shrink-0" />
                  <span>{inventoryAlertBanner.label}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('inventory')}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-900 text-white text-xs font-bold hover:bg-amber-950 transition cursor-pointer"
                >
                  Revisar inventario ahora
                </button>
              </div>
            )}

          {/* Segmented Tabs (Filtered by Active Role) */}
          <div className="overflow-x-auto pb-1">
            <div className="inline-flex items-center gap-1 p-1.5 rounded-2xl bg-[#E6F2EC]/85 border border-[#124E3F]/8 min-w-max">
              {allowedTabs.includes('orders') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                    activeTab === 'orders'
                      ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                      : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
                  }`}
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Órdenes ({stallOrders.length})</span>
                </button>
              )}

              {allowedTabs.includes('inventory') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('inventory')}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                    activeTab === 'inventory'
                      ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                      : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
                  }`}
                >
                  <Package className="w-4 h-4" />
                  <span>Inventario ({products.length})</span>
                </button>
              )}

              {allowedTabs.includes('promotions') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('promotions')}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                    activeTab === 'promotions'
                      ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                      : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
                  }`}
                >
                  <Gift className="w-4 h-4" />
                  <span>Promociones</span>
                </button>
              )}

              {allowedTabs.includes('live') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('live')}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                    activeTab === 'live'
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-red-700 hover:text-red-800 hover:bg-red-50/80'
                  }`}
                >
                  <Radio className={`w-4 h-4 ${selectedStall.isLiveNow ? 'animate-pulse' : ''}`} />
                  <span>En Vivo y Planes</span>
                </button>
              )}

              {allowedTabs.includes('cash') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('cash')}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                    activeTab === 'cash'
                      ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                      : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
                  }`}
                >
                  <Calculator className="w-4 h-4" />
                  <span>
                    {isOwnerMode ? 'Caja y Rentabilidad' : 'Cierre de Caja'}
                  </span>
                </button>
              )}

              {allowedTabs.includes('staff') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('staff')}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                    activeTab === 'staff'
                      ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                      : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Personal y Roles ({staffList.length})</span>
                </button>
              )}

              {allowedTabs.includes('audit') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('audit')}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                    activeTab === 'audit'
                      ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                      : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
                  }`}
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>Auditoría</span>
                </button>
              )}

              {allowedTabs.includes('settings') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                    activeTab === 'settings'
                      ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                      : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
                  }`}
                >
                  <Settings className="w-4 h-4" />
                  <span>Tienda y envíos</span>
                </button>
              )}

              {allowedTabs.includes('qr') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('qr')}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                    activeTab === 'qr'
                      ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                      : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                  <span>QR Casilla</span>
                </button>
              )}
            </div>
          </div>

          {/* Tab 1: Incoming Orders */}
          {activeTab === 'orders' && allowedTabs.includes('orders') && (
            <div className="space-y-3">
              {stallOrders.length > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsvFile(
                        `pedidos-casilla-${selectedStall.stallNumber}`,
                        [
                          { header: 'Ticket', value: (o) => o.id.slice(-8).toUpperCase() },
                          { header: 'Cliente', value: (o) => o.customerName },
                          { header: 'Teléfono', value: (o) => o.customerPhone },
                          {
                            header: 'Modalidad',
                            value: (o) =>
                              o.fulfillmentType === 'pickup' ? 'Retiro' : 'Envío',
                          },
                          { header: 'Pago', value: (o) => o.paymentMethod },
                          { header: 'Cupón', value: (o) => o.couponCode || '' },
                          {
                            header: 'Descuento (Q)',
                            value: (o) => (o.discountAmount ?? 0).toFixed(2),
                          },
                          { header: 'Total (Q)', value: (o) => o.total.toFixed(2) },
                          { header: 'Estado', value: (o) => ORDER_LABELS[o.status] },
                        ],
                        stallOrders
                      )
                    }
                    className="min-h-[36px] px-3 rounded-xl border border-[#124E3F]/20 bg-white text-[#124E3F] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#E6F2EC] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar CSV
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      printTableReport({
                        title: `Reporte de Pedidos — ${selectedStall.businessName || `Casilla #${selectedStall.stallNumber}`}`,
                        subtitle: `Total de órdenes: ${stallOrders.length}`,
                        kpis: [
                          { label: 'Órdenes', value: String(stallOrders.length) },
                          {
                            label: 'Entregadas',
                            value: String(
                              stallOrders.filter((o) => o.status === 'entregada').length
                            ),
                          },
                          {
                            label: 'Monto total',
                            value: formatQuetzales(
                              stallOrders
                                .filter((o) => o.status !== 'cancelada')
                                .reduce((s, o) => s + o.total, 0)
                            ),
                          },
                        ],
                        columns: [
                          { header: 'Ticket', value: (o) => `#${o.id.slice(-8).toUpperCase()}` },
                          { header: 'Cliente', value: (o) => o.customerName },
                          {
                            header: 'Modalidad',
                            value: (o) =>
                              o.fulfillmentType === 'pickup' ? 'Retiro' : 'Envío',
                          },
                          { header: 'Pago', value: (o) => o.paymentMethod },
                          {
                            header: 'Descuento',
                            align: 'right',
                            value: (o) =>
                              (o.discountAmount ?? 0) > 0
                                ? `-${formatQuetzales(o.discountAmount ?? 0)}`
                                : '—',
                          },
                          {
                            header: 'Total',
                            align: 'right',
                            value: (o) => formatQuetzales(o.total),
                          },
                          { header: 'Estado', value: (o) => ORDER_LABELS[o.status] },
                        ],
                        rows: stallOrders,
                      })
                    }
                    className="min-h-[36px] px-3 rounded-xl bg-[#124E3F] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#0C3A2E] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    PDF / Imprimir
                  </button>
                </div>
              )}
              {stallOrders.length === 0 ? (
                <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-10 text-center text-sm font-medium text-[#111815]/65 shadow-xs">
                  Aún no has recibido órdenes de compra en esta casilla.
                </div>
              ) : (
                stallOrders.map((order) => {
                  const isPickup = order.fulfillmentType === 'pickup';
                  const hasReceipt =
                    Boolean(order.paymentReceiptUrl) ||
                    Boolean(order.paymentReference);
                  const canVerifyPayment =
                    isOwnerMode ||
                    (activeOperator.mode === 'staff' &&
                      (activeOperator.staff.role === 'gerente' ||
                        activeOperator.staff.role === 'cajero'));
                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-[#124E3F]/10 bg-white p-5 space-y-3.5 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-display text-base font-extrabold text-[#111815]">
                              {order.customerName} · {order.customerPhone}
                            </p>
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                                isPickup
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-[#E6F2EC] text-[#124E3F]'
                              }`}
                            >
                              {isPickup ? (
                                <>
                                  <Store className="w-3 h-3" />
                                  Retiro en local
                                </>
                              ) : (
                                <>
                                  <Truck className="w-3 h-3" />
                                  Domicilio
                                </>
                              )}
                            </span>
                            {order.inventoryDeducted && (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                <Package className="w-3 h-3" />
                                Stock descontado
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#111815]/70">
                            {isPickup ? 'Modalidad: ' : 'Entrega: '}
                            {order.deliveryAddress}
                          </p>
                          <p className="text-xs font-semibold text-[#124E3F]">
                            Pago: {order.paymentMethod}
                            {order.notes ? ` · Nota: ${order.notes}` : ''}
                          </p>
                          {!isPickup &&
                            (order.trackingActive ||
                              order.etaText ||
                              typeof order.customerLat === 'number') && (
                              <p className="text-xs font-semibold text-emerald-700 pt-0.5 flex flex-wrap items-center gap-2">
                                {order.trackingActive &&
                                  order.status !== 'entregada' && (
                                    <span className="inline-flex items-center gap-1">
                                      <Radio className="w-3.5 h-3.5 animate-pulse" />
                                      GPS repartidor activo
                                    </span>
                                  )}
                                {order.etaText && (
                                  <span>
                                    · ETA {order.etaText}
                                    {order.distanceText
                                      ? ` (${order.distanceText})`
                                      : ''}
                                  </span>
                                )}
                                {typeof order.customerLat === 'number' && (
                                  <span className="inline-flex items-center gap-1 text-[#124E3F]">
                                    <MapPin className="w-3.5 h-3.5" />
                                    Cliente compartió pin GPS
                                  </span>
                                )}
                              </p>
                            )}
                        </div>
                        <div className="text-right">
                          <p className="font-mono-num text-lg font-extrabold text-[#111815]">
                            {formatQuetzales(order.total)}
                          </p>
                          {(order.discountAmount ?? 0) > 0 && (
                            <p className="text-[11px] font-bold text-emerald-700">
                              -{formatQuetzales(order.discountAmount ?? 0)}
                              {order.couponCode ? ` (${order.couponCode})` : ''}
                            </p>
                          )}
                          <p
                            className={`text-xs font-bold ${
                              order.status === 'cancelada'
                                ? 'text-red-700'
                                : 'text-[#124E3F]'
                            }`}
                          >
                            {isPickup && order.status === 'en_camino'
                              ? 'Listo para recoger'
                              : ORDER_LABELS[order.status]}
                          </p>
                        </div>
                      </div>

                      {order.status === 'cancelada' && (
                        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                          <strong className="font-bold">
                            Cancelado por{' '}
                            {order.cancelledByRole === 'cliente'
                              ? 'el cliente'
                              : 'el comercio'}
                            :
                          </strong>{' '}
                          {order.cancelReason || 'Sin motivo especificado.'}
                        </div>
                      )}

                      {/* Order Payment Receipt Verification Panel */}
                      {hasReceipt && (
                        <div
                          className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            order.paymentProofStatus === 'approved'
                              ? 'border-emerald-200 bg-emerald-50/70'
                              : order.paymentProofStatus === 'rejected'
                                ? 'border-red-200 bg-red-50/70'
                                : 'border-amber-200 bg-amber-50/70'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {order.paymentReceiptUrl ? (
                              <button
                                type="button"
                                onClick={() => setZoomedReceiptOrder(order)}
                                className="w-14 h-14 rounded-lg border border-black/15 bg-white overflow-hidden shrink-0 cursor-pointer hover:opacity-90"
                                title="Ver comprobante completo"
                              >
                                <img
                                  src={order.paymentReceiptUrl}
                                  alt="Comprobante"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ) : (
                              <div className="w-11 h-11 rounded-lg bg-white border border-black/10 flex items-center justify-center shrink-0">
                                <FileCheck2 className="w-5 h-5 text-[#124E3F]" />
                              </div>
                            )}
                            <div className="min-w-0 space-y-0.5 text-xs">
                              <p
                                className={`font-extrabold ${
                                  order.paymentProofStatus === 'approved'
                                    ? 'text-emerald-800'
                                    : order.paymentProofStatus === 'rejected'
                                      ? 'text-red-800'
                                      : 'text-amber-900'
                                }`}
                              >
                                {order.paymentProofStatus === 'approved'
                                  ? 'Comprobante aprobado'
                                  : order.paymentProofStatus === 'rejected'
                                    ? 'Comprobante rechazado'
                                    : 'Comprobante pendiente de revisión'}
                              </p>
                              {order.paymentReference && (
                                <p className="font-mono-num text-[11px] text-[#111815]/80 truncate">
                                  Ref: {order.paymentReference}
                                </p>
                              )}
                              {order.paymentRejectionReason &&
                                order.paymentProofStatus === 'rejected' && (
                                  <p className="text-[11px] text-red-700">
                                    Motivo: {order.paymentRejectionReason}
                                  </p>
                                )}
                              {order.paymentReceiptUrl && (
                                <button
                                  type="button"
                                  onClick={() => setZoomedReceiptOrder(order)}
                                  className="text-[11px] font-bold text-[#124E3F] underline underline-offset-2 cursor-pointer"
                                >
                                  Ampliar comprobante
                                </button>
                              )}
                            </div>
                          </div>

                          {canVerifyPayment &&
                            order.status !== 'entregada' &&
                            order.status !== 'cancelada' &&
                            order.paymentProofStatus !== 'approved' && (
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={reviewingOrderId === order.id}
                                  onClick={() =>
                                    void handleReviewReceipt(order.id, 'approved')
                                  }
                                  className="min-h-[36px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Aprobar
                                </button>
                                <button
                                  type="button"
                                  disabled={reviewingOrderId === order.id}
                                  onClick={() => {
                                    setRejectingOrderId(
                                      rejectingOrderId === order.id
                                        ? null
                                        : order.id
                                    );
                                    setRejectReasonText('');
                                  }}
                                  className="min-h-[36px] px-3 rounded-xl border border-red-300 bg-white text-red-700 text-xs font-bold hover:bg-red-50 transition inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  Rechazar
                                </button>
                              </div>
                            )}
                        </div>
                      )}

                      {rejectingOrderId === order.id && (
                        <div className="flex flex-col sm:flex-row gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
                          <input
                            type="text"
                            maxLength={200}
                            value={rejectReasonText}
                            onChange={(e) => setRejectReasonText(e.target.value)}
                            placeholder="Ej. Imagen borrosa o monto incompleto..."
                            className="flex-1 min-h-[38px] rounded-lg border border-red-200 bg-white px-3 text-xs text-[#111815] focus:outline-none focus:border-red-500"
                          />
                          <button
                            type="button"
                            disabled={reviewingOrderId === order.id}
                            onClick={() =>
                              void handleReviewReceipt(order.id, 'rejected')
                            }
                            className="min-h-[38px] px-4 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            Confirmar rechazo
                          </button>
                        </div>
                      )}

                      <div className="rounded-xl bg-[#F8FAF8] border border-black/6 p-3.5 space-y-1.5">
                        {order.items.map((item, idx) => (
                          <div
                            key={`${item.productId}-${idx}`}
                            className="flex justify-between text-xs font-medium gap-2"
                          >
                            <span>
                              {item.quantity}x {item.name} ({item.presentation}
                              {item.variant ? ` · ${item.variant}` : ''})
                            </span>
                            <span className="font-mono-num font-semibold shrink-0">
                              {formatQuetzales(item.price * item.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>

                      {cancellingOrderId === order.id && (
                        <div className="flex flex-col sm:flex-row gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
                          <input
                            type="text"
                            maxLength={200}
                            value={cancelReasonInput}
                            onChange={(e) => setCancelReasonInput(e.target.value)}
                            placeholder="Motivo de cancelación (ej. sin existencia, fuera de cobertura...)"
                            className="flex-1 min-h-[38px] rounded-lg border border-red-200 bg-white px-3 text-xs text-[#111815] focus:outline-none focus:border-red-500"
                          />
                          <button
                            type="button"
                            disabled={cancellingBusy}
                            onClick={() => void handleCancelOrder(order)}
                            className="min-h-[38px] px-4 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            {cancellingBusy ? 'Cancelando...' : 'Confirmar cancelación'}
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {ORDER_FLOW.map((st) => {
                            const isCurrent = order.status === st;
                            const isLocked =
                              order.status === 'entregada' ||
                              order.status === 'cancelada';
                            const stepLabel =
                              isPickup && st === 'en_camino'
                                ? 'Listo para recoger'
                                : ORDER_LABELS[st];
                            return (
                              <button
                                key={st}
                                type="button"
                                disabled={isCurrent || isLocked}
                                onClick={() => void handleAdvanceOrder(order, st)}
                                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                                  isCurrent
                                    ? 'bg-[#124E3F] text-[#FCD34D] border-[#124E3F] shadow-xs'
                                    : 'bg-white text-[#111815] border-[#124E3F]/15 hover:bg-[#E6F2EC] disabled:opacity-45'
                                }`}
                              >
                                {stepLabel}
                              </button>
                            );
                          })}

                          {order.status !== 'entregada' &&
                            order.status !== 'cancelada' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancellingOrderId(
                                    cancellingOrderId === order.id
                                      ? null
                                      : order.id
                                  );
                                  setCancelReasonInput('');
                                }}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 bg-white text-red-700 text-xs font-bold hover:bg-red-50 transition cursor-pointer"
                              >
                                Cancelar
                              </button>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setReceiptOrder(order)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#124E3F]/20 bg-[#F4F7F4] text-[#124E3F] text-xs font-bold hover:bg-[#E6F2EC] transition inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>Ticket</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setActiveOrderTracking(order)}
                            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#111815] text-[#FCD34D] text-xs font-bold hover:bg-black transition inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>
                              {isPickup
                                ? 'Chat con cliente'
                                : 'GPS en vivo y chat con cliente'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 2: Flexible Inventory & Biweekly/Monthly Reviews */}
          {activeTab === 'inventory' && allowedTabs.includes('inventory') && (
            <InventoryTab
              stall={selectedStall}
              ownerId={selectedStall.ownerId || user.uid}
              products={products}
              onFeedback={(msg) => {
                setErrorMsg(null);
                setFeedback(msg || null);
              }}
              onError={(msg) => {
                setFeedback(null);
                setErrorMsg(msg || null);
              }}
              onAuditEvent={emitAudit}
            />
          )}

          {/* Tab 2.5: Promotions, Combos & Coupons */}
          {activeTab === 'promotions' && allowedTabs.includes('promotions') && (
            <PromotionsTab stall={selectedStall} onAuditEvent={emitAudit} />
          )}

          {/* Tab 3: Cash Closings (Daily/Biweekly/Monthly) & Owner P&L */}
          {activeTab === 'cash' && allowedTabs.includes('cash') && (
            <CashAndProfitTab
              stall={selectedStall}
              ownerId={selectedStall.ownerId || user.uid}
              isOwnerMode={isOwnerMode}
              allowMonthlyClosing={
                isOwnerMode ||
                (activeOperator.mode === 'staff' &&
                  activeOperator.staff.role === 'gerente')
              }
              operatorName={operatorName}
              operatorRole={operatorRoleLabel}
              orders={stallOrders}
              products={products}
              closings={closings}
              expenses={expenses}
              onFeedback={(msg) => {
                setErrorMsg(null);
                setFeedback(msg || null);
              }}
              onError={(msg) => {
                setFeedback(null);
                setErrorMsg(msg || null);
              }}
              onAuditEvent={emitAudit}
            />
          )}

          {/* Tab 4: Staff Roles & Separate Passwords */}
          {activeTab === 'staff' && allowedTabs.includes('staff') && (
            <StaffAndSecurityTab
              stallId={selectedStall.id}
              ownerId={selectedStall.ownerId || user.uid}
              ownerEmail={user.email || undefined}
              securityConfig={securityConfig}
              staffList={staffList}
              onSecurityUpdated={setSecurityConfig}
              onLockToPinScreen={() => {
                setIsPinLocked(true);
                setPinInput('');
                setPinError(null);
              }}
              onFeedback={(msg) => {
                setErrorMsg(null);
                setFeedback(msg || null);
              }}
              onError={(msg) => {
                setFeedback(null);
                setErrorMsg(msg || null);
              }}
              onAuditEvent={emitAudit}
            />
          )}

          {/* Tab 4.5: Owner-Only Internal Audit Log */}
          {activeTab === 'audit' && allowedTabs.includes('audit') && (
            <AuditLogTab stall={selectedStall} />
          )}

          {/* Tab 5: Store Settings, Gallery Logo, Custom Colors, Delivery & Payment Methods */}
          {activeTab === 'settings' && allowedTabs.includes('settings') && (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 sm:p-6 space-y-5 shadow-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Nombre comercial
                  </label>
                  <input
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Horario de atención
                  </label>
                  <input
                    type="text"
                    required
                    value={scheduleText}
                    onChange={(e) => setScheduleText(e.target.value)}
                    placeholder="Lun - Sáb 7:00 AM - 8:00 PM"
                    className={inputClass}
                  />
                </div>
              </div>

              {selectedStall.businessType === 'otro' && (
                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Rubro / Categoría personalizada
                  </label>
                  <input
                    type="text"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    className={inputClass}
                  />
                </div>
              )}

              {/* Logo from gallery + Custom Store Colors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#124E3F]/10">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#124E3F]">
                    Logo del negocio (desde galería)
                  </label>
                  <div className="flex items-center gap-3">
                    <div className="w-16 h-16 rounded-2xl border border-[#124E3F]/15 overflow-hidden bg-[#F8FAF8] shrink-0 flex items-center justify-center">
                      {logoUrl ? (
                        <img
                          src={logoUrl}
                          alt="Logo"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Store className="w-6 h-6 text-stone-400" />
                      )}
                    </div>
                    <label className="min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-[#124E3F]/30 bg-[#E6F2EC]/60 text-xs font-semibold cursor-pointer flex items-center gap-2 hover:bg-[#E6F2EC] transition">
                      <Upload className="w-4 h-4 text-[#124E3F]" />
                      <span>Subir logo</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {logoSavingsText && (
                      <span className="text-[11px] font-bold text-[#124E3F] bg-[#E6F2EC] border border-[#124E3F]/15 px-2.5 py-1 rounded-lg">
                        {logoSavingsText}
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-[#124E3F]">
                    <Palette className="w-4 h-4" />
                    <span>Colores internos de tu tienda</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="text-[11px] font-medium flex flex-col gap-1">
                      Fondo
                      <input
                        type="color"
                        value={themeColor}
                        onChange={(e) => setThemeColor(e.target.value)}
                        className="w-full h-10 rounded-xl border border-black/15 cursor-pointer"
                      />
                    </label>
                    <label className="text-[11px] font-medium flex flex-col gap-1">
                      Botones
                      <input
                        type="color"
                        value={accentColor}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className="w-full h-10 rounded-xl border border-black/15 cursor-pointer"
                      />
                    </label>
                    <label className="text-[11px] font-medium flex flex-col gap-1">
                      Texto
                      <input
                        type="color"
                        value={textColor}
                        onChange={(e) => setTextColor(e.target.value)}
                        className="w-full h-10 rounded-xl border border-black/15 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Delivery workers & shipping method */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#124E3F]/10">
                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Repartidores disponibles
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="200"
                    value={deliveryWorkersCount}
                    onChange={(e) => setDeliveryWorkersCount(e.target.value)}
                    className={`${inputClass} font-mono-num font-bold`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Método de envío
                  </label>
                  <select
                    value={deliveryType}
                    onChange={(e) =>
                      setDeliveryType(e.target.value as 'free' | 'paid')
                    }
                    className={inputClass}
                  >
                    <option value="free">Envío gratis</option>
                    <option value="paid">Envío con costo</option>
                  </select>
                </div>

                {deliveryType === 'paid' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                      Costo de envío (Q)
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="0.5"
                      value={deliveryFee}
                      onChange={(e) => setDeliveryFee(e.target.value)}
                      className={`${inputClass} font-mono-num font-bold`}
                    />
                  </div>
                )}
              </div>

              {/* Pickup, Minimum Order, Coverage Zones & Estimated Time */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#124E3F]/10">
                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Retiro en local (casilla)
                  </label>
                  <select
                    value={allowPickup ? 'yes' : 'no'}
                    onChange={(e) => setAllowPickup(e.target.value === 'yes')}
                    className={inputClass}
                  >
                    <option value="yes">Sí, permitir recoger en el local</option>
                    <option value="no">Solo envío a domicilio</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Pedido mínimo para envío (Q)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    step="1"
                    value={minOrderAmount}
                    onChange={(e) => setMinOrderAmount(e.target.value)}
                    placeholder="0 = sin mínimo"
                    className={`${inputClass} font-mono-num font-bold`}
                  />
                  <p className="text-[11px] text-[#111815]/55 mt-1">
                    Escribe 0 si no deseas exigir un mínimo para enviar.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Zonas o colonias de cobertura
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={coverageZones}
                    onChange={(e) => setCoverageZones(e.target.value)}
                    placeholder="Ej. Zona 1, Zona 4, Zona 9, Mixco"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Tiempo estimado de entrega
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={estimatedDeliveryText}
                    onChange={(e) => setEstimatedDeliveryText(e.target.value)}
                    placeholder="Ej. 25 - 40 min"
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Payment Methods, Custom QRs (Zigi/Fri) & Bank Accounts */}
              <PaymentSettingsSection
                paymentMethods={paymentMethods}
                paymentQrs={paymentQrs}
                bankAccounts={bankAccounts}
                onChangeMethods={setPaymentMethods}
                onChangeQrs={setPaymentQrs}
                onChangeBankAccounts={setBankAccounts}
                attachingZigi={attachingZigi}
                onAttachOfficialZigiQr={
                  isAdminOwner
                    ? () => {
                        void (async () => {
                          if (!selectedStall) return;
                          setAttachingZigi(true);
                          setErrorMsg(null);
                          setFeedback(null);
                          try {
                            const nextMethods = Array.from(
                              new Set([...paymentMethods, 'Zigi / Fri'])
                            ).slice(0, 10);
                            const alreadyHas = paymentQrs.some(
                              (qr) =>
                                qr.imageUrl === ZIGI_ACCOUNT_INFO.qrImageUrl
                            );
                            const nextQrs =
                              !alreadyHas && paymentQrs.length < 4
                                ? [
                                    ...paymentQrs,
                                    {
                                      id: 'zigi-demo-qr',
                                      provider: 'Zigi',
                                      alias: ZIGI_ACCOUNT_INFO.alias,
                                      imageUrl: ZIGI_ACCOUNT_INFO.qrImageUrl,
                                      instructions:
                                        'Escanea o descarga el QR para pagar rápido con Zigi.',
                                    },
                                  ]
                                : paymentQrs;
                            await updateStallSettings(selectedStall.id, {
                              paymentMethods: nextMethods,
                              paymentQrs: nextQrs,
                            });
                            setPaymentMethods(nextMethods);
                            setPaymentQrs(nextQrs);
                            emitAudit(
                              'qr_zigi_agregado',
                              'Agregó el QR de Zigi sin quitar los métodos existentes'
                            );
                            setFeedback(
                              '¡QR de Zigi agregado! Tus clientes ya pueden verlo al pagar (se mantuvieron todos tus métodos anteriores).'
                            );
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error
                                ? err.message
                                : 'No se pudo agregar el QR de Zigi.'
                            );
                          } finally {
                            setAttachingZigi(false);
                          }
                        })();
                      }
                    : undefined
                }
                onError={(msg) => {
                  setFeedback(null);
                  setErrorMsg(msg);
                }}
              />

              <button
                type="submit"
                disabled={savingSettings}
                className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-2xl bg-[#124E3F] text-white font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#0C3A2E] transition cursor-pointer shadow-sm"
              >
                <Save className="w-4 h-4" />
                <span>
                  {savingSettings ? 'Guardando...' : 'Guardar configuración'}
                </span>
              </button>
            </form>
          )}

          {activeTab === 'settings' &&
            allowedTabs.includes('settings') &&
            isOwnerMode && (
              <div className="rounded-3xl border border-red-200 bg-red-50/70 p-5 sm:p-6 space-y-3.5">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <h3 className="font-display text-base sm:text-lg font-extrabold text-red-900">
                      Zona de peligro · Eliminar mi cuenta
                    </h3>
                    <p className="text-xs sm:text-sm text-red-900/80 leading-relaxed">
                      Al eliminar tu cuenta se liberará tu casilla alquilada, se borrarán todos los datos privados de tu negocio (productos, ventas, cierres, gastos, personal y configuraciones) y se eliminará tu acceso a KioskoGT de forma permanente.
                    </p>
                  </div>
                </div>

                {isAdminOwner ? (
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
            )}

          {/* Tab 6: Branded Stall QR Code */}
          {activeTab === 'qr' && allowedTabs.includes('qr') && (
            <StallQrTab
              stall={selectedStall}
              isOwnerMode={isOwnerMode}
              onAudit={emitAudit}
              onPreviewStorefront={
                onPreviewStorefront
                  ? () => onPreviewStorefront(selectedStall)
                  : undefined
              }
            />
          )}

          {activeTab === 'live' && allowedTabs.includes('live') && (
            <LiveTab
              stall={selectedStall}
              user={user}
              isOwnerMode={isOwnerMode}
              onAudit={emitAudit}
            />
          )}
        </>
      )}
      {activeOrderTracking && (
        <OrderChatDrawer
          initialOrder={activeOrderTracking}
          currentUser={user}
          viewerRole="repartidor"
          viewerDisplayName={operatorName}
          onClose={() => setActiveOrderTracking(null)}
        />
      )}

      {receiptOrder && (
        <OrderReceiptModal
          order={receiptOrder}
          stallNumber={selectedStall.stallNumber}
          stallZone={selectedStall.publicZone}
          onClose={() => setReceiptOrder(null)}
        />
      )}

      {zoomedReceiptOrder && zoomedReceiptOrder.paymentReceiptUrl && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
          onClick={() => setZoomedReceiptOrder(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <p className="font-display text-base font-extrabold text-[#124E3F] truncate">
                  Comprobante de pago
                </p>
                <p className="text-xs text-[#111815]/65 truncate">
                  {zoomedReceiptOrder.customerName} ·{' '}
                  {formatQuetzales(zoomedReceiptOrder.total)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZoomedReceiptOrder(null)}
                className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
                aria-label="Cerrar comprobante"
              >
                <X className="w-5 h-5 text-[#111815]" />
              </button>
            </div>

            <img
              src={zoomedReceiptOrder.paymentReceiptUrl}
              alt="Comprobante del cliente"
              referrerPolicy="no-referrer"
              className="w-full max-h-96 object-contain rounded-2xl border border-black/10 bg-[#F8FAF8]"
            />

            {zoomedReceiptOrder.paymentReference && (
              <p className="text-xs font-mono-num font-bold text-[#124E3F] text-center">
                Referencia: {zoomedReceiptOrder.paymentReference}
              </p>
            )}

            <div className="flex gap-2">
              {zoomedReceiptOrder.paymentProofStatus !== 'approved' &&
                zoomedReceiptOrder.status !== 'entregada' && (
                  <button
                    type="button"
                    disabled={reviewingOrderId === zoomedReceiptOrder.id}
                    onClick={() =>
                      void handleReviewReceipt(
                        zoomedReceiptOrder.id,
                        'approved'
                      )
                    }
                    className="flex-1 min-h-[42px] rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition cursor-pointer disabled:opacity-50"
                  >
                    Aprobar pago
                  </button>
                )}
              <a
                href={zoomedReceiptOrder.paymentReceiptUrl}
                download={`Comprobante-${zoomedReceiptOrder.id}.jpg`}
                className="min-h-[42px] px-4 rounded-xl border border-[#124E3F]/20 text-[#124E3F] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#E6F2EC] transition"
              >
                <Download className="w-4 h-4" />
                <span>Guardar</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
