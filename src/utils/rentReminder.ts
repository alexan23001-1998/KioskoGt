import type { Stall } from '../types/kiosko';

export type RentReminderLevel = 'overdue' | 'due_today' | 'urgent' | 'upcoming' | 'ok';

export interface RentReminderInfo {
  level: RentReminderLevel;
  daysRemaining: number | null;
  message: string;
  shortLabel: string;
  isUrgent: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const getRentReminderInfo = (stall: Stall | null | undefined): RentReminderInfo => {
  if (
    !stall ||
    stall.occupancyStatus !== 'occupied' ||
    stall.subscriptionStatus === 'none' ||
    stall.rentExempt
  ) {
    return {
      level: 'ok',
      daysRemaining: null,
      message: '',
      shortLabel: '',
      isUrgent: false,
    };
  }

  const stallLabel = `#${stall.stallNumber} ${stall.businessName || 'Casilla'}`;

  if (stall.subscriptionStatus === 'suspended') {
    return {
      level: 'overdue',
      daysRemaining: 0,
      message: `La casilla ${stallLabel} está suspendida por renta vencida. Renueva para reactivar tu tienda.`,
      shortLabel: 'Renta vencida',
      isUrgent: true,
    };
  }

  const due = stall.nextPaymentDueAt?.toDate ? stall.nextPaymentDueAt.toDate() : null;
  if (!due || Number.isNaN(due.getTime())) {
    if (stall.subscriptionStatus === 'overdue') {
      return {
        level: 'overdue',
        daysRemaining: 0,
        message: `Tu renta de ${stallLabel} está vencida. Renueva pronto para evitar la suspensión.`,
        shortLabel: 'Renta vencida',
        isUrgent: true,
      };
    }
    return {
      level: 'ok',
      daysRemaining: null,
      message: '',
      shortLabel: '',
      isUrgent: false,
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueDay = new Date(due);
  dueDay.setHours(0, 0, 0, 0);

  const daysRemaining = Math.round((dueDay.getTime() - today.getTime()) / DAY_MS);
  const dueDateLabel = dueDay.toLocaleDateString('es-GT', {
    day: 'numeric',
    month: 'short',
  });

  if (daysRemaining < 0 || stall.subscriptionStatus === 'overdue') {
    const overdueDays = Math.max(0, Math.abs(daysRemaining));
    return {
      level: 'overdue',
      daysRemaining,
      message:
        overdueDays > 0
          ? `Tu renta de ${stallLabel} venció hace ${overdueDays} día${overdueDays === 1 ? '' : 's'} (${dueDateLabel}).`
          : `Tu renta de ${stallLabel} está vencida (${dueDateLabel}). Renueva para evitar la suspensión.`,
      shortLabel: overdueDays > 0 ? `Vencida (${overdueDays}d)` : 'Renta vencida',
      isUrgent: true,
    };
  }

  if (daysRemaining === 0) {
    return {
      level: 'due_today',
      daysRemaining: 0,
      message: `Hoy vence la renta de ${stallLabel} (${dueDateLabel}). Renueva para evitar interrupciones.`,
      shortLabel: 'Vence hoy',
      isUrgent: true,
    };
  }

  if (daysRemaining <= 3) {
    return {
      level: 'urgent',
      daysRemaining,
      message: `La renta de ${stallLabel} vence en ${daysRemaining} día${daysRemaining === 1 ? '' : 's'} (${dueDateLabel}).`,
      shortLabel: `Vence en ${daysRemaining}d`,
      isUrgent: true,
    };
  }

  if (daysRemaining <= 7) {
    return {
      level: 'upcoming',
      daysRemaining,
      message: `Recordatorio: tu renta de ${stallLabel} vence en ${daysRemaining} días (${dueDateLabel}).`,
      shortLabel: `Próximo pago (${daysRemaining}d)`,
      isUrgent: false,
    };
  }

  return {
    level: 'ok',
    daysRemaining,
    message: '',
    shortLabel: '',
    isUrgent: false,
  };
};

export const getMostUrgentRentReminder = (
  stalls: Stall[],
): { stall: Stall; info: RentReminderInfo } | null => {
  const rank: Record<RentReminderLevel, number> = {
    overdue: 4,
    due_today: 3,
    urgent: 2,
    upcoming: 1,
    ok: 0,
  };

  let best: { stall: Stall; info: RentReminderInfo } | null = null;
  for (const stall of stalls) {
    const info = getRentReminderInfo(stall);
    if (info.level === 'ok') continue;
    if (!best) {
      best = { stall, info };
      continue;
    }
    const r = rank[info.level];
    const br = rank[best.info.level];
    if (
      r > br ||
      (r === br && (info.daysRemaining ?? 999) < (best.info.daysRemaining ?? 999))
    ) {
      best = { stall, info };
    }
  }
  return best;
};
