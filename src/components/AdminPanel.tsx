import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Flag,
  Mail,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  BUSINESS_PLANS,
  formatQuetzales,
  formatShortDate,
  getBusinessTypeLabel,
  getDaysOverdue,
  getEffectiveSubscriptionState,
  getSafeLiveUrl,
  hasActiveLivePlan,
  isMarketSanJudas,
  type LivePlanRequest,
  type LiveReport,
  type RentableBusinessType,
  type Stall,
  type StallPrivateContact,
  type UserProfile,
  type ZigiPayment,
} from '../types/kiosko';
import {
  adminApproveLivePlanRequest,
  adminApprovePayment,
  adminAssignMarketSanJudasOwner,
  adminCreateAvailableStall,
  adminCreateAvailableStallsBatch,
  adminCreateDemoBusiness,
  adminDeleteStall,
  adminEnsureMarketSanJudas,
  adminGrantOrRevokeLivePlan,
  adminRejectLivePlanRequest,
  adminRejectPayment,
  adminResolveLiveReport,
  adminReviewUserIdentity,
  adminSetStallRentExempt,
  adminUpdateStallSubscription,
  getStallPrivateContact,
  subscribeAllLivePlanRequestsAdmin,
  subscribeAllPaymentsAdmin,
  subscribeLiveReportsAdmin,
  subscribeUsersWithIdentityAdmin,
} from '../services/kioskoService';

interface AdminPanelProps {
  user: User;
  stalls: Stall[];
  onSeedMarketplace: () => void;
  seeding: boolean;
  onOpenTenant: (stallId: string) => void;
  onBack: () => void;
}

