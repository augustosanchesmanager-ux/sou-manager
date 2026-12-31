/**
 * LeadCaptureModal - Bottom Sheet modal for early lead identification on first click.
 * Collects Full Name and WhatsApp (with strict validation and mask).
 * Matches SMG Barber dark luxury / mobile-first design tokens.
 */

import type React from 'react';
import { useState, useEffect, useRef } from 'react';
import { User, Phone, X, ShieldCheck, CheckCircle2, Sparkles } from 'lucide-react';
import type { PublicClientLookupResult } from './hooks/types';
import { getCanonicalBrPhone } from '../../../lib/utils/phone';

interface LeadCaptureModalProps {
  isOpen: boolean;
  initialName: string;
  initialPhoneDisplay: string;
  onSave: (name: string, phoneDisplay: string) => void;
  onClose: () => void;
  pendingServiceName?: string | null;
  stepLabel?: string;
  bookingSummary?: string | null;
  onLookupPhone?: (phoneDigits: string) => Promise<PublicClientLookupResult>;
  onOpenPromoRegister?: () => void;
}

export const applyPhoneMask = (value: string): string => {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  let formatted = '';

  if (digits.length > 0) {
    formatted = `(${digits.slice(0, 2)}`;
  }
  if (digits.length >= 3) {
    formatted += `) ${digits.slice(2, 7)}`;
  }
  if (digits.length >= 8) {
    formatted += `-${digits.slice(7, 11)}`;
  }

  return formatted;
};

