import React, { useState } from 'react';
import {
  Check,
  Landmark,
  Plus,
  QrCode,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  AVAILABLE_PAYMENT_METHODS,
  GUATEMALA_BANKS,
  PAYMENT_QR_PROVIDERS,
  ZIGI_ACCOUNT_INFO,
  type StallBankAccount,
  type StallPaymentQr,
} from '../../types/kiosko';
import { compressGalleryImage } from '../../utils/imageCompress';

interface PaymentSettingsSectionProps {
  paymentMethods: string[];
  paymentQrs: StallPaymentQr[];
  bankAccounts: StallBankAccount[];
  onChangeMethods: (next: string[]) => void;
  onChangeQrs: (next: StallPaymentQr[]) => void;
  onChangeBankAccounts: (next: StallBankAccount[]) => void;
  onError: (msg: string | null) => void;
  onAttachOfficialZigiQr?: () => void;
  attachingZigi?: boolean;
}

const inputClass =
  'w-full min-h-[42px] rounded-xl border border-[#124E3F]/15 bg-white px-3 text-xs sm:text-sm font-medium text-[#111815] focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition';

export const PaymentSettingsSection: React.FC<PaymentSettingsSectionProps> = ({
  paymentMethods,
  paymentQrs,
  bankAccounts,
  onChangeMethods,
  onChangeQrs,
  onChangeBankAccounts,
  onError,
  onAttachOfficialZigiQr,
  attachingZigi = false,
}) => {
  const [customMethodInput, setCustomMethodInput] = useState('');

  const customMethods = paymentMethods.filter(
    (m) => !AVAILABLE_PAYMENT_METHODS.includes(m)
  );

  const togglePresetMethod = (method: string) => {
    if (paymentMethods.includes(method)) {
      onChangeMethods(paymentMethods.filter((m) => m !== method));
    } else if (paymentMethods.length < 10) {
      onChangeMethods([...paymentMethods, method]);
    } else {
      onError('Puedes tener hasta 10 formas de pago activas.');
    }
  };

  const handleAddCustomMethod = () => {
    const clean = customMethodInput.trim().slice(0, 50);
    if (!clean) return;
    if (
      paymentMethods.some((m) => m.toLowerCase() === clean.toLowerCase())
    ) {
      onError('Esa forma de pago ya está agregada.');
      return;
    }
    if (paymentMethods.length >= 10) {
      onError('Puedes tener hasta 10 formas de pago activas.');
      return;
    }
    onError(null);
    onChangeMethods([...paymentMethods, clean]);
    setCustomMethodInput('');
  };

  const handleRemoveMethod = (method: string) => {
    onChangeMethods(paymentMethods.filter((m) => m !== method));
  };

  // --- QR Handlers ---
  const handleAddQr = () => {
    if (paymentQrs.length >= 4) {
      onError('Puedes agregar hasta 4 códigos QR de pago.');
      return;
    }
    onError(null);
    const defaultProvider = paymentQrs.some((q) => q.provider === 'Zigi')
      ? paymentQrs.some((q) => q.provider === 'Fri')
        ? 'Banrural'
        : 'Fri'
      : 'Zigi';

    onChangeQrs([
      ...paymentQrs,
      {
        id: `qr-${Date.now()}`,
        provider: defaultProvider,
        alias: '',
        imageUrl: '',
        instructions: '',
      },
    ]);
  };

  const handleUpdateQr = (
    id: string,
    patch: Partial<StallPaymentQr>
  ) => {
    onChangeQrs(
      paymentQrs.map((qr) => (qr.id === id ? { ...qr, ...patch } : qr))
    );
  };

  const handleDeleteQr = (id: string) => {
    onChangeQrs(paymentQrs.filter((qr) => qr.id !== id));
  };

  const handleUploadQrImage = async (id: string, file?: File) => {
    if (!file) return;
    onError(null);
    try {
      const compressed = await compressGalleryImage(file, 320, 55000);
      handleUpdateQr(id, { imageUrl: compressed });
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la imagen del código QR.'
      );
    }
  };

  // --- Bank Account Handlers ---
  const handleAddBankAccount = () => {
    if (bankAccounts.length >= 4) {
      onError('Puedes agregar hasta 4 cuentas bancarias.');
      return;
    }
    onError(null);
    onChangeBankAccounts([
      ...bankAccounts,
      {
        id: `bank-${Date.now()}`,
        bankName: 'Banco Industrial',
        accountType: 'Monetaria',
        accountNumber: '',
        accountHolder: '',
        notes: '',
      },
    ]);
  };

  const handleUpdateBank = (
    id: string,
    patch: Partial<StallBankAccount>
  ) => {
    onChangeBankAccounts(
      bankAccounts.map((acc) => (acc.id === id ? { ...acc, ...patch } : acc))
    );
  };

  const handleDeleteBank = (id: string) => {
    onChangeBankAccounts(bankAccounts.filter((acc) => acc.id !== id));
  };

  return (
    <div className="space-y-6 pt-4 border-t border-[#124E3F]/10">
      {/* 1. Accepted & Custom Payment Methods */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Wallet className="w-4 h-4 text-[#124E3F]" />
          <label className="text-xs sm:text-sm font-extrabold text-[#111815]">
            Formas de pago aceptadas de tus clientes
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {AVAILABLE_PAYMENT_METHODS.map((method) => {
            const checked = paymentMethods.includes(method);
            return (
              <button
                key={method}
                type="button"
                onClick={() => togglePresetMethod(method)}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                  checked
                    ? 'border-[#124E3F] bg-[#E6F2EC] text-[#111815]'
                    : 'border-black/10 bg-[#F8FAF8] text-[#111815]/70 hover:bg-white'
                }`}
              >
                <span>{method}</span>
                {checked && <Check className="w-4 h-4 text-[#124E3F]" />}
              </button>
            );
          })}
        </div>

        {/* Custom payment methods chips */}
        {customMethods.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {customMethods.map((method) => (
              <span
                key={method}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#124E3F]/20 bg-[#E6F2EC] px-3 py-1.5 text-xs font-bold text-[#124E3F]"
              >
                <span>{method}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveMethod(method)}
                  aria-label={`Quitar ${method}`}
                  className="text-[#124E3F]/70 hover:text-red-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Add custom payment method input */}
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            maxLength={50}
            value={customMethodInput}
            onChange={(e) => setCustomMethodInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCustomMethod();
              }
            }}
            placeholder="Agregar otra forma de pago (ej. VisaLink, Depósito, Tigo Money)"
            className="flex-1 min-h-[42px] rounded-xl border border-[#124E3F]/15 bg-[#F8FAF8] px-3.5 text-xs sm:text-sm font-medium text-[#111815] focus:bg-white focus:border-[#124E3F] focus:outline-none focus:ring-2 focus:ring-[#124E3F]/15 transition"
          />
          <button
            type="button"
            onClick={handleAddCustomMethod}
            className="min-h-[42px] px-4 rounded-xl border border-[#124E3F]/25 bg-white text-xs font-bold text-[#124E3F] hover:bg-[#E6F2EC] transition inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar forma</span>
          </button>
        </div>
      </div>

      {/* 2. Store Payment QR Codes (Zigi, Fri, etc.) */}
      <div className="space-y-3 pt-4 border-t border-[#124E3F]/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#124E3F]" />
              <h3 className="text-xs sm:text-sm font-extrabold text-[#111815]">
                Tus códigos QR de pago (Zigi, Fri u otros)
              </h3>
            </div>
            <p className="text-[11px] text-[#111815]/65 mt-0.5">
              Tus clientes verán estos QR al confirmar su compra para pagarte directo a tu cuenta.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onAttachOfficialZigiQr &&
              paymentQrs.length < 4 &&
              !paymentQrs.some(
                (qr) => qr.imageUrl === ZIGI_ACCOUNT_INFO.qrImageUrl
              ) && (
                <button
                  type="button"
                  disabled={attachingZigi}
                  onClick={onAttachOfficialZigiQr}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#E6F2EC] border border-[#124E3F]/20 text-[#124E3F] text-xs font-bold hover:bg-[#D5E8DF] transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>
                    {attachingZigi ? 'Agregando...' : 'Agregar mi QR Zigi'}
                  </span>
                </button>
              )}
            {paymentQrs.length < 4 && (
              <button
                type="button"
                onClick={handleAddQr}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#124E3F] text-[#FCD34D] text-xs font-bold hover:bg-[#0C3A2E] transition inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar QR</span>
              </button>
            )}
          </div>
        </div>

        {paymentQrs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#124E3F]/20 bg-[#F8FAF8] p-4 text-center text-xs text-[#111815]/65">
            Aún no has agregado un código QR propio. Toca &ldquo;Agregar QR&rdquo; para subir tu QR de Zigi o Fri.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {paymentQrs.map((qr, index) => (
              <div
                key={qr.id}
                className="rounded-2xl border border-[#124E3F]/15 bg-[#F8FAF8] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#124E3F]">
                    QR de pago #{index + 1} · {qr.provider}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteQr(qr.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Quitar</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-4">
                  {/* QR Image Preview + Upload */}
                  <div className="flex flex-row sm:flex-col items-center gap-2.5 shrink-0">
                    <div className="w-24 h-24 rounded-xl border border-[#124E3F]/15 bg-white overflow-hidden flex items-center justify-center">
                      {qr.imageUrl ? (
                        <img
                          src={qr.imageUrl}
                          alt={`QR ${qr.provider}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <QrCode className="w-8 h-8 text-[#124E3F]/30" />
                      )}
                    </div>
                    <label className="min-h-[36px] px-3 py-1.5 rounded-xl border border-dashed border-[#124E3F]/35 bg-white text-[11px] font-bold text-[#124E3F] cursor-pointer inline-flex items-center gap-1.5 hover:bg-[#E6F2EC] transition">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{qr.imageUrl ? 'Cambiar QR' : 'Subir QR *'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleUploadQrImage(qr.id, file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {/* QR Metadata Fields */}
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#111815]/75 mb-1">
                        Plataforma / App
                      </label>
                      <select
                        value={qr.provider}
                        onChange={(e) =>
                          handleUpdateQr(qr.id, { provider: e.target.value })
                        }
                        className={inputClass}
                      >
                        {PAYMENT_QR_PROVIDERS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#111815]/75 mb-1">
                        Alias / Teléfono / Usuario
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={qr.alias}
                        onChange={(e) =>
                          handleUpdateQr(qr.id, { alias: e.target.value })
                        }
                        placeholder="Ej. @mitienda o 5555-0000"
                        className={inputClass}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-[#111815]/75 mb-1">
                        Indicaciones para el cliente (opcional)
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={qr.instructions || ''}
                        onChange={(e) =>
                          handleUpdateQr(qr.id, {
                            instructions: e.target.value,
                          })
                        }
                        placeholder="Ej. Envía la captura por el chat del pedido al transferir."
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Bank Accounts for Direct Transfers */}
      <div className="space-y-3 pt-4 border-t border-[#124E3F]/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-[#124E3F]" />
              <h3 className="text-xs sm:text-sm font-extrabold text-[#111815]">
                Tus datos bancarios para transferencias
              </h3>
            </div>
            <p className="text-[11px] text-[#111815]/65 mt-0.5">
              Comparte tus cuentas de banco para que los clientes puedan transferirte o depositar directamente.
            </p>
          </div>
          {bankAccounts.length < 4 && (
            <button
              type="button"
              onClick={handleAddBankAccount}
              className="min-h-[38px] px-3.5 rounded-xl border border-[#124E3F]/25 bg-white text-[#124E3F] text-xs font-bold hover:bg-[#E6F2EC] transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar cuenta</span>
            </button>
          )}
        </div>

        {bankAccounts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#124E3F]/20 bg-[#F8FAF8] p-4 text-center text-xs text-[#111815]/65">
            Sin cuentas bancarias registradas todavía. Toca &ldquo;Agregar cuenta&rdquo; para recibir transferencias.
          </div>
        ) : (
          <div className="space-y-3">
            {bankAccounts.map((acc, index) => (
              <div
                key={acc.id}
                className="rounded-2xl border border-[#124E3F]/15 bg-[#F8FAF8] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#124E3F]">
                    Cuenta bancaria #{index + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteBank(acc.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Quitar</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#111815]/75 mb-1">
                      Banco *
                    </label>
                    <select
                      value={acc.bankName}
                      onChange={(e) =>
                        handleUpdateBank(acc.id, { bankName: e.target.value })
                      }
                      className={inputClass}
                    >
                      {GUATEMALA_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#111815]/75 mb-1">
                      Tipo de cuenta *
                    </label>
                    <select
                      value={acc.accountType}
                      onChange={(e) =>
                        handleUpdateBank(acc.id, {
                          accountType: e.target.value,
                        })
                      }
                      className={inputClass}
                    >
                      <option value="Monetaria">Monetaria</option>
                      <option value="Ahorro">Ahorro</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#111815]/75 mb-1">
                      Número de cuenta *
                    </label>
                    <input
                      type="text"
                      maxLength={50}
                      value={acc.accountNumber}
                      onChange={(e) =>
                        handleUpdateBank(acc.id, {
                          accountNumber: e.target.value,
                        })
                      }
                      placeholder="Ej. 001-234567-8"
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#111815]/75 mb-1">
                      Nombre del titular *
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={acc.accountHolder}
                      onChange={(e) =>
                        handleUpdateBank(acc.id, {
                          accountHolder: e.target.value,
                        })
                      }
                      placeholder="Nombre completo o razón social"
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#111815]/75 mb-1">
                      Nota o instrucción de transferencia (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={acc.notes || ''}
                      onChange={(e) =>
                        handleUpdateBank(acc.id, { notes: e.target.value })
                      }
                      placeholder="Ej. Colocar tu nombre en la referencia o enviar boleta por el chat."
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
