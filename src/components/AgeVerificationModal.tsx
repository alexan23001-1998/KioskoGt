import React, { useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { saveUserAgeVerification } from '../services/kioskoService';
import { calculateAgeFromBirthDate } from '../utils/moderation';
import type { UserProfile } from '../types/kiosko';

interface AgeVerificationModalProps {
  user: User;
  profile: UserProfile | null;
  onVerified: (updated: { birthDate: string; isAdultVerified: boolean }) => void;
  onClose: () => void;
}

export const AgeVerificationModal: React.FC<AgeVerificationModalProps> = ({
  user,
  profile,
  onVerified,
  onClose,
}) => {
  const [birthDate, setBirthDate] = useState(profile?.birthDate || '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blockedMinor, setBlockedMinor] = useState(
    profile?.isAdultVerified === false
  );

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const age = calculateAgeFromBirthDate(birthDate);
    if (age === null) {
      setErrorMsg('Ingresa una fecha de nacimiento válida.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await saveUserAgeVerification(user.uid, birthDate);
      if (!result.isAdultVerified) {
        setBlockedMinor(true);
      }
      onVerified({
        birthDate: result.birthDate,
        isAdultVerified: result.isAdultVerified,
      });
      if (result.isAdultVerified) {
        onClose();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar tu verificación de edad.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#111815]/65 backdrop-blur-sm p-4 kiosko-fade-in">
      <div className="w-full max-w-sm rounded-3xl border border-[#124E3F]/15 bg-white p-6 space-y-4 shadow-2xl kiosko-slide-up">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                blockedMinor
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {blockedMinor ? (
                <Lock className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-[#111815]">
                {blockedMinor ? 'Acceso restringido (+18)' : 'Verificación de edad (+18)'}
              </h3>
              <p className="text-[11px] font-medium text-[#111815]/60 truncate max-w-[200px]">
                {user.email || user.displayName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar verificación"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-[#F4F7F4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {blockedMinor ? (
          <div className="space-y-4">
            <p className="text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-2xl p-3.5 leading-relaxed">
              Tu cuenta está identificada como menor de 18 años. Por seguridad y cumplimiento, el acceso a bebidas alcohólicas, cigarros y productos +18 está bloqueado.
            </p>
            <p className="text-[11px] text-[#111815]/60 leading-snug">
              Si ingresaste tu fecha por error, puedes escribir a soporte (alexan23001@gmail.com) para solicitar una revisión.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-2xl bg-[#124E3F] text-white text-sm font-bold hover:bg-[#0C3A2E] transition cursor-pointer"
            >
              Entendido
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-xs text-[#111815]/75 leading-relaxed">
              Este producto es solo para mayores de 18 años. Por privacidad, Google no comparte tu edad automáticamente; confirma la fecha de nacimiento de tu cuenta para continuar.
            </p>

            <div>
              <label className="block text-xs font-bold text-[#124E3F] mb-1.5">
                Fecha de nacimiento *
              </label>
              <input
                type="date"
                required
                max={todayIso}
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#124E3F]/20 bg-[#F4F7F4]/60 px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#124E3F]"
              />
            </div>

            {errorMsg && (
              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                {errorMsg}
              </p>
            )}

            <p className="text-[11px] text-[#111815]/55 leading-snug">
              Este dato queda guardado de forma permanente en tu cuenta. Solicitar DPI físico al entregar es opcional y queda a criterio del comercio.
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 min-h-[44px] rounded-2xl border border-[#124E3F]/20 text-sm font-semibold text-[#111815] hover:bg-[#F4F7F4] transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 min-h-[44px] rounded-2xl bg-[#124E3F] text-white text-sm font-bold hover:bg-[#0C3A2E] transition disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Verificando...' : 'Confirmar edad'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
