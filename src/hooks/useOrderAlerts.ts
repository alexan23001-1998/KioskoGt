import { useEffect, useRef, useState } from 'react';
import {
  formatQuetzales,
  type Order,
} from '../types/kiosko';
import {
  subscribeCustomerOrders,
  subscribeOwnerOrders,
} from '../services/kioskoService';
import {
  playNewOrderSound,
  playOrderUpdateSound,
  showBrowserNotification,
} from '../utils/alerts';

export interface AlertToast {
  id: string;
  title: string;
  body: string;
  target: 'tenant' | 'profile';
  stallId?: string;
}

const STATUS_LABELS_ALERT: Record<string, string> = {
  nueva: 'Nuevo pedido recibido',
  preparando: 'En preparación',
  en_camino: 'En camino',
  entregada: 'Entregado',
  cancelada: 'Cancelado',
};

export function useOrderAlerts(params: {
  userId: string | null;
  hasOwnedStalls: boolean;
}) {
  const { userId, hasOwnedStalls } = params;
  const [toast, setToast] = useState<AlertToast | null>(null);
  const dismissTimerRef = useRef<number | null>(null);

  const ownerHydratedRef = useRef(false);
  const seenOwnerOrderIdsRef = useRef<Set<string>>(new Set());

  const customerHydratedRef = useRef(false);
  const customerOrderStateRef = useRef<
    Map<string, { status: string; proof: string }>
  >(new Map());

  const pushToast = (next: AlertToast) => {
    setToast(next);
    if (dismissTimerRef.current) {
      window.clearTimeout(dismissTimerRef.current);
    }
    dismissTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === next.id ? null : prev));
    }, 6500);
  };

  const dismissToast = () => {
    if (dismissTimerRef.current) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    setToast(null);
  };

  // Merchant listener: alert when a brand-new order arrives
  useEffect(() => {
    ownerHydratedRef.current = false;
    seenOwnerOrderIdsRef.current = new Set();

    if (!userId || !hasOwnedStalls) return;

    const unsub = subscribeOwnerOrders(userId, (orders: Order[]) => {
      if (!ownerHydratedRef.current) {
        orders.forEach((o) => seenOwnerOrderIdsRef.current.add(o.id));
        ownerHydratedRef.current = true;
        return;
      }

      for (const order of orders) {
        if (
          order.status === 'nueva' &&
          !seenOwnerOrderIdsRef.current.has(order.id)
        ) {
          seenOwnerOrderIdsRef.current.add(order.id);
          const title = `¡Nuevo pedido en ${order.stallName}!`;
          const body = `${order.customerName} · ${formatQuetzales(order.total)}${
            order.fulfillmentType === 'pickup' ? ' (Retiro en local)' : ''
          }`;
          playNewOrderSound();
          showBrowserNotification(title, body, {
            tag: `owner-order-${order.id}`,
            url: '/',
            urgent: true,
          });
          pushToast({
            id: `owner-${order.id}-${Date.now()}`,
            title,
            body,
            target: 'tenant',
            stallId: order.stallId,
          });
          break;
        }
        seenOwnerOrderIdsRef.current.add(order.id);
      }
    });

    return unsub;
  }, [userId, hasOwnedStalls]);

  // Customer listener: alert on status changes or payment receipt review
  useEffect(() => {
    customerHydratedRef.current = false;
    customerOrderStateRef.current = new Map();

    if (!userId) return;

    const unsub = subscribeCustomerOrders(userId, (orders: Order[]) => {
      if (!customerHydratedRef.current) {
        orders.forEach((o) => {
          customerOrderStateRef.current.set(o.id, {
            status: o.status,
            proof: o.paymentProofStatus || 'none',
          });
        });
        customerHydratedRef.current = true;
        return;
      }

      for (const order of orders) {
        const prev = customerOrderStateRef.current.get(order.id);
        const curProof = order.paymentProofStatus || 'none';
        customerOrderStateRef.current.set(order.id, {
          status: order.status,
          proof: curProof,
        });
        if (!prev) continue;

        if (prev.status !== order.status) {
          const isPickup = order.fulfillmentType === 'pickup';
          const statusText =
            isPickup && order.status === 'en_camino'
              ? 'Listo para recoger en el local'
              : STATUS_LABELS_ALERT[order.status] || order.status;
          const title = `Actualización de ${order.stallName}`;
          const body =
            order.status === 'cancelada' && order.cancelReason
              ? `Pedido cancelado: ${order.cancelReason}`
              : `Tu pedido ahora está: ${statusText}`;
          playOrderUpdateSound();
          showBrowserNotification(title, body, {
            tag: `cust-status-${order.id}-${order.status}`,
            url: '/',
          });
          pushToast({
            id: `cust-status-${order.id}-${Date.now()}`,
            title,
            body,
            target: 'profile',
          });
          break;
        }

        if (prev.proof !== curProof && (curProof === 'approved' || curProof === 'rejected')) {
          const title = `Comprobante · ${order.stallName}`;
          const body =
            curProof === 'approved'
              ? 'Tu comprobante de pago fue verificado y aprobado.'
              : `Tu comprobante fue rechazado${
                  order.paymentRejectionReason
                    ? `: ${order.paymentRejectionReason}`
                    : '.'
                }`;
          playOrderUpdateSound();
          showBrowserNotification(title, body, {
            tag: `cust-proof-${order.id}-${curProof}`,
            url: '/',
          });
          pushToast({
            id: `cust-proof-${order.id}-${Date.now()}`,
            title,
            body,
            target: 'profile',
          });
          break;
        }
      }
    });

    return unsub;
  }, [userId]);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) {
        window.clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  return { toast, dismissToast };
}
