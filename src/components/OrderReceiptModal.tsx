import React, { useState } from 'react';
import { Check, Download, Printer, Receipt, Share2, X } from 'lucide-react';
import { formatQuetzales, type Order } from '../types/kiosko';
import {
  downloadTextFile,
  escapeHtml,
  printHtmlDocument,
} from '../utils/exportReports';

interface OrderReceiptModalProps {
  order: Order | null;
  stallNumber?: number;
  stallZone?: string;
  onClose: () => void;
}

const STATUS_LABELS: Record<Order['status'], string> = {
  nueva: 'Nueva',
  preparando: 'Preparando',
  en_camino: 'En camino',
  entregada: 'Entregada',
  cancelada: 'Cancelada',
};

const PROOF_LABELS: Record<NonNullable<Order['paymentProofStatus']>, string> = {
  none: 'Sin comprobante',
  pending: 'Comprobante en revisión',
  approved: 'Comprobante aprobado',
  rejected: 'Comprobante rechazado',
};

const formatOrderDate = (order: Order): string => {
  const dt = order.createdAt?.toDate ? order.createdAt.toDate() : new Date();
  return dt.toLocaleString('es-GT', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
};

export const OrderReceiptModal: React.FC<OrderReceiptModalProps> = ({
  order,
  stallNumber,
  stallZone,
  onClose,
}) => {
  const [shareCopied, setShareCopied] = useState(false);

  if (!order) return null;

  const shortId = order.id.slice(-8).toUpperCase();
  const dateStr = formatOrderDate(order);
  const fulfillmentLabel =
    order.fulfillmentType === 'pickup' ? 'Retiro en local' : 'Envío a domicilio';
  const discount = order.discountAmount ?? 0;

  const buildPlainTextTicket = (): string => {
    const lines = [
      '================================',
      '           KIOSKOGT             ',
      `   ${order.stallName}`,
      stallNumber ? `   Casilla #${String(stallNumber).padStart(2, '0')}` : '',
      stallZone ? `   Zona: ${stallZone}` : '',
      '================================',
      `Ticket: #${shortId}`,
      `Fecha:  ${dateStr}`,
      `Estado: ${STATUS_LABELS[order.status]}`,
      `Modo:   ${fulfillmentLabel}`,
      '--------------------------------',
      `Cliente: ${order.customerName}`,
      `Tel:     ${order.customerPhone || '—'}`,
      order.fulfillmentType === 'pickup'
        ? 'Entrega: Retiro directo en tienda'
        : `Dir:     ${order.deliveryAddress}`,
      '--------------------------------',
      'PRODUCTOS:',
      ...order.items.map(
        (item) =>
          `${item.quantity}x ${item.name}${item.variant ? ` (${item.variant})` : ''} - ${formatQuetzales(item.price * item.quantity)}`,
      ),
      '--------------------------------',
      `Subtotal: ${formatQuetzales(order.subtotal)}`,
      ...(discount > 0
        ? [
            `Descuento${order.couponCode ? ` (${order.couponCode})` : ''}: -${formatQuetzales(discount)}`,
          ]
        : []),
      `Envío:    ${order.deliveryFee === 0 ? 'Gratis' : formatQuetzales(order.deliveryFee)}`,
      `TOTAL:    ${formatQuetzales(order.total)}`,
      '--------------------------------',
      `Pago:     ${order.paymentMethod}`,
      ...(order.paymentReference ? [`Ref:      ${order.paymentReference}`] : []),
      ...(order.paymentProofStatus && order.paymentProofStatus !== 'none'
        ? [`Comp.:    ${PROOF_LABELS[order.paymentProofStatus]}`]
        : []),
      ...(order.notes ? [`Notas:    ${order.notes}`] : []),
      '================================',
      '   ¡Gracias por su compra!      ',
      '     Generado por KioskoGT      ',
      '================================',
    ].filter(Boolean);

    return lines.join('\r\n');
  };

  const handleDownloadTxt = () => {
    downloadTextFile(`ticket-kioskogt-${shortId}`, buildPlainTextTicket());
  };

  const handleShareToPrinter = async () => {
    const ticketText = buildPlainTextTicket();
    // Share plain text only (no url/files) so thermal print apps like Pronet Printer appear in Android ACTION_SEND.
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: ticketText });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(ticketText);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2500);
    } catch {
      handleDownloadTxt();
    }
  };

  const handlePrint = () => {
    const itemsHtml = order.items
      .map(
        (item) => `
        <div class="row item">
          <div class="left">
            <strong>${item.quantity}x ${escapeHtml(item.name)}</strong>
            ${item.variant || item.presentation ? `<div class="muted">${escapeHtml([item.variant, item.presentation].filter(Boolean).join(' · '))}</div>` : ''}
          </div>
          <div class="right">${escapeHtml(formatQuetzales(item.price * item.quantity))}</div>
        </div>`,
      )
      .join('');

    const html = `
      <div class="ticket">
        <div class="center">
          <div class="brand">KioskoGT</div>
          <div class="store">${escapeHtml(order.stallName)}</div>
          ${stallNumber ? `<div class="muted">Casilla #${String(stallNumber).padStart(2, '0')}${stallZone ? ` · ${escapeHtml(stallZone)}` : ''}</div>` : ''}
        </div>
        <div class="dash"></div>
        <div class="row"><span>Ticket</span><strong>#${escapeHtml(shortId)}</strong></div>
        <div class="row"><span>Fecha</span><span>${escapeHtml(dateStr)}</span></div>
        <div class="row"><span>Estado</span><span>${escapeHtml(STATUS_LABELS[order.status])}</span></div>
        <div class="row"><span>Modalidad</span><span>${escapeHtml(fulfillmentLabel)}</span></div>
        <div class="dash"></div>
        <div><strong>Cliente:</strong> ${escapeHtml(order.customerName)}</div>
        ${order.customerPhone ? `<div><strong>Tel:</strong> ${escapeHtml(order.customerPhone)}</div>` : ''}
        <div><strong>Entrega:</strong> ${escapeHtml(order.fulfillmentType === 'pickup' ? 'Retiro en tienda' : order.deliveryAddress)}</div>
        <div class="dash"></div>
        ${itemsHtml}
        <div class="dash"></div>
        <div class="row"><span>Subtotal</span><span>${escapeHtml(formatQuetzales(order.subtotal))}</span></div>
        ${
          discount > 0
            ? `<div class="row"><span>Descuento${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</span><span>-${escapeHtml(formatQuetzales(discount))}</span></div>`
            : ''
        }
        <div class="row"><span>Envío</span><span>${escapeHtml(order.deliveryFee === 0 ? 'Gratis' : formatQuetzales(order.deliveryFee))}</span></div>
        <div class="row total"><span>TOTAL</span><span>${escapeHtml(formatQuetzales(order.total))}</span></div>
        <div class="dash"></div>
        <div class="row"><span>Pago</span><span>${escapeHtml(order.paymentMethod)}</span></div>
        ${order.paymentReference ? `<div class="row"><span>Referencia</span><span>${escapeHtml(order.paymentReference)}</span></div>` : ''}
        ${
          order.paymentProofStatus && order.paymentProofStatus !== 'none'
            ? `<div class="row"><span>Comprobante</span><span>${escapeHtml(PROOF_LABELS[order.paymentProofStatus])}</span></div>`
            : ''
        }
        ${order.notes ? `<div style="margin-top:6px;"><strong>Notas:</strong> ${escapeHtml(order.notes)}</div>` : ''}
        <div class="dash"></div>
        <div class="center muted" style="font-size:10px;">¡Gracias por tu compra en KioskoGT!</div>
      </div>
    `;

    printHtmlDocument(
      `Ticket #${shortId}`,
      html,
      `
      body { padding: 12px; display: flex; justify-content: center; }
      .ticket { width: 80mm; max-width: 100%; font-family: "Courier New", Courier, monospace; font-size: 11px; color: #111827; }
      .center { text-align: center; }
      .brand { font-size: 16px; font-weight: 800; color: #124E3F; }
      .store { font-size: 13px; font-weight: 700; margin-top: 2px; }
      .dash { border-top: 1px dashed #6b7280; margin: 8px 0; }
      .row { display: flex; justify-content: space-between; gap: 8px; margin: 3px 0; }
      .item { align-items: flex-start; margin: 5px 0; }
      .total { font-size: 14px; font-weight: 800; margin-top: 5px; }
      @page { size: 80mm auto; margin: 4mm; }
      `,
    );
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 bg-[#124E3F] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#FCD34D]" />
            <span className="text-sm font-bold">Ticket de pedido #{shortId}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar recibo"
            className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 bg-slate-100 flex-1">
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-4 font-mono text-xs text-slate-800 space-y-2.5 shadow-xs">
            <div className="text-center space-y-0.5">
              <p className="text-base font-black text-[#124E3F] font-sans">KioskoGT</p>
              <p className="font-bold text-sm font-sans">{order.stallName}</p>
              {stallNumber && (
                <p className="text-[11px] text-slate-500">
                  Casilla #{String(stallNumber).padStart(2, '0')}
                  {stallZone ? ` · ${stallZone}` : ''}
                </p>
              )}
            </div>

            <div className="border-t border-dashed border-slate-300 pt-2 space-y-0.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500">Ticket:</span>
                <span className="font-bold">#{shortId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Fecha:</span>
                <span>{dateStr}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Estado:</span>
                <span className="font-semibold">{STATUS_LABELS[order.status]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Modalidad:</span>
                <span>{fulfillmentLabel}</span>
              </div>
            </div>

            <div className="border-t border-dashed border-slate-300 pt-2 space-y-0.5 text-[11px]">
              <p>
                <span className="text-slate-500">Cliente:</span> {order.customerName}
              </p>
              {order.customerPhone && (
                <p>
                  <span className="text-slate-500">Tel:</span> {order.customerPhone}
                </p>
              )}
              <p>
                <span className="text-slate-500">Entrega:</span>{' '}
                {order.fulfillmentType === 'pickup'
                  ? 'Retiro en tienda'
                  : order.deliveryAddress}
              </p>
            </div>

            <div className="border-t border-dashed border-slate-300 pt-2 space-y-1.5">
              {order.items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`} className="flex justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold leading-tight">
                      {item.quantity}x {item.name}
                    </p>
                    {(item.variant || item.presentation) && (
                      <p className="text-[10px] text-slate-500">
                        {[item.variant, item.presentation].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 font-semibold">
                    {formatQuetzales(item.price * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="border-t border-dashed border-slate-300 pt-2 space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span>{formatQuetzales(order.subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>
                    Descuento{order.couponCode ? ` (${order.couponCode})` : ''}
                  </span>
                  <span>-{formatQuetzales(discount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Envío</span>
                <span>
                  {order.deliveryFee === 0 ? 'Gratis' : formatQuetzales(order.deliveryFee)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-black border-t border-slate-200 pt-1.5 text-slate-900">
                <span>TOTAL</span>
                <span>{formatQuetzales(order.total)}</span>
              </div>
            </div>

            <div className="border-t border-dashed border-slate-300 pt-2 space-y-0.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500">Pago:</span>
                <span className="font-semibold">{order.paymentMethod}</span>
              </div>
              {order.paymentReference && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Referencia:</span>
                  <span>{order.paymentReference}</span>
                </div>
              )}
              {order.paymentProofStatus && order.paymentProofStatus !== 'none' && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Comprobante:</span>
                  <span>{PROOF_LABELS[order.paymentProofStatus]}</span>
                </div>
              )}
              {order.notes && (
                <p className="text-slate-600 pt-1">
                  <span className="text-slate-500">Notas:</span> {order.notes}
                </p>
              )}
            </div>

            <p className="text-center text-[10px] text-slate-400 border-t border-dashed border-slate-300 pt-2">
              ¡Gracias por tu compra en KioskoGT!
            </p>
          </div>
        </div>

        <div className="p-3 border-t border-slate-200 bg-white space-y-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleShareToPrinter()}
            className="w-full min-h-[44px] rounded-xl bg-[#124E3F] text-white text-xs font-bold flex items-center justify-center gap-2 hover:bg-[#0C3A2E] transition cursor-pointer"
          >
            {shareCopied ? (
              <>
                <Check className="w-4 h-4 text-[#FCD34D]" />
                Ticket copiado para pegar en tu impresora
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4 text-[#FCD34D]" />
                Enviar a impresora térmica (Compartir)
              </>
            )}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[40px] rounded-xl border border-[#124E3F]/25 text-[#124E3F] bg-[#F4F7F4] text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#E6F2EC] transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Imprimir / PDF
            </button>
            <button
              type="button"
              onClick={handleDownloadTxt}
              className="min-h-[40px] rounded-xl border border-slate-200 text-slate-700 bg-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50 transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Descargar .TXT
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
