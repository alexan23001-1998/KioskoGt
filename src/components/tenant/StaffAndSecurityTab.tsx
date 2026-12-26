import React, { useState } from 'react';
import {
  Edit3,
  KeyRound,
  Lock,
  Mail,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  isValidGmailAddress,
  normalizeStaffEmail,
  type StaffRole,
  type StallSecurityConfig,
  type StallStaffMember,
} from '../../types/kiosko';
import {
  deleteStaffMember,
  saveOwnerSecurityPin,
  upsertStaffMember,
} from '../../services/kioskoService';
import { hashSecretPin } from '../../utils/pinHash';

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  gerente: 'Gerente',
  cajero: 'Cajero / Ventas',
  bodega: 'Encargado de Inventario',
  repartidor: 'Repartidor / Entregas',
};

export const STAFF_ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  gerente: 'Órdenes, inventario, cierres de caja, ajustes del local y QR.',
  cajero: 'Órdenes de clientes, cierre de caja diario y QR del negocio.',
  bodega: 'Inventario, stock, categorías y revisión quincenal/mensual.',
  repartidor: 'Órdenes asignadas, entregas y QR del negocio.',
};

interface StaffAndSecurityTabProps {
  stallId: string;
  ownerId: string;
  ownerEmail?: string;
  securityConfig: StallSecurityConfig | null;
  staffList: StallStaffMember[];
  onSecurityUpdated: (cfg: StallSecurityConfig) => void;
  onLockToPinScreen: () => void;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
  onAuditEvent?: (action: string, summary: string) => void;
}

