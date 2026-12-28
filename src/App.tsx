/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Bell, Store, X } from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import {
  ADMIN_EMAIL,
  getEffectiveSubscriptionState,
  isMarketSanJudas,
  type Order,
  type OrderItem,
  type StaffAssignment,
  type Stall,
  type UserProfile,
} from './types/kiosko';
import {
  adminEnsureMinimumStalls,
  adminSeedMarketplace,
  claimMarketSanJudasOwnership,
  ensureUserProfile,
  subscribeStalls,
  subscribeUserStaffAssignments,
} from './services/kioskoService';
import { STAFF_ROLE_LABELS } from './components/tenant/StaffAndSecurityTab';
import { WelcomeScreen } from './components/WelcomeScreen';
import { TopBar } from './components/TopBar';
import {
  SideDrawer,
  type AppView,
  type CategoryFilter,
} from './components/SideDrawer';
import { StallGrid } from './components/StallGrid';
import { RentalModal } from './components/RentalModal';
import { StorefrontModal } from './components/StorefrontModal';
import { TenantPanel } from './components/TenantPanel';
import { ProfileView } from './components/ProfileView';
import { AdminPanel } from './components/AdminPanel';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LegalSupportModal } from './components/LegalSupportModal';
import { useOrderAlerts } from './hooks/useOrderAlerts';
import { getMostUrgentRentReminder } from './utils/rentReminder';
import { playOrderUpdateSound } from './utils/alerts';

function KioskoAppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [stalls, setStalls] = useState<Stall[]>([]);
  const [staffAssignments, setStaffAssignments] = useState<StaffAssignment[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('grid');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const [rentTargetStall, setRentTargetStall] = useState<Stall | null>(null);
  const [storefrontStall, setStorefrontStall] = useState<Stall | null>(null);
  const [reorderItems, setReorderItems] = useState<OrderItem[] | undefined>(
    undefined
  );
  const [tenantInitialStallId, setTenantInitialStallId] = useState<
    string | null
  >(null);
  const [pendingNoticeStall, setPendingNoticeStall] = useState<Stall | null>(
    null
  );
  const [seeding, setSeeding] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<'terms' | 'privacy' | 'support'>('terms');
  const [rentBannerDismissed, setRentBannerDismissed] = useState(false);
  const rentAlertPlayedRef = useRef(false);
  const autoExpandedRef = useRef(false);
  const [qrNotice, setQrNotice] = useState<string | null>(null);
  const [pendingQrTarget, setPendingQrTarget] = useState<{
    casilla: string;
    qr: string | null;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const fromUrlCasilla = params.get('casilla')?.trim() || '';
    const fromUrlQr = params.get('qr')?.trim() || null;
    if (fromUrlCasilla || fromUrlQr) {
      const target = { casilla: fromUrlCasilla, qr: fromUrlQr };
      try {
        window.sessionStorage.setItem(
          'kiosk_target_stall',
          JSON.stringify(target)
        );
      } catch {
        // Ignore storage error
      }
      return target;
    }
    try {
      const raw = window.sessionStorage.getItem('kiosk_target_stall');
      if (!raw) return null;
      if (raw.startsWith('{')) {
        const parsed = JSON.parse(raw) as {
          casilla?: string;
          qr?: string | null;
        };
        if (parsed.casilla || parsed.qr) {
          return { casilla: parsed.casilla || '', qr: parsed.qr || null };
        }
      }
      return { casilla: raw, qr: null };
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const isPrimaryAdminEmail =
          firebaseUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
        if (isPrimaryAdminEmail) {
          setIsAdmin(true);
        }
        try {
          const res = await ensureUserProfile(firebaseUser);
          setProfile(res.profile);
          setIsAdmin(res.isAdmin || isPrimaryAdminEmail);
        } catch (err) {
          console.error(err);
        }
      } else {
        setProfile(null);
        setIsAdmin(false);
        setStalls([]);
        autoExpandedRef.current = false;
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    const unsub = subscribeStalls(setStalls);
    return unsub;
  }, [authReady, user?.uid]);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !user.email) {
      setStaffAssignments([]);
      return;
    }
    const unsub = subscribeUserStaffAssignments(
      user.email,
      setStaffAssignments
    );
    return unsub;
  }, [authReady, user?.uid, user?.email, user?.emailVerified]);

  useEffect(() => {
    if (!authReady || !user || profile) return;
    const handleOnline = () => {
      const isPrimaryAdminEmail =
        user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
      void ensureUserProfile(user)
        .then((res) => {
          setProfile(res.profile);
          setIsAdmin(res.isAdmin || isPrimaryAdminEmail);
        })
        .catch(() => {
          // Will retry on next reconnect/refresh
        });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [authReady, user, profile]);

  useEffect(() => {
    if (!isAdmin || autoExpandedRef.current) return;
    if (stalls.length > 0 && stalls.length < 36) {
      autoExpandedRef.current = true;
      void adminEnsureMinimumStalls(stalls, 36).catch(console.error);
    }
  }, [isAdmin, stalls]);

  useEffect(() => {
    if (!user || !pendingQrTarget || stalls.length === 0) return;
    const target = pendingQrTarget;
    setPendingQrTarget(null);
    try {
      window.sessionStorage.removeItem('kiosk_target_stall');
      const url = new URL(window.location.href);
      let changed = false;
      if (url.searchParams.has('casilla')) {
        url.searchParams.delete('casilla');
        changed = true;
      }
      if (url.searchParams.has('qr')) {
        url.searchParams.delete('qr');
        changed = true;
      }
      if (changed) {
        window.history.replaceState({}, '', url.pathname + url.search);
      }
    } catch {
      // Ignore history/storage cleanup error
    }

    if (target.qr) {
      const exactMatch = stalls.find(
        (s) =>
          s.occupancyStatus === 'occupied' &&
          Boolean(s.qrToken) &&
          s.qrToken === target.qr
      );
      if (exactMatch) {
        handleSelectStall(exactMatch);
      } else {
        setQrNotice(
          'Este código QR ya no está activo o pertenecía a un alquiler anterior. Pide el nuevo QR actualizado del negocio.'
        );
      }
      return;
    }

    const legacyMatch = stalls.find(
      (s) =>
        s.id === target.casilla || String(s.stallNumber) === target.casilla
    );
    if (!legacyMatch) {
      setQrNotice('No se encontró la casilla del código QR escaneado.');
      return;
    }
    if (legacyMatch.qrToken && legacyMatch.qrToken.trim().length > 0) {
      setQrNotice(
        'Este enlace antiguo ya no coincide con el QR único actual de la casilla. Pide el nuevo QR del negocio para entrar sin errores.'
      );
      return;
    }
    handleSelectStall(legacyMatch);
  }, [user, pendingQrTarget, stalls]);

  const ownedStalls = useMemo(
    () =>
      user ? stalls.filter((s) => s.ownerId && s.ownerId === user.uid) : [],
    [stalls, user]
  );

  const staffStalls = useMemo(() => {
    if (!user || staffAssignments.length === 0) return [];
    return stalls.filter(
      (s) =>
        s.occupancyStatus === 'occupied' &&
        s.ownerId !== user.uid &&
        staffAssignments.some(
          (a) => a.active && a.stallId === s.id && a.ownerId === s.ownerId
        )
    );
  }, [stalls, user, staffAssignments]);

  const accessibleStalls = useMemo(() => {
    const map = new Map<string, Stall>();
    for (const s of ownedStalls) map.set(s.id, s);
    for (const s of staffStalls) {
      if (!map.has(s.id)) map.set(s.id, s);
    }
    return Array.from(map.values());
  }, [ownedStalls, staffStalls]);

  const [claimingSanJudas, setClaimingSanJudas] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  const claimableSanJudas = useMemo(() => {
    if (!user || !user.emailVerified || !user.email) return null;
    const email = user.email.trim().toLowerCase();
    return (
      stalls.find(
        (s) =>
          isMarketSanJudas(s) &&
          !s.ownershipClaimed &&
          Boolean(s.pendingOwnerEmail) &&
          s.pendingOwnerEmail!.trim().toLowerCase() === email
      ) || null
    );
  }, [stalls, user]);

  const handleClaimSanJudas = async () => {
    if (!user || !claimableSanJudas) return;
    setClaimingSanJudas(true);
    setClaimError(null);
    try {
      await claimMarketSanJudasOwnership(claimableSanJudas, user);
      setTenantInitialStallId(claimableSanJudas.id);
      setActiveView('tenant');
    } catch (err) {
      setClaimError(
        err instanceof Error
          ? err.message
          : 'No se pudo activar tu acceso a Market San Judas.'
      );
    } finally {
      setClaimingSanJudas(false);
    }
  };

  const { toast: alertToast, dismissToast } = useOrderAlerts({
    userId: user?.uid || null,
    hasOwnedStalls: ownedStalls.length > 0,
  });

  const rentReminder = useMemo(
    () => getMostUrgentRentReminder(ownedStalls),
    [ownedStalls]
  );

  useEffect(() => {
    if (!rentReminder || rentAlertPlayedRef.current) return;
    if (rentReminder.info.isUrgent) {
      rentAlertPlayedRef.current = true;
      playOrderUpdateSound();
    }
  }, [rentReminder]);

  const liveStorefrontStall = useMemo(
    () =>
      storefrontStall
        ? stalls.find((s) => s.id === storefrontStall.id) || storefrontStall
        : null,
    [stalls, storefrontStall]
  );

  const handleReorder = (order: Order) => {
    const target = stalls.find((s) => s.id === order.stallId);
    if (!target || target.occupancyStatus !== 'occupied') {
      return;
    }
    setReorderItems(order.items);
    setStorefrontStall(target);
  };

  const handleGoogleLogin = async () => {
    setLoginLoading(true);
    setLoginError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar sesión con Google.'
      );
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSignOut = async () => {
    setDrawerOpen(false);
    await signOut(auth);
    setActiveView('grid');
  };

  const handleSeedMarketplace = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await adminSeedMarketplace(user.uid);
    } finally {
      setSeeding(false);
    }
  };

  const handleSelectStall = (stall: Stall) => {
    if (!user) return;
    if (stall.occupancyStatus === 'available') {
      setRentTargetStall(stall);
      return;
    }

    if (stall.occupancyStatus === 'pending') {
      if (stall.ownerId === user.uid) {
        setTenantInitialStallId(stall.id);
        setActiveView('tenant');
      } else {
        setPendingNoticeStall(stall);
      }
      return;
    }

    const subState = getEffectiveSubscriptionState(stall);
    if (subState === 'suspended') {
      if (stall.ownerId === user.uid) {
        setTenantInitialStallId(stall.id);
        setActiveView('tenant');
      } else {
        setPendingNoticeStall(stall);
      }
      return;
    }

    setStorefrontStall(stall);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F7F4] text-[#111815] flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-2xl bg-[#124E3F] text-[#FCD34D] flex items-center justify-center font-display font-extrabold text-xl shadow-md mb-4">
          K
        </div>
        <h1 className="font-display text-3xl font-extrabold tracking-tight">
          KioskoGT
        </h1>
        <p className="mt-1.5 text-sm font-medium text-[#124E3F]/80">
          Cargando plataforma...
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <WelcomeScreen
          onLogin={() => void handleGoogleLogin()}
          loading={loginLoading}
          errorMsg={loginError}
          pendingStallTarget={Boolean(pendingQrTarget)}
        />
        <OfflineIndicator />
      </>
    );
  }

  const sectionLabel =
    activeView === 'profile'
      ? 'Perfil'
      : activeView === 'tenant'
        ? 'Panel de Inquilino'
        : activeView === 'admin'
          ? 'Administrador'
          : categoryFilter === 'all'
            ? 'Todos los locales'
            : categoryFilter === 'ambulante'
              ? 'Micro negocios'
              : categoryFilter === 'tienda'
                ? 'Tiendas'
                : categoryFilter === 'abarroteria'
                  ? 'Abarroterías'
                  : categoryFilter === 'distribuidora'
                    ? 'Distribuidoras'
                    : 'Otros negocios';

  return (
    <div className="min-h-screen bg-[#F4F7F4] text-[#111815] flex flex-col">
      <TopBar
        onOpenMenu={() => setDrawerOpen(true)}
        onGoHome={() => {
          setActiveView('grid');
          setCategoryFilter('all');
        }}
        activeSectionLabel={sectionLabel}
      />

      <SideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        userDisplayName={profile?.displayName || user.displayName || 'Usuario KioskoGT'}
        userEmail={user.email || ''}
        userPhotoUrl={profile?.customPhotoUrl || user.photoURL || undefined}
        isAdmin={isAdmin}
        hasOwnedStall={accessibleStalls.length > 0}
        isStaffOnly={ownedStalls.length === 0 && staffStalls.length > 0}
        hasRentReminder={Boolean(rentReminder)}
        activeView={activeView}
        categoryFilter={categoryFilter}
        onSelectCategory={setCategoryFilter}
        onSelectView={(view) => {
          if (view === 'tenant') {
            setTenantInitialStallId(accessibleStalls[0]?.id || null);
          }
          setActiveView(view);
        }}
        onOpenLegalSupport={(tab = 'support') => {
          setLegalTab(tab);
          setLegalOpen(true);
        }}
        onSignOut={() => void handleSignOut()}
      />

      {rentReminder && !rentBannerDismissed && activeView !== 'tenant' && (
        <div
          className={`border-b px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm ${
            rentReminder.info.isUrgent
              ? 'bg-amber-100 border-amber-300 text-amber-950'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
            <p className="font-semibold truncate sm:whitespace-normal">
              {rentReminder.info.message}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setTenantInitialStallId(rentReminder.stall.id);
                setActiveView('tenant');
              }}
              className="px-2.5 py-1 rounded-lg bg-[#124E3F] text-white text-xs font-bold hover:bg-[#0C3A2E] transition cursor-pointer"
            >
              Ir a renovar
            </button>
            <button
              type="button"
              onClick={() => setRentBannerDismissed(true)}
              aria-label="Ocultar recordatorio"
              className="p-1 rounded-lg hover:bg-black/10 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {claimableSanJudas && (
        <div className="mx-auto max-w-6xl w-full px-4 pt-3">
          <div className="rounded-2xl border border-[#124E3F]/25 bg-[#E6F2EC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#124E3F] text-[#FCD34D] flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-base font-extrabold text-[#111815]">
                  ¡Bienvenido! Eres el dueño de Market San Judas
                </p>
                <p className="text-xs text-[#111815]/75 mt-0.5">
                  Tu correo {user?.email} está asignado a la Casilla #
                  {claimableSanJudas.stallNumber} (sin cobro de renta). Toca para activar tu acceso total.
                </p>
                {claimError && (
                  <p className="text-xs font-bold text-red-700 mt-1">
                    {claimError}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={claimingSanJudas}
              onClick={() => void handleClaimSanJudas()}
              className="min-h-[42px] px-5 rounded-xl bg-[#124E3F] text-[#FCD34D] text-xs sm:text-sm font-bold hover:bg-[#0C3A2E] transition cursor-pointer shrink-0 disabled:opacity-60 shadow-xs"
            >
              {claimingSanJudas ? 'Activando...' : 'Activar acceso total'}
            </button>
          </div>
        </div>
      )}

      {staffStalls.length > 0 && activeView !== 'tenant' && (
        <div className="mx-auto max-w-6xl w-full px-4 pt-3">
          <div className="rounded-2xl border border-[#124E3F]/20 bg-white p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#E6F2EC] text-[#124E3F] flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-extrabold text-[#111815]">
                  Tienes acceso de personal asignado ({staffStalls.length}{' '}
                  {staffStalls.length === 1 ? 'casilla' : 'casillas'})
                </p>
                <p className="text-xs text-[#111815]/70 mt-0.5 truncate">
                  {staffStalls
                    .map((s) => {
                      const roleObj = staffAssignments.find(
                        (a) =>
                          a.active &&
                          a.stallId === s.id &&
                          a.ownerId === s.ownerId
                      );
                      return `${s.businessName} (${
                        roleObj ? STAFF_ROLE_LABELS[roleObj.role] : 'Empleado'
                      })`;
                    })
                    .join(' · ')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setTenantInitialStallId(staffStalls[0].id);
                setActiveView('tenant');
              }}
              className="min-h-[40px] px-4 rounded-xl bg-[#124E3F] text-white text-xs font-bold hover:bg-[#0C3A2E] transition cursor-pointer shrink-0 shadow-xs"
            >
              Entrar con mi rol
            </button>
          </div>
        </div>
      )}

      {qrNotice && (
        <div className="mx-auto max-w-6xl w-full px-4 pt-3">
          <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-amber-950 shadow-xs">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p className="font-semibold">{qrNotice}</p>
            </div>
            <button
              type="button"
              onClick={() => setQrNotice(null)}
              aria-label="Cerrar aviso de QR"
              className="p-1 rounded-lg hover:bg-black/10 transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 pb-12">
        {activeView === 'grid' && (
          <StallGrid
            stalls={stalls}
            currentUser={user}
            currentUserId={user.uid}
            isAdmin={isAdmin}
            categoryFilter={categoryFilter}
            onChangeCategory={setCategoryFilter}
            onSelectStall={handleSelectStall}
            onSeedMarketplace={() => void handleSeedMarketplace()}
            seeding={seeding}
          />
        )}

        {activeView === 'profile' && (
          <ProfileView
            user={user}
            profile={profile}
            isAdmin={isAdmin}
            ownedStalls={ownedStalls}
            stalls={stalls}
            onReorder={handleReorder}
            onOpenTenant={(stallId) => {
              setTenantInitialStallId(stallId);
              setActiveView('tenant');
            }}
            onOpenAdmin={() => setActiveView('admin')}
            onProfileUpdated={(patch) =>
              setProfile((prev) => (prev ? { ...prev, ...patch } : prev))
            }
            onBack={() => setActiveView('grid')}
          />
        )}

        {activeView === 'tenant' && (
          <TenantPanel
            user={user}
            ownedStalls={
              isAdmin &&
              tenantInitialStallId &&
              !accessibleStalls.some((s) => s.id === tenantInitialStallId)
                ? [
                    ...stalls.filter((s) => s.id === tenantInitialStallId),
                    ...accessibleStalls,
                  ]
                : accessibleStalls
            }
            staffAssignments={staffAssignments}
            initialStallId={tenantInitialStallId}
            onBack={() => setActiveView('grid')}
            onPreviewStorefront={(st) => setStorefrontStall(st)}
          />
        )}

        {activeView === 'admin' && isAdmin && (
          <AdminPanel
            user={user}
            stalls={stalls}
            onSeedMarketplace={() => void handleSeedMarketplace()}
            seeding={seeding}
            onOpenTenant={(stallId) => {
              setTenantInitialStallId(stallId);
              setActiveView('tenant');
            }}
            onBack={() => setActiveView('grid')}
          />
        )}
      </main>

      <footer className="border-t border-[#124E3F]/10 bg-white/70 px-4 py-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
          <p className="font-medium">
            © {new Date().getFullYear()} KioskoGT · Marketplace de casillas digitales
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => {
                setLegalTab('terms');
                setLegalOpen(true);
              }}
              className="hover:text-[#124E3F] font-semibold underline-offset-2 hover:underline cursor-pointer"
            >
              Términos
            </button>
            <button
              type="button"
              onClick={() => {
                setLegalTab('privacy');
                setLegalOpen(true);
              }}
              className="hover:text-[#124E3F] font-semibold underline-offset-2 hover:underline cursor-pointer"
            >
              Política de privacidad
            </button>
            <button
              type="button"
              onClick={() => {
                setLegalTab('support');
                setLegalOpen(true);
              }}
              className="hover:text-[#124E3F] font-semibold underline-offset-2 hover:underline cursor-pointer"
            >
              Soporte y ayuda
            </button>
          </div>
        </div>
      </footer>

      <LegalSupportModal
        open={legalOpen}
        initialTab={legalTab}
        user={user}
        onClose={() => setLegalOpen(false)}
        onRequestSignIn={() => {
          setLegalOpen(false);
          void handleGoogleLogin();
        }}
      />

      {rentTargetStall && (
        <RentalModal
          stall={rentTargetStall}
          user={user}
          onClose={() => setRentTargetStall(null)}
          onOpenTenant={(stallId) => {
            setRentTargetStall(null);
            setTenantInitialStallId(stallId);
            setActiveView('tenant');
          }}
        />
      )}

      {liveStorefrontStall && (
        <StorefrontModal
          stall={liveStorefrontStall}
          user={user}
          userProfile={profile}
          onProfileUpdated={(patch) =>
            setProfile((prev) => (prev ? { ...prev, ...patch } : prev))
          }
          defaultPhone={profile?.phone || ''}
          initialCartItems={reorderItems}
          onClose={() => {
            setStorefrontStall(null);
            setReorderItems(undefined);
          }}
        />
      )}

      {pendingNoticeStall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111815]/60 backdrop-blur-sm p-4 kiosko-fade-in">
          <div className="w-full max-w-sm rounded-3xl border border-[#124E3F]/15 bg-white p-6 space-y-4 text-center shadow-2xl kiosko-slide-up">
            <h3 className="font-display text-lg font-extrabold text-[#111815]">
              {pendingNoticeStall.occupancyStatus === 'pending'
                ? 'Casilla en proceso de validación'
                : 'Local suspendido temporalmente'}
            </h3>
            <p className="text-sm text-[#111815]/75">
              {pendingNoticeStall.occupancyStatus === 'pending'
                ? `La Casilla #${pendingNoticeStall.stallNumber} ya tiene una solicitud pendiente de aprobación Zigi.`
                : `El local "${pendingNoticeStall.businessName}" se encuentra suspendido temporalmente por falta de pago y su catálogo no está disponible para pedidos.`}
            </p>
            <button
              type="button"
              onClick={() => setPendingNoticeStall(null)}
              className="w-full min-h-[44px] rounded-2xl bg-[#124E3F] text-white font-semibold text-sm hover:bg-[#0C3A2E] transition cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {alertToast && (
        <div className="fixed bottom-4 right-4 z-[70] max-w-sm w-[calc(100%-2rem)] rounded-2xl border border-[#FCD34D]/40 bg-[#124E3F] text-white p-4 shadow-2xl flex items-start gap-3 kiosko-slide-up">
          <div className="w-9 h-9 rounded-xl bg-[#FCD34D] text-[#111815] flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (alertToast.target === 'tenant') {
                if (alertToast.stallId) {
                  setTenantInitialStallId(alertToast.stallId);
                }
                setActiveView('tenant');
              } else {
                setActiveView('profile');
              }
              dismissToast();
            }}
            className="flex-1 min-w-0 text-left cursor-pointer"
          >
            <p className="font-display text-sm font-extrabold text-[#FCD34D] truncate">
              {alertToast.title}
            </p>
            <p className="text-xs text-white/90 mt-0.5 line-clamp-2">
              {alertToast.body}
            </p>
            <p className="text-[10px] font-bold text-[#FCD34D]/90 underline underline-offset-2 mt-1">
              {alertToast.target === 'tenant' ? 'Ver pedidos' : 'Ver mis órdenes'}
            </p>
          </button>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Cerrar alerta"
            className="p-1 rounded-lg text-white/70 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KioskoAppContent />
    </ErrorBoundary>
  );
}
