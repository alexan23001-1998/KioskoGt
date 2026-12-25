import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Download,
  QrCode,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  BUSINESS_PLANS,
  MICRO_BUSINESS_BILLING_OPTIONS,
  formatQuetzales,
  ZIGI_ACCOUNT_INFO,
  type MicroBillingOption,
  type RentableBusinessType,
  type RentalEvaluation,
  type Stall,
} from '../types/kiosko';
import {
  adminCreateDemoBusiness,
  computeFileSha256,
  evaluateCustomBusinessRental,
  submitRentalRequest,
} from '../services/kioskoService';
import { compressGalleryImage } from '../utils/imageCompress';
import {
  checkProhibitedContent,
  PROHIBITED_POLICY_SHORT,
} from '../utils/moderation';

interface RentalModalProps {
  stall: Stall;
  user: User;
  onClose: () => void;
  onOpenTenant?: (stallId: string) => void;
}

export const RentalModal: React.FC<RentalModalProps> = ({
  stall,
  user,
  onClose,
  onOpenTenant,
}) => {
  const [step, setStep] = useState<'form' | 'zigi' | 'success'>('form');
  const [businessName, setBusinessName] = useState('');
  const [managerName, setManagerName] = useState(user.displayName || '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [businessType, setBusinessType] =
    useState<RentableBusinessType>('tienda');
  const [microBillingOption, setMicroBillingOption] =
    useState<MicroBillingOption>('impulso');
  const [customCategory, setCustomCategory] = useState('');
  const [businessDetails, setBusinessDetails] = useState('');

  const [aiEvaluation, setAiEvaluation] = useState<RentalEvaluation | null>(
    null
  );
  const [evaluatingAI, setEvaluatingAI] = useState(false);
  const [acceptedLegalTerms, setAcceptedLegalTerms] = useState(false);

  const [zigiReference, setZigiReference] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [receiptAnalysisUrl, setReceiptAnalysisUrl] = useState('');
  const [receiptHash, setReceiptHash] = useState('');
  const [verifiedSummary, setVerifiedSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isAdminUser =
    user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const [demoWithProducts, setDemoWithProducts] = useState(true);
  const [activatingDemo, setActivatingDemo] = useState(false);
  const [demoActivated, setDemoActivated] = useState(false);

  const selectedPlan = BUSINESS_PLANS[businessType];
  const selectedMicroBilling = MICRO_BUSINESS_BILLING_OPTIONS[microBillingOption];
  const effectiveMonthlyFee =
    businessType === 'otro' && aiEvaluation
      ? aiEvaluation.recommendedMonthlyFee
      : selectedPlan.monthlyFee;
  const effectivePaymentAmount =
    businessType === 'ambulante'
      ? selectedMicroBilling.amount
      : effectiveMonthlyFee;

  const handleEvaluateWithAI = async (): Promise<RentalEvaluation | null> => {
    setErrorMsg(null);
    if (customCategory.trim().length < 2) {
      setErrorMsg(
        'Especifica primero el rubro de tu negocio (ej. Panadería, Farmacia, Barbería).'
      );
      return null;
    }
    const check = checkProhibitedContent([
      businessName,
      customCategory,
      businessDetails,
    ]);
    if (check.blocked) {
      setAiEvaluation(null);
      setErrorMsg(check.reason || 'Este tipo de negocio no está permitido.');
      return null;
    }
    setEvaluatingAI(true);
    try {
      const result = await evaluateCustomBusinessRental({
        businessName,
        customCategory,
        address,
        businessDetails,
      });
      setAiEvaluation(result);
      return result;
    } catch (err) {
      setAiEvaluation(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo evaluar el costo de alquiler con IA.'
      );
      return null;
    } finally {
      setEvaluatingAI(false);
    }
  };

  useEffect(() => {
    if (businessType !== 'otro') return;
    const trimmed = customCategory.trim();
    if (trimmed.length < 3) return;

    const timer = window.setTimeout(() => {
      void (async () => {
        setEvaluatingAI(true);
        try {
          const result = await evaluateCustomBusinessRental({
            businessName,
            customCategory: trimmed,
            address,
            businessDetails,
          });
          setAiEvaluation(result);
        } catch {
          // Handled explicitly on manual evaluate / submit if needed
        } finally {
          setEvaluatingAI(false);
        }
      })();
    }, 650);

    return () => window.clearTimeout(timer);
  }, [businessType, customCategory, businessDetails]);

  const handleGoToPay = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (businessName.trim().length < 2) {
      setErrorMsg('Ingresa el nombre de tu negocio.');
      return;
    }
    if (managerName.trim().length < 2) {
      setErrorMsg('Ingresa el nombre del encargado.');
      return;
    }
    if (phone.trim().length < 6) {
      setErrorMsg('Ingresa un número de teléfono o WhatsApp válido.');
      return;
    }
    if (address.trim().length < 4) {
      setErrorMsg('Ingresa la dirección del negocio.');
      return;
    }
    const modCheck = checkProhibitedContent([
      businessName,
      customCategory,
      businessDetails,
    ]);
    if (modCheck.blocked) {
      setAiEvaluation(null);
      setErrorMsg(
        modCheck.reason ||
          'Por seguridad de todos, este tipo de negocio no está permitido en KioskoGT.'
      );
      return;
    }
    if (!acceptedLegalTerms) {
      setErrorMsg(
        'Debes confirmar que tu negocio y productos son legales y cumplen las normas de KioskoGT.'
      );
      return;
    }
    if (businessType === 'otro') {
      if (customCategory.trim().length < 2) {
        setErrorMsg(
          'Especifica el rubro de tu negocio (ej. Panadería, Farmacia).'
        );
        return;
      }
      if (!aiEvaluation) {
        const evalResult = await handleEvaluateWithAI();
        if (!evalResult) return;
      }
    }
    setStep('zigi');
  };

  const handleReceiptUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const [hash, analysisImg, thumbImg] = await Promise.all([
        computeFileSha256(file),
        compressGalleryImage(file, 960, 320000),
        compressGalleryImage(file, 320, 58000),
      ]);
      setReceiptHash(hash);
      setReceiptAnalysisUrl(analysisImg);
      setReceiptUrl(thumbImg);
    } catch (err) {
      setReceiptHash('');
      setReceiptAnalysisUrl('');
      setReceiptUrl('');
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo adjuntar la imagen.'
      );
    }
  };

  const handleConfirmZigi = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (zigiReference.trim().length < 2) {
      setErrorMsg('Ingresa el número de referencia o boleta de Zigi.');
      return;
    }
    if (!receiptUrl || !receiptAnalysisUrl || !receiptHash) {
      setErrorMsg(
        'Debes adjuntar la captura de tu comprobante Zigi. La casilla solo se libera tras verificar el pago.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitRentalRequest({
        stall,
        user,
        businessName,
        managerName,
        phone,
        address,
        businessType,
        customCategory,
        evaluatedMonthlyFee:
          businessType === 'otro' ? effectiveMonthlyFee : undefined,
        microBillingOption:
          businessType === 'ambulante' ? microBillingOption : undefined,
        zigiReference,
        receiptUrl,
        receiptAnalysisUrl,
        receiptHash,
      });
      setVerifiedSummary(result.reason);
      setStep('success');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo verificar el pago. La casilla no fue liberada.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivateDemo = async () => {
    if (!isAdminUser) return;
    setErrorMsg(null);
    setActivatingDemo(true);
    try {
      const demoName =
        businessName.trim() || `Negocio Demo #${stall.stallNumber}`;
      await adminCreateDemoBusiness({
        stall,
        user,
        businessName: demoName,
        managerName: managerName.trim() || user.displayName || 'Admin Demo',
        phone: phone.trim() || '5555-0100',
        address: address.trim() || 'Plaza KioskoGT Demo',
        businessType,
        customCategory:
          businessType === 'otro'
            ? customCategory.trim() || 'Negocio Demo'
            : '',
        monthlyFee:
          businessType === 'otro' && aiEvaluation
            ? aiEvaluation.recommendedMonthlyFee
            : selectedPlan.monthlyFee,
        seedSampleProducts: demoWithProducts,
      });
      if (!businessName.trim()) {
        setBusinessName(demoName);
      }
      setDemoActivated(true);
      setVerifiedSummary(
        'Modo Demo activado para administrador sin cobro Zigi. Ya puedes probar todos los ajustes internos del local.'
      );
      setStep('success');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo activar el negocio Demo.'
      );
    } finally {
      setActivatingDemo(false);
    }
  };

  const inputClass =
    'w-full min-h-[44px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-sm font-medium text-[#111815] focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#111815]/60 backdrop-blur-sm p-0 sm:p-4 kiosko-fade-in">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#F4F7F4] text-[#111815] shadow-2xl kiosko-slide-up">
        {/* Modal Header */}
        <div className="sticky top-0 z-10 bg-[#124E3F]/95 backdrop-blur-md text-white px-5 py-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2">
            {step === 'zigi' && (
              <button
                type="button"
                onClick={() => setStep('form')}
                className="min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center rounded-xl hover:bg-white/10 transition cursor-pointer"
                aria-label="Volver al formulario"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#FCD34D]">
                Alquilar Casilla #{String(stall.stallNumber).padStart(2, '0')}
              </h2>
              <p className="text-xs text-white/75">
                {step === 'form'
                  ? 'Registro de comercio'
                  : step === 'zigi'
                    ? 'Verificación de pago Zigi'
                    : 'Casilla liberada'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {step === 'form' && (
            <div className="rounded-2xl border border-[#124E3F]/20 bg-[#E6F2EC]/70 p-3 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#124E3F] shrink-0 mt-0.5" />
              <p className="text-[11px] sm:text-xs leading-snug text-[#111815]/85">
                <span className="font-bold text-[#124E3F]">Privacidad comercial garantizada:</span>{' '}
                tus ventas, caja, gastos, ganancias y personal son privados. Solo tú tienes acceso a tu casilla; el administrador solo verifica tu renta y planes.
              </p>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-900">
              {errorMsg}
            </div>
          )}

          {step === 'form' && (
            <form onSubmit={handleGoToPay} className="space-y-4">
              {isAdminUser && (
                <div className="rounded-2xl border border-[#124E3F]/25 bg-[#E6F2EC] p-4 space-y-3 shadow-xs">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-5 h-5 text-[#124E3F] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="text-xs sm:text-sm font-extrabold text-[#124E3F]">
                        Acceso Administrador ({ADMIN_EMAIL}) · Modo Demo
                      </p>
                      <p className="text-xs text-[#111815]/80">
                        Activa esta casilla como negocio Demo sin pagar Zigi para probar inventario, roles, caja, rentabilidad y QR.
                      </p>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#111815] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={demoWithProducts}
                      onChange={(e) => setDemoWithProducts(e.target.checked)}
                      className="w-4 h-4 accent-[#124E3F]"
                    />
                    <span>Incluir 3 productos de ejemplo en el inventario</span>
                  </label>
                  <button
                    type="button"
                    disabled={activatingDemo || evaluatingAI}
                    onClick={() => void handleActivateDemo()}
                    className="w-full min-h-[44px] rounded-xl bg-[#111815] text-[#FCD34D] font-bold text-xs sm:text-sm hover:bg-black transition cursor-pointer disabled:opacity-60"
                  >
                    {activatingDemo
                      ? 'Activando negocio Demo...'
                      : 'Activar esta casilla como Negocio Demo'}
                  </button>
                </div>
              )}
              <div className="space-y-3.5 rounded-2xl border border-[#124E3F]/10 bg-white p-4 sm:p-5 shadow-xs">
                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Nombre del negocio *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Ej. Tienda El Buen Gusto"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Nombre del encargado *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={managerName}
                    onChange={(e) => setManagerName(e.target.value)}
                    placeholder="Nombre completo"
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                      Teléfono / WhatsApp *
                    </label>
                    <input
                      type="tel"
                      required
                      maxLength={30}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="5555-1234"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                      Dirección del local *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={240}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Zona, colonia o aldea"
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              {/* Business Type Selection */}
              <div className="space-y-2.5">
                <label className="block text-sm font-bold text-[#111815]">
                  Tipo de negocio (tarifa mensual)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    Object.keys(BUSINESS_PLANS) as RentableBusinessType[]
                  ).map((key) => {
                    const plan = BUSINESS_PLANS[key];
                    const selected = businessType === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setBusinessType(key)}
                        className={`${
                          key === 'ambulante' ? 'sm:col-span-2 ' : ''
                        }rounded-2xl border p-3.5 text-left transition-all duration-150 cursor-pointer ${
                          selected
                            ? 'border-[#124E3F] bg-[#124E3F] text-white shadow-md'
                            : key === 'ambulante'
                              ? 'border-amber-300 bg-amber-50/75 text-[#111815] hover:bg-amber-100/70 shadow-xs'
                              : 'border-[#124E3F]/12 bg-white text-[#111815] hover:bg-[#E6F2EC]/60 shadow-xs'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display font-bold text-sm">
                            {plan.label}
                          </span>
                          <span
                            className={`font-mono-num text-sm font-bold ${
                              selected
                                ? 'text-[#FCD34D]'
                                : key === 'ambulante'
                                  ? 'text-amber-900'
                                  : 'text-[#124E3F]'
                            }`}
                          >
                            {key === 'otro'
                              ? aiEvaluation
                                ? `Q${aiEvaluation.recommendedMonthlyFee}/mes`
                                : 'Tarifa IA'
                              : key === 'ambulante'
                                ? 'Desde Q20/sem'
                                : `Q${plan.monthlyFee}/mes`}
                          </span>
                        </div>
                        <p
                          className={`text-xs mt-1 leading-snug ${
                            selected ? 'text-white/80' : 'text-[#111815]/65'
                          }`}
                        >
                          {plan.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {businessType === 'ambulante' && (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50/75 p-4 space-y-2.5 shadow-xs">
                    <div>
                      <p className="text-xs font-bold text-amber-950">
                        Elige cómo quieres empezar con Micro negocios
                      </p>
                      <p className="text-[11px] text-amber-900/80">
                        Siempre con 0% de comisión sobre tus ventas.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        Object.keys(
                          MICRO_BUSINESS_BILLING_OPTIONS
                        ) as MicroBillingOption[]
                      ).map((optKey) => {
                        const opt = MICRO_BUSINESS_BILLING_OPTIONS[optKey];
                        const isOptSelected = microBillingOption === optKey;
                        return (
                          <button
                            key={optKey}
                            type="button"
                            onClick={() => setMicroBillingOption(optKey)}
                            className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                              isOptSelected
                                ? 'border-[#124E3F] bg-[#124E3F] text-white shadow-sm'
                                : 'border-amber-300/80 bg-white text-[#111815] hover:bg-amber-100/60'
                            }`}
                          >
                            <p
                              className={`text-xs font-bold ${
                                isOptSelected ? 'text-[#FCD34D]' : 'text-[#124E3F]'
                              }`}
                            >
                              {opt.shortLabel}
                            </p>
                            <p className="text-xs font-semibold mt-0.5 leading-tight">
                              {opt.label}
                            </p>
                            <p
                              className={`text-[11px] mt-1 leading-snug ${
                                isOptSelected
                                  ? 'text-white/80'
                                  : 'text-[#111815]/65'
                              }`}
                            >
                              {opt.periodLabel}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {businessType === 'otro' && (
                  <div className="rounded-2xl border border-[#124E3F]/12 bg-white p-4 space-y-3 shadow-xs">
                    <div>
                      <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                        Rubro diferente (para el menú Otros negocios) *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={60}
                        value={customCategory}
                        onChange={(e) => {
                          setCustomCategory(e.target.value);
                          setAiEvaluation(null);
                        }}
                        placeholder="Ej. Venta de shucos, Farmacia, Ferretería, Barbería"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                        ¿Qué vendes o qué tamaño tiene tu negocio? (opcional)
                      </label>
                      <input
                        type="text"
                        maxLength={140}
                        value={businessDetails}
                        onChange={(e) => {
                          setBusinessDetails(e.target.value);
                          setAiEvaluation(null);
                        }}
                        placeholder="Ej. Emprendimiento pequeño casero / Ferretería con inventario amplio"
                        className={inputClass}
                      />
                    </div>

                    <button
                      type="button"
                      disabled={evaluatingAI}
                      onClick={() => void handleEvaluateWithAI()}
                      className="w-full min-h-[44px] rounded-xl bg-[#E6F2EC] border border-[#124E3F]/15 px-4 py-2 text-xs sm:text-sm font-bold text-[#124E3F] flex items-center justify-center gap-2 hover:bg-[#D5E8DF] disabled:opacity-60 transition cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>
                        {evaluatingAI
                          ? 'IA calculando tarifa...'
                          : aiEvaluation
                            ? 'Recalcular tarifa con IA'
                            : 'Calcular tarifa de alquiler con IA'}
                      </span>
                    </button>

                    {aiEvaluation && (
                      <div className="rounded-xl border border-[#124E3F]/12 bg-[#F4F7F4] p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#124E3F]">
                            {aiEvaluation.priceAdjustment === 'baja' ? (
                              <TrendingDown className="w-4 h-4 text-emerald-700" />
                            ) : aiEvaluation.priceAdjustment === 'sube' ? (
                              <TrendingUp className="w-4 h-4 text-amber-700" />
                            ) : (
                              <Sparkles className="w-4 h-4 text-[#124E3F]" />
                            )}
                            <span>
                              {aiEvaluation.priceAdjustment === 'baja'
                                ? 'Tarifa reducida por IA'
                                : aiEvaluation.priceAdjustment === 'sube'
                                  ? 'Tarifa ajustada al alza por IA'
                                  : 'Tarifa estándar evaluada por IA'}
                            </span>
                          </span>
                          <span className="font-mono-num text-base font-extrabold text-[#111815]">
                            {formatQuetzales(
                              aiEvaluation.recommendedMonthlyFee
                            )}
                            /mes
                          </span>
                        </div>

                        <p className="text-xs font-semibold text-[#124E3F]">
                          {aiEvaluation.baseReference}
                        </p>
                        <p className="text-xs text-[#111815]/80 leading-relaxed">
                          {aiEvaluation.analysis}
                        </p>
                        {aiEvaluation.factors.length > 0 && (
                          <ul className="text-[11px] text-[#111815]/70 list-disc list-inside space-y-0.5">
                            {aiEvaluation.factors.map((f, idx) => (
                              <li key={idx}>{f}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Legal Commerce Declaration */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2">
                <label className="flex items-start gap-2.5 text-xs text-[#111815] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedLegalTerms}
                    onChange={(e) => {
                      setAcceptedLegalTerms(e.target.checked);
                      if (e.target.checked && errorMsg) setErrorMsg(null);
                    }}
                    className="mt-0.5 w-4 h-4 accent-[#124E3F] rounded shrink-0"
                  />
                  <span className="leading-snug">
                    <strong className="text-[#124E3F]">
                      Declaro que mi negocio y productos son 100% legales.
                    </strong>{' '}
                    {PROHIBITED_POLICY_SHORT}
                  </span>
                </label>
              </div>

              {/* Exact Monthly Total & Pagar CTA */}
              <div className="rounded-2xl border border-[#124E3F]/12 bg-white p-4 flex items-center justify-between gap-4 shadow-xs">
                <div>
                  <p className="text-xs font-medium text-[#124E3F]">
                    {businessType === 'otro'
                      ? aiEvaluation
                        ? `Tarifa IA (${customCategory || 'Otro negocio'})`
                        : 'Tarifa sujeta a evaluación IA'
                      : businessType === 'ambulante'
                        ? `${selectedMicroBilling.label} · ${selectedMicroBilling.periodLabel}`
                        : `Monto exacto mensual (${selectedPlan.label})`}
                  </p>
                  <p className="font-mono-num text-2xl font-extrabold text-[#111815]">
                    {businessType === 'otro' && !aiEvaluation
                      ? 'Pendiente IA'
                      : formatQuetzales(effectivePaymentAmount)}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={evaluatingAI}
                  className="min-h-[48px] px-6 py-3 rounded-2xl bg-[#124E3F] text-white font-bold text-base hover:bg-[#0C3A2E] active:scale-[0.98] transition shadow-md disabled:opacity-60 cursor-pointer"
                >
                  {evaluatingAI
                    ? 'Evaluando...'
                    : businessType === 'otro' && !aiEvaluation
                      ? 'Evaluar con IA'
                      : 'Pagar'}
                </button>
              </div>
            </form>
          )}

          {step === 'zigi' && (
            <form onSubmit={handleConfirmZigi} className="space-y-4">
              <div className="rounded-2xl border border-[#124E3F]/10 bg-white p-4 sm:p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#124E3F]">
                    <QrCode className="w-5 h-5" />
                    <h3 className="font-display text-base font-extrabold text-[#111815]">
                      Paga rápido con QR de Zigi
                    </h3>
                  </div>
                  <span className="font-mono-num text-sm font-extrabold text-[#124E3F]">
                    {formatQuetzales(effectivePaymentAmount)}
                  </span>
                </div>

                {/* Official Zigi QR Card */}
                <div className="rounded-2xl bg-[#F4F7F4] border border-[#124E3F]/10 p-4 flex flex-col items-center text-center space-y-3">
                  <img
                    src={ZIGI_ACCOUNT_INFO.qrImageUrl}
                    alt="Código QR oficial Zigi KioskoGt"
                    referrerPolicy="no-referrer"
                    className="w-52 h-52 sm:w-56 sm:h-56 rounded-2xl object-contain shadow-md bg-[#1D1D1D]"
                  />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#111815]">
                      Escanea desde tu app <strong>Zigi</strong> o descarga el QR para cargarlo desde tu galería
                    </p>
                    <p className="text-xs text-[#111815]/65">
                      Cuenta: <strong>{ZIGI_ACCOUNT_INFO.alias}</strong> · Concepto:{' '}
                      <span className="font-mono-num font-bold text-[#111815]">
                        KioskoGT Casilla #{stall.stallNumber}
                      </span>
                    </p>
                  </div>
                  <a
                    href={ZIGI_ACCOUNT_INFO.qrImageUrl}
                    download="QR-Zigi-KioskoGT.png"
                    className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#E6F2EC] border border-[#124E3F]/15 text-xs font-bold text-[#124E3F] hover:bg-[#D5E8DF] transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>Descargar QR de pago</span>
                  </a>
                </div>

                <div className="border-t border-[#124E3F]/10 pt-3 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#124E3F]">
                    <CreditCard className="w-4 h-4" />
                    <span>Pasos para completar tu pago</span>
                  </div>
                  <ol className="text-xs sm:text-sm text-[#111815]/85 space-y-1.5 list-decimal list-inside">
                    <li>
                      Abre tu aplicación <strong>Zigi</strong> y selecciona{' '}
                      <strong>Pagar / Escanear QR</strong>.
                    </li>
                    <li>
                      Escanea (o sube desde galería) el QR de{' '}
                      <strong>{ZIGI_ACCOUNT_INFO.alias}</strong>.
                    </li>
                    <li>
                      Envía el monto exacto de{' '}
                      <span className="font-mono-num font-extrabold text-[#124E3F]">
                        {formatQuetzales(effectiveMonthlyFee)}
                      </span>{' '}
                      y registra abajo tu referencia.
                    </li>
                  </ol>
                </div>
              </div>

              <div className="rounded-2xl border border-[#124E3F]/10 bg-white p-4 sm:p-5 space-y-3.5 shadow-xs">
                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Número de referencia / boleta Zigi *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={zigiReference}
                    onChange={(e) => setZigiReference(e.target.value)}
                    placeholder="Ej. ZG-894210"
                    className={`${inputClass} font-mono-num font-bold`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#124E3F] mb-1">
                    Adjuntar captura del comprobante Zigi *
                  </label>
                  <p className="text-[11px] text-[#111815]/65 mb-2">
                    La aplicación verifica que el monto exacto, la referencia y la captura no estén repetidos antes de liberar la casilla.
                  </p>
                  <label className="min-h-[48px] flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#124E3F]/35 bg-[#E6F2EC]/60 px-4 py-3 text-sm font-semibold text-[#111815] cursor-pointer hover:bg-[#E6F2EC] transition">
                    <Upload className="w-4 h-4 text-[#124E3F]" />
                    <span>
                      {receiptUrl
                        ? 'Comprobante adjuntado (toca para cambiar)'
                        : 'Subir captura obligatoria del pago'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleReceiptUpload}
                      className="hidden"
                    />
                  </label>
                  {receiptUrl && (
                    <img
                      src={receiptUrl}
                      alt="Vista previa comprobante Zigi"
                      referrerPolicy="no-referrer"
                      className="mt-2.5 h-28 w-auto rounded-xl border border-[#124E3F]/15 object-contain"
                    />
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[50px] rounded-2xl bg-[#124E3F] text-white font-bold text-base hover:bg-[#0C3A2E] active:scale-[0.99] transition shadow-md disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? 'Verificando pago y validando comprobante...'
                  : 'Verificar pago Zigi y liberar casilla'}
              </button>
            </form>
          )}

          {step === 'success' && (
            <div className="rounded-3xl border border-[#124E3F]/12 bg-white p-7 text-center space-y-4 shadow-xs">
              <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
              <div className="space-y-1.5">
                <h3 className="font-display text-xl font-extrabold text-[#111815]">
                  {demoActivated
                    ? '¡Negocio Demo activado en la casilla!'
                    : '¡Pago verificado y casilla liberada!'}
                </h3>
                <p className="text-sm text-[#111815]/75">
                  {demoActivated ? (
                    <>
                      Tu negocio de prueba <strong>{businessName}</strong> quedó activo en la{' '}
                      <strong>Casilla #{stall.stallNumber}</strong> para verificar todas las funciones de la tienda.
                    </>
                  ) : (
                    <>
                      Tu pago Zigi para <strong>{businessName}</strong> en la{' '}
                      <strong>Casilla #{stall.stallNumber}</strong> por{' '}
                      <strong className="font-mono-num">
                        {formatQuetzales(effectiveMonthlyFee)}/mes
                      </strong>{' '}
                      fue confirmado correctamente. Tu casilla quedó liberada y activa por 30 días.
                    </>
                  )}
                </p>
                {verifiedSummary && (
                  <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                    {verifiedSummary}
                  </p>
                )}
              </div>
              <div className="space-y-2.5">
                {onOpenTenant && (
                  <button
                    type="button"
                    onClick={() => onOpenTenant(stall.id)}
                    className="w-full min-h-[48px] rounded-2xl bg-[#124E3F] text-white font-bold text-sm hover:bg-[#0C3A2E] transition cursor-pointer shadow-sm"
                  >
                    {demoActivated
                      ? 'Abrir panel del Demo y probar ajustes'
                      : 'Configurar productos y abrir mi local'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-[46px] rounded-2xl border border-[#124E3F]/15 bg-[#F4F7F4] text-[#111815] font-semibold text-sm hover:bg-[#E6F2EC] transition cursor-pointer"
                >
                  Volver a la plaza
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
