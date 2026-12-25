import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  MessageCircle,
  QrCode,
  RefreshCw,
  Save,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  generateUniqueQrToken,
  getStallQrShareUrl,
  type Stall,
} from '../../types/kiosko';
import { updateStallSettings } from '../../services/kioskoService';
import { formatBytes, optimizeImageForCloud } from '../../utils/imageCompress';

interface StallQrTabProps {
  stall: Stall;
  isOwnerMode?: boolean;
  onPreviewStorefront?: () => void;
  onAudit?: (action: string, summary: string) => void;
}

const DEFAULT_CAPTION = 'Escanea para comprar directo en nuestra casilla';

export const StallQrTab: React.FC<StallQrTabProps> = ({
  stall,
  isOwnerMode = true,
  onPreviewStorefront,
  onAudit,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  // Custom QR & caption state saved on the stall
  const [customQrUrl, setCustomQrUrl] = useState(stall.storeQrUrl || '');
  const [customCaption, setCustomCaption] = useState(
    stall.storeQrCaption || ''
  );
  const [uploadInfo, setUploadInfo] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setCustomQrUrl(stall.storeQrUrl || '');
    setCustomCaption(stall.storeQrCaption || '');
    setUploadInfo(null);
    setConfirmRegenerate(false);
    setFeedback(null);
    setErrorMsg(null);
  }, [stall.id, stall.storeQrUrl, stall.storeQrCaption]);

  const hasUniqueToken = Boolean(stall.qrToken && stall.qrToken.trim().length > 0);
  const shareUrl = getStallQrShareUrl(stall);

  const effectiveCaption = customCaption.trim() || DEFAULT_CAPTION;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `¡Compra en ${stall.businessName} (Casilla #${stall.stallNumber}) en KioskoGT!\n${effectiveCaption}\n${shareUrl}`
  )}`;

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(shareUrl, {
      width: 560,
      margin: 2,
      color: {
        dark: '#111815',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    }).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const el = document.createElement('textarea');
        el.value = shareUrl;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback ignored
    }
  };

  const handleShareNative = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${stall.businessName} · KioskoGT`,
          text: `${effectiveCaption} · ${stall.businessName} (Casilla #${stall.stallNumber})`,
          url: shareUrl,
        });
      } catch {
        // User cancelled share
      }
    } else {
      await handleCopy();
    }
  };

  const handleCustomQrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setFeedback(null);
    try {
      const optimized = await optimizeImageForCloud(file, {
        maxSize: 540,
        maxChars: 60000,
        preferWebP: false,
        initialQuality: 0.9,
      });
      setCustomQrUrl(optimized.dataUrl);
      setUploadInfo(
        `Imagen lista (${optimized.format.toUpperCase()} · ${formatBytes(optimized.optimizedBytes)})`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la imagen del QR.'
      );
    }
  };

  const handleSaveCustomQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwnerMode) return;
    setSaving(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await updateStallSettings(stall.id, {
        storeQrUrl: customQrUrl,
        storeQrCaption: customCaption.trim().slice(0, 120),
      });
      onAudit?.(
        'qr_casilla_actualizado',
        customQrUrl
          ? 'Actualizó el QR personalizado y mensaje de invitación de la casilla'
          : 'Actualizó el mensaje del QR de la casilla'
      );
      setFeedback(
        'QR y mensaje guardados. Ahora tus clientes pueden verlos y compartirlos desde tu tienda.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la configuración del QR.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateToken = async () => {
    if (!isOwnerMode) return;
    setRegenerating(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const nextToken = generateUniqueQrToken(stall.stallNumber);
      await updateStallSettings(stall.id, { qrToken: nextToken });
      setConfirmRegenerate(false);
      onAudit?.(
        'qr_token_regenerado',
        `Generó un nuevo código QR único (${nextToken}) e invalidó el anterior`
      );
      setFeedback(
        `¡Nuevo QR único generado (${nextToken})! Los códigos anteriores ya no redirigirán a tu casilla.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el nuevo código QR único.'
      );
    } finally {
      setRegenerating(false);
    }
  };

  const handleDownloadPoster = async () => {
    if (!qrDataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background
    ctx.fillStyle = '#124E3F';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top branding
    ctx.fillStyle = '#FCD34D';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KioskoGT', canvas.width / 2, 86);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText(stall.businessName.slice(0, 26), canvas.width / 2, 162);

    ctx.fillStyle = '#E6F2EC';
    ctx.font = '600 28px sans-serif';
    ctx.fillText(
      `Casilla #${String(stall.stallNumber).padStart(2, '0')} · Plaza Digital`,
      canvas.width / 2,
      214
    );

    // White rounded card for QR
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(120, 265, 660, 660, 40);
    ctx.fill();

    const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = qrDataUrl;
    });

    ctx.drawImage(qrImg, 165, 310, 570, 570);

    // Footer instruction with custom caption
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(effectiveCaption.slice(0, 44), canvas.width / 2, 998);
    if (effectiveCaption.length > 44) {
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(effectiveCaption.slice(44, 96), canvas.width / 2, 1038);
    }
    ctx.fillStyle = '#FCD34D';
    ctx.font = '600 24px sans-serif';
    ctx.fillText(
      stall.qrToken
        ? `Código único: ${stall.qrToken}`
        : 'Escanea con tu cámara para entrar directo a comprar',
      canvas.width / 2,
      1096
    );
    ctx.fillStyle = '#E6F2EC';
    ctx.font = '500 20px sans-serif';
    ctx.fillText(
      'Escanea con tu cámara · KioskoGT',
      canvas.width / 2,
      1136
    );

    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `QR-${stall.qrToken || stall.id}-${stall.businessName.replace(/[^a-zA-Z0-9]+/g, '-')}.png`;
    a.click();
  };

  return (
    <div className="space-y-5">
      {/* Section 1: Official Auto-Generated Direct Store QR */}
      <div className="rounded-3xl border border-[#124E3F]/10 bg-white p-5 sm:p-6 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Printable QR Card Preview */}
          <div className="md:col-span-5 rounded-3xl bg-[#124E3F] text-white p-6 flex flex-col items-center text-center space-y-4 shadow-md">
            <div>
              <p className="font-display text-xs font-bold uppercase tracking-widest text-[#FCD34D]">
                KioskoGT · Casilla #{String(stall.stallNumber).padStart(2, '0')}
              </p>
              <h3 className="font-display text-xl font-extrabold mt-1">
                {stall.businessName}
              </h3>
            </div>

            <div className="bg-white p-3.5 rounded-2xl shadow-lg">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR directo a ${stall.businessName}`}
                  className="w-52 h-52 sm:w-56 sm:h-56 object-contain"
                />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-[#124E3F]">
                  <QrCode className="w-10 h-10 animate-pulse" />
                </div>
              )}
            </div>

            <p className="text-xs text-white/90 leading-relaxed max-w-xs">
              {effectiveCaption}
            </p>
          </div>

          {/* Sharing & Instructions */}
          <div className="md:col-span-7 space-y-4">
            <div className="space-y-1.5">
              <h3 className="font-display text-xl font-extrabold text-[#111815]">
                QR directo para comprar en tu casilla
              </h3>
              <p className="text-sm text-[#111815]/75 leading-relaxed">
                Imprime este QR en tu mostrador, empaques o compártelo por
                WhatsApp y redes sociales. Al escanearlo, cualquier persona
                llegará directamente al catálogo de{' '}
                <strong>{stall.businessName}</strong>.
              </p>
            </div>

            <div className="rounded-2xl border border-[#124E3F]/12 bg-[#F8FAF8] p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#124E3F]">
                  Enlace único vinculado exclusivamente a tu alquiler:
                </p>
                {hasUniqueToken ? (
                  <span className="inline-flex items-center rounded-lg bg-[#E6F2EC] border border-[#124E3F]/15 px-2 py-0.5 text-[11px] font-mono-num font-bold text-[#124E3F]">
                    ID: {stall.qrToken}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-lg bg-amber-100 text-amber-900 px-2 py-0.5 text-[11px] font-bold">
                    Sin código único aún
                  </span>
                )}
              </div>
              <p className="font-mono-num text-xs text-[#111815] break-all select-all">
                {shareUrl}
              </p>
              {isOwnerMode && (
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  {!hasUniqueToken ? (
                    <button
                      type="button"
                      disabled={regenerating}
                      onClick={() => void handleRegenerateToken()}
                      className="min-h-[34px] px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {regenerating
                          ? 'Generando...'
                          : 'Activar código QR único'}
                      </span>
                    </button>
                  ) : confirmRegenerate ? (
                    <div className="flex flex-wrap items-center gap-2 w-full rounded-xl bg-amber-50 border border-amber-200 p-2.5">
                      <p className="text-[11px] font-semibold text-amber-950 flex-1 min-w-[180px]">
                        ¿Regenerar? El QR anterior dejará de abrir tu tienda.
                      </p>
                      <button
                        type="button"
                        disabled={regenerating}
                        onClick={() => void handleRegenerateToken()}
                        className="min-h-[32px] px-3 rounded-lg bg-[#124E3F] text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                      >
                        {regenerating ? 'Cambiando...' : 'Sí, generar nuevo'}
                      </button>
                      <button
                        type="button"
                        disabled={regenerating}
                        onClick={() => setConfirmRegenerate(false)}
                        className="min-h-[32px] px-3 rounded-lg border border-amber-300 bg-white text-[11px] font-bold text-amber-950 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRegenerate(true)}
                      className="text-[11px] font-bold text-[#124E3F] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Regenerar código único (invalida QR anterior)</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => void handleDownloadPoster()}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#124E3F] text-white text-xs sm:text-sm font-bold flex items-center gap-2 hover:bg-[#0C3A2E] transition cursor-pointer shadow-xs"
              >
                <Download className="w-4 h-4 text-[#FCD34D]" />
                <span>Descargar cartel QR</span>
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition shadow-xs"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => void handleCopy()}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#E6F2EC] border border-[#124E3F]/15 text-[#124E3F] text-xs sm:text-sm font-bold flex items-center gap-2 hover:bg-[#D5E8DF] transition cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-700" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copiar enlace</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleShareNative()}
                className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-[#124E3F]/20 bg-white text-[#111815] text-xs sm:text-sm font-semibold flex items-center gap-2 hover:bg-[#F4F7F4] transition cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-[#124E3F]" />
                <span>Compartir</span>
              </button>

              {onPreviewStorefront && (
                <button
                  type="button"
                  onClick={onPreviewStorefront}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-[#124E3F]/20 bg-white text-[#124E3F] text-xs sm:text-sm font-semibold flex items-center gap-2 hover:bg-[#E6F2EC]/60 transition cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Ver tienda</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Upload Business's Own Custom QR & Invitation Caption */}
      {isOwnerMode && (
        <form
          onSubmit={(e) => void handleSaveCustomQr(e)}
          className="rounded-3xl border border-[#124E3F]/12 bg-white p-5 sm:p-6 space-y-4 shadow-xs"
        >
          <div className="space-y-1">
            <h3 className="font-display text-base sm:text-lg font-extrabold text-[#111815]">
              Agregar tu propio QR y mensaje de invitación
            </h3>
            <p className="text-xs sm:text-sm text-[#111815]/65 leading-relaxed">
              Si ya tienes un diseño propio de QR (por ejemplo, un arte de
              Canva, tu QR de WhatsApp Business o redes sociales), súbelo aquí
              para que aparezca disponible cuando los clientes abran tu casilla.
            </p>
          </div>

          {feedback && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs sm:text-sm font-semibold text-emerald-950 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs sm:text-sm font-semibold text-red-900">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            <div className="md:col-span-4 flex flex-col items-center gap-2.5">
              {customQrUrl ? (
                <div className="relative w-full max-w-[220px] rounded-2xl border border-[#124E3F]/20 bg-[#F8FAF8] p-3 text-center space-y-2">
                  <img
                    src={customQrUrl}
                    alt="QR personalizado del negocio"
                    referrerPolicy="no-referrer"
                    className="w-44 h-44 mx-auto object-contain rounded-xl bg-white"
                  />
                  <div className="flex items-center justify-center gap-2">
                    <a
                      href={customQrUrl}
                      download={`QR-propio-${stall.stallNumber}.png`}
                      className="text-[11px] font-bold text-[#124E3F] hover:underline inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      Descargar
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomQrUrl('');
                        setUploadInfo(null);
                      }}
                      className="text-[11px] font-bold text-red-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Quitar
                    </button>
                  </div>
                </div>
              ) : (
                <label className="w-full max-w-[220px] h-48 rounded-2xl border-2 border-dashed border-[#124E3F]/25 bg-[#F8FAF8] hover:bg-[#E6F2EC]/50 flex flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer transition">
                  <ImagePlus className="w-8 h-8 text-[#124E3F]" />
                  <span className="text-xs font-bold text-[#124E3F]">
                    Subir imagen de mi QR
                  </span>
                  <span className="text-[11px] text-[#111815]/55">
                    PNG o JPG (opcional)
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleCustomQrFile(e)}
                  />
                </label>
              )}

              {customQrUrl && (
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#124E3F] hover:underline cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Cambiar imagen</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleCustomQrFile(e)}
                  />
                </label>
              )}

              {uploadInfo && (
                <p className="text-[11px] font-medium text-emerald-800 text-center">
                  {uploadInfo}
                </p>
              )}
            </div>

            <div className="md:col-span-8 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#124E3F] mb-1">
                  Mensaje que aparece en tu cartel QR
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={customCaption}
                  onChange={(e) => setCustomCaption(e.target.value)}
                  placeholder={DEFAULT_CAPTION}
                  className="w-full min-h-[44px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-sm font-medium text-[#111815] focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
                />
                <p className="text-[11px] text-[#111815]/55 mt-1">
                  Ejemplo: &ldquo;Escanea para ver ofertas y pedir a
                  domicilio&rdquo; ({customCaption.length}/120).
                </p>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#124E3F] hover:bg-[#0C3A2E] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-60 shadow-xs"
              >
                <Save className="w-4 h-4 text-[#FCD34D]" />
                <span>{saving ? 'Guardando...' : 'Guardar mi QR'}</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
