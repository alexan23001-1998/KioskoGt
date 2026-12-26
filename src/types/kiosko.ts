import type { Timestamp } from 'firebase/firestore';

export type BusinessType = 'none' | 'ambulante' | 'tienda' | 'abarroteria' | 'distribuidora' | 'otro';
export type RentableBusinessType = Exclude<BusinessType, 'none'>;
export type MicroBillingOption = 'impulso' | 'semanal' | 'mensual';
export type OccupancyStatus = 'available' | 'pending' | 'occupied';
export type SubscriptionStatus = 'none' | 'active' | 'overdue' | 'suspended';
export type OrderStatus = 'nueva' | 'preparando' | 'en_camino' | 'entregada' | 'cancelada';
export type OrderFulfillmentType = 'delivery' | 'pickup';
export type OrderPaymentProofStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type OrderCancelledByRole = 'cliente' | 'negocio';
export type PaymentKind = 'initial_rental' | 'monthly_renewal';
export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export type InventoryReviewFrequency = 'none' | 'biweekly' | 'monthly';
export type StaffRole = 'gerente' | 'cajero' | 'bodega' | 'repartidor';
export type ClosingPeriodType = 'daily' | 'biweekly' | 'monthly';
export type ExpenseCategory = 'mercaderia' | 'personal' | 'operacion' | 'otro';
export type PromotionKind = 'coupon' | 'combo' | 'promo';
export type DiscountType = 'percent' | 'fixed';
export type SupportTicketStatus = 'abierto' | 'en_proceso' | 'resuelto';
export type PlanTier = 'basic' | 'live_plus';
export type LivePlatform = 'tiktok' | 'facebook' | 'instagram' | 'youtube' | 'otro';
export type LivePlanId =
  | 'live_micro_pass_7d'
  | 'live_micro_monthly'
  | 'live_pass_24h'
  | 'live_pass_weekend'
  | 'live_plus_monthly';
export type LiveRequestStatus = 'pending' | 'approved' | 'rejected';
export type LiveReportStatus = 'pending' | 'reviewed';
export type ProductAgeRestriction = 'all' | '18+';
export type IdentityVerificationStatus = 'none' | 'pending' | 'verified' | 'rejected';

