import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  deleteUser,
  reauthenticateWithPopup,
  type User,
} from 'firebase/auth';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  assertAllowedCommercialContent,
  calculateAgeFromBirthDate,
  isProductAgeRestricted,
} from '../utils/moderation';
import {
  ADMIN_EMAIL,
  BUSINESS_PLANS,
  MICRO_BUSINESS_BILLING_OPTIONS,
  ZIGI_ACCOUNT_INFO,
  generateUniqueQrToken,
  getStaffAssignmentDocId,
  isMarketSanJudas,
  isValidGmailAddress,
  normalizeStaffEmail,
  type ProductAgeRestriction,
  type CashClosing,
  type ClosingPeriodType,
  type ExpenseCategory,
  type InventoryReviewFrequency,
  type MicroBillingOption,
  type Order,
  type OrderChatMessage,
  type OrderChatSenderRole,
  type OrderFulfillmentType,
  type OrderItem,
  type OrderPaymentProofStatus,
  type OrderStatus,
  type Product,
  type ReceiptVerificationResult,
  type RentableBusinessType,
  type RentalEvaluation,
  type StaffAssignment,
  type StaffRole,
  type Stall,
  type StallAuditLog,
  type StallExpense,
  type StallPrivateContact,
  type StallPromotion,
  type StallReview,
  type StallSecurityConfig,
  type StallStaffMember,
  type SubscriptionStatus,
  type SupportTicket,
  type PromotionKind,
  type DiscountType,
  type LivePlanOption,
  type LivePlanRequest,
  type LivePlatform,
  type LiveReport,
  type UserProfile,
  type IdentityVerificationStatus,
  type SavedAddress,
  type ZigiPayment,
} from '../types/kiosko';

function isTransientFirestoreNetworkError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'unavailable' ||
    msg.includes('the client is offline') ||
    msg.includes('Could not reach Cloud Firestore backend')
  );
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'permission-denied' ||
    msg.toLowerCase().includes('missing or insufficient permissions')
  );
}

function logStallWriteFailure(
  action: string,
  stallId: string,
  error: unknown,
  fields?: string[]
): void {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  console.warn('[KioskoGT stall write denied]', {
    action,
    stallId,
    code,
    fields: fields || [],
    email: auth.currentUser?.email || null,
    emailVerified: auth.currentUser?.emailVerified ?? null,
  });
}

async function runAdminStallWrite<T>(
  action: string,
  stallId: string,
  fields: string[],
  op: () => Promise<T>
): Promise<T> {
  try {
    return await op();
  } catch (error) {
    if (isPermissionDeniedError(error) && auth.currentUser) {
      try {
        await auth.currentUser.getIdToken(true);
        return await op();
      } catch (retryError) {
        logStallWriteFailure(action, stallId, retryError, fields);
        throw retryError;
      }
    }
    logStallWriteFailure(action, stallId, error, fields);
    throw error;
  }
}

export async function ensureUserProfile(
  user: User
): Promise<{ profile: UserProfile; isAdmin: boolean }> {
  const userRef = doc(db, 'users', user.uid);
  const fallbackProfile: UserProfile = {
    uid: user.uid,
    displayName: user.displayName?.trim() || 'Usuario KioskoGT',
    email: user.email || '',
    photoURL: user.photoURL || '',
    phone: '',
    role: 'user',
  };

  let profile: UserProfile = fallbackProfile;
  let step: OperationType = OperationType.GET;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      step = OperationType.GET;
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        step = OperationType.WRITE;
        const payload = {
          ...fallbackProfile,
          role: 'user' as const,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, payload);
        profile = fallbackProfile;
      } else {
        profile = snap.data() as UserProfile;
      }
      break;
    } catch (error) {
      if (isTransientFirestoreNetworkError(error)) {
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          continue;
        }
        profile = fallbackProfile;
        break;
      }
      handleFirestoreError(error, step, `users/${user.uid}`);
    }
  }

  let isAdmin =
    Boolean(user.emailVerified) &&
    user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  if (!isAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      isAdmin = adminSnap.exists();
    } catch {
      isAdmin = false;
    }
  }

  return { profile, isAdmin };
}

