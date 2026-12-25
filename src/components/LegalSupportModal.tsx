import React, { useEffect, useState } from 'react';
import {
  FileText,
  HelpCircle,
  LifeBuoy,
  Mail,
  MessageSquare,
  Send,
  ShieldCheck,
  X,
  CheckCircle2,
  AlertCircle,
  Clock,
  ExternalLink,
  Lock,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  createSupportTicket,
  subscribeMySupportTickets,
} from '../services/kioskoService';
import { formatShortDate, type SupportTicket } from '../types/kiosko';
import {
  PRIVACY_POLICY_META,
  PRIVACY_POLICY_SECTIONS,
} from '../data/privacyPolicy';

interface LegalSupportModalProps {
  open: boolean;
  initialTab?: 'terms' | 'privacy' | 'support';
  user: User | null;
  onClose: () => void;
  onRequestSignIn: () => void;
}

const FAQS = [
  {
    q: '¿Cómo alquilo una casilla en KioskoGT?',
    a: 'Toca una casilla disponible en el inicio, selecciona tu tipo de negocio, completa tus datos y envía el comprobante de pago por Zigi o transferencia para activación.',
  },
  {
    q: '¿Hay una tarifa accesible para micro negocios o pequeños emprendimientos?',
    a: 'Sí. La categoría Micro negocios ofrece 0% de comisión por venta y tres opciones solidarias: Impulso por empezar (Q50/mes durante los primeros 3 meses), Pago más cómodo (Q20 por semana / 7 días) y Tarifa social mensual (Q75/mes).',
  },
  {
    q: '¿Cómo funciona el envío a domicilio o retiro en local?',
    a: 'Cada negocio configura si acepta retiro en local, envío gratis o envío con tarifa fija. Puedes elegir la modalidad directamente en el carrito antes de confirmar tu pedido.',
  },
  {
    q: '¿Qué hago si olvidé mi PIN de acceso?',
    a: 'Si eres dueño de casilla, entra a "Mi Negocio" y usa la opción "¿Olvidaste tu PIN?" para verificar tu correo de Google y establecer uno nuevo. Si eres empleado, pide al dueño que lo restablezca desde la pestaña Personal.',
  },
  {
    q: '¿Cómo se aplican cupones o promociones?',
    a: 'Cuando un negocio tiene promociones activas, las verás en el inicio y dentro de su tienda. Solo toca la promoción o escribe el código en el carrito para calcular tu descuento.',
  },
  {
    q: '¿Qué son las transmisiones En Vivo?',
    a: 'Los comercios con Plan Live Plus pueden compartir enlaces externos (TikTok, Facebook, Instagram o YouTube). Los Micro negocios cuentan con tarifas solidarias especiales: Q10 por 7 días o Q30 por 30 días. El contenido pertenece a cada comercio y KioskoGT no aloja el video. Si detectas algún problema, usa el botón "Reportar" en la tarjeta del en vivo.',
  },
  {
    q: '¿El administrador puede ver mis ventas o ganancias?',
    a: 'No. Cada casilla es privada: solo su dueño puede acceder a pedidos, chat, cierres de caja, gastos, ganancias, personal, PINs y bitácora interna. El administrador únicamente gestiona alquileres, planes Live y reportes de soporte.',
  },
  {
    q: '¿Qué negocios no están permitidos en KioskoGT?',
    a: 'Por seguridad de todos, están prohibidos negocios ilícitos o ilegales: drogas, armas, explosivos, artículos robados, documentos falsos, estafas, contrabando, apuestas clandestinas o contenido adulto ilícito. Puedes reportar cualquier casilla sospechosa en esta pestaña de Soporte.',
  },
];

