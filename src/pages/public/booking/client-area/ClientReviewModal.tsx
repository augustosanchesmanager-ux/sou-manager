import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Star, X, Loader2, ExternalLink, CheckCircle2 } from 'lucide-react';
import type { ClientPortalAppointment } from './clientAreaService';

interface ClientReviewModalProps {
  appointment: ClientPortalAppointment | null;
  submitting: boolean;
  onSubmit: (params: {
    appointmentId: string;
    rating: number;
    comment?: string;
  }) => Promise<{ ok: boolean; googleReviewUrl?: string | null }>;
  onClose: () => void;
}

const STAR_LABELS: Record<number, string> = {
  1: 'Muito insatisfeito',
  2: 'Abaixo do esperado',
  3: 'Regular',
  4: 'Muito bom',
  5: 'Impecável',
};

export const ClientReviewModal: React.FC<ClientReviewModalProps> = ({
  appointment,
  submitting,
  onSubmit,
  onClose,
}) => {
  const [rating, setRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [googleUrl, setGoogleUrl] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (!appointment || typeof document === 'undefined') return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1 || submitting) return;
    const res = await onSubmit({
      appointmentId: appointment.id,
      rating,
      comment: comment.trim() || undefined,
    });
    if (res.ok) {
      setGoogleUrl(res.googleReviewUrl || null);
      setSubmitted(true);
      if (!res.googleReviewUrl) {
        onClose();
      }
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Avaliar atendimento"
    >
      <div className="fixed inset-0 -z-10" onClick={onClose} aria-hidden="true" />
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-neutral-950 border-t sm:border border-neutral-800 p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-white">Avaliar Atendimento</h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              {appointment.service_name} com {appointment.staff_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar avaliação"
            className="p-2 rounded-full text-neutral-400 hover:text-white hover:bg-neutral-900 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {submitted ? (
          <div className="text-center space-y-4 py-2">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <div>
              <h4 className="text-base font-bold text-white">Obrigado pela sua avaliação!</h4>
              <p className="text-xs text-neutral-400 mt-1">
                Sua opinião ajuda a equipe a manter o padrão da barbearia.
              </p>
            </div>
            {googleUrl && (
              <a
                href={googleUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-extrabold text-xs inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>Avaliar também no Google</span>
                <ExternalLink size={14} />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-bold text-neutral-200 hover:text-white cursor-pointer"
            >
              Fechar
            </button>
          </div>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-4">
            <div className="text-center space-y-2">
              <div className="flex items-center justify-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    aria-label={`${star} estrelas`}
                    className={`p-1.5 transition-transform hover:scale-110 cursor-pointer ${
                      rating >= star ? 'text-amber-400' : 'text-neutral-700 hover:text-neutral-500'
                    }`}
                  >
                    <Star size={32} className={rating >= star ? 'fill-amber-400' : ''} />
                  </button>
                ))}
              </div>
              <p className="text-xs font-bold text-amber-300 min-h-[18px]">
                {rating > 0 ? STAR_LABELS[rating] : 'Selecione de 1 a 5 estrelas'}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="client-review-comment"
                className="block text-xs font-bold uppercase tracking-wider text-neutral-400"
              >
                Comentário (opcional)
              </label>
              <textarea
                id="client-review-comment"
                rows={3}
                maxLength={500}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Conte como foi seu corte ou atendimento..."
                className="w-full rounded-xl bg-neutral-900 border border-neutral-800 focus:border-amber-500 px-3.5 py-2.5 text-xs text-white placeholder:text-neutral-500 outline-none resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={rating < 1 || submitting}
              className="w-full py-3.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-neutral-950 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Enviando...</span>
                </>
              ) : (
                <span>Enviar Avaliação</span>
              )}
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
};