export async function deleteMyAccountAndData(
  user: User,
  ownedStalls: Stall[]
): Promise<void> {
  // 1. Clean up and release every stall currently owned by this user while ownerId still matches.
  const myOwnedStalls = ownedStalls.filter((s) => s.ownerId === user.uid);
  for (const stall of myOwnedStalls) {
    await cleanupStallSubcollections(stall.id);

    try {
      const assignSnap = await getDocs(
        query(
          collection(db, 'staffAssignments'),
          where('ownerId', '==', user.uid),
          where('stallId', '==', stall.id)
        )
      );
      const refs = assignSnap.docs.map((d) => d.ref);
      for (let i = 0; i < refs.length; i += 450) {
        const batch = writeBatch(db);
        refs.slice(i, i + 450).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
    } catch {
      // Best-effort cleanup
    }

    const stallRef = doc(db, 'stalls', stall.id);
    const createdAtVal =
      stall.createdAt instanceof Timestamp
        ? stall.createdAt
        : serverTimestamp();
    try {
      await setDoc(
        stallRef,
        buildCleanAvailableStallPayload(stall.stallNumber, createdAtVal)
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stalls/${stall.id}`);
    }
  }

  // 2. Remove staff assignments linked to this user's email.
  const cleanEmail = user.email?.trim().toLowerCase() || '';
  if (cleanEmail) {
    try {
      const emailSnap = await getDocs(
        query(
          collection(db, 'staffAssignments'),
          where('email', '==', cleanEmail)
        )
      );
      const refs = emailSnap.docs.map((d) => d.ref);
      for (let i = 0; i < refs.length; i += 450) {
        const batch = writeBatch(db);
        refs.slice(i, i + 450).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
    } catch {
      // Best-effort cleanup
    }
  }

  // 3. Delete the user's profile document.
  try {
    await deleteDoc(doc(db, 'users', user.uid));
  } catch {
    // Continue to delete Firebase Auth account even if profile doc was already removed.
  }

  // 4. Delete the Firebase Auth account (re-authenticate once if Firebase requires recent login).
  try {
    await deleteUser(user);
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/requires-recent-login') {
      await reauthenticateWithPopup(user, googleProvider);
      await deleteUser(user);
      return;
    }
    throw err;
  }
}

export async function updateUserPhone(uid: string, phone: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      phone: phone.trim().slice(0, 30),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function saveUserAgeVerification(
  uid: string,
  birthDate: string
): Promise<{ birthDate: string; isAdultVerified: boolean; age: number }> {
  const age = calculateAgeFromBirthDate(birthDate);
  if (age === null) {
    throw new Error('Ingresa una fecha de nacimiento válida.');
  }
  const isAdultVerified = age >= 18;
  try {
    await updateDoc(doc(db, 'users', uid), {
      birthDate,
      isAdultVerified,
      ageVerifiedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
  return { birthDate, isAdultVerified, age };
}

export async function updateUserIdentityProfile(
  uid: string,
  params: {
    displayName: string;
    customPhotoUrl?: string;
    ownerBio?: string;
    dpiNumber?: string;
    dpiDocumentUrl?: string;
    previousDpiNumber?: string;
    previousDpiDocumentUrl?: string;
    previousStatus?: IdentityVerificationStatus;
  }
): Promise<Partial<UserProfile>> {
  const cleanName = params.displayName.trim().slice(0, 120);
  if (cleanName.length < 2) {
    throw new Error('Ingresa un nombre válido (mínimo 2 caracteres).');
  }
  const cleanBio = (params.ownerBio || '').trim().slice(0, 240);
  const cleanPhoto = (params.customPhotoUrl || '').trim();
  if (cleanPhoto.length > 65000) {
    throw new Error('La foto de perfil es muy pesada. Elige otra imagen.');
  }
  const cleanDpi = (params.dpiNumber || '')
    .replace(/[^0-9 \-]/g, '')
    .trim()
    .slice(0, 20);
  const cleanDpiDoc = (params.dpiDocumentUrl || '').trim();
  if (cleanDpiDoc.length > 65000) {
    throw new Error('La imagen del documento es muy pesada. Elige otra foto.');
  }

  const prevDpi = (params.previousDpiNumber || '').trim();
  const prevDoc = (params.previousDpiDocumentUrl || '').trim();
  const dpiChanged = cleanDpi !== prevDpi || cleanDpiDoc !== prevDoc;
  const hasDpiData = cleanDpi.length > 0 || cleanDpiDoc.length > 0;

  const payload: Record<string, unknown> = {
    displayName: cleanName,
    customPhotoUrl: cleanPhoto,
    ownerBio: cleanBio,
    updatedAt: serverTimestamp(),
  };

  const localPatch: Partial<UserProfile> = {
    displayName: cleanName,
    customPhotoUrl: cleanPhoto,
    ownerBio: cleanBio,
  };

  if (dpiChanged) {
    payload.dpiNumber = cleanDpi;
    payload.dpiDocumentUrl = cleanDpiDoc;
    localPatch.dpiNumber = cleanDpi;
    localPatch.dpiDocumentUrl = cleanDpiDoc;
    if (hasDpiData) {
      payload.identityStatus = 'pending';
      payload.identitySubmittedAt = serverTimestamp();
      localPatch.identityStatus = 'pending';
    } else {
      payload.identityStatus = 'none';
      localPatch.identityStatus = 'none';
    }
  } else if (
    hasDpiData &&
    (!params.previousStatus || params.previousStatus === 'none')
  ) {
    payload.identityStatus = 'pending';
    payload.identitySubmittedAt = serverTimestamp();
    localPatch.identityStatus = 'pending';
  }

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
  return localPatch;
}

export async function updateUserPreferences(
  uid: string,
  params: {
    savedAddresses: SavedAddress[];
    defaultAddressId: string;
    contactHoursStart: string;
    contactHoursEnd: string;
    deliveryNotesPreference: string;
  }
): Promise<Partial<UserProfile>> {
  const sanitizedAddresses: SavedAddress[] = params.savedAddresses
    .slice(0, 5)
    .map((addr, idx) => ({
      id: (addr.id || `addr-${Date.now()}-${idx}`).slice(0, 60),
      label: addr.label.trim().slice(0, 40),
      address: addr.address.trim().slice(0, 200),
      reference: (addr.reference || '').trim().slice(0, 160),
    }))
    .filter((addr) => addr.label.length >= 1 && addr.address.length >= 4);

  const validDefaultId = sanitizedAddresses.some(
    (a) => a.id === params.defaultAddressId
  )
    ? params.defaultAddressId
    : sanitizedAddresses[0]?.id || '';

  const timeRegex = /^([0-9]{2}:[0-9]{2})?$/;
  const cleanStart = timeRegex.test(params.contactHoursStart.trim())
    ? params.contactHoursStart.trim()
    : '';
  const cleanEnd = timeRegex.test(params.contactHoursEnd.trim())
    ? params.contactHoursEnd.trim()
    : '';
  const cleanNotes = params.deliveryNotesPreference.trim().slice(0, 200);

  const patch = {
    savedAddresses: sanitizedAddresses,
    defaultAddressId: validDefaultId,
    contactHoursStart: cleanStart,
    contactHoursEnd: cleanEnd,
    deliveryNotesPreference: cleanNotes,
  };

  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
  return patch;
}

export function subscribeUsersWithIdentityAdmin(
  onUpdate: (users: UserProfile[]) => void
): Unsubscribe {
  const path = 'users';
  const q = query(
    collection(db, path),
    where('identityStatus', 'in', ['pending', 'verified', 'rejected']),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as UserProfile);
      items.sort((a, b) => {
        if (a.identityStatus === 'pending' && b.identityStatus !== 'pending') return -1;
        if (a.identityStatus !== 'pending' && b.identityStatus === 'pending') return 1;
        return (
          (b.identitySubmittedAt?.toMillis() || 0) -
          (a.identitySubmittedAt?.toMillis() || 0)
        );
      });
      onUpdate(items);
    },
    (error) => {
      if (isTransientFirestoreNetworkError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function adminReviewUserIdentity(
  uid: string,
  decision: 'verified' | 'rejected',
  note: string
): Promise<void> {
  const cleanNote = note.trim().slice(0, 200);
  try {
    await updateDoc(doc(db, 'users', uid), {
      identityStatus: decision,
      identityNote:
        cleanNote ||
        (decision === 'verified'
          ? 'Identidad verificada por administración.'
          : 'Documento ilegible o datos incompletos.'),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export function subscribeStalls(
  onUpdate: (stalls: Stall[]) => void
): Unsubscribe {
  const path = 'stalls';
  const q = query(
    collection(db, path),
    where('isPublicListing', '==', true),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Stall, 'id'>),
      }));
      items.sort((a, b) => a.stallNumber - b.stallNumber);
      onUpdate(items);
    },
    (error) => {
      if (isTransientFirestoreNetworkError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeStallProducts(
  stallId: string,
  onUpdate: (products: Product[]) => void
): Unsubscribe {
  const path = `stalls/${stallId}/products`;
  const q = collection(db, path);
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Product, 'id'>),
      }));
      items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      onUpdate(items);
    },
    (error) => {
      if (isTransientFirestoreNetworkError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeCustomerOrders(
  customerId: string,
  onUpdate: (orders: Order[]) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(
    collection(db, path),
    where('customerId', '==', customerId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Order, 'id'>),
      }));
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      onUpdate(items);
    },
    (error) => {
      if (isTransientFirestoreNetworkError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeOwnerOrders(
  ownerId: string,
  onUpdate: (orders: Order[]) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(
    collection(db, path),
    where('stallOwnerId', '==', ownerId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Order, 'id'>),
      }));
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      onUpdate(items);
    },
    (error) => {
      if (isTransientFirestoreNetworkError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeStallOrders(
  stallId: string,
  onUpdate: (orders: Order[]) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(
    collection(db, path),
    where('stallId', '==', stallId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Order, 'id'>),
      }));
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      onUpdate(items);
    },
    (error) => {
      if (isTransientFirestoreNetworkError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserPayments(
  payerId: string,
  onUpdate: (payments: ZigiPayment[]) => void
): Unsubscribe {
  const path = 'payments';
  const q = query(
    collection(db, path),
    where('payerId', '==', payerId),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ZigiPayment, 'id'>),
      }));
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeAllPaymentsAdmin(
  onUpdate: (payments: ZigiPayment[]) => void
): Unsubscribe {
  const path = 'payments';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ZigiPayment, 'id'>),
      }));
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function getStallPrivateContact(
  stallId: string
): Promise<StallPrivateContact | null> {
  const path = `stalls/${stallId}/private/contact`;
  try {
    const snap = await getDoc(doc(db, 'stalls', stallId, 'private', 'contact'));
    return snap.exists() ? (snap.data() as StallPrivateContact) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function evaluateCustomBusinessRental(params: {
  businessName: string;
  customCategory: string;
  address: string;
  businessDetails?: string;
}): Promise<RentalEvaluation> {
  const response = await fetch('/api/evaluate-rental', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await response.json()) as Partial<RentalEvaluation> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      data.error || 'No se pudo evaluar la tarifa con inteligencia artificial.'
    );
  }
  return data as RentalEvaluation;
}

export async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function normalizeReceiptRefKey(reference: string): string {
  const cleaned = reference
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 60);
  return cleaned.length >= 2 ? `ref_${cleaned}` : '';
}

async function assertNoDuplicateReceiptKeys(keys: string[]): Promise<void> {
  const uniqueKeys = Array.from(new Set(keys.filter(Boolean)));
  for (const key of uniqueKeys) {
    try {
      const snap = await getDoc(doc(db, 'usedReceipts', key));
      if (snap.exists()) {
        throw new Error(
          key.startsWith('img_')
            ? 'Esta captura de comprobante ya fue utilizada anteriormente. Sube un comprobante nuevo y único.'
            : 'Este número de referencia Zigi ya fue registrado en otro pago. No se permiten comprobantes repetidos.'
        );
      }
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('ya fue utilizada') ||
          error.message.includes('ya fue registrado'))
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, `usedReceipts/${key}`);
    }
  }
}

export async function verifyZigiPaymentWithAI(params: {
  receiptDataUrl: string;
  expectedAmount: number;
  enteredReference: string;
  stallNumber: number;
  paymentKind: 'initial_rental' | 'monthly_renewal';
}): Promise<ReceiptVerificationResult> {
  const response = await fetch('/api/verify-zigi-payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await response.json()) as Partial<ReceiptVerificationResult> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      data.error || 'No se pudo verificar el comprobante Zigi en el servidor.'
    );
  }
  return {
    isValid: Boolean(data.isValid),
    reason: String(data.reason || ''),
    detectedAmount: Number(data.detectedAmount) || 0,
    detectedRecipient: String(data.detectedRecipient || ''),
    detectedReference: String(data.detectedReference || ''),
  };
}

export async function submitRentalRequest(params: {
  stall: Stall;
  user: User;
  businessName: string;
  managerName: string;
  phone: string;
  address: string;
  businessType: RentableBusinessType;
  customCategory: string;
  evaluatedMonthlyFee?: number;
  microBillingOption?: MicroBillingOption;
  zigiReference: string;
  receiptUrl: string;
  receiptAnalysisUrl: string;
  receiptHash: string;
}): Promise<ReceiptVerificationResult> {
  const {
    stall,
    user,
    businessName,
    managerName,
    phone,
    address,
    businessType,
    customCategory,
    evaluatedMonthlyFee,
    microBillingOption,
    zigiReference,
    receiptUrl,
    receiptAnalysisUrl,
    receiptHash,
  } = params;

  assertAllowedCommercialContent([businessName, customCategory]);

  if (!receiptUrl || receiptUrl.length < 50 || !receiptAnalysisUrl) {
    throw new Error(
      'Debes adjuntar la captura de pantalla de tu comprobante Zigi para liberar la casilla.'
    );
  }
  if (!/^[a-f0-9]{64}$/.test(receiptHash)) {
    throw new Error(
      'No se pudo generar la huella de verificación del comprobante. Vuelve a seleccionarlo.'
    );
  }

  const enteredRefKey = normalizeReceiptRefKey(zigiReference);
  if (!enteredRefKey) {
    throw new Error('Ingresa un número de referencia o boleta Zigi válido.');
  }

  const imgKey = `img_${receiptHash}`;

  // 1. Pre-check duplicate image hash or reference before AI call
  await assertNoDuplicateReceiptKeys([imgKey, enteredRefKey]);

  const monthlyFee =
    businessType === 'otro' &&
    typeof evaluatedMonthlyFee === 'number' &&
    evaluatedMonthlyFee >= 150 &&
    evaluatedMonthlyFee <= 1400
      ? Math.round(evaluatedMonthlyFee)
      : BUSINESS_PLANS[businessType].monthlyFee;

  const microOption =
    businessType === 'ambulante'
      ? MICRO_BUSINESS_BILLING_OPTIONS[microBillingOption || 'impulso']
      : null;
  const paymentAmount = microOption ? microOption.amount : monthlyFee;
  const durationDays = microOption ? microOption.durationDays : 30;

  // 2. Verify receipt authenticity, amount, recipient & reference via Gemini Vision
  const verification = await verifyZigiPaymentWithAI({
    receiptDataUrl: receiptAnalysisUrl,
    expectedAmount: paymentAmount,
    enteredReference: zigiReference.trim(),
    stallNumber: stall.stallNumber,
    paymentKind: 'initial_rental',
  });

  if (!verification.isValid) {
    throw new Error(
      verification.reason ||
        'El pago Zigi no es válido. La casilla permanecerá bloqueada hasta que el pago se realice correctamente.'
    );
  }

  // 3. Also guard detected reference printed on the image against duplicates
  const detectedRefKey = normalizeReceiptRefKey(verification.detectedReference);
  const lockKeys = [imgKey, enteredRefKey];
  if (
    detectedRefKey &&
    detectedRefKey !== enteredRefKey &&
    detectedRefKey.length >= 8
  ) {
    lockKeys.push(detectedRefKey);
    await assertNoDuplicateReceiptKeys([detectedRefKey]);
  }

  const cleanBizName = businessName.trim().slice(0, 100);
  const cleanCustom =
    businessType === 'otro'
      ? customCategory.trim().slice(0, 60) || 'Varios'
      : '';
  const paymentRef = doc(collection(db, 'payments'));
  const nextDue = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

  const batch = writeBatch(db);

  batch.update(doc(db, 'stalls', stall.id), {
    occupancyStatus: 'occupied',
    subscriptionStatus: 'active',
    ownerId: user.uid,
    businessName: cleanBizName,
    businessType,
    customCategory: cleanCustom,
    monthlyFee,
    publicZone: address.trim().slice(0, 100),
    storeQrUrl: '',
    storeQrCaption: '',
    qrToken: generateUniqueQrToken(stall.stallNumber),
    isOpen: true,
    lastPaymentId: paymentRef.id,
    activatedAt: serverTimestamp(),
    nextPaymentDueAt: Timestamp.fromDate(nextDue),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'stalls', stall.id, 'private', 'contact'), {
    stallId: stall.id,
    ownerId: user.uid,
    managerName: managerName.trim().slice(0, 100),
    phone: phone.trim().slice(0, 30),
    address: address.trim().slice(0, 240),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(paymentRef, {
    stallId: stall.id,
    stallNumber: stall.stallNumber,
    businessName: cleanBizName,
    payerId: user.uid,
    payerEmail: user.email || '',
    businessType,
    amount: paymentAmount,
    paymentKind: 'initial_rental',
    zigiReference: zigiReference.trim().slice(0, 80),
    receiptUrl: receiptUrl.slice(0, 65000),
    receiptHash,
    status: 'approved',
    adminNote: (
      verification.reason ||
      (microOption
        ? `${microOption.label} (${microOption.periodLabel}) verificado automáticamente`
        : 'Pago Zigi verificado automáticamente y casilla liberada')
    ).slice(0, 240),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const key of Array.from(new Set(lockKeys))) {
    batch.set(doc(db, 'usedReceipts', key), {
      receiptKey: key,
      kind: key.startsWith('img_') ? 'image_hash' : 'reference',
      payerId: user.uid,
      stallId: stall.id,
      paymentId: paymentRef.id,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return verification;
  } catch (error) {
    await assertNoDuplicateReceiptKeys(lockKeys);
    handleFirestoreError(error, OperationType.WRITE, `stalls/${stall.id}`);
  }
}

export async function submitRenewalPayment(params: {
  stall: Stall;
  user: User;
  microBillingOption?: MicroBillingOption;
  zigiReference: string;
  receiptUrl: string;
  receiptAnalysisUrl: string;
  receiptHash: string;
}): Promise<ReceiptVerificationResult> {
  const {
    stall,
    user,
    microBillingOption,
    zigiReference,
    receiptUrl,
    receiptAnalysisUrl,
    receiptHash,
  } = params;

  if (!receiptUrl || receiptUrl.length < 50 || !receiptAnalysisUrl) {
    throw new Error(
      'Debes adjuntar la captura de pantalla de tu comprobante Zigi para renovar la casilla.'
    );
  }
  if (!/^[a-f0-9]{64}$/.test(receiptHash)) {
    throw new Error(
      'No se pudo generar la huella de verificación del comprobante. Vuelve a seleccionarlo.'
    );
  }

  const enteredRefKey = normalizeReceiptRefKey(zigiReference);
  if (!enteredRefKey) {
    throw new Error('Ingresa un número de referencia o boleta Zigi válido.');
  }

  const imgKey = `img_${receiptHash}`;
  await assertNoDuplicateReceiptKeys([imgKey, enteredRefKey]);

  const bizType: RentableBusinessType =
    stall.businessType === 'none' ? 'tienda' : stall.businessType;
  const microOption =
    bizType === 'ambulante'
      ? MICRO_BUSINESS_BILLING_OPTIONS[microBillingOption || 'mensual']
      : null;
  const amount = microOption
    ? microOption.amount
    : stall.monthlyFee > 0
      ? stall.monthlyFee
      : BUSINESS_PLANS[bizType].monthlyFee;
  const durationDays = microOption ? microOption.durationDays : 30;

  const verification = await verifyZigiPaymentWithAI({
    receiptDataUrl: receiptAnalysisUrl,
    expectedAmount: amount,
    enteredReference: zigiReference.trim(),
    stallNumber: stall.stallNumber,
    paymentKind: 'monthly_renewal',
  });

  if (!verification.isValid) {
    throw new Error(
      verification.reason ||
        'El pago Zigi de renovación no es válido. Verifica el monto exacto y el comprobante.'
    );
  }

  const detectedRefKey = normalizeReceiptRefKey(verification.detectedReference);
  const lockKeys = [imgKey, enteredRefKey];
  if (
    detectedRefKey &&
    detectedRefKey !== enteredRefKey &&
    detectedRefKey.length >= 8
  ) {
    lockKeys.push(detectedRefKey);
    await assertNoDuplicateReceiptKeys([detectedRefKey]);
  }

  const paymentRef = doc(collection(db, 'payments'));
  const baseDate =
    stall.nextPaymentDueAt && stall.nextPaymentDueAt.toMillis() > Date.now()
      ? stall.nextPaymentDueAt.toDate()
      : new Date();
  const nextDue = new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

  const batch = writeBatch(db);

  batch.update(doc(db, 'stalls', stall.id), {
    subscriptionStatus: 'active',
    isOpen: true,
    lastPaymentId: paymentRef.id,
    nextPaymentDueAt: Timestamp.fromDate(nextDue),
    updatedAt: serverTimestamp(),
  });

  batch.set(paymentRef, {
    stallId: stall.id,
    stallNumber: stall.stallNumber,
    businessName: stall.businessName || `Casilla #${stall.stallNumber}`,
    payerId: user.uid,
    payerEmail: user.email || '',
    businessType: bizType,
    amount,
    paymentKind: 'monthly_renewal',
    zigiReference: zigiReference.trim().slice(0, 80),
    receiptUrl: receiptUrl.slice(0, 65000),
    receiptHash,
    status: 'approved',
    adminNote: (
      verification.reason ||
      (microOption
        ? `Renovación ${microOption.label} verificada (+${durationDays}d)`
        : 'Renovación Zigi verificada automáticamente (+30d)')
    ).slice(0, 240),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const key of Array.from(new Set(lockKeys))) {
    batch.set(doc(db, 'usedReceipts', key), {
      receiptKey: key,
      kind: key.startsWith('img_') ? 'image_hash' : 'reference',
      payerId: user.uid,
      stallId: stall.id,
      paymentId: paymentRef.id,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return verification;
  } catch (error) {
    await assertNoDuplicateReceiptKeys(lockKeys);
    handleFirestoreError(error, OperationType.WRITE, `payments/${paymentRef.id}`);
  }
}

export async function updateStallSettings(
  stallId: string,
  patch: Partial<
    Pick<
      Stall,
      | 'businessName'
      | 'customCategory'
      | 'logoUrl'
      | 'isOpen'
      | 'scheduleText'
      | 'deliveryType'
      | 'deliveryFee'
      | 'deliveryWorkersCount'
      | 'allowPickup'
      | 'minOrderAmount'
      | 'coverageZones'
      | 'estimatedDeliveryText'
      | 'paymentMethods'
      | 'paymentQrs'
      | 'bankAccounts'
      | 'themeColor'
      | 'accentColor'
      | 'textColor'
      | 'publicZone'
      | 'storeQrUrl'
      | 'storeQrCaption'
      | 'qrToken'
      | 'inventoryReviewFrequency'
      | 'hasActivePromotions'
      | 'searchKeywords'
    >
  >
): Promise<void> {
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  assertAllowedCommercialContent([
    patch.businessName,
    patch.customCategory,
    patch.searchKeywords,
    patch.storeQrCaption,
  ]);

  if (patch.businessName !== undefined)
    cleanPatch.businessName = patch.businessName.trim().slice(0, 100);
  if (patch.customCategory !== undefined)
    cleanPatch.customCategory = patch.customCategory.trim().slice(0, 60);
  if (patch.logoUrl !== undefined)
    cleanPatch.logoUrl = patch.logoUrl.slice(0, 65000);
  if (patch.isOpen !== undefined) cleanPatch.isOpen = patch.isOpen;
  if (patch.scheduleText !== undefined)
    cleanPatch.scheduleText = patch.scheduleText.trim().slice(0, 120);
  if (patch.deliveryType !== undefined)
    cleanPatch.deliveryType = patch.deliveryType;
  if (patch.deliveryFee !== undefined)
    cleanPatch.deliveryFee = Math.max(0, Math.min(1000, Number(patch.deliveryFee) || 0));
  if (patch.deliveryWorkersCount !== undefined)
    cleanPatch.deliveryWorkersCount = Math.max(
      0,
      Math.min(200, Math.round(Number(patch.deliveryWorkersCount) || 0))
    );
  if (patch.allowPickup !== undefined)
    cleanPatch.allowPickup = Boolean(patch.allowPickup);
  if (patch.minOrderAmount !== undefined)
    cleanPatch.minOrderAmount = Math.max(
      0,
      Math.min(100000, Number((Number(patch.minOrderAmount) || 0).toFixed(2)))
    );
  if (patch.coverageZones !== undefined)
    cleanPatch.coverageZones = patch.coverageZones.trim().slice(0, 200);
  if (patch.estimatedDeliveryText !== undefined)
    cleanPatch.estimatedDeliveryText = patch.estimatedDeliveryText.trim().slice(0, 60);
  if (patch.paymentMethods !== undefined) {
    cleanPatch.paymentMethods = Array.from(
      new Set(
        patch.paymentMethods
          .map((m) => m.trim().slice(0, 50))
          .filter((m) => m.length > 0)
      )
    ).slice(0, 10);
  }
  if (patch.paymentQrs !== undefined) {
    cleanPatch.paymentQrs = patch.paymentQrs
      .filter((qr) => qr.provider.trim().length > 0 && qr.imageUrl.length > 0)
      .slice(0, 4)
      .map((qr, idx) => ({
        id: (qr.id || `qr-${idx + 1}`).slice(0, 60),
        provider: qr.provider.trim().slice(0, 40),
        alias: (qr.alias || '').trim().slice(0, 80),
        imageUrl: qr.imageUrl.slice(0, 65000),
        instructions: (qr.instructions || '').trim().slice(0, 160),
      }));
  }
  if (patch.bankAccounts !== undefined) {
    cleanPatch.bankAccounts = patch.bankAccounts
      .filter(
        (acc) =>
          acc.bankName.trim().length > 0 &&
          acc.accountNumber.trim().length > 0 &&
          acc.accountHolder.trim().length > 0
      )
      .slice(0, 4)
      .map((acc, idx) => ({
        id: (acc.id || `bank-${idx + 1}`).slice(0, 60),
        bankName: acc.bankName.trim().slice(0, 60),
        accountType: (acc.accountType || 'Monetaria').trim().slice(0, 30),
        accountNumber: acc.accountNumber.trim().slice(0, 50),
        accountHolder: acc.accountHolder.trim().slice(0, 100),
        notes: (acc.notes || '').trim().slice(0, 160),
      }));
  }
  if (patch.themeColor !== undefined)
    cleanPatch.themeColor = patch.themeColor.slice(0, 20);
  if (patch.accentColor !== undefined)
    cleanPatch.accentColor = patch.accentColor.slice(0, 20);
  if (patch.textColor !== undefined)
    cleanPatch.textColor = patch.textColor.slice(0, 20);
  if (patch.publicZone !== undefined)
    cleanPatch.publicZone = patch.publicZone.trim().slice(0, 100);
  if (patch.storeQrUrl !== undefined)
    cleanPatch.storeQrUrl = patch.storeQrUrl.slice(0, 65000);
  if (patch.storeQrCaption !== undefined)
    cleanPatch.storeQrCaption = patch.storeQrCaption.trim().slice(0, 120);
  if (patch.qrToken !== undefined) {
    cleanPatch.qrToken = patch.qrToken
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 60);
  }
  if (patch.inventoryReviewFrequency !== undefined) {
    cleanPatch.inventoryReviewFrequency = patch.inventoryReviewFrequency;
    if (patch.inventoryReviewFrequency === 'none') {
      cleanPatch.nextInventoryReviewDueAt = null;
    } else {
      const days = patch.inventoryReviewFrequency === 'biweekly' ? 15 : 30;
      cleanPatch.nextInventoryReviewDueAt = Timestamp.fromDate(
        new Date(Date.now() + days * 24 * 60 * 60 * 1000)
      );
    }
  }
  if (patch.hasActivePromotions !== undefined)
    cleanPatch.hasActivePromotions = Boolean(patch.hasActivePromotions);
  if (patch.searchKeywords !== undefined)
    cleanPatch.searchKeywords = patch.searchKeywords.trim().slice(0, 400);

  try {
    await updateDoc(doc(db, 'stalls', stallId), cleanPatch);
  } catch (error) {
    logStallWriteFailure('updateStallSettings', stallId, error, Object.keys(cleanPatch));
    handleFirestoreError(error, OperationType.UPDATE, `stalls/${stallId}`);
  }
}

export async function syncStallSuspension(stallId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'stalls', stallId), {
      subscriptionStatus: 'suspended',
      isOpen: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    logStallWriteFailure('syncStallSuspension', stallId, error, [
      'subscriptionStatus',
      'isOpen',
      'updatedAt',
    ]);
    handleFirestoreError(error, OperationType.UPDATE, `stalls/${stallId}`);
  }
}

export async function upsertProduct(params: {
  stallId: string;
  ownerId: string;
  productId?: string;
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
}): Promise<void> {
  const {
    stallId,
    ownerId,
    productId,
    name,
    presentation,
    category = '',
    variantsText = '',
    price,
    costPrice = 0,
    stock = 0,
    minStock = 3,
    imageUrl,
    available,
    ageRestriction,
  } = params;

  const cleanName = name.trim().slice(0, 100);
  const cleanPres = presentation.trim().slice(0, 80);
  const cleanCat = category.trim().slice(0, 60);
  const cleanVar = variantsText.trim().slice(0, 160);
  assertAllowedCommercialContent([cleanName, cleanPres, cleanCat, cleanVar]);
  const resolvedAgeRestriction: ProductAgeRestriction =
    ageRestriction === '18+' || ageRestriction === 'all' ? ageRestriction : 'all';
  const cleanPrice = Math.max(0.01, Math.min(100000, Number(price) || 1));
  const cleanCost = Math.max(0, Math.min(100000, Number(costPrice) || 0));
  const cleanStock = Math.max(0, Math.min(1000000, Math.round(Number(stock) || 0)));
  const cleanMinStock = Math.max(0, Math.min(100000, Math.round(Number(minStock) || 0)));
  const cleanImg = imageUrl.slice(0, 65000);

  if (productId) {
    const ref = doc(db, 'stalls', stallId, 'products', productId);
    try {
      await updateDoc(ref, {
        name: cleanName,
        presentation: cleanPres,
        category: cleanCat,
        variantsText: cleanVar,
        price: cleanPrice,
        costPrice: cleanCost,
        stock: cleanStock,
        minStock: cleanMinStock,
        imageUrl: cleanImg,
        available,
        ageRestriction: resolvedAgeRestriction,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `stalls/${stallId}/products/${productId}`
      );
    }
  } else {
    const ref = doc(collection(db, 'stalls', stallId, 'products'));
    try {
      await setDoc(ref, {
        stallId,
        ownerId,
        name: cleanName,
        presentation: cleanPres,
        category: cleanCat,
        variantsText: cleanVar,
        price: cleanPrice,
        costPrice: cleanCost,
        stock: cleanStock,
        minStock: cleanMinStock,
        imageUrl: cleanImg,
        available,
        ageRestriction: resolvedAgeRestriction,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `stalls/${stallId}/products`
      );
    }
  }
}

export async function quickUpdateProductStock(
  stallId: string,
  productId: string,
  nextStock: number
): Promise<void> {
  const safeStock = Math.max(0, Math.min(1000000, Math.round(nextStock)));
  try {
    await updateDoc(doc(db, 'stalls', stallId, 'products', productId), {
      stock: safeStock,
      available: safeStock > 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `stalls/${stallId}/products/${productId}`
    );
  }
}

export async function completeInventoryReviewBatch(params: {
  stallId: string;
  frequency: InventoryReviewFrequency;
  updates: Array<{ productId: string; stock: number }>;
}): Promise<void> {
  const { stallId, frequency, updates } = params;
  const CHUNK_SIZE = 450;

  const effectiveFreq: InventoryReviewFrequency =
    frequency === 'none' ? 'biweekly' : frequency;
  const days = effectiveFreq === 'biweekly' ? 15 : 30;
  const nextDue = Timestamp.fromDate(
    new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  );

  try {
    for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
      const slice = updates.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of slice) {
        const safeStock = Math.max(0, Math.min(1000000, Math.round(item.stock)));
        batch.update(doc(db, 'stalls', stallId, 'products', item.productId), {
          stock: safeStock,
          available: safeStock > 0,
          updatedAt: serverTimestamp(),
        });
      }
      const isLastChunk = i + CHUNK_SIZE >= updates.length;
      if (isLastChunk) {
        batch.update(doc(db, 'stalls', stallId), {
          inventoryReviewFrequency: effectiveFreq,
          lastInventoryReviewAt: serverTimestamp(),
          nextInventoryReviewDueAt: nextDue,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    if (updates.length === 0) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'stalls', stallId), {
        inventoryReviewFrequency: effectiveFreq,
        lastInventoryReviewAt: serverTimestamp(),
        nextInventoryReviewDueAt: nextDue,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stalls/${stallId}`);
  }
}

export async function deleteProduct(
  stallId: string,
  productId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stalls', stallId, 'products', productId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `stalls/${stallId}/products/${productId}`
    );
  }
}

// --- Per-Stall Owner Security PIN & Staff Roles ---

export async function getStallSecurityConfig(
  stallId: string
): Promise<StallSecurityConfig | null> {
  const path = `stalls/${stallId}/private/security`;
  try {
    const snap = await getDoc(doc(db, 'stalls', stallId, 'private', 'security'));
    return snap.exists() ? (snap.data() as StallSecurityConfig) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveOwnerSecurityPin(params: {
  stallId: string;
  ownerId: string;
  ownerPinHash: string;
  alreadyExists: boolean;
}): Promise<void> {
  const { stallId, ownerId, ownerPinHash, alreadyExists } = params;
  const ref = doc(db, 'stalls', stallId, 'private', 'security');
  try {
    if (alreadyExists) {
      await updateDoc(ref, {
        ownerPinHash,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        stallId,
        ownerId,
        ownerPinHash,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      alreadyExists ? OperationType.UPDATE : OperationType.CREATE,
      `stalls/${stallId}/private/security`
    );
  }
}

export function subscribeStallStaff(
  stallId: string,
  onUpdate: (staff: StallStaffMember[]) => void
): Unsubscribe {
  const path = `stalls/${stallId}/staff`;
  const q = query(collection(db, path), limit(60));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StallStaffMember, 'id'>),
      }));
      items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserStaffAssignments(
  email: string,
  onUpdate: (assignments: StaffAssignment[]) => void
): Unsubscribe {
  const cleanEmail = normalizeStaffEmail(email);
  if (!cleanEmail) {
    onUpdate([]);
    return () => {};
  }
  const path = 'staffAssignments';
  const q = query(
    collection(db, path),
    where('email', '==', cleanEmail),
    where('active', '==', true),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StaffAssignment, 'id'>),
      }));
      onUpdate(items);
    },
    (error) => {
      if (isTransientFirestoreNetworkError(error)) return;
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertStaffMember(params: {
  stallId: string;
  ownerId: string;
  staffId?: string;
  name: string;
  email?: string;
  previousEmail?: string;
  ownerEmail?: string;
  role: StaffRole;
  pinHash: string;
  active: boolean;
}): Promise<void> {
  const {
    stallId,
    ownerId,
    staffId,
    name,
    email,
    previousEmail,
    ownerEmail,
    role,
    pinHash,
    active,
  } = params;
  const cleanName = name.trim().slice(0, 100);
  const cleanEmail = normalizeStaffEmail(email);
  const cleanPrevEmail = normalizeStaffEmail(previousEmail);
  const cleanOwnerEmail = normalizeStaffEmail(ownerEmail);

  if (cleanEmail) {
    if (!isValidGmailAddress(cleanEmail)) {
      throw new Error(
        'Ingresa un correo válido de Gmail (ejemplo: empleado@gmail.com).'
      );
    }
    if (cleanOwnerEmail && cleanEmail === cleanOwnerEmail) {
      throw new Error(
        'No puedes asignar tu propio correo de dueño como empleado.'
      );
    }
  }

  const targetStaffRef = staffId
    ? doc(db, 'stalls', stallId, 'staff', staffId)
    : doc(collection(db, 'stalls', stallId, 'staff'));
  const targetStaffId = targetStaffRef.id;
  const batch = writeBatch(db);

  if (staffId) {
    batch.update(targetStaffRef, {
      name: cleanName,
      email: cleanEmail,
      role,
      pinHash,
      active,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(targetStaffRef, {
      stallId,
      ownerId,
      name: cleanName,
      email: cleanEmail,
      role,
      pinHash,
      active,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (cleanPrevEmail && cleanPrevEmail !== cleanEmail) {
    const oldAssignRef = doc(
      db,
      'staffAssignments',
      getStaffAssignmentDocId(stallId, cleanPrevEmail)
    );
    batch.delete(oldAssignRef);
  }

  if (cleanEmail) {
    const assignRef = doc(
      db,
      'staffAssignments',
      getStaffAssignmentDocId(stallId, cleanEmail)
    );
    const existingAssignSnap = await getDoc(assignRef);
    if (existingAssignSnap.exists()) {
      batch.update(assignRef, {
        name: cleanName,
        role,
        active,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(assignRef, {
        stallId,
        ownerId,
        staffId: targetStaffId,
        name: cleanName,
        email: cleanEmail,
        role,
        active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      staffId ? OperationType.UPDATE : OperationType.CREATE,
      staffId ? `stalls/${stallId}/staff/${staffId}` : `stalls/${stallId}/staff`
    );
  }
}

export async function deleteStaffMember(
  stallId: string,
  staffId: string,
  email?: string
): Promise<void> {
  const cleanEmail = normalizeStaffEmail(email);
  const batch = writeBatch(db);
  batch.delete(doc(db, 'stalls', stallId, 'staff', staffId));
  if (cleanEmail && isValidGmailAddress(cleanEmail)) {
    batch.delete(
      doc(db, 'staffAssignments', getStaffAssignmentDocId(stallId, cleanEmail))
    );
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `stalls/${stallId}/staff/${staffId}`
    );
  }
}

// --- Cash Closings (Daily, Biweekly, Monthly) & Expenses ---

export function subscribeCashClosings(
  stallId: string,
  onUpdate: (closings: CashClosing[]) => void
): Unsubscribe {
  const path = `stalls/${stallId}/cashClosings`;
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CashClosing, 'id'>),
      }));
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createCashClosing(params: {
  stallId: string;
  ownerId: string;
  periodType: ClosingPeriodType;
  periodLabel: string;
  openingCash: number;
  appSales: number;
  walkInSales: number;
  expensesTotal: number;
  countedCash: number;
  ordersCount: number;
  closedByName: string;
  closedByRole: string;
  notes: string;
}): Promise<void> {
  const {
    stallId,
    ownerId,
    periodType,
    periodLabel,
    openingCash,
    appSales,
    walkInSales,
    expensesTotal,
    countedCash,
    ordersCount,
    closedByName,
    closedByRole,
    notes,
  } = params;

  const cleanOpening = Math.max(0, Number(openingCash) || 0);
  const cleanApp = Math.max(0, Number(appSales) || 0);
  const cleanWalkIn = Math.max(0, Number(walkInSales) || 0);
  const cleanExpenses = Math.max(0, Number(expensesTotal) || 0);
  const cleanCounted = Math.max(0, Number(countedCash) || 0);

  const totalSales = Number((cleanApp + cleanWalkIn).toFixed(2));
  const expectedCash = Number((cleanOpening + totalSales - cleanExpenses).toFixed(2));
  const difference = Number((cleanCounted - expectedCash).toFixed(2));
  const netBalance = Number((totalSales - cleanExpenses).toFixed(2));

  const ref = doc(collection(db, 'stalls', stallId, 'cashClosings'));
  try {
    await setDoc(ref, {
      stallId,
      ownerId,
      periodType,
      periodLabel: periodLabel.trim().slice(0, 100),
      openingCash: cleanOpening,
      appSales: cleanApp,
      walkInSales: cleanWalkIn,
      totalSales,
      expensesTotal: cleanExpenses,
      expectedCash,
      countedCash: cleanCounted,
      difference,
      netBalance,
      ordersCount: Math.max(0, Math.round(ordersCount)),
      closedByName: closedByName.trim().slice(0, 100) || 'Dueño',
      closedByRole: closedByRole.trim().slice(0, 40) || 'dueño',
      notes: notes.trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `stalls/${stallId}/cashClosings`
    );
  }
}

export async function deleteCashClosing(
  stallId: string,
  closingId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stalls', stallId, 'cashClosings', closingId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `stalls/${stallId}/cashClosings/${closingId}`
    );
  }
}

export function subscribeStallExpenses(
  stallId: string,
  onUpdate: (expenses: StallExpense[]) => void
): Unsubscribe {
  const path = `stalls/${stallId}/expenses`;
  const q = query(collection(db, path), limit(150));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StallExpense, 'id'>),
      }));
      items.sort(
        (a, b) =>
          (b.expenseDate?.toMillis() || 0) - (a.expenseDate?.toMillis() || 0)
      );
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createStallExpense(params: {
  stallId: string;
  ownerId: string;
  concept: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate?: Date;
}): Promise<void> {
  const { stallId, ownerId, concept, category, amount, expenseDate } = params;
  const cleanAmount = Math.max(0.01, Math.min(1000000, Number(amount) || 1));
  const ref = doc(collection(db, 'stalls', stallId, 'expenses'));
  try {
    await setDoc(ref, {
      stallId,
      ownerId,
      concept: concept.trim().slice(0, 120),
      category,
      amount: Number(cleanAmount.toFixed(2)),
      expenseDate: Timestamp.fromDate(expenseDate || new Date()),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `stalls/${stallId}/expenses`
    );
  }
}

export async function deleteStallExpense(
  stallId: string,
  expenseId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stalls', stallId, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `stalls/${stallId}/expenses/${expenseId}`
    );
  }
}

export async function createOrder(params: {
  stall: Stall;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  paymentMethod: string;
  notes: string;
  items: OrderItem[];
  fulfillmentType?: OrderFulfillmentType;
  paymentReceiptUrl?: string;
  paymentReference?: string;
  customerLat?: number;
  customerLng?: number;
  couponCode?: string;
  discountAmount?: number;
  promotionTitle?: string;
}): Promise<string> {
  const {
    stall,
    customerId,
    customerName,
    customerPhone,
    deliveryAddress,
    paymentMethod,
    notes,
    items,
    fulfillmentType = 'delivery',
    paymentReceiptUrl = '',
    paymentReference = '',
    customerLat,
    customerLng,
    couponCode = '',
    discountAmount = 0,
    promotionTitle = '',
  } = params;

  const cleanItems: OrderItem[] = items.slice(0, 30).map((item) => {
    const base: OrderItem = {
      productId: item.productId.slice(0, 128),
      name: item.name.trim().slice(0, 100),
      presentation: item.presentation.trim().slice(0, 80),
      price: Number(item.price),
      quantity: Math.max(1, Math.min(500, Math.round(item.quantity))),
    };
    if (item.variant && item.variant.trim()) {
      base.variant = item.variant.trim().slice(0, 60);
    }
    return base;
  });

  // Aggregate requested quantities per productId to verify stock across variants
  const qtyByProduct = new Map<string, { qty: number; name: string }>();
  for (const item of cleanItems) {
    const prev = qtyByProduct.get(item.productId);
    qtyByProduct.set(item.productId, {
      qty: (prev?.qty || 0) + item.quantity,
      name: item.name,
    });
  }

  let containsRestrictedProduct = false;
  for (const [productId, req] of qtyByProduct.entries()) {
    try {
      const snap = await getDoc(doc(db, 'stalls', stall.id, 'products', productId));
      if (!snap.exists()) continue;
      const prod = snap.data() as Product;
      if (!prod.available) {
        throw new Error(`"${req.name}" ya no está disponible en este momento.`);
      }
      if (typeof prod.stock === 'number' && req.qty > prod.stock) {
        throw new Error(
          `Solo quedan ${prod.stock} unidad(es) disponibles de "${req.name}".`
        );
      }
      if (isProductAgeRestricted(prod)) {
        containsRestrictedProduct = true;
      }
    } catch (err) {
      if (err instanceof Error && (err.message.includes('disponible') || err.message.includes('Solo quedan'))) {
        throw err;
      }
    }
  }

  if (containsRestrictedProduct) {
    const userSnap = await getDoc(doc(db, 'users', customerId));
    const userData = userSnap.exists() ? (userSnap.data() as UserProfile) : null;
    if (userData?.isAdultVerified !== true) {
      throw new Error(
        userData?.isAdultVerified === false
          ? 'Tu cuenta está registrada como menor de 18 años. No puedes comprar alcohol, tabaco ni productos +18.'
          : 'Este pedido incluye productos solo para mayores de 18 años (+18). Verifica tu edad primero.'
      );
    }
  }

  const subtotal = cleanItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );
  const minOrder = typeof stall.minOrderAmount === 'number' ? stall.minOrderAmount : 0;
  if (fulfillmentType === 'delivery' && minOrder > 0 && subtotal + 0.001 < minOrder) {
    throw new Error(
      `El pedido mínimo para envío a domicilio es Q${minOrder.toFixed(2)}.`
    );
  }

  const deliveryFee =
    fulfillmentType === 'pickup'
      ? 0
      : stall.deliveryType === 'paid'
        ? stall.deliveryFee
        : 0;
  const cleanCouponCode = couponCode.trim().toUpperCase().slice(0, 32);
  const cleanPromoTitle = promotionTitle.trim().slice(0, 80);
  const rawDiscount = Number.isFinite(discountAmount) ? Math.max(0, discountAmount) : 0;
  const cleanDiscount = Math.min(subtotal, Number(rawDiscount.toFixed(2)));
  const total = Math.max(0, subtotal - cleanDiscount) + deliveryFee;
  const orderRef = doc(collection(db, 'orders'));

  const cleanReceipt = paymentReceiptUrl.slice(0, 65000);
  const cleanRef = paymentReference.trim().slice(0, 80);
  const proofStatus: OrderPaymentProofStatus =
    cleanReceipt.length > 0 || cleanRef.length > 0 ? 'pending' : 'none';

  const hasValidCoords =
    fulfillmentType === 'delivery' &&
    typeof customerLat === 'number' &&
    typeof customerLng === 'number' &&
    Number.isFinite(customerLat) &&
    Number.isFinite(customerLng) &&
    customerLat >= -90 &&
    customerLat <= 90 &&
    customerLng >= -180 &&
    customerLng <= 180;

  try {
    await setDoc(orderRef, {
      stallId: stall.id,
      stallName: stall.businessName.slice(0, 100),
      stallOwnerId: stall.ownerId,
      customerId,
      customerName: customerName.trim().slice(0, 120),
      customerPhone: customerPhone.trim().slice(0, 30),
      deliveryAddress: deliveryAddress.trim().slice(0, 240),
      paymentMethod: paymentMethod.slice(0, 60),
      notes: notes.trim().slice(0, 300),
      items: cleanItems,
      subtotal: Number(subtotal.toFixed(2)),
      deliveryFee: Number(deliveryFee.toFixed(2)),
      total: Number(total.toFixed(2)),
      ...(cleanCouponCode ? { couponCode: cleanCouponCode } : {}),
      ...(cleanDiscount > 0 ? { discountAmount: cleanDiscount } : {}),
      ...(cleanPromoTitle ? { promotionTitle: cleanPromoTitle } : {}),
      status: 'nueva',
      fulfillmentType,
      ...(cleanReceipt ? { paymentReceiptUrl: cleanReceipt } : {}),
      ...(cleanRef ? { paymentReference: cleanRef } : {}),
      paymentProofStatus: proofStatus,
      inventoryDeducted: false,
      ...(hasValidCoords
        ? {
            customerLat: Number(customerLat.toFixed(6)),
            customerLng: Number(customerLng.toFixed(6)),
          }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return orderRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'orders');
  }
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      ...(status === 'entregada' ? { trackingActive: false } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function updateOrderStatusWithInventory(
  order: Order,
  nextStatus: OrderStatus
): Promise<{ deductedUnits: number }> {
  const shouldDeduct =
    !order.inventoryDeducted &&
    (nextStatus === 'preparando' ||
      nextStatus === 'en_camino' ||
      nextStatus === 'entregada');

  if (!shouldDeduct) {
    await updateOrderStatus(order.id, nextStatus);
    return { deductedUnits: 0 };
  }

  const qtyByProduct = new Map<string, number>();
  for (const item of order.items) {
    if (!item.productId) continue;
    qtyByProduct.set(
      item.productId,
      (qtyByProduct.get(item.productId) || 0) + item.quantity
    );
  }

  const batch = writeBatch(db);
  let deductedUnits = 0;

  for (const [productId, qtyToDeduct] of qtyByProduct.entries()) {
    const prodRef = doc(db, 'stalls', order.stallId, 'products', productId);
    try {
      const snap = await getDoc(prodRef);
      if (!snap.exists()) continue;
      const prod = snap.data() as Product;
      if (typeof prod.stock === 'number') {
        const nextStock = Math.max(0, Math.round(prod.stock - qtyToDeduct));
        const actualDiff = Math.max(0, prod.stock - nextStock);
        deductedUnits += actualDiff;
        batch.update(prodRef, {
          stock: nextStock,
          available: nextStock > 0,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.GET,
        `stalls/${order.stallId}/products/${productId}`
      );
    }
  }

  batch.update(doc(db, 'orders', order.id), {
    status: nextStatus,
    inventoryDeducted: true,
    ...(nextStatus === 'entregada' ? { trackingActive: false } : {}),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { deductedUnits };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}`);
  }
}

export async function reviewOrderPaymentProof(params: {
  orderId: string;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
}): Promise<void> {
  const { orderId, decision, rejectionReason = '' } = params;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      paymentProofStatus: decision,
      paymentRejectionReason:
        decision === 'rejected'
          ? (rejectionReason.trim() || 'Comprobante no legible o monto incorrecto.').slice(
              0,
              200
            )
          : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function cancelOrderAsCustomer(
  orderId: string,
  reason: string
): Promise<void> {
  const cleanReason =
    reason.trim().slice(0, 200) || 'Cancelado por el cliente.';
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: 'cancelada',
      cancelReason: cleanReason,
      cancelledByRole: 'cliente',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function cancelOrderAsOwner(
  order: Order,
  reason: string
): Promise<{ restoredUnits: number }> {
  const cleanReason =
    reason.trim().slice(0, 200) || 'Cancelado por el comercio.';
  const batch = writeBatch(db);
  let restoredUnits = 0;

  if (order.inventoryDeducted) {
    const qtyByProduct = new Map<string, number>();
    for (const item of order.items) {
      if (!item.productId) continue;
      qtyByProduct.set(
        item.productId,
        (qtyByProduct.get(item.productId) || 0) + item.quantity
      );
    }

    for (const [productId, qtyToRestore] of qtyByProduct.entries()) {
      const prodRef = doc(db, 'stalls', order.stallId, 'products', productId);
      try {
        const snap = await getDoc(prodRef);
        if (!snap.exists()) continue;
        const prod = snap.data() as Product;
        if (typeof prod.stock === 'number') {
          const nextStock = Math.min(1000000, Math.round(prod.stock + qtyToRestore));
          restoredUnits += Math.max(0, nextStock - prod.stock);
          batch.update(prodRef, {
            stock: nextStock,
            available: nextStock > 0,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.GET,
          `stalls/${order.stallId}/products/${productId}`
        );
      }
    }
  }

  batch.update(doc(db, 'orders', order.id), {
    status: 'cancelada',
    cancelReason: cleanReason,
    cancelledByRole: 'negocio',
    inventoryDeducted: false,
    trackingActive: false,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { restoredUnits };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}`);
  }
}

export async function submitOrderReview(params: {
  order: Order;
  customerId: string;
  customerName: string;
  rating: number;
  comment: string;
}): Promise<{ ratingAvg: number; ratingCount: number }> {
  const { order, customerId, customerName, rating, comment } = params;
  const safeRating = Math.max(1, Math.min(5, Math.round(rating)));
  const cleanComment = comment.trim().slice(0, 400);
  const cleanName = customerName.trim().slice(0, 100) || 'Cliente';

  const stallRef = doc(db, 'stalls', order.stallId);
  const stallSnap = await getDoc(stallRef);
  const stallData = stallSnap.exists() ? (stallSnap.data() as Stall) : null;
  const prevCount =
    stallData && typeof stallData.ratingCount === 'number'
      ? Math.max(0, stallData.ratingCount)
      : 0;
  const prevAvg =
    stallData && typeof stallData.ratingAvg === 'number'
      ? Math.max(0, Math.min(5, stallData.ratingAvg))
      : 0;
  const nextCount = prevCount + 1;
  const nextAvg = Number(
    ((prevAvg * prevCount + safeRating) / nextCount).toFixed(2)
  );

  const batch = writeBatch(db);
  batch.set(doc(db, 'stalls', order.stallId, 'reviews', order.id), {
    stallId: order.stallId,
    orderId: order.id,
    customerId,
    customerName: cleanName,
    rating: safeRating,
    comment: cleanComment,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'orders', order.id), {
    hasReview: true,
    updatedAt: serverTimestamp(),
  });
  batch.update(stallRef, {
    ratingAvg: nextAvg,
    ratingCount: nextCount,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { ratingAvg: nextAvg, ratingCount: nextCount };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `stalls/${order.stallId}/reviews/${order.id}`
    );
  }
}

export async function fetchStallReviews(
  stallId: string
): Promise<StallReview[]> {
  const path = `stalls/${stallId}/reviews`;
  try {
    const q = query(collection(db, path), limit(25));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<StallReview, 'id'>),
    }));
    items.sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function resubmitOrderPaymentProof(params: {
  orderId: string;
  paymentReceiptUrl: string;
  paymentReference?: string;
}): Promise<void> {
  const { orderId, paymentReceiptUrl, paymentReference = '' } = params;
  if (!paymentReceiptUrl.trim()) {
    throw new Error('Adjunta la nueva captura de tu comprobante de pago.');
  }
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      paymentReceiptUrl: paymentReceiptUrl.slice(0, 65000),
      paymentReference: paymentReference.trim().slice(0, 80),
      paymentProofStatus: 'pending',
      paymentRejectionReason: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export function subscribeOrder(
  orderId: string,
  onUpdate: (order: Order | null) => void
): Unsubscribe {
  const path = `orders/${orderId}`;
  return onSnapshot(
    doc(db, 'orders', orderId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate({
        id: snapshot.id,
        ...(snapshot.data() as Omit<Order, 'id'>),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function updateOrderCustomerLocation(
  orderId: string,
  customerLat: number,
  customerLng: number
): Promise<void> {
  if (
    !Number.isFinite(customerLat) ||
    !Number.isFinite(customerLng) ||
    customerLat < -90 ||
    customerLat > 90 ||
    customerLng < -180 ||
    customerLng > 180
  ) {
    throw new Error('Coordenadas de entrega inválidas.');
  }
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      customerLat: Number(customerLat.toFixed(6)),
      customerLng: Number(customerLng.toFixed(6)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function updateOrderDeliveryTracking(
  orderId: string,
  patch: {
    driverLat?: number;
    driverLng?: number;
    driverHeading?: number;
    driverName?: string;
    etaMinutes?: number;
    etaText?: string;
    distanceText?: string;
    trackingActive?: boolean;
    status?: OrderStatus;
  }
): Promise<void> {
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (
    typeof patch.driverLat === 'number' &&
    Number.isFinite(patch.driverLat) &&
    patch.driverLat >= -90 &&
    patch.driverLat <= 90
  ) {
    cleanPatch.driverLat = Number(patch.driverLat.toFixed(6));
    cleanPatch.locationUpdatedAt = serverTimestamp();
  }
  if (
    typeof patch.driverLng === 'number' &&
    Number.isFinite(patch.driverLng) &&
    patch.driverLng >= -180 &&
    patch.driverLng <= 180
  ) {
    cleanPatch.driverLng = Number(patch.driverLng.toFixed(6));
    cleanPatch.locationUpdatedAt = serverTimestamp();
  }
  if (
    typeof patch.driverHeading === 'number' &&
    Number.isFinite(patch.driverHeading)
  ) {
    const normalized = ((patch.driverHeading % 360) + 360) % 360;
    cleanPatch.driverHeading = Number(normalized.toFixed(1));
  }
  if (patch.driverName !== undefined) {
    cleanPatch.driverName = patch.driverName.trim().slice(0, 100);
  }
  if (typeof patch.etaMinutes === 'number' && Number.isFinite(patch.etaMinutes)) {
    cleanPatch.etaMinutes = Math.max(0, Math.min(1440, Math.round(patch.etaMinutes)));
  }
  if (patch.etaText !== undefined) {
    cleanPatch.etaText = patch.etaText.trim().slice(0, 60);
  }
  if (patch.distanceText !== undefined) {
    cleanPatch.distanceText = patch.distanceText.trim().slice(0, 60);
  }
  if (patch.trackingActive !== undefined) {
    cleanPatch.trackingActive = patch.trackingActive;
  }
  if (patch.status !== undefined) {
    cleanPatch.status = patch.status;
  }

  try {
    await updateDoc(doc(db, 'orders', orderId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export function subscribeOrderMessages(
  orderId: string,
  onUpdate: (messages: OrderChatMessage[]) => void
): Unsubscribe {
  const path = `orders/${orderId}/messages`;
  const q = query(collection(db, 'orders', orderId, 'messages'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OrderChatMessage, 'id'>),
      }));
      items.sort(
        (a, b) =>
          (a.createdAt?.toMillis() ?? Number.MAX_SAFE_INTEGER) -
          (b.createdAt?.toMillis() ?? Number.MAX_SAFE_INTEGER)
      );
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function sendOrderMessage(params: {
  orderId: string;
  senderId: string;
  senderName: string;
  senderRole: OrderChatSenderRole;
  text: string;
}): Promise<void> {
  const { orderId, senderId, senderName, senderRole, text } = params;
  const cleanText = text.trim().slice(0, 500);
  if (!cleanText) return;

  const ref = doc(collection(db, 'orders', orderId, 'messages'));
  try {
    await setDoc(ref, {
      orderId,
      senderId,
      senderName: senderName.trim().slice(0, 100) || (senderRole === 'cliente' ? 'Cliente' : 'Repartidor'),
      senderRole,
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `orders/${orderId}/messages`
    );
  }
}

// --- Admin Operations ---

export async function adminCreateDemoBusiness(params: {
  stall: Stall;
  user: User;
  businessName: string;
  managerName: string;
  phone: string;
  address: string;
  businessType: RentableBusinessType;
  customCategory?: string;
  monthlyFee?: number;
  seedSampleProducts?: boolean;
}): Promise<void> {
  const {
    stall,
    user,
    businessName,
    managerName,
    phone,
    address,
    businessType,
    customCategory = '',
    monthlyFee,
    seedSampleProducts = true,
  } = params;

  if (user.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
    throw new Error(
      `Solo la cuenta administradora (${ADMIN_EMAIL}) puede crear negocios Demo.`
    );
  }

  const minDemoFee = businessType === 'ambulante' ? 75 : 150;
  const fee =
    typeof monthlyFee === 'number' && monthlyFee >= minDemoFee
      ? Math.round(monthlyFee)
      : BUSINESS_PLANS[businessType].monthlyFee;

  const nextDue = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const cleanName = (businessName.trim() || `Demo Casilla #${stall.stallNumber}`).slice(0, 100);
  const cleanManager = (managerName.trim() || user.displayName || 'Administrador Demo').slice(0, 100);
  const cleanPhone = (phone.trim() || '5555-0100').slice(0, 30);
  const cleanAddress = (address.trim() || 'Plaza KioskoGT Demo').slice(0, 240);
  const cleanCategory =
    businessType === 'otro' ? (customCategory.trim() || 'Negocio Demo').slice(0, 60) : '';

  const existingMethods = Array.isArray(stall.paymentMethods)
    ? stall.paymentMethods
    : ['Efectivo contra entrega'];
  const mergedMethods = Array.from(
    new Set([...existingMethods, 'Zigi / Fri'])
  ).slice(0, 10);

  const existingQrs = Array.isArray(stall.paymentQrs) ? stall.paymentQrs : [];
  const hasOfficialZigiQr = existingQrs.some(
    (qr) => qr.imageUrl === ZIGI_ACCOUNT_INFO.qrImageUrl
  );
  const mergedQrs =
    !hasOfficialZigiQr && existingQrs.length < 4
      ? [
          ...existingQrs,
          {
            id: 'zigi-demo-qr',
            provider: 'Zigi',
            alias: ZIGI_ACCOUNT_INFO.alias,
            imageUrl: ZIGI_ACCOUNT_INFO.qrImageUrl,
            instructions: 'Escanea o descarga el QR para pagar rápido con Zigi.',
          },
        ]
      : existingQrs;

  const batch = writeBatch(db);

  batch.update(doc(db, 'stalls', stall.id), {
    occupancyStatus: 'occupied',
    subscriptionStatus: 'active',
    ownerId: user.uid,
    businessName: cleanName,
    businessType,
    customCategory: cleanCategory,
    monthlyFee: fee,
    publicZone: cleanAddress.slice(0, 100),
    paymentMethods: mergedMethods,
    paymentQrs: mergedQrs,
    storeQrUrl: '',
    storeQrCaption: '',
    qrToken: generateUniqueQrToken(stall.stallNumber),
    ...(businessType === 'ambulante'
      ? {
          themeColor: '#FFFBEB',
          accentColor: '#92400E',
          textColor: '#111815',
          logoUrl:
            stall.logoUrl ||
            '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
          scheduleText: 'Lun - Sáb 8:00 AM - 6:00 PM',
        }
      : {}),
    isOpen: true,
    inventoryReviewFrequency: 'biweekly',
    activatedAt: serverTimestamp(),
    nextPaymentDueAt: Timestamp.fromDate(nextDue),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'stalls', stall.id, 'private', 'contact'), {
    stallId: stall.id,
    ownerId: user.uid,
    managerName: cleanManager,
    phone: cleanPhone,
    address: cleanAddress,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (seedSampleProducts) {
    const sampleProducts =
      businessType === 'ambulante'
        ? [
            {
              name: 'Chocobanano Artesanal Demo',
              presentation: 'Unidad grande',
              category: 'Postres',
              variantsText: 'Maní, Coco, Chispas',
              price: 5,
              costPrice: 2.25,
              stock: 30,
              minStock: 8,
              imageUrl:
                '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
            },
            {
              name: 'Tostadas Típicas Demo',
              presentation: 'Orden de 3 uds',
              category: 'Antojitos',
              variantsText: 'Guacamol, Frijol, Salsa',
              price: 15,
              costPrice: 7,
              stock: 20,
              minStock: 5,
              imageUrl:
                '/src/assets/images/tienda_barrio_logo_1797458675443.jpg',
            },
            {
              name: 'Refresco de Horchata Demo',
              presentation: 'Vaso 16 oz',
              category: 'Bebidas',
              variantsText: 'Fría, Con canela',
              price: 10,
              costPrice: 4,
              stock: 4,
              minStock: 6,
              imageUrl:
                '/src/assets/images/distribuidora_mayorista_logo_1797458675494.jpg',
            },
          ]
        : [
            {
              name: 'Café Molido Demo',
              presentation: 'Bolsa 1 lb',
              category: 'Bebidas',
              variantsText: 'Tueste medio, Tueste oscuro',
              price: 38,
              costPrice: 22,
              stock: 18,
              minStock: 5,
              imageUrl:
                '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
            },
            {
              name: 'Galletas Artesanales Demo',
              presentation: 'Paquete 8 uds',
              category: 'Snacks',
              variantsText: 'Vainilla, Chocolate',
              price: 16,
              costPrice: 9,
              stock: 25,
              minStock: 6,
              imageUrl:
                '/src/assets/images/tienda_barrio_logo_1797458675443.jpg',
            },
            {
              name: 'Agua Pura Demo',
              presentation: 'Botella 600 ml',
              category: 'Bebidas',
              variantsText: 'Fría, Al tiempo',
              price: 6,
              costPrice: 2.5,
              stock: 3,
              minStock: 5,
              imageUrl:
                '/src/assets/images/distribuidora_mayorista_logo_1797458675494.jpg',
            },
          ];

    sampleProducts.forEach((p, idx) => {
      const ref = doc(collection(db, 'stalls', stall.id, 'products'));
      batch.set(ref, {
        stallId: stall.id,
        ownerId: user.uid,
        name: `${p.name} #${idx + 1}`.slice(0, 100),
        presentation: p.presentation,
        category: p.category,
        variantsText: p.variantsText,
        price: p.price,
        costPrice: p.costPrice,
        stock: p.stock,
        minStock: p.minStock,
        imageUrl: p.imageUrl,
        available: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stalls/${stall.id}`);
  }
}

export async function adminApprovePayment(
  payment: ZigiPayment,
  stall: Stall
): Promise<void> {
  const batch = writeBatch(db);
  const baseDate =
    stall.nextPaymentDueAt && stall.nextPaymentDueAt.toMillis() > Date.now()
      ? stall.nextPaymentDueAt.toDate()
      : new Date();
  const nextDue = new Date(baseDate.getTime() + 30 * 24 * 60 * 60 * 1000);

  batch.update(doc(db, 'payments', payment.id), {
    status: 'approved',
    adminNote: 'Pago Zigi verificado y casilla habilitada',
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'stalls', stall.id), {
    occupancyStatus: 'occupied',
    subscriptionStatus: 'active',
    isOpen: true,
    ...(stall.qrToken ? {} : { qrToken: generateUniqueQrToken(stall.stallNumber) }),
    activatedAt: stall.activatedAt || serverTimestamp(),
    nextPaymentDueAt: Timestamp.fromDate(nextDue),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `payments/${payment.id}`
    );
  }
}

export async function adminRejectPayment(
  payment: ZigiPayment,
  stall: Stall | undefined,
  reason: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'payments', payment.id), {
    status: 'rejected',
    adminNote: reason.trim().slice(0, 240) || 'Comprobante Zigi no verificado',
    updatedAt: serverTimestamp(),
  });

  if (payment.paymentKind === 'initial_rental' && stall?.occupancyStatus === 'pending') {
    batch.update(doc(db, 'stalls', stall.id), {
      occupancyStatus: 'available',
      subscriptionStatus: 'none',
      ownerId: '',
      businessName: '',
      businessType: 'none',
      customCategory: '',
      monthlyFee: 0,
      publicZone: '',
      storeQrUrl: '',
      storeQrCaption: '',
      qrToken: '',
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `payments/${payment.id}`
    );
  }
}

function buildCleanAvailableStallPayload(
  stallNumber: number,
  createdAt: unknown
) {
  const safeNumber = Math.max(1, Math.min(500, Math.round(stallNumber)));
  return {
    stallNumber: safeNumber,
    isPublicListing: true,
    occupancyStatus: 'available' as const,
    subscriptionStatus: 'none' as const,
    ownerId: '',
    businessName: '',
    businessType: 'none' as const,
    customCategory: '',
    monthlyFee: 0,
    rentExempt: false,
    pendingOwnerEmail: '',
    claimedOwnerEmail: '',
    ownershipClaimed: false,
    logoUrl: '',
    isOpen: false,
    scheduleText: 'Lun - Sáb 7:00 AM - 8:00 PM',
    deliveryType: 'free' as const,
    deliveryFee: 0,
    deliveryWorkersCount: 1,
    allowPickup: true,
    minOrderAmount: 0,
    coverageZones: '',
    estimatedDeliveryText: '',
    paymentMethods: ['Efectivo contra entrega'],
    paymentQrs: [],
    bankAccounts: [],
    themeColor: '#FFFFFF',
    accentColor: '#124E3F',
    textColor: '#111815',
    publicZone: '',
    storeQrUrl: '',
    storeQrCaption: '',
    qrToken: '',
    lastPaymentId: null,
    inventoryReviewFrequency: 'none' as const,
    lastInventoryReviewAt: null,
    nextInventoryReviewDueAt: null,
    ratingAvg: 0,
    ratingCount: 0,
    hasActivePromotions: false,
    searchKeywords: '',
    planTier: 'basic' as const,
    livePlanActiveUntil: null,
    isLiveNow: false,
    liveTitle: '',
    liveUrl: '',
    liveScheduledFor: '',
    liveHighlightText: '',
    liveStartedAt: null,
    activatedAt: null,
    nextPaymentDueAt: null,
    createdAt,
    updatedAt: serverTimestamp(),
  };
}

async function cleanupStallSubcollections(stallId: string): Promise<void> {
  const cleanupPaths = [
    ['stalls', stallId, 'products'],
    ['stalls', stallId, 'promotions'],
    ['stalls', stallId, 'staff'],
    ['stalls', stallId, 'cashClosings'],
    ['stalls', stallId, 'expenses'],
    ['stalls', stallId, 'auditLogs'],
  ] as const;

  for (const segs of cleanupPaths) {
    try {
      const snap = await getDocs(collection(db, segs[0], segs[1], segs[2]));
      const refs = snap.docs.map((d) => d.ref);
      for (let i = 0; i < refs.length; i += 450) {
        const batch = writeBatch(db);
        refs.slice(i, i + 450).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
    } catch {
      // Best-effort cleanup
    }
  }

  for (const privateDocId of ['contact', 'security'] as const) {
    try {
      await deleteDoc(doc(db, 'stalls', stallId, 'private', privateDocId));
    } catch {
      // Ignore missing doc
    }
  }
}

export async function adminUpdateStallSubscription(params: {
  stallId: string;
  subscriptionStatus: SubscriptionStatus;
  daysOffsetFromNow?: number;
  releaseToAvailable?: boolean;
}): Promise<void> {
  const { stallId, subscriptionStatus, daysOffsetFromNow, releaseToAvailable } =
    params;

  if (releaseToAvailable) {
    const stallRef = doc(db, 'stalls', stallId);
    let existingNumber = Number(stallId.replace(/[^0-9]/g, '')) || 1;
    let existingCreatedAt: unknown = serverTimestamp();

    try {
      const existingSnap = await getDoc(stallRef);
      if (existingSnap.exists()) {
        const data = existingSnap.data();
        if (
          typeof data.stallNumber === 'number' &&
          Number.isInteger(data.stallNumber) &&
          data.stallNumber >= 1 &&
          data.stallNumber <= 500
        ) {
          existingNumber = data.stallNumber;
        }
        if (data.createdAt instanceof Timestamp) {
          existingCreatedAt = data.createdAt;
        }
      }
    } catch {
      // Fallback to parsed stall number and serverTimestamp if read fails.
    }

    // 1. Reset stall to available FIRST so privacy rules allow cleanup ONLY on released stalls.
    try {
      await runAdminStallWrite(
        'adminReleaseStall',
        stallId,
        ['full_reset_available'],
        () =>
          setDoc(
            stallRef,
            buildCleanAvailableStallPayload(existingNumber, existingCreatedAt)
          )
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stalls/${stallId}`);
    }

    // 2. Clean up subcollections after the stall is released.
    await cleanupStallSubcollections(stallId);
    return;
  }

  const updatePayload: Record<string, unknown> = {
    subscriptionStatus,
    occupancyStatus: 'occupied',
    updatedAt: serverTimestamp(),
  };

  if (subscriptionStatus === 'suspended') {
    updatePayload.isOpen = false;
  }

  if (daysOffsetFromNow !== undefined) {
    const targetDate = new Date(
      Date.now() + daysOffsetFromNow * 24 * 60 * 60 * 1000
    );
    updatePayload.nextPaymentDueAt = Timestamp.fromDate(targetDate);
  }

  try {
    await runAdminStallWrite(
      `adminUpdateSub:${subscriptionStatus}`,
      stallId,
      Object.keys(updatePayload),
      () => updateDoc(doc(db, 'stalls', stallId), updatePayload)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stalls/${stallId}`);
  }
}

export async function adminDeleteStall(stall: Stall): Promise<void> {
  const stallRef = doc(db, 'stalls', stall.id);

  // If the stall is occupied/pending, release it first so rules permit subcollection cleanup without exposing tenant data.
  if (stall.occupancyStatus !== 'available' || stall.ownerId !== '') {
    let existingNumber = stall.stallNumber || Number(stall.id.replace(/[^0-9]/g, '')) || 1;
    let existingCreatedAt: unknown = serverTimestamp();

    try {
      const existingSnap = await getDoc(stallRef);
      if (existingSnap.exists()) {
        const data = existingSnap.data();
        if (
          typeof data.stallNumber === 'number' &&
          Number.isInteger(data.stallNumber) &&
          data.stallNumber >= 1 &&
          data.stallNumber <= 500
        ) {
          existingNumber = data.stallNumber;
        }
        if (data.createdAt instanceof Timestamp) {
          existingCreatedAt = data.createdAt;
        }
      }
    } catch {
      // Fallback to parsed stall number and serverTimestamp.
    }

    try {
      await runAdminStallWrite(
        'adminDeleteStallRelease',
        stall.id,
        ['full_reset_available'],
        () =>
          setDoc(
            stallRef,
            buildCleanAvailableStallPayload(existingNumber, existingCreatedAt)
          )
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stalls/${stall.id}`);
    }
  }

  await cleanupStallSubcollections(stall.id);

  try {
    await runAdminStallWrite('adminDeleteStall', stall.id, ['delete'], () =>
      deleteDoc(stallRef)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stalls/${stall.id}`);
  }
}

export async function adminSetStallRentExempt(
  stall: Stall,
  exempt: boolean
): Promise<void> {
  const bizType: RentableBusinessType =
    stall.businessType === 'none' ? 'tienda' : stall.businessType;
  const restoredFee = BUSINESS_PLANS[bizType].monthlyFee;
  const nextDue = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const payload: Record<string, unknown> = exempt
    ? {
        rentExempt: true,
        monthlyFee: 0,
        subscriptionStatus: 'active',
        nextPaymentDueAt: null,
        isOpen: true,
        updatedAt: serverTimestamp(),
      }
    : {
        rentExempt: false,
        monthlyFee: restoredFee,
        nextPaymentDueAt: Timestamp.fromDate(nextDue),
        updatedAt: serverTimestamp(),
      };

  try {
    await runAdminStallWrite(
      exempt ? 'adminSetRentExempt:true' : 'adminSetRentExempt:false',
      stall.id,
      Object.keys(payload),
      () => updateDoc(doc(db, 'stalls', stall.id), payload)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stalls/${stall.id}`);
  }
}

export async function adminEnsureMarketSanJudas(
  stalls: Stall[],
  adminUser: User
): Promise<Stall> {
  const existingSanJudas = stalls.find(
    (s) => s.businessName.trim().toLowerCase() === 'market san judas'
  );
  if (existingSanJudas) {
    await adminSetStallRentExempt(existingSanJudas, true);
    return {
      ...existingSanJudas,
      rentExempt: true,
      monthlyFee: 0,
      subscriptionStatus: 'active',
      nextPaymentDueAt: null,
      isOpen: true,
    };
  }

  const availableIn36 = stalls.filter(
    (s) => s.occupancyStatus === 'available' && s.stallNumber <= 36
  );
  const targetStall =
    availableIn36.find((s) => s.stallNumber === 36) ||
    availableIn36[availableIn36.length - 1] ||
    stalls.find((s) => s.occupancyStatus === 'available');

  if (!targetStall) {
    throw new Error(
      'No hay casillas disponibles. Libera una o crea una casilla nueva primero.'
    );
  }

  const qrToken = generateUniqueQrToken(targetStall.stallNumber);
  const createdAtVal =
    targetStall.createdAt instanceof Timestamp
      ? targetStall.createdAt
      : serverTimestamp();
  const batch = writeBatch(db);
  batch.set(doc(db, 'stalls', targetStall.id), {
    ...buildCleanAvailableStallPayload(targetStall.stallNumber, createdAtVal),
    occupancyStatus: 'occupied',
    subscriptionStatus: 'active',
    ownerId: adminUser.uid,
    businessName: 'Market San Judas',
    businessType: 'tienda',
    customCategory: '',
    monthlyFee: 0,
    rentExempt: true,
    isOpen: true,
    scheduleText: 'Lun - Dom 7:00 AM - 9:00 PM',
    deliveryType: 'free',
    deliveryFee: 0,
    deliveryWorkersCount: 1,
    allowPickup: true,
    paymentMethods: ['Efectivo contra entrega', 'Transferencia bancaria', 'Zigi / Fri'],
    themeColor: '#FFFFFF',
    accentColor: '#124E3F',
    textColor: '#111815',
    publicZone: `Casilla #${targetStall.stallNumber}`,
    qrToken,
    lastPaymentId: null,
    activatedAt: serverTimestamp(),
    nextPaymentDueAt: null,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'stalls', targetStall.id, 'private', 'contact'), {
    stallId: targetStall.id,
    ownerId: adminUser.uid,
    managerName: (adminUser.displayName || 'Market San Judas').slice(0, 100),
    phone: '5555-0100',
    address: 'Plaza KioskoGT · Market San Judas',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stalls/${targetStall.id}`);
  }

  return {
    ...targetStall,
    occupancyStatus: 'occupied',
    subscriptionStatus: 'active',
    ownerId: adminUser.uid,
    businessName: 'Market San Judas',
    businessType: 'tienda',
    monthlyFee: 0,
    rentExempt: true,
    isOpen: true,
    nextPaymentDueAt: null,
  };
}

export async function adminAssignMarketSanJudasOwner(
  stall: Stall,
  rawEmail: string
): Promise<{ status: 'transferred' | 'pending' | 'cleared'; email: string }> {
  if (!isMarketSanJudas(stall)) {
    throw new Error(
      'Esta función está disponible exclusivamente para la casilla Market San Judas.'
    );
  }

  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized) {
    try {
      await updateDoc(doc(db, 'stalls', stall.id), {
        pendingOwnerEmail: '',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stalls/${stall.id}`);
    }
    return { status: 'cleared', email: '' };
  }

  if (!/^[a-z0-9._%+\-]+@gmail\.com$/i.test(normalized)) {
    throw new Error('Ingresa un correo válido de Gmail (ejemplo@gmail.com).');
  }
  if (normalized === ADMIN_EMAIL.toLowerCase()) {
    throw new Error(
      'Ingresa el correo Gmail del dueño real de Market San Judas (distinto al correo administrador).'
    );
  }

  let matchedUid: string | null = null;
  try {
    const userSnap = await getDocs(
      query(collection(db, 'users'), where('email', '==', normalized), limit(1))
    );
    if (!userSnap.empty) {
      matchedUid = userSnap.docs[0].id;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }

  if (matchedUid) {
    try {
      await updateDoc(doc(db, 'stalls', stall.id), {
        ownerId: matchedUid,
        pendingOwnerEmail: '',
        claimedOwnerEmail: normalized,
        ownershipClaimed: true,
        updatedAt: serverTimestamp(),
      });
      try {
        await deleteDoc(doc(db, 'stalls', stall.id, 'private', 'security'));
      } catch {
        // Ignore if no prior security PIN existed
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stalls/${stall.id}`);
    }
    return { status: 'transferred', email: normalized };
  }

  try {
    await updateDoc(doc(db, 'stalls', stall.id), {
      pendingOwnerEmail: normalized,
      claimedOwnerEmail: '',
      ownershipClaimed: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stalls/${stall.id}`);
  }
  return { status: 'pending', email: normalized };
}

export async function claimMarketSanJudasOwnership(
  stall: Stall,
  user: User
): Promise<void> {
  if (!isMarketSanJudas(stall)) {
    throw new Error('Esta casilla no admite transferencia por correo.');
  }
  const userEmail = (user.email || '').trim().toLowerCase();
  const pendingEmail = (stall.pendingOwnerEmail || '').trim().toLowerCase();
  if (!user.emailVerified || !userEmail || userEmail !== pendingEmail) {
    throw new Error(
      'Debes iniciar sesión con el correo Gmail verificado asignado a Market San Judas.'
    );
  }

  try {
    await updateDoc(doc(db, 'stalls', stall.id), {
      ownerId: user.uid,
      pendingOwnerEmail: '',
      claimedOwnerEmail: userEmail,
      ownershipClaimed: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stalls/${stall.id}`);
  }

  // Best-effort sync of private contact doc to new owner UID
  try {
    const contactRef = doc(db, 'stalls', stall.id, 'private', 'contact');
    const snap = await getDoc(contactRef);
    if (snap.exists()) {
      await updateDoc(contactRef, {
        ownerId: user.uid,
        managerName: (user.displayName || 'Market San Judas').slice(0, 100),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal: new owner can still manage the stall fully
  }
}

export async function adminCreateAvailableStall(
  nextStallNumber: number
): Promise<void> {
  return adminCreateAvailableStallsBatch(nextStallNumber, 1);
}

export async function adminCreateAvailableStallsBatch(
  startStallNumber: number,
  count: number
): Promise<void> {
  const safeCount = Math.max(1, Math.min(60, Math.floor(count)));
  const batch = writeBatch(db);

  for (let offset = 0; offset < safeCount; offset++) {
    const stallNumber = startStallNumber + offset;
    if (stallNumber > 500) break;
    const id = `casilla-${String(stallNumber).padStart(2, '0')}`;
    batch.set(doc(db, 'stalls', id), {
      stallNumber,
      isPublicListing: true,
      occupancyStatus: 'available',
      subscriptionStatus: 'none',
      ownerId: '',
      businessName: '',
      businessType: 'none',
      customCategory: '',
      monthlyFee: 0,
      logoUrl: '',
      isOpen: false,
      scheduleText: 'Lun - Sáb 7:00 AM - 8:00 PM',
      deliveryType: 'free',
      deliveryFee: 0,
      deliveryWorkersCount: 1,
      paymentMethods: ['Efectivo contra entrega'],
      themeColor: '#FFFFFF',
      accentColor: '#124E3F',
      textColor: '#111815',
      publicZone: '',
      activatedAt: null,
      nextPaymentDueAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'stalls');
  }
}

export async function adminEnsureMinimumStalls(
  existingStalls: Stall[],
  targetCount = 36
): Promise<number> {
  const existingNumbers = new Set(existingStalls.map((s) => s.stallNumber));
  const missingNumbers: number[] = [];
  for (let i = 1; i <= targetCount; i++) {
    if (!existingNumbers.has(i)) {
      missingNumbers.push(i);
    }
  }
  if (missingNumbers.length === 0) return 0;

  const batch = writeBatch(db);
  for (const stallNumber of missingNumbers) {
    const id = `casilla-${String(stallNumber).padStart(2, '0')}`;
    batch.set(doc(db, 'stalls', id), {
      stallNumber,
      isPublicListing: true,
      occupancyStatus: 'available',
      subscriptionStatus: 'none',
      ownerId: '',
      businessName: '',
      businessType: 'none',
      customCategory: '',
      monthlyFee: 0,
      logoUrl: '',
      isOpen: false,
      scheduleText: 'Lun - Sáb 7:00 AM - 8:00 PM',
      deliveryType: 'free',
      deliveryFee: 0,
      deliveryWorkersCount: 1,
      paymentMethods: ['Efectivo contra entrega'],
      themeColor: '#FFFFFF',
      accentColor: '#124E3F',
      textColor: '#111815',
      publicZone: '',
      activatedAt: null,
      nextPaymentDueAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return missingNumbers.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'stalls');
  }
}

export async function adminSeedMarketplace(adminUid: string): Promise<void> {
  const existing = await getDocs(query(collection(db, 'stalls'), limit(1)));
  if (!existing.empty) {
    return;
  }

  const batch = writeBatch(db);
  const now = Date.now();
  const in25Days = Timestamp.fromDate(new Date(now + 25 * 24 * 60 * 60 * 1000));
  const fiveDaysAgo = Timestamp.fromDate(new Date(now - 5 * 24 * 60 * 60 * 1000));
  const twoDaysAgo = Timestamp.fromDate(new Date(now - 2 * 24 * 60 * 60 * 1000));
  const thirtyDaysAgo = Timestamp.fromDate(
    new Date(now - 30 * 24 * 60 * 60 * 1000)
  );

  const presets: Array<{
    num: number;
    occ: 'available' | 'occupied';
    sub: SubscriptionStatus;
    name: string;
    type: 'none' | 'ambulante' | 'tienda' | 'abarroteria' | 'distribuidora' | 'otro';
    custom: string;
    fee: number;
    rentExempt?: boolean;
    logo: string;
    open: boolean;
    delType: 'free' | 'paid';
    delFee: number;
    theme: string;
    accent: string;
    due: Timestamp | null;
    products?: Array<{ name: string; pres: string; price: number; img: string }>;
  }> = [
    {
      num: 1,
      occ: 'occupied',
      sub: 'active',
      name: 'Tienda La Bendición',
      type: 'tienda',
      custom: '',
      fee: 300,
      logo: '/src/assets/images/tienda_barrio_logo_1797458675443.jpg',
      open: true,
      delType: 'free',
      delFee: 0,
      theme: '#FFFDF7',
      accent: '#2E7D32',
      due: in25Days,
      products: [
        {
          name: 'Café Molido de Origen',
          pres: 'Bolsa 250g',
          price: 28,
          img: '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
        },
        {
          name: 'Leche Entera Fresca',
          pres: 'Botella 1 Litro',
          price: 15,
          img: '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
        },
        {
          name: 'Tortillas de Maíz Calientes',
          pres: 'Canasta 12 unidades',
          price: 8,
          img: '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
        },
      ],
    },
    {
      num: 2,
      occ: 'occupied',
      sub: 'active',
      name: 'Abarrotería El Quetzal',
      type: 'abarroteria',
      custom: '',
      fee: 500,
      logo: '/src/assets/images/abarroteria_mercado_logo_1797458675533.jpg',
      open: true,
      delType: 'paid',
      delFee: 12,
      theme: '#F8FAFC',
      accent: '#B45309',
      due: in25Days,
      products: [
        {
          name: 'Frijol Negro Volcán',
          pres: 'Bolsa 5 Libras',
          price: 42,
          img: '/src/assets/images/abarroteria_mercado_logo_1797458675533.jpg',
        },
        {
          name: 'Arroz Blanco Extra',
          pres: 'Bolsa 5 kg',
          price: 55,
          img: '/src/assets/images/abarroteria_mercado_logo_1797458675533.jpg',
        },
        {
          name: 'Aceite Vegetal Puro',
          pres: 'Galón 3.78L',
          price: 68,
          img: '/src/assets/images/abarroteria_mercado_logo_1797458675533.jpg',
        },
      ],
    },
    {
      num: 3,
      occ: 'occupied',
      sub: 'active',
      name: 'Distribuidora Central GT',
      type: 'distribuidora',
      custom: '',
      fee: 700,
      logo: '/src/assets/images/distribuidora_mayorista_logo_1797458675494.jpg',
      open: false,
      delType: 'paid',
      delFee: 25,
      theme: '#F1F5F9',
      accent: '#1D4ED8',
      due: in25Days,
      products: [
        {
          name: 'Agua Pura Fardo',
          pres: 'Paquete 24 botellas',
          price: 48,
          img: '/src/assets/images/distribuidora_mayorista_logo_1797458675494.jpg',
        },
        {
          name: 'Gaseosas Surtidas',
          pres: 'Caja 24 latas',
          price: 96,
          img: '/src/assets/images/distribuidora_mayorista_logo_1797458675494.jpg',
        },
      ],
    },
    {
      num: 4,
      occ: 'occupied',
      sub: 'active',
      name: 'Panadería San José',
      type: 'otro',
      custom: 'Panadería',
      fee: 300,
      logo: '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
      open: true,
      delType: 'free',
      delFee: 0,
      theme: '#FFFBEB',
      accent: '#78350F',
      due: twoDaysAgo,
      products: [
        {
          name: 'Pan Francés Recién Horneado',
          pres: 'Bolsa 6 filas',
          price: 12,
          img: '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
        },
        {
          name: 'Champurradas Artesanales',
          pres: 'Paquete 10 unidades',
          price: 18,
          img: '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
        },
      ],
    },
    {
      num: 5,
      occ: 'occupied',
      sub: 'suspended',
      name: 'Mini Súper Zona 7',
      type: 'tienda',
      custom: '',
      fee: 300,
      logo: '/src/assets/images/tienda_barrio_logo_1797458675443.jpg',
      open: false,
      delType: 'free',
      delFee: 0,
      theme: '#FFFFFF',
      accent: '#124E3F',
      due: fiveDaysAgo,
    },
    {
      num: 6,
      occ: 'occupied',
      sub: 'active',
      name: 'Antojitos Doña Rosa',
      type: 'ambulante',
      custom: '',
      fee: 75,
      logo: '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
      open: true,
      delType: 'free',
      delFee: 0,
      theme: '#FFFBEB',
      accent: '#92400E',
      due: in25Days,
      products: [
        {
          name: 'Chocobanano Artesanal',
          pres: 'Unidad grande',
          price: 5,
          img: '/src/assets/images/productos_canasta_basica_1797458676286.jpg',
        },
        {
          name: 'Tostadas Típicas',
          pres: 'Orden de 3 uds',
          price: 15,
          img: '/src/assets/images/tienda_barrio_logo_1797458675443.jpg',
        },
        {
          name: 'Refresco de Horchata',
          pres: 'Vaso 16 oz',
          price: 10,
          img: '/src/assets/images/distribuidora_mayorista_logo_1797458675494.jpg',
        },
      ],
    },
    {
      num: 36,
      occ: 'occupied',
      sub: 'active',
      name: 'Market San Judas',
      type: 'tienda',
      custom: '',
      fee: 0,
      rentExempt: true,
      logo: '/src/assets/images/tienda_barrio_logo_1797458675443.jpg',
      open: true,
      delType: 'free',
      delFee: 0,
      theme: '#FFFFFF',
      accent: '#124E3F',
      due: null,
    },
  ];

  for (let i = 1; i <= 36; i++) {
    const id = `casilla-${String(i).padStart(2, '0')}`;
    const p = presets.find((item) => item.num === i);
    if (p) {
      batch.set(doc(db, 'stalls', id), {
        stallNumber: i,
        isPublicListing: true,
        occupancyStatus: p.occ,
        subscriptionStatus: p.sub,
        ownerId: adminUid,
        businessName: p.name,
        businessType: p.type,
        customCategory: p.custom,
        monthlyFee: p.fee,
        rentExempt: Boolean(p.rentExempt),
        logoUrl: p.logo,
        isOpen: p.open,
        scheduleText: 'Lun - Dom 7:00 AM - 8:30 PM',
        deliveryType: p.delType,
        deliveryFee: p.delFee,
        deliveryWorkersCount: 2,
        paymentMethods: ['Efectivo contra entrega', 'Zigi / Fri', 'Transferencia bancaria'],
        themeColor: p.theme,
        accentColor: p.accent,
        textColor: '#111815',
        publicZone: `Sector Kiosko #${i}`,
        activatedAt: thirtyDaysAgo,
        nextPaymentDueAt: p.due,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (p.products) {
        p.products.forEach((prod, idx) => {
          const prodRef = doc(db, 'stalls', id, 'products', `prod-${idx + 1}`);
          batch.set(prodRef, {
            stallId: id,
            ownerId: adminUid,
            name: prod.name,
            presentation: prod.pres,
            price: prod.price,
            imageUrl: prod.img,
            available: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }
    } else {
      batch.set(doc(db, 'stalls', id), {
        stallNumber: i,
        isPublicListing: true,
        occupancyStatus: 'available',
        subscriptionStatus: 'none',
        ownerId: '',
        businessName: '',
        businessType: 'none',
        customCategory: '',
        monthlyFee: 0,
        logoUrl: '',
        isOpen: false,
        scheduleText: 'Lun - Sáb 7:00 AM - 8:00 PM',
        deliveryType: 'free',
        deliveryFee: 0,
        deliveryWorkersCount: 1,
        paymentMethods: ['Efectivo contra entrega'],
        themeColor: '#FFFFFF',
        accentColor: '#124E3F',
        textColor: '#111815',
        publicZone: '',
        activatedAt: null,
        nextPaymentDueAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'stalls');
  }
}

export async function syncStallSearchKeywords(
  stallId: string,
  products: Array<Pick<Product, 'name' | 'category' | 'available'>>
): Promise<void> {
  const tokens: string[] = [];
  const seen = new Set<string>();
  for (const prod of products) {
    if (!prod.available) continue;
    for (const raw of [prod.name, prod.category || '']) {
      const cleaned = raw.trim().toLowerCase();
      if (!cleaned || seen.has(cleaned)) continue;
      seen.add(cleaned);
      tokens.push(cleaned);
    }
  }
  const compact = tokens.join(' ').slice(0, 400);
  try {
    await updateDoc(doc(db, 'stalls', stallId), {
      searchKeywords: compact,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Best-effort search index update; do not interrupt inventory flow.
  }
}

export function subscribeStallPromotions(
  stallId: string,
  onData: (promos: StallPromotion[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'stalls', stallId, 'promotions'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list: StallPromotion[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<StallPromotion, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return (b.updatedAt?.toMillis() || 0) - (a.updatedAt?.toMillis() || 0);
      });
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function fetchActiveStallPromotions(
  stallId: string
): Promise<StallPromotion[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'stalls', stallId, 'promotions'),
        where('active', '==', true),
        limit(30)
      )
    );
    const now = Date.now();
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<StallPromotion, 'id'>), id: d.id }))
      .filter((p) => !p.expiresAt || p.expiresAt.toMillis() >= now);
  } catch {
    return [];
  }
}

async function syncStallHasActivePromotions(
  stallId: string,
  knownActive?: boolean
): Promise<void> {
  try {
    let hasActive = knownActive;
    if (hasActive === undefined) {
      const snap = await getDocs(
        query(
          collection(db, 'stalls', stallId, 'promotions'),
          where('active', '==', true),
          limit(10)
        )
      );
      const now = Date.now();
      hasActive = snap.docs.some((d) => {
        const exp = (d.data() as StallPromotion).expiresAt;
        return !exp || exp.toMillis() >= now;
      });
    }
    await updateDoc(doc(db, 'stalls', stallId), {
      hasActivePromotions: Boolean(hasActive),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Best-effort flag sync.
  }
}

export async function upsertStallPromotion(params: {
  stallId: string;
  ownerId: string;
  promoId?: string;
  kind: PromotionKind;
  title: string;
  description: string;
  code: string;
  discountType: DiscountType;
  discountValue: number;
  minOrderAmount: number;
  bundlePrice?: number;
  active: boolean;
  expiresAtIso?: string;
}): Promise<string> {
  const {
    stallId,
    ownerId,
    promoId,
    kind,
    title,
    description,
    code,
    discountType,
    discountValue,
    minOrderAmount,
    bundlePrice,
    active,
    expiresAtIso,
  } = params;

  const cleanTitle = title.trim().slice(0, 80);
  if (cleanTitle.length < 2) {
    throw new Error('Ingresa un título válido (mínimo 2 caracteres).');
  }
  assertAllowedCommercialContent([cleanTitle, description, code]);
  const cleanCode = code.trim().toUpperCase().replace(/\s+/g, '').slice(0, 32);
  const clampedValue =
    discountType === 'percent'
      ? Math.max(0, Math.min(95, Number(discountValue) || 0))
      : Math.max(0, Math.min(100000, Number(discountValue) || 0));

  let expiresAt: Timestamp | null = null;
  if (expiresAtIso && expiresAtIso.trim()) {
    const dt = new Date(`${expiresAtIso.trim()}T23:59:59`);
    if (!Number.isNaN(dt.getTime())) {
      expiresAt = Timestamp.fromDate(dt);
    }
  }

  const ref = promoId
    ? doc(db, 'stalls', stallId, 'promotions', promoId)
    : doc(collection(db, 'stalls', stallId, 'promotions'));

  const payload: Record<string, unknown> = {
    stallId,
    ownerId,
    kind,
    title: cleanTitle,
    description: description.trim().slice(0, 200),
    code: cleanCode,
    discountType,
    discountValue: Number(clampedValue.toFixed(2)),
    minOrderAmount: Math.max(
      0,
      Math.min(100000, Number((Number(minOrderAmount) || 0).toFixed(2)))
    ),
    active: Boolean(active),
    expiresAt,
    updatedAt: serverTimestamp(),
  };

  if (typeof bundlePrice === 'number' && Number.isFinite(bundlePrice) && bundlePrice >= 0) {
    payload.bundlePrice = Math.min(100000, Number(bundlePrice.toFixed(2)));
  }

  try {
    if (promoId) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    await syncStallHasActivePromotions(stallId, active ? true : undefined);
    return ref.id;
  } catch (error) {
    handleFirestoreError(
      error,
      promoId ? OperationType.UPDATE : OperationType.CREATE,
      `stalls/${stallId}/promotions/${ref.id}`
    );
  }
}

export async function deleteStallPromotion(
  stallId: string,
  promoId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stalls', stallId, 'promotions', promoId));
    await syncStallHasActivePromotions(stallId);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `stalls/${stallId}/promotions/${promoId}`
    );
  }
}

export async function logStallAuditEvent(params: {
  stallId: string;
  ownerId: string;
  actorName: string;
  actorRole: string;
  action: string;
  summary: string;
}): Promise<void> {
  const { stallId, ownerId, actorName, actorRole, action, summary } = params;
  if (!stallId || !ownerId) return;
  const cleanSummary = summary.trim().slice(0, 240);
  const cleanAction = action.trim().slice(0, 60);
  if (cleanSummary.length < 2 || cleanAction.length < 2) return;
  try {
    const logRef = doc(collection(db, 'stalls', stallId, 'auditLogs'));
    await setDoc(logRef, {
      stallId,
      ownerId,
      actorName: (actorName || 'Usuario').trim().slice(0, 100),
      actorRole: (actorRole || 'owner').trim().slice(0, 40),
      action: cleanAction,
      summary: cleanSummary,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Audit logging is best-effort and must never break primary actions.
  }
}

export function subscribeStallAuditLogs(
  stallId: string,
  onData: (logs: StallAuditLog[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'stalls', stallId, 'auditLogs'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: StallAuditLog[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<StallAuditLog, 'id'>),
        id: d.id,
      }));
      list.sort(
        (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function createSupportTicket(params: {
  userId: string;
  userName: string;
  userEmail: string;
  subject: string;
  message: string;
}): Promise<string> {
  const cleanSubject = params.subject.trim().slice(0, 120);
  const cleanMessage = params.message.trim().slice(0, 1000);
  if (cleanSubject.length < 3) {
    throw new Error('Escribe un asunto de al menos 3 caracteres.');
  }
  if (cleanMessage.length < 5) {
    throw new Error('Describe tu consulta (mínimo 5 caracteres).');
  }
  const ticketRef = doc(collection(db, 'supportTickets'));
  try {
    await setDoc(ticketRef, {
      userId: params.userId,
      userName: (params.userName || 'Usuario').trim().slice(0, 100),
      userEmail: params.userEmail.trim().slice(0, 180),
      subject: cleanSubject,
      message: cleanMessage,
      status: 'abierto',
      createdAt: serverTimestamp(),
    });
    return ticketRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'supportTickets');
  }
}

export function subscribeMySupportTickets(
  userId: string,
  onData: (tickets: SupportTicket[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'supportTickets'),
    where('userId', '==', userId),
    limit(25)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: SupportTicket[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<SupportTicket, 'id'>),
        id: d.id,
      }));
      list.sort(
        (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

// --- Live Streams, Paid Live Plans & Safety Reports ---

export async function updateStallLiveStream(params: {
  stallId: string;
  isLiveNow: boolean;
  liveTitle?: string;
  livePlatform?: LivePlatform;
  liveUrl?: string;
  liveScheduledFor?: string;
  liveHighlightText?: string;
  turnOffOnly?: boolean;
}): Promise<void> {
  const {
    stallId,
    isLiveNow,
    liveTitle = '',
    livePlatform = 'tiktok',
    liveUrl = '',
    liveScheduledFor = '',
    liveHighlightText = '',
    turnOffOnly = false,
  } = params;

  if (!turnOffOnly) {
    assertAllowedCommercialContent([liveTitle, liveHighlightText]);
  }

  if (turnOffOnly) {
    try {
      await updateDoc(doc(db, 'stalls', stallId), {
        isLiveNow: false,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stalls/${stallId}`);
    }
    return;
  }

  const cleanUrl = liveUrl.trim().slice(0, 300);
  if (cleanUrl && !cleanUrl.toLowerCase().startsWith('https://')) {
    throw new Error('El enlace de transmisión debe iniciar con https://');
  }
  if (isLiveNow && !cleanUrl) {
    throw new Error(
      'Agrega el enlace https:// de tu transmisión antes de activar EN VIVO.'
    );
  }

  const cleanTitle = liveTitle.trim().slice(0, 80);
  const cleanSchedule = liveScheduledFor.trim().slice(0, 60);
  const cleanHighlight = liveHighlightText.trim().slice(0, 120);

  try {
    await updateDoc(doc(db, 'stalls', stallId), {
      isLiveNow: Boolean(isLiveNow),
      liveTitle: cleanTitle,
      livePlatform,
      liveUrl: cleanUrl,
      liveScheduledFor: cleanSchedule,
      liveHighlightText: cleanHighlight,
      liveStartedAt: isLiveNow ? serverTimestamp() : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stalls/${stallId}`);
  }
}

export async function submitLivePlanRequest(params: {
  stall: Stall;
  user: User;
  plan: LivePlanOption;
  zigiReference: string;
  receiptUrl: string;
}): Promise<string> {
  const { stall, user, plan, zigiReference, receiptUrl } = params;
  const cleanRef = zigiReference.trim().slice(0, 80);
  if (cleanRef.length < 2) {
    throw new Error('Ingresa la referencia de tu pago Zigi.');
  }
  if (!receiptUrl || receiptUrl.length < 50) {
    throw new Error('Adjunta la captura de tu comprobante de pago Zigi.');
  }

  const reqRef = doc(collection(db, 'livePlanRequests'));
  try {
    await setDoc(reqRef, {
      stallId: stall.id,
      stallNumber: stall.stallNumber,
      businessName: (stall.businessName || `Casilla #${stall.stallNumber}`).slice(0, 100),
      ownerId: user.uid,
      ownerEmail: (user.email || 'sin-correo@kioskogt.app').slice(0, 180),
      planId: plan.id,
      planLabel: plan.label.slice(0, 80),
      amount: plan.price,
      durationDays: plan.durationDays,
      zigiReference: cleanRef,
      receiptUrl: receiptUrl.slice(0, 65000),
      status: 'pending',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reqRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'livePlanRequests');
  }
}

export function subscribeMyLivePlanRequests(
  ownerId: string,
  onUpdate: (requests: LivePlanRequest[]) => void
): Unsubscribe {
  const path = 'livePlanRequests';
  const q = query(
    collection(db, path),
    where('ownerId', '==', ownerId),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as Omit<LivePlanRequest, 'id'>),
        id: d.id,
      }));
      items.sort(
        (a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)
      );
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeAllLivePlanRequestsAdmin(
  onUpdate: (requests: LivePlanRequest[]) => void
): Unsubscribe {
  const path = 'livePlanRequests';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as Omit<LivePlanRequest, 'id'>),
        id: d.id,
      }));
      items.sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0);
      });
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function adminApproveLivePlanRequest(
  request: LivePlanRequest,
  stall: Stall
): Promise<Date> {
  const baseMs =
    stall.livePlanActiveUntil && stall.livePlanActiveUntil.toMillis() > Date.now()
      ? stall.livePlanActiveUntil.toMillis()
      : Date.now();
  const activeUntil = new Date(
    baseMs + request.durationDays * 24 * 60 * 60 * 1000
  );

  const batch = writeBatch(db);
  batch.update(doc(db, 'livePlanRequests', request.id), {
    status: 'approved',
    adminNote: `Activado (+${request.durationDays} día(s)) hasta ${activeUntil.toLocaleDateString('es-GT')}`,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'stalls', stall.id), {
    planTier: 'live_plus',
    livePlanActiveUntil: Timestamp.fromDate(activeUntil),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return activeUntil;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `livePlanRequests/${request.id}`
    );
  }
}

export async function adminRejectLivePlanRequest(
  requestId: string,
  reason: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'livePlanRequests', requestId), {
      status: 'rejected',
      adminNote: (
        reason.trim() || 'Referencia Zigi no encontrada en estado de cuenta.'
      ).slice(0, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `livePlanRequests/${requestId}`
    );
  }
}

export async function adminGrantOrRevokeLivePlan(
  stall: Stall,
  daysToAdd: number | null
): Promise<void> {
  try {
    if (daysToAdd === null) {
      await runAdminStallWrite(
        'adminRevokeLivePlan',
        stall.id,
        ['planTier', 'livePlanActiveUntil', 'isLiveNow', 'liveStartedAt', 'updatedAt'],
        () =>
          updateDoc(doc(db, 'stalls', stall.id), {
            planTier: 'basic',
            livePlanActiveUntil: null,
            isLiveNow: false,
            liveStartedAt: null,
            updatedAt: serverTimestamp(),
          })
      );
      return;
    }
    const baseMs =
      stall.livePlanActiveUntil && stall.livePlanActiveUntil.toMillis() > Date.now()
        ? stall.livePlanActiveUntil.toMillis()
        : Date.now();
    const activeUntil = new Date(baseMs + daysToAdd * 24 * 60 * 60 * 1000);
    await runAdminStallWrite(
      'adminGrantLivePlan',
      stall.id,
      ['planTier', 'livePlanActiveUntil', 'updatedAt'],
      () =>
        updateDoc(doc(db, 'stalls', stall.id), {
          planTier: 'live_plus',
          livePlanActiveUntil: Timestamp.fromDate(activeUntil),
          updatedAt: serverTimestamp(),
        })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stalls/${stall.id}`);
  }
}

export async function submitLiveReport(params: {
  stall: Stall;
  user: User;
  reason: string;
}): Promise<string> {
  const cleanReason = params.reason.trim().slice(0, 400);
  if (cleanReason.length < 5) {
    throw new Error('Describe brevemente el motivo del reporte (mínimo 5 caracteres).');
  }
  const ref = doc(collection(db, 'liveReports'));
  try {
    await setDoc(ref, {
      stallId: params.stall.id,
      stallNumber: params.stall.stallNumber,
      businessName: (params.stall.businessName || `Casilla #${params.stall.stallNumber}`).slice(0, 100),
      liveUrl: (params.stall.liveUrl || '').slice(0, 300),
      reporterId: params.user.uid,
      reporterEmail: (params.user.email || 'sin-correo@kioskogt.app').slice(0, 180),
      reason: cleanReason,
      status: 'pending',
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'liveReports');
  }
}

export function subscribeLiveReportsAdmin(
  onUpdate: (reports: LiveReport[]) => void
): Unsubscribe {
  const path = 'liveReports';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as Omit<LiveReport, 'id'>),
        id: d.id,
      }));
      items.sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0);
      });
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function adminResolveLiveReport(reportId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'liveReports', reportId), {
      status: 'reviewed',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `liveReports/${reportId}`);
  }
}