const TICKET_STATUS_LABEL: Record<SupportTicket['status'], { label: string; cls: string }> = {
  abierto: { label: 'Abierto', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  en_proceso: { label: 'En revisión', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  resuelto: { label: 'Resuelto', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
};

export const LegalSupportModal: React.FC<LegalSupportModalProps> = ({
  open,
  initialTab = 'terms',
  user,
  onClose,
  onRequestSignIn,
}) => {
  const [tab, setTab] = useState<'terms' | 'privacy' | 'support'>(initialTab);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setFeedback(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || !user) {
      setTickets([]);
      return;
    }
    const unsub = subscribeMySupportTickets(
      user.uid,
      (list) => setTickets(list),
      () => setTickets([]),
    );
    return () => unsub();
  }, [open, user]);

  if (!open) return null;

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequestSignIn();
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    try {
      await createSupportTicket({
        userId: user.uid,
        userName: user.displayName || user.email?.split('@')[0] || 'Usuario',
        userEmail: user.email || 'sin-correo@kioskogt.app',
        subject,
        message,
      });
      setSubject('');
      setMessage('');
      setFeedback({
        type: 'ok',
        text: 'Tu consulta fue enviada. Nuestro equipo la revisará pronto.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo enviar tu consulta.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-[#124E3F] text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              {tab === 'terms' ? (
                <ShieldCheck className="w-5 h-5 text-[#FCD34D]" />
              ) : (
                <LifeBuoy className="w-5 h-5 text-[#FCD34D]" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">
                {tab === 'terms'
                  ? 'Términos y condiciones'
                  : tab === 'privacy'
                    ? 'Política de privacidad'
                    : 'Soporte y ayuda'}
              </h2>
              <p className="text-[11px] text-emerald-100/90">KioskoGT · Centro de información</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/15 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-slate-200 bg-[#F4F7F4] shrink-0">
          <button
            type="button"
            onClick={() => setTab('terms')}
            className={`py-3 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
              tab === 'terms'
                ? 'border-[#124E3F] text-[#124E3F] bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>Términos</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('privacy')}
            className={`py-3 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
              tab === 'privacy'
                ? 'border-[#124E3F] text-[#124E3F] bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>Privacidad</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('support')}
            className={`py-3 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
              tab === 'support'
                ? 'border-[#124E3F] text-[#124E3F] bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>Soporte</span>
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-5 flex-1">
          {tab === 'privacy' ? (
            <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
              <div className="rounded-xl bg-[#F4F7F4] border border-emerald-900/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-[#124E3F]">
                    {PRIVACY_POLICY_META.appName} · Última actualización: {PRIVACY_POLICY_META.lastUpdated}
                  </p>
                  <p className="text-slate-600">
                    Contacto: {PRIVACY_POLICY_META.contactEmail}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={PRIVACY_POLICY_META.privacyUrlPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#124E3F] text-white font-semibold hover:bg-[#0c3d31]"
                  >
                    <span>Versión pública</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={PRIVACY_POLICY_META.deletionUrlPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#124E3F]/25 text-[#124E3F] bg-white font-semibold hover:bg-[#E6F2EC]"
                  >
                    <span>Eliminar cuenta</span>
                  </a>
                </div>
              </div>

              {PRIVACY_POLICY_SECTIONS.map((sec) => (
                <section key={sec.id} className="space-y-1.5">
                  <h3 className="font-bold text-[#124E3F] text-sm">{sec.title}</h3>
                  {sec.paragraphs?.map((p, i) => (
                    <p key={i} className="text-xs sm:text-sm text-slate-700">
                      {p}
                    </p>
                  ))}
                  {sec.bullets && (
                    <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-700">
                      {sec.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          ) : tab === 'terms' ? (
            <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
              <section className="space-y-1.5">
                <h3 className="font-bold text-[#124E3F] text-sm">1. Uso de la plataforma</h3>
                <p>
                  KioskoGT conecta comercios locales con compradores mediante casillas digitales.
                  Cada negocio es responsable de la veracidad de sus precios, existencias, horarios,
                  zonas de cobertura y calidad de los productos que ofrece.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-bold text-[#124E3F] text-sm">2. Pagos y comprobantes</h3>
                <p>
                  Los pedidos se pagan directamente al comercio según los métodos habilitados
                  (efectivo contra entrega, transferencia bancaria o QR Zigi/Fri). Cuando se
                  adjunta un comprobante, el comercio puede verificarlo antes de preparar o
                  despachar el pedido.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-bold text-[#124E3F] text-sm">3. Rentas de casillas</h3>
                <p>
                  El alquiler de casillas se renueva mensualmente. El sistema envía recordatorios
                  automáticos antes del vencimiento. Las casillas con pagos vencidos más allá del
                  período de gracia pueden suspenderse temporalmente hasta confirmar la renovación.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-bold text-[#124E3F] text-sm">4. Cancelaciones y reseñas</h3>
                <p>
                  Tanto clientes como comercios pueden cancelar un pedido indicando un motivo
                  registrado. Las reseñas reflejan experiencias reales de compra y deben mantenerse
                  respetuosas y pertinentes.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-bold text-[#124E3F] text-sm">5. Privacidad y seguridad</h3>
                <p>
                  Tus datos de contacto y ubicación de entrega se comparten únicamente con el
                  comercio necesario para completar tu pedido. Las imágenes subidas se optimizan
                  automáticamente en formato compacto para mejorar la velocidad de carga.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-bold text-[#124E3F] text-sm">6. Negocios y productos prohibidos</h3>
                <p>
                  Por seguridad de la comunidad, KioskoGT prohíbe estrictamente cualquier negocio,
                  producto o transmisión ilícita o ilegal, incluyendo drogas o sustancias controladas,
                  armas, municiones o explosivos, artículos robados, documentos falsos, fraude o
                  estafas, contrabando, apuestas clandestinas, fauna protegida y explotación o
                  contenido adulto ilícito. Cualquier casilla que infrinja esta norma será suspendida
                  de inmediato sin reembolso y podrá reportarse ante las autoridades correspondientes.
                </p>
              </section>

              <div className="rounded-xl bg-[#F4F7F4] border border-emerald-900/10 p-3.5 text-xs text-slate-600">
                Última actualización: diciembre 2026 · Al utilizar KioskoGT aceptas estas
                condiciones de uso y convivencia comercial.
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Contact box */}
              <div className="rounded-2xl bg-[#F4F7F4] border border-emerald-900/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#124E3F] text-white flex items-center justify-center shrink-0">
                    <Mail className="w-5 h-5 text-[#FCD34D]" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">Atención directa KioskoGT</p>
                    <p className="text-xs text-slate-600">
                      Horario: Lun - Sáb, 8:00 AM a 6:00 PM · Respuesta habitual en menos de 24 h.
                    </p>
                    <p className="text-xs font-semibold text-[#124E3F] mt-1">
                      alexan23001@gmail.com
                    </p>
                  </div>
                </div>
              </div>

              {/* Ticket form */}
              <form onSubmit={handleSubmitTicket} className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Send className="w-4 h-4 text-[#124E3F]" />
                  Enviar consulta o reporte
                </h3>

                {!user && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-center justify-between gap-3">
                    <span>Inicia sesión con tu cuenta de Google para enviar un ticket y darle seguimiento.</span>
                    <button
                      type="button"
                      onClick={onRequestSignIn}
                      className="px-3 py-1.5 rounded-lg bg-[#124E3F] text-white font-semibold shrink-0 cursor-pointer hover:bg-[#0e3d31]"
                    >
                      Iniciar sesión
                    </button>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Asunto
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Ej: Problema con mi comprobante o acceso a casilla"
                    maxLength={120}
                    required
                    disabled={!user || submitting}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#124E3F] focus:ring-2 focus:ring-[#124E3F]/15 disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Detalle
                  </label>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Cuéntanos qué ocurrió para ayudarte más rápido..."
                    rows={3}
                    maxLength={1000}
                    required
                    disabled={!user || submitting}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#124E3F] focus:ring-2 focus:ring-[#124E3F]/15 disabled:bg-slate-50 resize-none"
                  />
                </div>

                {feedback && (
                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-center gap-2 border ${
                      feedback.type === 'ok'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                  >
                    {feedback.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{feedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!user || submitting}
                  className="w-full py-2.5 rounded-xl bg-[#124E3F] hover:bg-[#0e3d31] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {submitting ? 'Enviando...' : 'Enviar solicitud de soporte'}
                </button>
              </form>

              {/* User's tickets */}
              {user && tickets.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-slate-200">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Mis solicitudes recientes
                  </h4>
                  <div className="space-y-2">
                    {tickets.map((t) => {
                      const st = TICKET_STATUS_LABEL[t.status] || TICKET_STATUS_LABEL.abierto;
                      return (
                        <div
                          key={t.id}
                          className="rounded-xl border border-slate-200 p-3 bg-white space-y-1"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-900">{t.subject}</p>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${st.cls}`}
                            >
                              {st.label}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 line-clamp-2">{t.message}</p>
                          <p className="text-[11px] text-slate-400">
                            Enviado: {formatShortDate(t.createdAt)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* FAQ */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5" />
                  Preguntas frecuentes
                </h4>
                <div className="space-y-2">
                  {FAQS.map((item) => (
                    <details
                      key={item.q}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 group"
                    >
                      <summary className="text-xs font-bold text-slate-800 cursor-pointer list-none flex items-center justify-between gap-2">
                        <span>{item.q}</span>
                        <span className="text-[#124E3F] font-black group-open:rotate-45 transition-transform">
                          +
                        </span>
                      </summary>
                      <p className="text-xs text-slate-600 mt-2 leading-relaxed">{item.a}</p>
                    </details>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