export interface SavedAddress {
  id: string;
  label: string;
  address: string;
  reference?: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  customPhotoUrl?: string;
  phone?: string;
  ownerBio?: string;
  dpiNumber?: string;
  dpiDocumentUrl?: string;
  identityStatus?: IdentityVerificationStatus;
  identitySubmittedAt?: Timestamp;
  identityNote?: string;
  savedAddresses?: SavedAddress[];
  defaultAddressId?: string;
  contactHoursStart?: string;
  contactHoursEnd?: string;
  deliveryNotesPreference?: string;
  birthDate?: string;
  isAdultVerified?: boolean;
  ageVerifiedAt?: Timestamp;
  role: 'user' | 'admin';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Stall {
  id: string;
  stallNumber: number;
  isPublicListing: boolean;
  occupancyStatus: OccupancyStatus;
  subscriptionStatus: SubscriptionStatus;
  ownerId: string;
  businessName: string;
  businessType: BusinessType;
  customCategory: string;
  monthlyFee: number;
  rentExempt?: boolean;
  pendingOwnerEmail?: string;
  claimedOwnerEmail?: string;
  ownershipClaimed?: boolean;
  logoUrl: string;
  isOpen: boolean;
  scheduleText: string;
  deliveryType: 'free' | 'paid';
  deliveryFee: number;
  deliveryWorkersCount: number;
  allowPickup?: boolean;
  minOrderAmount?: number;
  coverageZones?: string;
  estimatedDeliveryText?: string;
  paymentMethods: string[];
  paymentQrs?: StallPaymentQr[];
  bankAccounts?: StallBankAccount[];
  themeColor: string;
  accentColor: string;
  textColor: string;
  publicZone: string;
  storeQrUrl?: string;
  storeQrCaption?: string;
  qrToken?: string;
  lastPaymentId?: string | null;
  inventoryReviewFrequency?: InventoryReviewFrequency;
  lastInventoryReviewAt?: Timestamp | null;
  nextInventoryReviewDueAt?: Timestamp | null;
  ratingAvg?: number;
  ratingCount?: number;
  hasActivePromotions?: boolean;
  searchKeywords?: string;
  planTier?: PlanTier;
  livePlanActiveUntil?: Timestamp | null;
  isLiveNow?: boolean;
  liveTitle?: string;
  livePlatform?: LivePlatform;
  liveUrl?: string;
  liveScheduledFor?: string;
  liveHighlightText?: string;
  liveStartedAt?: Timestamp | null;
  activatedAt?: Timestamp | null;
  nextPaymentDueAt?: Timestamp | null;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StallPaymentQr {
  id: string;
  provider: string;
  alias: string;
  imageUrl: string;
  instructions?: string;
}

export interface StallBankAccount {
  id: string;
  bankName: string;
  accountType: string;
  accountNumber: string;
  accountHolder: string;
  notes?: string;
}

export interface StallPrivateContact {
  stallId: string;
  ownerId: string;
  managerName: string;
  phone: string;
  address: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StallSecurityConfig {
  stallId: string;
  ownerId: string;
  ownerPinHash: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StallStaffMember {
  id: string;
  stallId: string;
  ownerId: string;
  name: string;
  email?: string;
  role: StaffRole;
  pinHash: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffAssignment {
  id: string;
  stallId: string;
  ownerId: string;
  staffId: string;
  name: string;
  email: string;
  role: StaffRole;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  stallId: string;
  ownerId: string;
  name: string;
  presentation: string;
  category?: string;
  variantsText?: string;
  price: number;
  costPrice?: number;
  stock?: number;
  minStock?: number;
  imageUrl: string;
  available: boolean;
  ageRestriction?: ProductAgeRestriction;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CashClosing {
  id: string;
  stallId: string;
  ownerId: string;
  periodType: ClosingPeriodType;
  periodLabel: string;
  openingCash: number;
  appSales: number;
  walkInSales: number;
  totalSales: number;
  expensesTotal: number;
  expectedCash: number;
  countedCash: number;
  difference: number;
  netBalance: number;
  ordersCount: number;
  closedByName: string;
  closedByRole: string;
  notes: string;
  createdAt?: Timestamp;
}

export interface StallExpense {
  id: string;
  stallId: string;
  ownerId: string;
  concept: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: Timestamp;
  createdAt?: Timestamp;
}

export interface OrderItem {
  productId: string;
  name: string;
  presentation: string;
  variant?: string;
  price: number;
  quantity: number;
}

export type OrderChatSenderRole = 'cliente' | 'repartidor';

export interface OrderChatMessage {
  id: string;
  orderId: string;
  senderId: string;
  senderName: string;
  senderRole: OrderChatSenderRole;
  text: string;
  createdAt?: Timestamp | null;
}

export interface Order {
  id: string;
  stallId: string;
  stallName: string;
  stallOwnerId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  paymentMethod: string;
  notes: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  fulfillmentType?: OrderFulfillmentType;
  paymentReceiptUrl?: string;
  paymentReference?: string;
  paymentProofStatus?: OrderPaymentProofStatus;
  paymentRejectionReason?: string;
  inventoryDeducted?: boolean;
  cancelReason?: string;
  cancelledByRole?: OrderCancelledByRole;
  hasReview?: boolean;
  couponCode?: string;
  discountAmount?: number;
  promotionTitle?: string;
  customerLat?: number;
  customerLng?: number;
  driverLat?: number;
  driverLng?: number;
  driverHeading?: number;
  driverName?: string;
  etaMinutes?: number;
  etaText?: string;
  distanceText?: string;
  trackingActive?: boolean;
  locationUpdatedAt?: Timestamp | null;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StallReview {
  id: string;
  stallId: string;
  orderId: string;
  customerId: string;
  customerName: string;
  rating: number;
  comment: string;
  createdAt?: Timestamp | null;
}

export interface StallPromotion {
  id: string;
  stallId: string;
  ownerId: string;
  kind: PromotionKind;
  title: string;
  description: string;
  code: string;
  discountType: DiscountType;
  discountValue: number;
  minOrderAmount: number;
  bundlePrice?: number;
  active: boolean;
  expiresAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StallAuditLog {
  id: string;
  stallId: string;
  ownerId: string;
  actorName: string;
  actorRole: string;
  action: string;
  summary: string;
  createdAt?: Timestamp | null;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  createdAt?: Timestamp | null;
}

export interface LivePlanRequest {
  id: string;
  stallId: string;
  stallNumber: number;
  businessName: string;
  ownerId: string;
  ownerEmail: string;
  planId: LivePlanId;
  planLabel: string;
  amount: number;
  durationDays: number;
  zigiReference: string;
  receiptUrl: string;
  status: LiveRequestStatus;
  adminNote: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface LiveReport {
  id: string;
  stallId: string;
  stallNumber: number;
  businessName: string;
  liveUrl: string;
  reporterId: string;
  reporterEmail: string;
  reason: string;
  status: LiveReportStatus;
  createdAt?: Timestamp | null;
}

export interface ZigiPayment {
  id: string;
  stallId: string;
  stallNumber: number;
  businessName: string;
  payerId: string;
  payerEmail: string;
  businessType: RentableBusinessType;
  amount: number;
  paymentKind: PaymentKind;
  zigiReference: string;
  receiptUrl: string;
  receiptHash?: string;
  status: PaymentStatus;
  adminNote: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ReceiptVerificationResult {
  isValid: boolean;
  reason: string;
  detectedAmount: number;
  detectedRecipient: string;
  detectedReference: string;
}

export interface RentalEvaluation {
  recommendedMonthlyFee: number;
  priceAdjustment: 'baja' | 'base' | 'sube';
  baseReference: string;
  analysis: string;
  factors: string[];
}

export const ADMIN_EMAIL = 'alexan23001@gmail.com';

export const MICRO_BUSINESS_BILLING_OPTIONS: Record<
  MicroBillingOption,
  {
    id: MicroBillingOption;
    label: string;
    shortLabel: string;
    amount: number;
    durationDays: number;
    periodLabel: string;
    description: string;
  }
> = {
  impulso: {
    id: 'impulso',
    label: 'Impulso por empezar',
    shortLabel: 'Q50/mes',
    amount: 50,
    durationDays: 30,
    periodLabel: '30 días (primeros 3 meses)',
    description:
      'Tarifa de arranque con descuento los primeros 3 meses · 0% comisión.',
  },
  semanal: {
    id: 'semanal',
    label: 'Pago más cómodo',
    shortLabel: 'Q20/sem',
    amount: 20,
    durationDays: 7,
    periodLabel: '7 días (pago semanal)',
    description:
      'Paga poco a poco cada semana sin juntar todo el mes · 0% comisión.',
  },
  mensual: {
    id: 'mensual',
    label: 'Tarifa social mensual',
    shortLabel: 'Q75/mes',
    amount: 75,
    durationDays: 30,
    periodLabel: '30 días',
    description:
      'Cuota fija accesible (Q2.50/día) · 0% comisión por venta.',
  },
};

export const BUSINESS_PLANS: Record<
  RentableBusinessType,
  { label: string; monthlyFee: number; description: string }
> = {
  ambulante: {
    label: 'Micro negocios',
    monthlyFee: 75,
    description:
      'Tarifa solidaria (0% comisión): Impulso por empezar Q50/mes, Pago más cómodo Q20/semana o mensual Q75.',
  },
  tienda: {
    label: 'Tienda',
    monthlyFee: 300,
    description: 'Tienda de barrio, snacks, bebidas y conveniencia.',
  },
  abarroteria: {
    label: 'Abarrotería',
    monthlyFee: 500,
    description: 'Canasta básica, granos, abarrotes y despensa.',
  },
  distribuidora: {
    label: 'Distribuidora',
    monthlyFee: 700,
    description: 'Venta por mayor, cajas, fardos y suministros.',
  },
  otro: {
    label: 'Otro negocio',
    monthlyFee: 300,
    description: 'Tarifa evaluada por IA según el rubro (sube o baja desde Q150).',
  },
};

export const AVAILABLE_PAYMENT_METHODS = [
  'Efectivo contra entrega',
  'Transferencia bancaria',
  'Zigi / Fri',
  'Tarjeta contra entrega',
];

export const PAYMENT_QR_PROVIDERS = [
  'Zigi',
  'Fri',
  'Banrural',
  'BI en Línea',
  'BAC',
  'Otro',
];

export const GUATEMALA_BANKS = [
  'Banco Industrial',
  'Banrural',
  'G&T Continental',
  'BAC Credomatic',
  'Bantrab',
  'Promerica',
  'BAM',
  'Interbanco',
  'Banco Inmobiliario',
  'Otro banco',
];

export const ZIGI_ACCOUNT_INFO = {
  alias: 'KioskoGt',
  phone: '+502 5555-0199',
  bank: 'Zigi (Banco Industrial)',
  qrImageUrl:
    '/assets/aistudio/ReactNative-snapshot-image8875177857048075313_01893985.png',
};

export function formatQuetzales(amount: number): string {
  return `Q${amount.toLocaleString('es-GT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getBusinessTypeLabel(
  businessType: BusinessType,
  customCategory?: string
): string {
  if (businessType === 'none') return 'Disponible';
  if (businessType === 'otro') {
    return customCategory?.trim() ? customCategory.trim() : 'Otro negocio';
  }
  return BUSINESS_PLANS[businessType].label;
}

export function getDaysOverdue(nextPaymentDueAt?: Timestamp | null): number {
  if (!nextPaymentDueAt) return 0;
  const dueDate = nextPaymentDueAt.toDate();
  const now = new Date();
  const diffMs = now.getTime() - dueDate.getTime();
  if (diffMs <= 0) return 0;
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function getEffectiveSubscriptionState(stall: Stall): SubscriptionStatus {
  if (stall.occupancyStatus !== 'occupied') return 'none';
  if (stall.subscriptionStatus === 'suspended') return 'suspended';
  if (stall.rentExempt) return 'active';
  const overdueDays = getDaysOverdue(stall.nextPaymentDueAt);
  if (overdueDays > 3) return 'suspended';
  if (overdueDays >= 1) return 'overdue';
  return 'active';
}

export function isStallPubliclyActive(stall: Stall): boolean {
  return (
    stall.occupancyStatus === 'occupied' &&
    getEffectiveSubscriptionState(stall) !== 'suspended'
  );
}

export function isMarketSanJudas(
  stall: Pick<Stall, 'businessName' | 'rentExempt'> | null | undefined
): boolean {
  return Boolean(
    stall &&
      stall.rentExempt === true &&
      stall.businessName.trim().toLowerCase() === 'market san judas'
  );
}

export function formatShortDate(ts?: Timestamp | null): string {
  if (!ts) return '—';
  return ts.toDate().toLocaleDateString('es-GT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function parseProductVariants(variantsText?: string): string[] {
  if (!variantsText) return [];
  return Array.from(
    new Set(
      variantsText
        .split(/[,;/|\n]+/)
        .map((v) => v.trim().slice(0, 60))
        .filter((v) => v.length > 0)
    )
  ).slice(0, 12);
}

export function requiresReceiptPaymentMethod(method: string): boolean {
  if (!method) return false;
  return /(transferencia|zigi|fri|qr|dep[oó]sito|banrural|bi en l[ií]nea|bac|link|tigo money|banca|m[oó]vil)/i.test(
    method
  );
}

export interface LivePlanOption {
  id: LivePlanId;
  label: string;
  shortLabel: string;
  price: number;
  durationDays: number;
  badge?: string;
  microOnly?: boolean;
  description: string;
  features: string[];
}

export const MICRO_LIVE_PLANS: LivePlanOption[] = [
  {
    id: 'live_micro_pass_7d',
    label: 'Pase Live Micro (7 días)',
    shortLabel: 'Micro 7d',
    price: 10,
    durationDays: 7,
    badge: 'Micro negocios',
    microOnly: true,
    description:
      'Tarifa solidaria semanal para mostrar tus productos en vivo sin pagar de más.',
    features: [
      'Acceso a la sección En Vivo por 7 días',
      'Etiqueta EN VIVO en tu casilla y tienda',
      'Enlace directo a TikTok, Facebook, Instagram o YouTube',
    ],
  },
  {
    id: 'live_micro_monthly',
    label: 'Plan Live Micro Mensual',
    shortLabel: 'Micro 30d',
    price: 30,
    durationDays: 30,
    badge: 'Q1/día',
    microOnly: true,
    description:
      'Haz todos tus en vivos del mes pagando solo Q1 al día (exclusivo Micro negocios).',
    features: [
      'Acceso ilimitado a En Vivo durante 30 días',
      'Horario programado y mensaje promocional en el inicio',
      'Sello destacado en la franja de transmisiones',
    ],
  },
];

export const LIVE_PLANS: LivePlanOption[] = [
  {
    id: 'live_pass_24h',
    label: 'Pase Live 24 horas',
    shortLabel: '24h',
    price: 25,
    durationDays: 1,
    description: 'Ideal para probar tu primer en vivo o una venta relámpago.',
    features: [
      'Acceso a la sección En Vivo por 24 horas',
      'Etiqueta EN VIVO en tu casilla y tienda',
      'Enlace directo a TikTok, Facebook, Instagram o YouTube',
    ],
  },
  {
    id: 'live_pass_weekend',
    label: 'Pase Fin de Semana (3 días)',
    shortLabel: '3 días',
    price: 50,
    durationDays: 3,
    description: 'Perfecto para jornadas de promociones de viernes a domingo.',
    features: [
      'Acceso a la sección En Vivo por 3 días',
      'Horario programado visible en el inicio',
      'Mensaje destacado para cupones o combos',
    ],
  },
  {
    id: 'live_plus_monthly',
    label: 'Plan Live Plus Mensual',
    shortLabel: '30 días',
    price: 125,
    durationDays: 30,
    badge: 'Recomendado',
    description: 'Haz transmisiones todos los días y destaca sobre los demás locales.',
    features: [
      'Acceso ilimitado a En Vivo durante 30 días',
      'Sello destacado "Live Plus" en tu casilla',
      'Prioridad en la franja superior de transmisiones',
    ],
  },
];

export const LIVE_PLATFORM_OPTIONS: Array<{
  id: LivePlatform;
  label: string;
  placeholder: string;
}> = [
  { id: 'tiktok', label: 'TikTok Live', placeholder: 'https://www.tiktok.com/@tuttienda/live' },
  { id: 'facebook', label: 'Facebook Live', placeholder: 'https://www.facebook.com/...' },
  { id: 'instagram', label: 'Instagram Live', placeholder: 'https://www.instagram.com/...' },
  { id: 'youtube', label: 'YouTube Live', placeholder: 'https://www.youtube.com/live/...' },
  { id: 'otro', label: 'Otra plataforma', placeholder: 'https://...' },
];

export function getLivePlatformLabel(platform?: LivePlatform): string {
  const found = LIVE_PLATFORM_OPTIONS.find((p) => p.id === platform);
  return found ? found.label : 'En Vivo';
}

export function getSafeLiveUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.toLowerCase().startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function hasActiveLivePlan(stall: Stall, nowMs = Date.now()): boolean {
  if (!stall.livePlanActiveUntil) return false;
  return stall.livePlanActiveUntil.toMillis() > nowMs;
}

export function isStallLiveNow(stall: Stall, nowMs = Date.now()): boolean {
  return (
    isStallPubliclyActive(stall) &&
    hasActiveLivePlan(stall, nowMs) &&
    Boolean(stall.isLiveNow) &&
    Boolean(getSafeLiveUrl(stall.liveUrl))
  );
}

export function getLivePlanDaysRemaining(stall: Stall, nowMs = Date.now()): number {
  if (!stall.livePlanActiveUntil) return 0;
  const diff = stall.livePlanActiveUntil.toMillis() - nowMs;
  if (diff <= 0) return 0;
  return Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

export function generateUniqueQrToken(stallNumber: number): string {
  const numPart = String(Math.max(1, Math.floor(stallNumber))).padStart(2, '0');
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const length = 12;
  let rand = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      rand += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < length; i++) {
      rand += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `k${numPart}-${rand}`;
}

export function getStallQrShareUrl(stall: Pick<Stall, 'id' | 'qrToken'>): string {
  const params = new URLSearchParams();
  params.set('casilla', stall.id);
  if (stall.qrToken && stall.qrToken.trim().length > 0) {
    params.set('qr', stall.qrToken.trim());
  }
  const path = `/?${params.toString()}`;
  return typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;
}

export function normalizeStaffEmail(email?: string): string {
  return (email || '').trim().toLowerCase().slice(0, 80);
}

export function isValidGmailAddress(email: string): boolean {
  const normalized = normalizeStaffEmail(email);
  return /^[a-z0-9._%+\-]+@gmail\.com$/.test(normalized) && normalized.length <= 80;
}

export function staffEmailToKey(email: string): string {
  return normalizeStaffEmail(email).replace(/[^a-z0-9]/g, '_');
}

export function getStaffAssignmentDocId(stallId: string, email: string): string {
  return `${stallId}__${staffEmailToKey(email)}`;
}