export const StaffAndSecurityTab: React.FC<StaffAndSecurityTabProps> = ({
  stallId,
  ownerId,
  ownerEmail,
  securityConfig,
  staffList,
  onSecurityUpdated,
  onLockToPinScreen,
  onFeedback,
  onError,
  onAuditEvent,
}) => {
  // Owner separate password/PIN
  const [ownerPin, setOwnerPin] = useState('');
  const [ownerPinConfirm, setOwnerPinConfirm] = useState('');
  const [savingOwnerPin, setSavingOwnerPin] = useState(false);

  // Quick employee PIN reset
  const [resettingStaffId, setResettingStaffId] = useState<string | null>(null);
  const [resetPinValue, setResetPinValue] = useState('');
  const [savingResetPin, setSavingResetPin] = useState(false);

  // Employee form
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('cajero');
  const [staffPin, setStaffPin] = useState('');
  const [staffActive, setStaffActive] = useState(true);
  const [savingStaff, setSavingStaff] = useState(false);

  const handleSaveOwnerPin = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    if (ownerPin.trim().length < 4) {
      onError('La contraseña o PIN del dueño debe tener al menos 4 caracteres.');
      return;
    }
    if (ownerPin.trim() !== ownerPinConfirm.trim()) {
      onError('Las contraseñas del dueño no coinciden.');
      return;
    }
    setSavingOwnerPin(true);
    try {
      const hash = await hashSecretPin(ownerPin);
      await saveOwnerSecurityPin({
        stallId,
        ownerId,
        ownerPinHash: hash,
        alreadyExists: Boolean(securityConfig),
      });
      onSecurityUpdated({
        stallId,
        ownerId,
        ownerPinHash: hash,
      });
      setOwnerPin('');
      setOwnerPinConfirm('');
      onFeedback(
        'Contraseña privada del dueño guardada. Ahora tus empleados tendrán accesos separados.'
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la contraseña del dueño.'
      );
    } finally {
      setSavingOwnerPin(false);
    }
  };

  const resetStaffForm = () => {
    setEditingStaffId(null);
    setStaffName('');
    setStaffEmail('');
    setStaffRole('cajero');
    setStaffPin('');
    setStaffActive(true);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    if (staffName.trim().length < 2) {
      onError('Ingresa el nombre del empleado.');
      return;
    }
    const cleanEmail = normalizeStaffEmail(staffEmail);
    if (cleanEmail && !isValidGmailAddress(cleanEmail)) {
      onError('Ingresa un correo válido de Gmail (ejemplo: empleado@gmail.com).');
      return;
    }
    if (cleanEmail && ownerEmail && cleanEmail === normalizeStaffEmail(ownerEmail)) {
      onError('No puedes usar tu propio correo de dueño como empleado.');
      return;
    }
    const existingMember = staffList.find((s) => s.id === editingStaffId);
    if (!editingStaffId && staffPin.trim().length < 4) {
      onError('Asigna una contraseña o PIN de al menos 4 caracteres para este empleado.');
      return;
    }
    if (editingStaffId && staffPin.trim().length > 0 && staffPin.trim().length < 4) {
      onError('La nueva contraseña del empleado debe tener al menos 4 caracteres.');
      return;
    }

    setSavingStaff(true);
    try {
      const pinHash =
        staffPin.trim().length >= 4
          ? await hashSecretPin(staffPin)
          : existingMember?.pinHash || (await hashSecretPin('0000'));
      await upsertStaffMember({
        stallId,
        ownerId,
        staffId: editingStaffId || undefined,
        name: staffName,
        email: cleanEmail,
        previousEmail: existingMember?.email,
        ownerEmail,
        role: staffRole,
        pinHash,
        active: staffActive,
      });
      onAuditEvent?.(
        editingStaffId ? 'personal_actualizado' : 'personal_creado',
        `${editingStaffId ? 'Actualizó' : 'Agregó'} al empleado "${staffName.trim()}" (${STAFF_ROLE_LABELS[staffRole]})${cleanEmail ? ` · Gmail: ${cleanEmail}` : ''}`
      );
      resetStaffForm();
      onFeedback(
        cleanEmail
          ? `Empleado guardado. Al entrar con ${cleanEmail} tendrá automáticamente el rol ${STAFF_ROLE_LABELS[staffRole]}.`
          : 'Personal y rol guardados correctamente.'
      );
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'No se pudo guardar el empleado.'
      );
    } finally {
      setSavingStaff(false);
    }
  };

  const handleQuickResetStaffPin = async (member: StallStaffMember) => {
    onError('');
    if (resetPinValue.trim().length < 4) {
      onError('El nuevo PIN del empleado debe tener al menos 4 caracteres.');
      return;
    }
    setSavingResetPin(true);
    try {
      const pinHash = await hashSecretPin(resetPinValue);
      await upsertStaffMember({
        stallId,
        ownerId,
        staffId: member.id,
        name: member.name,
        email: member.email,
        previousEmail: member.email,
        ownerEmail,
        role: member.role,
        pinHash,
        active: member.active,
      });
      onAuditEvent?.(
        'pin_empleado_restablecido',
        `Restableció el PIN de acceso de "${member.name}" (${STAFF_ROLE_LABELS[member.role]})`
      );
      setResettingStaffId(null);
      setResetPinValue('');
      onFeedback(`PIN restablecido para ${member.name}.`);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'No se pudo restablecer el PIN.'
      );
    } finally {
      setSavingResetPin(false);
    }
  };

  const startEditStaff = (member: StallStaffMember) => {
    setEditingStaffId(member.id);
    setStaffName(member.name);
    setStaffEmail(member.email || '');
    setStaffRole(member.role);
    setStaffPin('');
    setStaffActive(member.active);
  };

  const inputClass =
    'w-full min-h-[42px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3 text-sm font-medium text-[#111815] focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition';

  return (
    <div className="space-y-5">
      {/* Owner Separate Password Card */}
      <div className="rounded-3xl border border-[#124E3F]/12 bg-white p-5 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E6F2EC] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-[#124E3F]" />
            </div>
            <div>
              <h3 className="font-display text-lg font-extrabold text-[#111815]">
                Contraseña exclusiva del Dueño
              </h3>
              <p className="text-xs text-[#111815]/70">
                {securityConfig
                  ? 'Activa y cifrada. Protege ganancias, pérdidas, personal y ajustes críticos frente a los empleados.'
                  : 'Configura una contraseña o PIN aparte para que solo tú como dueño veas finanzas, personal y ajustes.'}
              </p>
            </div>
          </div>

          {securityConfig && (
            <button
              type="button"
              onClick={onLockToPinScreen}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#111815] text-[#FCD34D] text-xs font-bold flex items-center gap-2 hover:bg-black transition cursor-pointer shrink-0"
            >
              <Lock className="w-4 h-4" />
              <span>Cambiar a operador / Bloquear</span>
            </button>
          )}
        </div>

        <form
          onSubmit={handleSaveOwnerPin}
          className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-semibold text-[#124E3F] mb-1">
              {securityConfig ? 'Nueva contraseña del dueño' : 'Crear contraseña del dueño *'}
            </label>
            <input
              type="password"
              minLength={4}
              maxLength={40}
              required
              value={ownerPin}
              onChange={(e) => setOwnerPin(e.target.value)}
              placeholder="Mínimo 4 dígitos o letras"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#124E3F] mb-1">
              Confirmar contraseña *
            </label>
            <input
              type="password"
              minLength={4}
              maxLength={40}
              required
              value={ownerPinConfirm}
              onChange={(e) => setOwnerPinConfirm(e.target.value)}
              placeholder="Repite la contraseña"
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={savingOwnerPin}
            className="min-h-[42px] px-5 rounded-xl bg-[#124E3F] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#0C3A2E] transition cursor-pointer disabled:opacity-60"
          >
            <KeyRound className="w-4 h-4" />
            <span>
              {savingOwnerPin
                ? 'Guardando...'
                : securityConfig
                  ? 'Actualizar contraseña dueño'
                  : 'Guardar contraseña dueño'}
            </span>
          </button>
        </form>
      </div>

      {/* Staff & Roles Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleSaveStaff}
          className="lg:col-span-5 rounded-3xl border border-[#124E3F]/10 bg-white p-5 space-y-3.5 h-fit shadow-xs"
        >
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#124E3F]" />
            <h3 className="font-display text-lg font-extrabold text-[#111815]">
              {editingStaffId ? 'Editar empleado' : 'Agregar empleado y rol'}
            </h3>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#124E3F] mb-1">
              Nombre completo del empleado *
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Ej. María Fernanda López"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#124E3F] mb-1">
              Correo de Gmail del empleado
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#124E3F]/50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                maxLength={80}
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="empleado@gmail.com"
                className={`${inputClass} pl-9`}
              />
            </div>
            <p className="text-[11px] text-[#111815]/65 mt-1">
              Al iniciar sesión con este Gmail, entrará directo a la casilla con el rol asignado.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#124E3F] mb-1">
              Rol asignado *
            </label>
            <select
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value as StaffRole)}
              className={inputClass}
            >
              {(Object.keys(STAFF_ROLE_LABELS) as StaffRole[]).map((role) => (
                <option key={role} value={role}>
                  {STAFF_ROLE_LABELS[role]}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#111815]/65 mt-1">
              Permisos: {STAFF_ROLE_DESCRIPTIONS[staffRole]}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#124E3F] mb-1">
              {editingStaffId
                ? 'Nueva contraseña del empleado (dejar vacío para conservar)'
                : 'Contraseña / PIN propio del empleado *'}
            </label>
            <input
              type="password"
              maxLength={40}
              required={!editingStaffId}
              value={staffPin}
              onChange={(e) => setStaffPin(e.target.value)}
              placeholder="Contraseña única para este empleado"
              className={inputClass}
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={staffActive}
              onChange={(e) => setStaffActive(e.target.checked)}
              className="w-4 h-4 accent-[#124E3F]"
            />
            <span>Acceso activo en este turno</span>
          </label>

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={savingStaff}
              className="flex-1 min-h-[46px] rounded-2xl bg-[#124E3F] text-white font-semibold text-sm flex items-center justify-center gap-1.5 hover:bg-[#0C3A2E] transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {savingStaff
                  ? 'Guardando...'
                  : editingStaffId
                    ? 'Guardar cambios'
                    : 'Registrar empleado'}
              </span>
            </button>
            {editingStaffId && (
              <button
                type="button"
                onClick={resetStaffForm}
                className="px-4 rounded-2xl border border-[#124E3F]/20 text-sm font-semibold hover:bg-[#E6F2EC] transition cursor-pointer"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {staffList.length === 0 ? (
            <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-10 text-center text-sm font-medium text-[#111815]/65 shadow-xs">
              Aún no has agregado empleados. Crea cuentas por rol con su propia contraseña para controlar quién accede a caja, inventario u órdenes.
            </div>
          ) : (
            staffList.map((member) => (
              <div
                key={member.id}
                className="rounded-2xl border border-[#124E3F]/10 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      member.active
                        ? 'bg-[#E6F2EC] text-[#124E3F]'
                        : 'bg-stone-100 text-stone-400'
                    }`}
                  >
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <p className="font-display font-extrabold text-sm text-[#111815]">
                        {member.name}
                      </p>
                      <span className="text-xs font-bold text-[#124E3F]">
                        · {STAFF_ROLE_LABELS[member.role]}
                      </span>
                      <span
                        className={`text-[11px] font-bold ${
                          member.active ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {member.active ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>
                    <p className="text-xs text-[#111815]/65 mt-0.5">
                      {STAFF_ROLE_DESCRIPTIONS[member.role]}
                    </p>
                    {member.email ? (
                      <p className="text-[11px] font-semibold text-[#124E3F] flex items-center gap-1 mt-1">
                        <Mail className="w-3.5 h-3.5 shrink-0" />
                        <span>{member.email}</span>
                        <span className="text-[#111815]/50 font-normal">
                          · {member.active ? 'Acceso automático por Gmail' : 'Acceso suspendido'}
                        </span>
                      </p>
                    ) : (
                      <p className="text-[11px] text-[#111815]/45 mt-1">
                        Sin Gmail vinculado (solo acceso por PIN)
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setResettingStaffId(
                        resettingStaffId === member.id ? null : member.id
                      );
                      setResetPinValue('');
                    }}
                    className="min-h-[40px] px-2.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold flex items-center gap-1 hover:bg-amber-100 transition cursor-pointer"
                    title="Restablecer PIN"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Restablecer PIN</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startEditStaff(member)}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-[#124E3F]/15 flex items-center justify-center hover:bg-[#E6F2EC] transition cursor-pointer"
                    aria-label="Editar empleado"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onAuditEvent?.(
                        'personal_eliminado',
                        `Eliminó al empleado "${member.name}" (${STAFF_ROLE_LABELS[member.role]})`
                      );
                      void deleteStaffMember(stallId, member.id, member.email);
                    }}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-red-200 text-red-700 flex items-center justify-center hover:bg-red-50 transition cursor-pointer"
                    aria-label="Eliminar empleado"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {resettingStaffId === member.id && (
                  <div className="w-full pt-2 mt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      value={resetPinValue}
                      onChange={(e) => setResetPinValue(e.target.value)}
                      placeholder="Nuevo PIN (mín. 4 caracteres)"
                      maxLength={24}
                      className="flex-1 min-w-[160px] min-h-[38px] rounded-xl border border-amber-300 bg-amber-50/40 px-3 text-xs font-semibold focus:outline-none focus:border-[#124E3F]"
                    />
                    <button
                      type="button"
                      disabled={savingResetPin}
                      onClick={() => void handleQuickResetStaffPin(member)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#124E3F] text-white text-xs font-bold hover:bg-[#0C3A2E] disabled:opacity-50 cursor-pointer"
                    >
                      {savingResetPin ? 'Guardando...' : 'Guardar PIN'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResettingStaffId(null);
                        setResetPinValue('');
                      }}
                      className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
