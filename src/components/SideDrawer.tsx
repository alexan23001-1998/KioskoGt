import React from 'react';
import {
  Briefcase,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  Package,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Store,
  Truck,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { BusinessType } from '../types/kiosko';

export type AppView = 'grid' | 'profile' | 'tenant' | 'admin';

export type CategoryFilter = 'all' | Exclude<BusinessType, 'none'>;

interface SideDrawerProps {
  open: boolean;
  onClose: () => void;
  userDisplayName: string;
  userEmail: string;
  userPhotoUrl?: string;
  isAdmin: boolean;
  hasOwnedStall: boolean;
  isStaffOnly?: boolean;
  hasRentReminder?: boolean;
  activeView: AppView;
  categoryFilter: CategoryFilter;
  onSelectCategory: (cat: CategoryFilter) => void;
  onSelectView: (view: AppView) => void;
  onOpenLegalSupport?: (tab?: 'terms' | 'support') => void;
  onSignOut: () => void;
}

export const SideDrawer: React.FC<SideDrawerProps> = ({
  open,
  onClose,
  userDisplayName,
  userEmail,
  userPhotoUrl,
  isAdmin,
  hasOwnedStall,
  isStaffOnly,
  hasRentReminder,
  activeView,
  categoryFilter,
  onSelectCategory,
  onSelectView,
  onOpenLegalSupport,
  onSignOut,
}) => {
  if (!open) return null;

  const navItemClass = (isActive: boolean) =>
    `w-full min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all duration-150 text-left cursor-pointer ${
      isActive
        ? 'bg-[#FBBF24] text-[#111815] shadow-sm'
        : 'text-white/85 hover:text-white hover:bg-white/10'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-[#111815]/55 backdrop-blur-sm kiosko-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 w-[296px] max-w-[85vw] h-full bg-gradient-to-b from-[#124E3F] to-[#0C3A2E] text-white border-r border-white/10 flex flex-col shadow-2xl kiosko-slide-right">
        {/* Drawer Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {userPhotoUrl ? (
              <img
                src={userPhotoUrl}
                alt={userDisplayName}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full ring-2 ring-[#FBBF24]/80 object-cover shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-[#FBBF24] text-[#111815] flex items-center justify-center font-bold shrink-0">
                {userDisplayName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold truncate text-white">
                {userDisplayName}
              </p>
              <p className="text-xs text-white/65 truncate">{userEmail}</p>
              {isAdmin && (
                <p className="text-[11px] font-semibold text-[#FCD34D] truncate mt-0.5">
                  Administrador y Dueño
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          <button
            type="button"
            onClick={() => {
              onSelectView('profile');
              onClose();
            }}
            className={navItemClass(activeView === 'profile')}
          >
            <UserIcon className="w-4 h-4 shrink-0" />
            <span>Perfil</span>
          </button>

          <div className="pt-4 pb-1.5 px-3 text-xs font-semibold text-[#FCD34D]/85">
            Explorar casillas
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectCategory('all');
              onSelectView('grid');
              onClose();
            }}
            className={navItemClass(
              activeView === 'grid' && categoryFilter === 'all'
            )}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span>Todos los locales</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectCategory('ambulante');
              onSelectView('grid');
              onClose();
            }}
            className={navItemClass(
              activeView === 'grid' && categoryFilter === 'ambulante'
            )}
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>Micro negocios</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectCategory('tienda');
              onSelectView('grid');
              onClose();
            }}
            className={navItemClass(
              activeView === 'grid' && categoryFilter === 'tienda'
            )}
          >
            <Store className="w-4 h-4 shrink-0" />
            <span>Tiendas</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectCategory('abarroteria');
              onSelectView('grid');
              onClose();
            }}
            className={navItemClass(
              activeView === 'grid' && categoryFilter === 'abarroteria'
            )}
          >
            <ShoppingBasket className="w-4 h-4 shrink-0" />
            <span>Abarroterías</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectCategory('distribuidora');
              onSelectView('grid');
              onClose();
            }}
            className={navItemClass(
              activeView === 'grid' && categoryFilter === 'distribuidora'
            )}
          >
            <Truck className="w-4 h-4 shrink-0" />
            <span>Distribuidoras</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectCategory('otro');
              onSelectView('grid');
              onClose();
            }}
            className={navItemClass(
              activeView === 'grid' && categoryFilter === 'otro'
            )}
          >
            <Briefcase className="w-4 h-4 shrink-0" />
            <span>Otros negocios</span>
          </button>

          {(hasOwnedStall || isAdmin) && (
            <div className="pt-4 pb-1.5 px-3 text-xs font-semibold text-[#FCD34D]/85">
              Gestión
            </div>
          )}

          {hasOwnedStall && (
            <button
              type="button"
              onClick={() => {
                onSelectView('tenant');
                onClose();
              }}
              className={navItemClass(activeView === 'tenant')}
            >
              <Package className="w-4 h-4 shrink-0" />
              <span className="flex-1 truncate">
                {isStaffOnly ? 'Mi Trabajo (Personal)' : 'Mi Negocio (Inquilino)'}
              </span>
              {hasRentReminder && (
                <span
                  className="w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-white/40 shrink-0"
                  title="Recordatorio de renta"
                />
              )}
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                onSelectView('admin');
                onClose();
              }}
              className={navItemClass(activeView === 'admin')}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Panel de Administrador</span>
            </button>
          )}

          {onOpenLegalSupport && (
            <button
              type="button"
              onClick={() => {
                onOpenLegalSupport('support');
                onClose();
              }}
              className={navItemClass(false)}
            >
              <LifeBuoy className="w-4 h-4 shrink-0" />
              <span>Términos y soporte</span>
            </button>
          )}
        </nav>

        {/* Sign out */}
        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white/80 hover:text-white hover:bg-black/25 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