export const LeadCaptureModal: React.FC<LeadCaptureModalProps> = ({
  isOpen,
  initialName,
  initialPhoneDisplay,
  onSave,
  onClose,
  pendingServiceName,
  stepLabel,
  bookingSummary,
  onLookupPhone,
  onOpenPromoRegister,
}) => {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhoneDisplay);
  const [touched, setTouched] = useState({ name: false, phone: false });
  const [lookupResult, setLookupResult] = useState<PublicClientLookupResult | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setName(initialName);
      setPhone(initialPhoneDisplay);
      setTouched({ name: false, phone: false });

      // Focus management
      const timer = setTimeout(() => {
        if (getCanonicalBrPhone(initialPhoneDisplay)) {
          nameInputRef.current?.focus();
        } else {
          phoneInputRef.current?.focus();
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isOpen, initialName, initialPhoneDisplay]);

  // Handle ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const phoneDigits = phone.replace(/\D/g, '');
  const isNameValid = name.trim().length >= 3;
  const isPhoneValid = phoneDigits.length >= 11 && getCanonicalBrPhone(phone) !== null;
  const isFormValid = isNameValid && isPhoneValid;
  const isNameLocked = Boolean(lookupResult?.found && lookupResult.client_name);

  // Autopreenchimento do nome oficial quando o WhatsApp já possui cadastro
  useEffect(() => {
    if (lookupResult?.found && lookupResult.client_name) {
      setName(lookupResult.client_name);
    }
  }, [lookupResult]);

  // Masked client reconciliation lookup when phone is valid
  useEffect(() => {
    if (!isOpen || !onLookupPhone || phoneDigits.length < 10) {
      setLookupResult(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await onLookupPhone(phoneDigits);
        if (!cancelled) {
          setLookupResult(res.found ? res : null);
        }
      } catch {
        if (!cancelled) setLookupResult(null);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, onLookupPhone, phoneDigits]);

  if (!isOpen) return null;

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = applyPhoneMask(e.target.value);
    setPhone(masked);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, phone: true });
    if (!isFormValid) return;

    onSave(name.trim(), phone);
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 transition-all duration-300"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lead-modal-title"
    >
      {/* Backdrop click dismiss */}
      <div
        className="fixed inset-0 -z-10"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal / Bottom Sheet Card */}
      <div className="w-full max-w-sm bg-neutral-900 border-t sm:border border-neutral-800 rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl animate-in fade-in slide-in-from-bottom-6 duration-200">
        {/* Mobile handle indicator */}
        <div className="w-12 h-1 bg-neutral-700 rounded-full mx-auto mb-4 sm:hidden" aria-hidden="true" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 flex-shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              {stepLabel && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500 block">
                  {stepLabel}
                </span>
              )}
              <h2 id="lead-modal-title" className="font-display font-black text-lg text-white tracking-tight leading-tight">
                Seus dados para confirmar
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                {pendingServiceName && !bookingSummary
                  ? `Para confirmar "${pendingServiceName}", informe seus dados:`
                  : 'Enviaremos o comprovante da reserva no seu WhatsApp.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {bookingSummary && (
          <div className="mb-4 px-3 py-2.5 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-neutral-200">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block mb-0.5">
              Horário escolhido
            </span>
            <p className="font-semibold text-white leading-snug">{bookingSummary}</p>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* WhatsApp */}
          <div>
            <label htmlFor="lead-phone" className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
              WhatsApp <span className="text-amber-400">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-500">
                <Phone className="w-4 h-4" />
              </div>
              <input
                ref={phoneInputRef}
                id="lead-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                value={phone}
                onChange={handlePhoneChange}
                onBlur={() => setTouched((prev) => ({ ...prev, phone: true }))}
                placeholder="(11) 99999-9999"
                className={`w-full pl-10 pr-4 py-3 bg-neutral-950 border rounded-xl text-sm text-white tabular-nums placeholder:text-neutral-500 transition-colors focus:outline-none focus:ring-1 ${
                  touched.phone && !isPhoneValid
                    ? 'border-red-500/80 focus:border-red-500 focus:ring-red-500/20'
                    : 'border-neutral-800 focus:border-amber-500 focus:ring-amber-500/20'
                }`}
              />
            </div>
            {touched.phone && !isPhoneValid ? (
              <p className="text-[11px] text-red-400 mt-1 pl-1">
                Informe um WhatsApp válido com DDD (ex: 11 99999-9999).
              </p>
            ) : (
              <p className="text-[10px] text-neutral-400 mt-1 pl-1">
                Você receberá o comprovante e lembretes neste número.
              </p>
            )}

            {lookupResult?.found && (lookupResult.client_name || lookupResult.masked_name) && (
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Cadastro encontrado: <strong className="text-white">{lookupResult.client_name || lookupResult.masked_name}</strong> — dados preenchidos e unificados automaticamente.
                </span>
              </div>
            )}
          </div>

          {/* Nome Completo */}
          <div>
            <label htmlFor="lead-name" className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
              Nome Completo <span className="text-amber-400">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-500">
                <User className="w-4 h-4" />
              </div>
              <input
                ref={nameInputRef}
                id="lead-name"
                type="text"
                autoComplete="name"
                value={name}
                readOnly={isNameLocked}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
                placeholder="Como prefere ser chamado?"
                className={`w-full pl-10 pr-4 py-3 bg-neutral-950 border rounded-xl text-sm text-white placeholder:text-neutral-500 transition-colors focus:outline-none focus:ring-1 ${
                  touched.name && !isNameValid
                    ? 'border-red-500/80 focus:border-red-500 focus:ring-red-500/20'
                    : 'border-neutral-800 focus:border-amber-500 focus:ring-amber-500/20'
                }`}
              />
            </div>
            {touched.name && !isNameValid && (
              <p className="text-[11px] text-red-400 mt-1 pl-1">
                Por favor, informe seu nome completo (mínimo 3 letras).
              </p>
            )}
          </div>


          {onOpenPromoRegister && (
            <button
              type="button"
              onClick={onOpenPromoRegister}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/15 px-3 py-2.5 text-xs font-semibold text-amber-300 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Para participar de promoções e descontos, clique e faça seu cadastro</span>
            </button>
          )}

          {/* Action button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={!isFormValid}
              className={`w-full py-3.5 px-4 font-bold text-sm rounded-xl transition-all shadow-lg active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer ${
                isFormValid
                  ? 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-500 text-neutral-950 shadow-amber-500/20'
                  : 'bg-neutral-800 border border-neutral-700 text-neutral-500 cursor-not-allowed'
              }`}
            >
              Continuar com o agendamento
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