function formatAdminError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  try {
    const parsed = JSON.parse(raw) as {
      error?: string;
      operationType?: string;
      path?: string | null;
      authInfo?: { email?: string | null; emailVerified?: boolean | null };
    };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('insufficient permissions')) {
        const who = parsed.authInfo?.email || 'tu cuenta';
        const verified =
          parsed.authInfo?.emailVerified === false
            ? ' (correo no verificado)'
            : '';
        const target = parsed.path ? ` en ${parsed.path}` : '';
        return `No tienes permiso${target} con ${who}${verified}. Cierra sesión y vuelve a entrar con ${ADMIN_EMAIL}, luego intenta de nuevo.`;
      }
      return `${fallback} (${parsed.error})`;
    }
  } catch {
    // Plain text error
  }
  return raw || fallback;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  user,
  stalls,
  onSeedMarketplace,
  seeding,
  onOpenTenant,
  onBack,
}) => {
  const [payments, setPayments] = useState<ZigiPayment[]>([]);
  const [liveRequests, setLiveRequests] = useState<LivePlanRequest[]>([]);
  const [liveReports, setLiveReports] = useState<LiveReport[]>([]);
  const [identityUsers, setIdentityUsers] = useState<UserProfile[]>([]);
  const [identityNotes, setIdentityNotes] = useState<Record<string, string>>({});
  const [zoomedIdentityDoc, setZoomedIdentityDoc] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<'payments' | 'live' | 'identities' | 'stalls'>('payments');
  const [contactsMap, setContactsMap] = useState<
    Record<string, StallPrivateContact | null>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sanJudasEmailInput, setSanJudasEmailInput] = useState('');

  // Demo business creator state (for alexan23001@gmail.com)
  const [showDemoCreator, setShowDemoCreator] = useState(false);
  const availableStalls = useMemo(
    () => stalls.filter((s) => s.occupancyStatus === 'available'),
    [stalls]
  );
  const [demoStallId, setDemoStallId] = useState('');
  const [demoName, setDemoName] = useState('Negocio Demo KioskoGT');
  const [demoType, setDemoType] = useState<RentableBusinessType>('tienda');
  const [demoCustomCategory, setDemoCustomCategory] = useState('Cafetería Demo');
  const [demoWithProducts, setDemoWithProducts] = useState(true);
  const [lastCreatedDemoId, setLastCreatedDemoId] = useState<string | null>(
    null
  );
  const [confirmReleaseStallId, setConfirmReleaseStallId] = useState<
    string | null
  >(null);
  const [confirmDeleteStallId, setConfirmDeleteStallId] = useState<
    string | null
  >(null);
  const [confirmReleaseDemos, setConfirmReleaseDemos] = useState(false);
  const [releaseErrorStallId, setReleaseErrorStallId] = useState<string | null>(
    null
  );

  const demoStalls = useMemo(
    () =>
      stalls.filter(
        (s) =>
          s.occupancyStatus !== 'available' &&
          !s.rentExempt &&
          !isMarketSanJudas(s) &&
          (s.businessName.toLowerCase().includes('demo') ||
            s.customCategory.toLowerCase().includes('demo'))
      ),
    [stalls]
  );

  useEffect(() => {
    if (availableStalls.length === 0) {
      if (demoStallId) setDemoStallId('');
      return;
    }
    if (!demoStallId || !availableStalls.some((s) => s.id === demoStallId)) {
      setDemoStallId(availableStalls[0].id);
    }
  }, [availableStalls, demoStallId]);

  useEffect(() => {
    const unsub = subscribeAllPaymentsAdmin(setPayments);
    const unsubLiveReqs = subscribeAllLivePlanRequestsAdmin(setLiveRequests);
    const unsubLiveReports = subscribeLiveReportsAdmin(setLiveReports);
    const unsubIdentities = subscribeUsersWithIdentityAdmin(setIdentityUsers);
    return () => {
      unsub();
      unsubLiveReqs();
      unsubLiveReports();
      unsubIdentities();
    };
  }, []);

  const summary = useMemo(() => {
    let active = 0;
    let available = 0;
    let overdue = 0;
    let suspended = 0;
    let pending = 0;

    stalls.forEach((s) => {
      if (s.occupancyStatus === 'available') available++;
      else if (s.occupancyStatus === 'pending') pending++;
      else if (s.occupancyStatus === 'occupied') {
        const st = getEffectiveSubscriptionState(s);
        if (st === 'suspended') suspended++;
        else if (st === 'overdue') overdue++;
        else active++;
      }
    });
    const pendingPayments = payments.filter(
      (p) => p.status === 'pending'
    ).length;
    const pendingLive =
      liveRequests.filter((r) => r.status === 'pending').length +
      liveReports.filter((r) => r.status === 'pending').length;
    const pendingIdentities = identityUsers.filter(
      (u) => u.identityStatus === 'pending'
    ).length;

    return { active, available, overdue, suspended, pending, pendingPayments, pendingLive, pendingIdentities };
  }, [stalls, payments, liveRequests, liveReports, identityUsers]);

  const handleReviewIdentity = async (
    targetUser: UserProfile,
    decision: 'verified' | 'rejected'
  ) => {
    setBusyId(`id-${targetUser.uid}`);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await adminReviewUserIdentity(
        targetUser.uid,
        decision,
        identityNotes[targetUser.uid] || ''
      );
      setFeedback(
        decision === 'verified'
          ? `Identidad de ${targetUser.displayName} verificada.`
          : `DPI de ${targetUser.displayName} rechazado.`
      );
    } catch (err) {
      setErrorMsg(
        formatAdminError(
          err,
          'No se pudo actualizar la verificación de identidad.'
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleLoadContact = async (stallId: string) => {
    setErrorMsg(null);
    try {
      const contact = await getStallPrivateContact(stallId);
      setContactsMap((prev) => ({ ...prev, [stallId]: contact }));
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudo cargar el contacto privado.')
      );
    }
  };

  const handleApprove = async (payment: ZigiPayment) => {
    const stall = stalls.find((s) => s.id === payment.stallId);
    if (!stall) {
      setFeedback(null);
      setErrorMsg(
        `La casilla de este pago (${payment.stallId}) ya fue eliminada. Puedes rechazar el pago para cerrarlo.`
      );
      return;
    }
    setBusyId(payment.id);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await adminApprovePayment(payment, stall);
      setFeedback(
        `Pago ${payment.zigiReference} aprobado. Casilla #${stall.stallNumber} habilitada por 30 días.`
      );
    } catch (err) {
      setErrorMsg(
        formatAdminError(
          err,
          `No se pudo aprobar el pago ${payment.zigiReference}.`
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (payment: ZigiPayment) => {
    const stall = stalls.find((s) => s.id === payment.stallId);
    setBusyId(payment.id);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await adminRejectPayment(
        payment,
        stall,
        'Referencia Zigi no encontrada en estado de cuenta.'
      );
      setFeedback(`Pago ${payment.zigiReference} rechazado.`);
    } catch (err) {
      setErrorMsg(
        formatAdminError(
          err,
          `No se pudo rechazar el pago ${payment.zigiReference}.`
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveLiveRequest = async (req: LivePlanRequest) => {
    const stall = stalls.find((s) => s.id === req.stallId);
    if (!stall) {
      setFeedback(null);
      setErrorMsg(
        `La casilla de esta solicitud Live (${req.stallId}) ya fue eliminada. Puedes rechazar la solicitud para cerrarla.`
      );
      return;
    }
    setBusyId(req.id);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const until = await adminApproveLivePlanRequest(req, stall);
      setFeedback(
        `${req.planLabel} aprobado para ${req.businessName} (activo hasta ${until.toLocaleDateString('es-GT')}).`
      );
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudo aprobar el plan Live.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectLiveRequest = async (req: LivePlanRequest) => {
    setBusyId(req.id);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await adminRejectLivePlanRequest(
        req.id,
        'Referencia Zigi no verificada. Contacta a soporte o reenvía tu comprobante.'
      );
      setFeedback(`Solicitud Live ${req.zigiReference} rechazada.`);
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudo rechazar la solicitud Live.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantLivePlan = async (stall: Stall, days: number | null) => {
    setBusyId(`live-${stall.id}`);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await adminGrantOrRevokeLivePlan(stall, days);
      setFeedback(
        days === null
          ? `Acceso Live revocado para ${stall.businessName}.`
          : `Plan Live extendido +${days} día(s) para ${stall.businessName}.`
      );
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudo actualizar el plan Live.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAddStall = async () => {
    const maxNum = stalls.reduce(
      (max, s) => (s.stallNumber > max ? s.stallNumber : max),
      0
    );
    setBusyId('add-stall');
    setErrorMsg(null);
    setFeedback(null);
    try {
      await adminCreateAvailableStall(maxNum + 1);
      setFeedback(`Casilla #${maxNum + 1} creada como Espacio Disponible.`);
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, `No se pudo crear la Casilla #${maxNum + 1}.`)
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAddStallsBatch = async (count: number) => {
    const maxNum = stalls.reduce(
      (max, s) => (s.stallNumber > max ? s.stallNumber : max),
      0
    );
    setBusyId(`add-batch-${count}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await adminCreateAvailableStallsBatch(maxNum + 1, count);
      setFeedback(
        count === 1
          ? `Casilla #${maxNum + 1} creada como Espacio Disponible.`
          : `${count} espacios nuevos creados (#${maxNum + 1} al #${maxNum + count}).`
      );
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudieron crear los nuevos espacios.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateDemo = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    const targetStall =
      availableStalls.find((s) => s.id === demoStallId) || availableStalls[0];
    if (!targetStall) {
      setErrorMsg(
        'No hay casillas disponibles ahora mismo. Crea "+1 casilla" primero para agregar un negocio Demo.'
      );
      return;
    }
    setBusyId('create-demo');
    try {
      await adminCreateDemoBusiness({
        stall: targetStall,
        user,
        businessName:
          demoName.trim() || `Negocio Demo #${targetStall.stallNumber}`,
        managerName: user.displayName || 'Administrador Demo',
        phone: '5555-0100',
        address: 'Plaza KioskoGT Demo',
        businessType: demoType,
        customCategory: demoType === 'otro' ? demoCustomCategory : '',
        monthlyFee: BUSINESS_PLANS[demoType].monthlyFee,
        seedSampleProducts: demoWithProducts,
      });
      setLastCreatedDemoId(targetStall.id);
      setShowDemoCreator(false);
      setDemoStallId('');
      setFeedback(
        `Negocio Demo creado y activado en la Casilla #${targetStall.stallNumber}. Ya puedes abrir su panel y verificar todos los ajustes.`
      );
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudo crear el negocio Demo.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickCreateMicroDemo = async () => {
    setErrorMsg(null);
    setFeedback(null);
    const targetStall = availableStalls[0];
    if (!targetStall) {
      setErrorMsg(
        'No hay casillas disponibles ahora mismo. Toca "+1 casilla" primero para crear el Demo de Micro negocios.'
      );
      return;
    }
    setBusyId('create-micro-demo');
    try {
      await adminCreateDemoBusiness({
        stall: targetStall,
        user,
        businessName: `Micro Negocio Demo #${targetStall.stallNumber}`,
        managerName: user.displayName || 'Administrador Demo',
        phone: '5555-0100',
        address: 'Plaza KioskoGT Demo',
        businessType: 'ambulante',
        customCategory: '',
        monthlyFee: BUSINESS_PLANS.ambulante.monthlyFee,
        seedSampleProducts: true,
      });
      setLastCreatedDemoId(targetStall.id);
      setFeedback(
        `Demo de Micro negocios creado en la Casilla #${targetStall.stallNumber} con 3 productos de ejemplo y tu QR Zigi. Ya puedes probar renovaciones (Q20/Q50/Q75) y planes En Vivo (Q10/Q30).`
      );
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudo crear el Demo de Micro negocios.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const hasMarketSanJudasExempt = useMemo(
    () =>
      stalls.some(
        (s) =>
          s.businessName.trim().toLowerCase() === 'market san judas' &&
          Boolean(s.rentExempt)
      ),
    [stalls]
  );

  const handleActivateMarketSanJudas = async () => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyId('market-san-judas');
    try {
      const result = await adminEnsureMarketSanJudas(stalls, user);
      setLastCreatedDemoId(result.id);
      setFeedback(
        `Market San Judas quedó activo en la Casilla #${result.stallNumber} exento de pago de renta (Q0.00/mes, sin vencimiento).`
      );
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudo configurar Market San Judas.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRentExempt = async (stall: Stall) => {
    setErrorMsg(null);
    setFeedback(null);
    const nextExempt = !stall.rentExempt;
    setBusyId(`exempt-${stall.id}`);
    try {
      await adminSetStallRentExempt(stall, nextExempt);
      setFeedback(
        nextExempt
          ? `${stall.businessName || `Casilla #${stall.stallNumber}`} quedó exenta de cobro de renta.`
          : `Se reactivó el cobro mensual en ${stall.businessName || `Casilla #${stall.stallNumber}`}.`
      );
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudo actualizar la exención de renta.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignSanJudasOwner = async (stall: Stall, emailValue: string) => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyId(`transfer-${stall.id}`);
    try {
      const res = await adminAssignMarketSanJudasOwner(stall, emailValue);
      if (res.status === 'transferred') {
        setSanJudasEmailInput('');
        setFeedback(
          `Propiedad de Market San Judas transferida de inmediato a ${res.email}. Ya no la administras tú.`
        );
      } else if (res.status === 'pending') {
        setSanJudasEmailInput('');
        setFeedback(
          `Market San Judas quedó reservada para ${res.email}. En cuanto esa persona entre con su Google, recibirá el acceso total y dejará de ser tuya.`
        );
      } else {
        setSanJudasEmailInput('');
        setFeedback('Asignación pendiente de correo cancelada.');
      }
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudo asignar el correo Gmail.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReleaseStall = async (stall: Stall) => {
    setBusyId(`release-${stall.id}`);
    setErrorMsg(null);
    setFeedback(null);
    setReleaseErrorStallId(null);
    try {
      await adminUpdateStallSubscription({
        stallId: stall.id,
        subscriptionStatus: 'none',
        releaseToAvailable: true,
      });
      setConfirmReleaseStallId(null);
      setContactsMap((prev) => {
        const next = { ...prev };
        delete next[stall.id];
        return next;
      });
      if (lastCreatedDemoId === stall.id) {
        setLastCreatedDemoId(null);
      }
      setFeedback(
        `Casilla #${stall.stallNumber}${stall.businessName ? ` (${stall.businessName})` : ''} liberada y disponible nuevamente.`
      );
    } catch (err) {
      setReleaseErrorStallId(stall.id);
      setErrorMsg(
        formatAdminError(
          err,
          `No se pudo liberar la Casilla #${stall.stallNumber}.`
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteStall = async (stall: Stall) => {
    setBusyId(`delete-${stall.id}`);
    setErrorMsg(null);
    setFeedback(null);
    setReleaseErrorStallId(null);
    try {
      await adminDeleteStall(stall);
      setConfirmDeleteStallId(null);
      setConfirmReleaseStallId(null);
      setContactsMap((prev) => {
        const next = { ...prev };
        delete next[stall.id];
        return next;
      });
      if (lastCreatedDemoId === stall.id) {
        setLastCreatedDemoId(null);
      }
      setFeedback(
        `Casilla #${stall.stallNumber}${stall.businessName ? ` (${stall.businessName})` : ''} eliminada definitivamente.`
      );
    } catch (err) {
      setReleaseErrorStallId(stall.id);
      setErrorMsg(
        formatAdminError(
          err,
          `No se pudo eliminar la Casilla #${stall.stallNumber}.`
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReleaseAllDemos = async () => {
    if (demoStalls.length === 0) return;
    setBusyId('release-all-demos');
    setErrorMsg(null);
    setFeedback(null);
    try {
      const releasedNumbers: number[] = [];
      for (const demo of demoStalls) {
        await adminUpdateStallSubscription({
          stallId: demo.id,
          subscriptionStatus: 'none',
          releaseToAvailable: true,
        });
        releasedNumbers.push(demo.stallNumber);
      }
      setConfirmReleaseDemos(false);
      setLastCreatedDemoId(null);
      setFeedback(
        `Se liberaron ${releasedNumbers.length} casilla(s) demo (#${releasedNumbers.join(', #')}). Ya están disponibles.`
      );
    } catch (err) {
      setErrorMsg(
        formatAdminError(err, 'No se pudieron liberar las casillas demo.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickSubUpdate = async (
    stall: Stall,
    opts: { subscriptionStatus: 'active' | 'suspended'; daysOffsetFromNow?: number },
    successMsg: string
  ) => {
    setBusyId(`sub-${stall.id}`);
    setErrorMsg(null);
    setFeedback(null);
    setReleaseErrorStallId(null);
    try {
      await adminUpdateStallSubscription({
        stallId: stall.id,
        ...opts,
      });
      setFeedback(successMsg);
    } catch (err) {
      setReleaseErrorStallId(stall.id);
      setErrorMsg(
        formatAdminError(err, `No se pudo actualizar la Casilla #${stall.stallNumber}.`)
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-2xl bg-white border border-[#124E3F]/15 px-4 py-2.5 text-sm font-semibold text-[#124E3F] hover:bg-[#E6F2EC] transition cursor-pointer shadow-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a la plaza</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {stalls.length === 0 && (
            <button
              type="button"
              onClick={onSeedMarketplace}
              disabled={seeding}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#111815] px-4 py-2.5 text-sm font-semibold text-[#FCD34D] cursor-pointer shadow-xs"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {seeding ? 'Inicializando...' : 'Inicializar 36 casillas'}
              </span>
            </button>
          )}
          {stalls.length > 0 && !hasMarketSanJudasExempt && (
            <button
              type="button"
              onClick={() => void handleActivateMarketSanJudas()}
              disabled={busyId !== null}
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 transition cursor-pointer shadow-xs disabled:opacity-60"
            >
              <Store className="w-4 h-4 text-[#FCD34D]" />
              <span>
                {busyId === 'market-san-judas'
                  ? 'Activando...'
                  : 'Activar Market San Judas (Sin renta)'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleQuickCreateMicroDemo()}
            disabled={busyId !== null}
            className="inline-flex items-center gap-2 rounded-2xl bg-amber-100 border border-amber-300 px-4 py-2.5 text-sm font-bold text-amber-950 hover:bg-amber-200 transition cursor-pointer shadow-xs disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4 text-amber-800" />
            <span>
              {busyId === 'create-micro-demo'
                ? 'Creando Demo...'
                : 'Demo Micro negocios'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowDemoCreator((v) => !v)}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#111815] px-4 py-2.5 text-sm font-semibold text-[#FCD34D] hover:bg-black transition cursor-pointer shadow-xs"
          >
            <Sparkles className="w-4 h-4" />
            <span>{showDemoCreator ? 'Cerrar Demo' : 'Crear Negocio Demo'}</span>
          </button>
          {demoStalls.length > 0 &&
            (confirmReleaseDemos ? (
              <div className="inline-flex items-center gap-1.5 rounded-2xl bg-red-50 border border-red-200 px-2 py-1.5">
                <button
                  type="button"
                  disabled={busyId === 'release-all-demos'}
                  onClick={() => void handleReleaseAllDemos()}
                  className="min-h-[32px] px-3 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition cursor-pointer disabled:opacity-60"
                >
                  {busyId === 'release-all-demos'
                    ? 'Liberando...'
                    : `Sí, liberar ${demoStalls.length} demo(s)`}
                </button>
                <button
                  type="button"
                  disabled={busyId === 'release-all-demos'}
                  onClick={() => setConfirmReleaseDemos(false)}
                  className="min-h-[32px] px-2.5 rounded-xl bg-white border border-red-200 text-red-800 text-xs font-semibold hover:bg-red-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReleaseDemos(true)}
                disabled={busyId !== null}
                className="inline-flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-100 transition cursor-pointer shadow-xs disabled:opacity-60"
              >
                <XCircle className="w-4 h-4" />
                <span>Liberar demos ({demoStalls.length})</span>
              </button>
            ))}
          <button
            type="button"
            onClick={() => void handleAddStallsBatch(12)}
            disabled={busyId !== null}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#E6F2EC] border border-[#124E3F]/20 px-4 py-2.5 text-sm font-semibold text-[#124E3F] hover:bg-[#D5E8DF] transition cursor-pointer shadow-xs disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            <span>
              {busyId === 'add-batch-12' ? 'Creando...' : '+12 espacios disponibles'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleAddStall}
            disabled={busyId !== null}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#124E3F] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0C3A2E] transition cursor-pointer shadow-xs disabled:opacity-60"
          >
            <Plus className="w-4 h-4 text-[#FCD34D]" />
            <span>+1 casilla</span>
          </button>
        </div>
      </div>

      {/* Header & KPIs */}
      <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 sm:p-6 space-y-5 shadow-[0_2px_10px_rgba(17,24,21,0.04),0_12px_32px_-12px_rgba(18,78,63,0.10)]">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F2EC] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-[#124E3F]" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#111815]">
              Panel de Administrador KioskoGT
            </h1>
            <p className="text-xs text-[#111815]/65 mt-0.5">
              Administrador: {ADMIN_EMAIL} · Validación de pagos Zigi, suspensión, liberación y eliminación de casillas (sin acceso al interior privado de casillas alquiladas).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 rounded-2xl border border-[#124E3F]/10 bg-[#F8FAF8] divide-y sm:divide-y-0 sm:divide-x divide-[#124E3F]/10 overflow-hidden">
          <div className="p-4">
            <p className="text-xs font-semibold text-emerald-800">Activas</p>
            <p className="font-mono-num text-2xl font-extrabold text-[#111815] mt-1">
              {summary.active}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-semibold text-[#124E3F]">Disponibles</p>
            <p className="font-mono-num text-2xl font-extrabold text-[#111815] mt-1">
              {summary.available}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-semibold text-amber-800">
              Atrasadas (1-3d)
            </p>
            <p className="font-mono-num text-2xl font-extrabold text-[#111815] mt-1">
              {summary.overdue}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-semibold text-red-800">Suspendidas</p>
            <p className="font-mono-num text-2xl font-extrabold text-[#111815] mt-1">
              {summary.suspended}
            </p>
          </div>
          <div className="p-4 col-span-2 sm:col-span-1">
            <p className="text-xs font-semibold text-[#124E3F]">
              Zigi por validar
            </p>
            <p className="font-mono-num text-2xl font-extrabold text-[#111815] mt-1">
              {summary.pendingPayments}
            </p>
          </div>
        </div>
      </div>

      {showDemoCreator && (
        <form
          onSubmit={handleCreateDemo}
          className="rounded-3xl border border-[#124E3F]/20 bg-[#E6F2EC]/70 p-5 sm:p-6 space-y-4 shadow-xs"
        >
          <div className="space-y-1">
            <h2 className="font-display text-lg font-extrabold text-[#111815]">
              Crear Negocio Demo para pruebas ({ADMIN_EMAIL})
            </h2>
            <p className="text-xs text-[#111815]/75">
              Activa al instante un negocio de prueba en cualquier casilla disponible sin pago Zigi para verificar inventario, personal, roles, caja, rentabilidad y QR.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Casilla disponible
              </label>
              <select
                value={demoStallId}
                onChange={(e) => setDemoStallId(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#124E3F]/20 bg-white px-3 text-sm font-semibold text-[#111815]"
              >
                {availableStalls.length === 0 ? (
                  <option value="">Sin casillas disponibles</option>
                ) : (
                  availableStalls.map((s) => (
                    <option key={s.id} value={s.id}>
                      Casilla #{String(s.stallNumber).padStart(2, '0')}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Nombre del negocio Demo
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={demoName}
                onChange={(e) => setDemoName(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#124E3F]/20 bg-white px-3 text-sm font-medium text-[#111815]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Rubro del negocio
              </label>
              <select
                value={demoType}
                onChange={(e) =>
                  setDemoType(e.target.value as RentableBusinessType)
                }
                className="w-full min-h-[42px] rounded-xl border border-[#124E3F]/20 bg-white px-3 text-sm font-semibold text-[#111815]"
              >
                <option value="ambulante">Micro negocios (Q75/mes · Q50 impulso · Q20/sem)</option>
                <option value="tienda">Tienda (Q300/mes)</option>
                <option value="abarroteria">Abarrotería (Q500/mes)</option>
                <option value="distribuidora">Distribuidora (Q700/mes)</option>
                <option value="otro">Otro negocio</option>
              </select>
            </div>
          </div>

          {demoType === 'otro' && (
            <div>
              <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                Categoría personalizada
              </label>
              <input
                type="text"
                maxLength={60}
                value={demoCustomCategory}
                onChange={(e) => setDemoCustomCategory(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#124E3F]/20 bg-white px-3 text-sm font-medium text-[#111815]"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#111815] cursor-pointer">
              <input
                type="checkbox"
                checked={demoWithProducts}
                onChange={(e) => setDemoWithProducts(e.target.checked)}
                className="w-4 h-4 accent-[#124E3F]"
              />
              <span>Cargar 3 productos de ejemplo con costos y stock</span>
            </label>

            <button
              type="submit"
              disabled={busyId === 'create-demo' || availableStalls.length === 0}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#124E3F] text-white text-sm font-bold hover:bg-[#0C3A2E] transition cursor-pointer disabled:opacity-50"
            >
              {busyId === 'create-demo'
                ? 'Activando Demo...'
                : 'Activar Negocio Demo ahora'}
            </button>
          </div>
        </form>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm font-semibold text-red-950 break-words whitespace-pre-wrap overflow-hidden">
          {errorMsg}
        </div>
      )}

      {feedback && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-sm font-semibold text-emerald-950">
          <span>{feedback}</span>
          {lastCreatedDemoId && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenTenant(lastCreatedDemoId)}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#124E3F] text-white text-xs font-bold hover:bg-[#0C3A2E] transition cursor-pointer"
              >
                Probar ajustes del Demo
              </button>
              {(() => {
                const demo = stalls.find((s) => s.id === lastCreatedDemoId);
                if (!demo || demo.occupancyStatus === 'available') return null;
                return (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void handleReleaseStall(demo)}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl border border-red-200 bg-white text-red-700 text-xs font-bold hover:bg-red-50 transition cursor-pointer disabled:opacity-60"
                  >
                    {busyId === `release-${demo.id}`
                      ? 'Liberando...'
                      : 'Liberar demo'}
                  </button>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1 p-1.5 rounded-2xl bg-[#E6F2EC]/85 border border-[#124E3F]/8 min-w-max">
          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'payments'
                ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>Pagos Zigi ({payments.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('live')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'live'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-red-700 hover:text-red-800 hover:bg-red-50/80'
            }`}
          >
            <Radio className="w-4 h-4" />
            <span>
              Planes Live ({summary.pendingLive > 0 ? `${summary.pendingLive} pend.` : liveRequests.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('identities')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'identities'
                ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>
              Identidades ({summary.pendingIdentities > 0 ? `${summary.pendingIdentities} pend.` : identityUsers.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('stalls')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'stalls'
                ? 'bg-[#124E3F] text-[#FCD34D] shadow-sm'
                : 'text-[#111815]/75 hover:text-[#111815] hover:bg-white/70'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>Todas las casillas ({stalls.length})</span>
          </button>
        </div>
      </div>

      {/* Tab 1: Zigi Payments */}
      {activeTab === 'payments' && (
        <div className="space-y-3">
          {payments.length === 0 ? (
            <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-10 text-center text-sm font-medium text-[#111815]/65 shadow-xs">
              No hay pagos Zigi registrados aún.
            </div>
          ) : (
            payments.map((pay) => (
              <div
                key={pay.id}
                className="rounded-2xl border border-[#124E3F]/10 bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs"
              >
                <div className="flex items-start gap-3.5">
                  {pay.receiptUrl && (
                    <img
                      src={pay.receiptUrl}
                      alt="Comprobante Zigi"
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-2xl border border-[#124E3F]/15 object-cover shrink-0"
                    />
                  )}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-display font-extrabold text-base text-[#111815]">
                        {pay.businessName}
                      </span>
                      <span className="font-mono-num text-xs font-semibold text-[#124E3F]">
                        Casilla #{pay.stallNumber}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#111815]/80">
                      Referencia Zigi:{' '}
                      <span className="font-mono-num font-bold">
                        {pay.zigiReference}
                      </span>{' '}
                      · Monto:{' '}
                      <span className="font-mono-num font-bold">
                        {formatQuetzales(pay.amount)}
                      </span>
                    </p>
                    <p className="text-xs text-[#111815]/65">
                      Tipo:{' '}
                      {pay.paymentKind === 'initial_rental'
                        ? 'Alquiler nuevo'
                        : 'Renovación mensual'}{' '}
                      · Usuario: {pay.payerEmail}
                    </p>
                    {pay.adminNote && (
                      <p className="text-[11px] font-medium text-[#124E3F]/85">
                        {pay.adminNote}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {pay.status === 'pending' ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === pay.id}
                        onClick={() => void handleApprove(pay)}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-800 transition cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Validar y liberar (+30d)</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === pay.id}
                        onClick={() => void handleReject(pay)}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-red-800 transition cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Rechazar</span>
                      </button>
                    </>
                  ) : (
                    <span
                      className={`text-xs font-bold ${
                        pay.status === 'approved'
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {pay.status === 'approved' ? 'Aprobado' : 'Rechazado'}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Live Plan Requests & Safety Reports */}
      {activeTab === 'live' && (
        <div className="space-y-5">
          {/* Plan Requests */}
          <div className="space-y-3">
            <h2 className="font-display text-base font-extrabold text-[#111815] px-1">
              Solicitudes de Planes En Vivo ({liveRequests.length})
            </h2>
            {liveRequests.length === 0 ? (
              <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-8 text-center text-sm font-medium text-[#111815]/65 shadow-xs">
                No hay solicitudes de planes Live todavía.
              </div>
            ) : (
              liveRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl border border-[#124E3F]/10 bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs"
                >
                  <div className="flex items-start gap-3.5">
                    {req.receiptUrl && (
                      <img
                        src={req.receiptUrl}
                        alt="Comprobante Plan Live"
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-2xl border border-[#124E3F]/15 object-cover shrink-0"
                      />
                    )}
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-display font-extrabold text-base text-[#111815]">
                          {req.businessName}
                        </span>
                        <span className="font-mono-num text-xs font-semibold text-[#124E3F]">
                          Casilla #{req.stallNumber}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-red-700">
                        {req.planLabel} · {formatQuetzales(req.amount)} (+{req.durationDays}d)
                      </p>
                      <p className="text-xs text-[#111815]/75 font-mono-num">
                        Ref Zigi: {req.zigiReference} · {req.ownerEmail}
                      </p>
                      {req.adminNote && (
                        <p className="text-[11px] font-medium text-[#124E3F]">
                          {req.adminNote}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {req.status === 'pending' ? (
                      <>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handleApproveLiveRequest(req)}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-emerald-800 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Activar +{req.durationDays}d</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handleRejectLiveRequest(req)}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-red-800 cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Rechazar</span>
                        </button>
                      </>
                    ) : (
                      <span
                        className={`text-xs font-bold ${
                          req.status === 'approved' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {req.status === 'approved' ? 'Aprobado' : 'Rechazado'}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Safety Reports */}
          <div className="space-y-3">
            <h2 className="font-display text-base font-extrabold text-[#111815] px-1 flex items-center gap-2">
              <Flag className="w-4 h-4 text-red-600" />
              <span>Reportes de transmisiones ({liveReports.length})</span>
            </h2>
            {liveReports.length === 0 ? (
              <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-6 text-center text-xs font-medium text-[#111815]/60">
                Sin reportes de transmisiones externas.
              </div>
            ) : (
              liveReports.map((rep) => {
                const safeRepUrl = getSafeLiveUrl(rep.liveUrl);
                const stallObj = stalls.find((s) => s.id === rep.stallId);
                return (
                  <div
                    key={rep.id}
                    className="rounded-2xl border border-red-100 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                  >
                    <div className="space-y-1">
                      <p className="font-display text-sm font-extrabold text-[#111815]">
                        {rep.businessName} · Casilla #{rep.stallNumber}
                      </p>
                      <p className="text-xs font-medium text-red-800">
                        Motivo: {rep.reason}
                      </p>
                      <p className="text-[11px] text-[#111815]/60">
                        Reportado por: {rep.reporterEmail} · {formatShortDate(rep.createdAt)}
                      </p>
                      {safeRepUrl && (
                        <a
                          href={safeRepUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#124E3F] hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Revisar enlace</span>
                        </a>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {stallObj && hasActiveLivePlan(stallObj) && (
                        <button
                          type="button"
                          onClick={() => void handleGrantLivePlan(stallObj, null)}
                          className="min-h-[36px] px-3 rounded-xl bg-red-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Revocar Live
                        </button>
                      )}
                      {rep.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMsg(null);
                            try {
                              await adminResolveLiveReport(rep.id);
                            } catch (err) {
                              setErrorMsg(
                                formatAdminError(
                                  err,
                                  'No se pudo marcar el reporte como revisado.'
                                )
                              );
                            }
                          }}
                          className="min-h-[36px] px-3 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-bold cursor-pointer"
                        >
                          Marcar revisado
                        </button>
                      ) : (
                        <span className="text-xs font-bold text-emerald-700">
                          Revisado
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab 3: All Stalls Control */}
      {activeTab === 'stalls' && (
        <div className="space-y-3">
          {demoStalls.length > 0 && (
            <div className="rounded-2xl border border-red-200 bg-red-50/75 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm font-semibold text-red-950">
                Tienes <strong>{demoStalls.length}</strong> casilla(s) demo activa(s) listas para liberar.
              </div>
              {confirmReleaseDemos ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === 'release-all-demos'}
                    onClick={() => void handleReleaseAllDemos()}
                    className="min-h-[34px] px-3 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition cursor-pointer disabled:opacity-60"
                  >
                    {busyId === 'release-all-demos'
                      ? 'Liberando...'
                      : `Sí, liberar ${demoStalls.length} demo(s)`}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === 'release-all-demos'}
                    onClick={() => setConfirmReleaseDemos(false)}
                    className="min-h-[34px] px-2.5 rounded-xl bg-white border border-red-200 text-red-800 text-xs font-semibold hover:bg-red-100 transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReleaseDemos(true)}
                  disabled={busyId !== null}
                  className="min-h-[36px] px-3.5 rounded-xl bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-red-800 transition cursor-pointer disabled:opacity-60"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Liberar todas las demos ({demoStalls.length})</span>
                </button>
              )}
            </div>
          )}

          {stalls.map((stall) => {
            const subState = getEffectiveSubscriptionState(stall);
            const overdueDays = getDaysOverdue(stall.nextPaymentDueAt);
            const contact = contactsMap[stall.id];

            const statusText =
              stall.occupancyStatus === 'available'
                ? 'Disponible'
                : stall.occupancyStatus === 'pending'
                  ? 'Pendiente Zigi'
                  : subState === 'suspended'
                    ? `Suspendida (${overdueDays}d atraso)`
                    : subState === 'overdue'
                      ? `Atrasada (${overdueDays}d)`
                      : 'Activa';

            return (
              <div
                key={stall.id}
                className="rounded-2xl border border-[#124E3F]/10 bg-white p-4 sm:p-5 space-y-3 shadow-xs"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <span className="font-mono-num text-xs font-bold text-[#124E3F]">
                        Casilla #{String(stall.stallNumber).padStart(2, '0')}
                      </span>
                      <span className="font-display text-base font-extrabold text-[#111815]">
                        {stall.businessName || 'Espacio Disponible'}
                      </span>
                      <span className="text-[#111815]/30" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`text-xs font-bold ${
                          statusText.startsWith('Activa')
                            ? 'text-emerald-700'
                            : statusText.startsWith('Disponible')
                              ? 'text-[#124E3F]'
                              : statusText.startsWith('Suspendida')
                                ? 'text-red-700'
                                : 'text-amber-700'
                        }`}
                      >
                        {statusText}
                      </span>
                    </div>

                    {stall.occupancyStatus !== 'available' && (
                      <p className="text-xs text-[#111815]/70 mt-1 font-mono-num">
                        {getBusinessTypeLabel(
                          stall.businessType,
                          stall.customCategory
                        )}{' '}
                        {stall.rentExempt
                          ? '· Exenta de renta (Q0.00/mes) · Sin vencimiento'
                          : `· Cuota: ${formatQuetzales(stall.monthlyFee)}/mes · Activación: ${formatShortDate(stall.activatedAt)} · Vencimiento: ${formatShortDate(stall.nextPaymentDueAt)}`}
                      </p>
                    )}

                    {stall.occupancyStatus === 'occupied' && hasActiveLivePlan(stall) && (
                      <p className="text-[11px] font-bold text-red-700 mt-1 inline-flex items-center gap-1">
                        <Radio className="w-3 h-3" />
                        <span>
                          Live Plus activo hasta {formatShortDate(stall.livePlanActiveUntil)}
                          {stall.isLiveNow ? ' · EN VIVO AHORA' : ''}
                        </span>
                      </p>
                    )}

                    {contact && (
                      <p className="text-xs font-semibold text-[#124E3F] mt-1">
                        Encargado: {contact.managerName} · Tel: {contact.phone}{' '}
                        · Dir: {contact.address}
                      </p>
                    )}

                    {isMarketSanJudas(stall) && (
                      <div className="mt-3 rounded-2xl border border-[#124E3F]/20 bg-[#E6F2EC]/65 p-3.5 space-y-2.5 max-w-xl">
                        <div className="flex items-center gap-2 text-xs font-extrabold text-[#124E3F]">
                          <Mail className="w-4 h-4 shrink-0" />
                          <span>
                            Dueño exclusivo por Gmail (solo Market San Judas)
                          </span>
                        </div>
                        {stall.ownershipClaimed && stall.claimedOwnerEmail ? (
                          <p className="text-xs font-semibold text-emerald-800">
                            Propiedad cedida a{' '}
                            <span className="font-bold">{stall.claimedOwnerEmail}</span>. El dueño tiene acceso total y ya no la administras tú.
                          </p>
                        ) : (
                          <>
                            <p className="text-[11px] text-[#111815]/75">
                              {stall.pendingOwnerEmail
                                ? `Esperando que ${stall.pendingOwnerEmail} inicie sesión con Google para activar su acceso total.`
                                : 'Ingresa el correo Gmail del dueño real. Si ya tiene cuenta, se transfiere al instante; si no, se activará cuando entre con ese Gmail.'}
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="email"
                                value={sanJudasEmailInput}
                                onChange={(e) => setSanJudasEmailInput(e.target.value)}
                                placeholder={
                                  stall.pendingOwnerEmail ||
                                  'dueno@gmail.com'
                                }
                                className="flex-1 min-h-[38px] rounded-xl border border-[#124E3F]/20 bg-white px-3 text-xs font-medium text-[#111815] focus:border-[#124E3F] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={busyId === `transfer-${stall.id}`}
                                onClick={() =>
                                  void handleAssignSanJudasOwner(
                                    stall,
                                    sanJudasEmailInput
                                  )
                                }
                                className="min-h-[38px] px-3.5 rounded-xl bg-[#124E3F] text-[#FCD34D] text-xs font-bold hover:bg-[#0C3A2E] transition cursor-pointer shrink-0 disabled:opacity-60"
                              >
                                {busyId === `transfer-${stall.id}`
                                  ? 'Asignando...'
                                  : 'Ceder propiedad'}
                              </button>
                              {stall.pendingOwnerEmail && (
                                <button
                                  type="button"
                                  disabled={busyId === `transfer-${stall.id}`}
                                  onClick={() =>
                                    void handleAssignSanJudasOwner(stall, '')
                                  }
                                  className="min-h-[38px] px-3 rounded-xl border border-red-200 bg-white text-red-700 text-xs font-bold hover:bg-red-50 transition cursor-pointer shrink-0 disabled:opacity-60"
                                >
                                  Cancelar
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {stall.occupancyStatus !== 'available' && (
                      <>
                        {stall.ownerId === user.uid && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenTenant(stall.id)}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#124E3F] text-[#FCD34D] text-xs font-bold hover:bg-[#0C3A2E] transition cursor-pointer"
                            >
                              Probar ajustes
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleLoadContact(stall.id)}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#124E3F]/15 text-xs font-semibold text-[#111815] hover:bg-[#E6F2EC] transition cursor-pointer"
                            >
                              Ver contacto
                            </button>
                          </>
                        )}

                        {!stall.rentExempt && (
                          <>
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() =>
                                void handleQuickSubUpdate(
                                  stall,
                                  { subscriptionStatus: 'active', daysOffsetFromNow: 30 },
                                  `Casilla #${stall.stallNumber} renovada +30 días.`
                                )
                              }
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 hover:bg-emerald-800 transition cursor-pointer disabled:opacity-60"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Renovar +30d</span>
                            </button>

                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() =>
                                void handleQuickSubUpdate(
                                  stall,
                                  { subscriptionStatus: 'active', daysOffsetFromNow: -4 },
                                  `Casilla #${stall.stallNumber} puesta en atraso (>3d) para pruebas.`
                                )
                              }
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold flex items-center gap-1 hover:bg-amber-700 transition cursor-pointer disabled:opacity-60"
                              title="Poner fecha de pago hace 4 días para probar suspensión automática"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                              <span>Simular &gt;3d atraso</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          disabled={busyId === `exempt-${stall.id}`}
                          onClick={() => void handleToggleRentExempt(stall)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-60 ${
                            stall.rentExempt
                              ? 'border-[#124E3F]/20 bg-[#E6F2EC] text-[#124E3F] hover:bg-[#D5E8DF]'
                              : 'border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50'
                          }`}
                        >
                          {stall.rentExempt ? 'Cobrar renta' : 'Exonerar renta'}
                        </button>

                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() =>
                            void handleQuickSubUpdate(
                              stall,
                              { subscriptionStatus: 'suspended' },
                              `Casilla #${stall.stallNumber} suspendida.`
                            )
                          }
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800 transition cursor-pointer disabled:opacity-60"
                        >
                          Suspender
                        </button>

                        <button
                          type="button"
                          disabled={busyId === `live-${stall.id}`}
                          onClick={() =>
                            void handleGrantLivePlan(
                              stall,
                              hasActiveLivePlan(stall) ? null : 30
                            )
                          }
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 transition cursor-pointer ${
                            hasActiveLivePlan(stall)
                              ? 'border border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
                              : 'bg-red-600 text-white hover:bg-red-700'
                          }`}
                        >
                          <Radio className="w-3.5 h-3.5" />
                          <span>
                            {hasActiveLivePlan(stall) ? 'Revocar Live' : '+30d Live'}
                          </span>
                        </button>

                        {confirmReleaseStallId === stall.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === `release-${stall.id}`}
                              onClick={() => void handleReleaseStall(stall)}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 transition cursor-pointer disabled:opacity-60"
                            >
                              {busyId === `release-${stall.id}`
                                ? 'Liberando...'
                                : 'Confirmar liberar'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === `release-${stall.id}`}
                              onClick={() => setConfirmReleaseStallId(null)}
                              className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => {
                              setConfirmDeleteStallId(null);
                              setConfirmReleaseStallId(stall.id);
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 transition cursor-pointer disabled:opacity-60"
                          >
                            Liberar casilla
                          </button>
                        )}
                      </>
                    )}

                    {confirmDeleteStallId === stall.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === `delete-${stall.id}`}
                          onClick={() => void handleDeleteStall(stall)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-900 text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-black transition cursor-pointer disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {busyId === `delete-${stall.id}`
                              ? 'Eliminando...'
                              : 'Confirmar eliminar'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === `delete-${stall.id}`}
                          onClick={() => setConfirmDeleteStallId(null)}
                          className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => {
                          setConfirmReleaseStallId(null);
                          setConfirmDeleteStallId(stall.id);
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-300 bg-red-50 text-red-900 text-xs font-bold inline-flex items-center gap-1 hover:bg-red-100 transition cursor-pointer disabled:opacity-60"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Eliminar casilla</span>
                      </button>
                    )}
                  </div>
                </div>

                {releaseErrorStallId === stall.id && errorMsg && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-900 break-words whitespace-pre-wrap overflow-hidden">
                    {errorMsg}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tab: Identity Verifications (Private DPI) */}
      {activeTab === 'identities' && (
        <div className="space-y-3">
          {identityUsers.length === 0 ? (
            <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-10 text-center text-sm font-medium text-[#111815]/65 shadow-xs">
              Aún no hay usuarios que hayan enviado su DPI para verificación.
            </div>
          ) : (
            identityUsers.map((u) => {
              const avatar = u.customPhotoUrl || u.photoURL || '';
              return (
                <div
                  key={u.uid}
                  className="rounded-3xl border border-[#124E3F]/12 bg-white p-5 space-y-3.5 shadow-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {avatar ? (
                        <img
                          src={avatar}
                          alt={u.displayName}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-full object-cover ring-2 ring-[#124E3F]/15 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-[#124E3F] text-[#FCD34D] flex items-center justify-center font-extrabold shrink-0">
                          {(u.displayName || 'U').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-display font-extrabold text-sm text-[#111815] truncate">
                          {u.displayName}
                        </p>
                        <p className="text-xs text-[#111815]/65 truncate">
                          {u.email}
                          {u.phone ? ` · ${u.phone}` : ''}
                        </p>
                        {u.ownerBio && (
                          <p className="text-xs text-[#111815]/75">
                            {u.ownerBio}
                          </p>
                        )}
                        <p className="text-xs font-bold text-[#124E3F] font-mono-num">
                          DPI: {u.dpiNumber || 'No ingresado'}
                        </p>
                        {u.contactHoursStart && u.contactHoursEnd && (
                          <p className="text-[11px] text-[#111815]/60">
                            Horario avisos: {u.contactHoursStart} – {u.contactHoursEnd}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {u.dpiDocumentUrl && (
                        <button
                          type="button"
                          onClick={() => setZoomedIdentityDoc(u)}
                          className="w-20 h-14 rounded-xl border border-[#124E3F]/20 bg-[#F8FAF8] overflow-hidden cursor-pointer hover:opacity-90 transition"
                          title="Ampliar foto DPI"
                        >
                          <img
                            src={u.dpiDocumentUrl}
                            alt={`DPI de ${u.displayName}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                      <span
                        className={`text-xs font-bold ${
                          u.identityStatus === 'verified'
                            ? 'text-emerald-700'
                            : u.identityStatus === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {u.identityStatus === 'verified'
                          ? 'Verificado'
                          : u.identityStatus === 'rejected'
                            ? 'Rechazado'
                            : 'En revisión'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-[#124E3F]/10">
                    <input
                      type="text"
                      maxLength={200}
                      value={identityNotes[u.uid] ?? u.identityNote ?? ''}
                      onChange={(e) =>
                        setIdentityNotes((prev) => ({
                          ...prev,
                          [u.uid]: e.target.value,
                        }))
                      }
                      placeholder="Nota para el usuario (opcional)"
                      className="flex-1 min-h-[38px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3 text-xs font-medium focus:bg-white focus:border-[#124E3F] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busyId === `id-${u.uid}`}
                      onClick={() => void handleReviewIdentity(u, 'verified')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#124E3F] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#0C3A2E] transition cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verificar</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === `id-${u.uid}`}
                      onClick={() => void handleReviewIdentity(u, 'rejected')}
                      className="min-h-[38px] px-4 rounded-xl border border-red-200 bg-white text-red-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-red-50 transition cursor-pointer disabled:opacity-60"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rechazar</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {zoomedIdentityDoc && zoomedIdentityDoc.dpiDocumentUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setZoomedIdentityDoc(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="font-display text-sm font-extrabold text-[#111815]">
                DPI — {zoomedIdentityDoc.displayName} ({zoomedIdentityDoc.dpiNumber || 'S/N'})
              </p>
              <button
                type="button"
                onClick={() => setZoomedIdentityDoc(null)}
                className="p-1.5 rounded-xl hover:bg-black/5 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={zoomedIdentityDoc.dpiDocumentUrl}
              alt={`Documento DPI de ${zoomedIdentityDoc.displayName}`}
              className="w-full max-h-[70vh] object-contain rounded-2xl bg-[#F4F7F4]"
            />
          </div>
        </div>
      )}
    </section>
  );
};
