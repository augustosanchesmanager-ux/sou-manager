import React, { useState } from 'react';
import { ShieldCheck, Phone, KeyRound, ArrowRight, Loader2, RefreshCw } from 'lucide-react';

interface ClientOtpAuthCardProps {
  initialPhone?: string;
  otpRequestedPhone: string | null;
  authLoading: boolean;
  error: string | null;
  isDemoMode: boolean;
  onRequestOtp: (phone: string) => Promise<boolean>;
  onVerifyOtp: (phone: string, code: string) => Promise<boolean>;
  onResetOtpStep: () => void;
}

const formatPhoneMask = (raw: string): string => {
  let digits = raw.replace(/\D/g, '');
  if (digits.length > 11 && digits.startsWith('55')) {
    digits = digits.slice(2);
  }
  digits = digits.slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
};

export const ClientOtpAuthCard: React.FC<ClientOtpAuthCardProps> = ({
  initialPhone = '',
  otpRequestedPhone,
  authLoading,
  error,
  isDemoMode,
  onRequestOtp,
  onVerifyOtp,
  onResetOtpStep,
}) => {
  const [phoneInput, setPhoneInput] = useState(() => formatPhoneMask(initialPhone));
  const [codeInput, setCodeInput] = useState('');

  const activePhone = otpRequestedPhone || phoneInput;
  const isCodeStep = Boolean(otpRequestedPhone);

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 10) return;
    await onRequestOtp(phoneInput);
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (codeInput.trim().length < 4) return;
    await onVerifyOtp(activePhone, codeInput.trim());
  };

  return (
    <div className="max-w-lg mx-auto rounded-3xl border border-neutral-800 bg-neutral-950 p-6 sm:p-7 space-y-5 shadow-xl">
      <div className="flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
          <ShieldCheck size={22} />
        </div>
        <div>
          <h2 className="text-lg font-extrabold text-white">Área Exclusiva do Cliente</h2>
          <p className="text-xs text-neutral-400 mt-0.5 leading-relaxed">
            Acompanhe seus agendamentos, reagende horários, consulte seu histórico de gastos, compras na barbearia e avalie atendimentos.
          </p>
        </div>
      </div>

      {isDemoMode && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <strong>Modo Demonstração:</strong> informe qualquer WhatsApp válido (11 dígitos) e utilize o código <strong className="text-amber-300">123456</strong>.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 font-medium"
        >
          {error}
        </div>
      )}

      {!isCodeStep ? (
        <form onSubmit={handleRequestSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="portal-otp-phone"
              className="block text-xs font-bold uppercase tracking-wider text-neutral-300"
            >
              Seu WhatsApp cadastrado
            </label>
            <div className="relative">
              <Phone
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none"
              />
              <input
                id="portal-otp-phone"
                type="tel"
                inputMode="numeric"
                required
                value={phoneInput}
                onChange={(e) => setPhoneInput(formatPhoneMask(e.target.value))}
                placeholder="(11) 99999-9999"
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-neutral-900 border border-neutral-800 focus:border-amber-500 text-sm text-white placeholder:text-neutral-500 outline-none transition-colors"
              />
            </div>
            <p className="text-[11px] text-neutral-400">
              Por segurança (LGPD), enviaremos um código único de 6 dígitos para confirmar sua identidade.
            </p>
          </div>

          <button
            type="submit"
            disabled={authLoading || phoneInput.replace(/\D/g, '').length < 10}
            className="w-full py-3.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-neutral-950 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {authLoading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Enviando código...</span>
              </>
            ) : (
              <>
                <span>Receber Código no WhatsApp</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifySubmit} className="space-y-4">
          <div className="rounded-xl bg-neutral-900/90 border border-neutral-800 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-neutral-300">
              Código enviado para <strong className="text-white">{activePhone}</strong>
            </span>
            <button
              type="button"
              onClick={onResetOtpStep}
              className="text-amber-400 hover:text-amber-300 font-bold cursor-pointer"
            >
              Alterar
            </button>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="portal-otp-code"
              className="block text-xs font-bold uppercase tracking-wider text-neutral-300"
            >
              Código de 6 dígitos
            </label>
            <div className="relative">
              <KeyRound
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none"
              />
              <input
                id="portal-otp-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-neutral-900 border border-neutral-800 focus:border-amber-500 text-base tracking-[0.35em] font-extrabold text-white placeholder:text-neutral-600 outline-none transition-colors tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => void onRequestOtp(activePhone)}
              disabled={authLoading}
              className="px-4 py-3 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>Reenviar</span>
            </button>
            <button
              type="submit"
              disabled={authLoading || codeInput.trim().length < 6}
              className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-neutral-950 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {authLoading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Validando...</span>
                </>
              ) : (
                <>
                  <span>Acessar Minha Área</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
