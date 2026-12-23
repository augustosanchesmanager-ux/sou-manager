import type React from 'react';
import { useEffect, useState } from 'react';
import { Star, Quote } from 'lucide-react';
import {
  fetchPublicCachedReviews,
  type PublicCachedReview,
} from '../../../../lib/reviews/qualityService';
import type { PublicTenantRatingSummary } from '../hooks/types';
import { buildPublicFeedbackHref, resolveRatingDisplayData } from '../ratingHelpers';

interface PublicSocialProofSectionProps {
  tenantId: string;
  tenantSlug?: string;
  primaryColor?: string;
  ratingSummary?: PublicTenantRatingSummary | null;
}

export const PublicSocialProofSection: React.FC<PublicSocialProofSectionProps> = ({
  tenantId,
  tenantSlug,
  primaryColor = '#B88A44',
  ratingSummary,
}) => {
  const [reviews, setReviews] = useState<PublicCachedReview[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const items = await fetchPublicCachedReviews(tenantId);
      if (!cancelled) {
        setReviews(items);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  const feedbackHref = buildPublicFeedbackHref(tenantSlug);
  const ratingDisplay = resolveRatingDisplayData(ratingSummary, reviews);

  // Estado vazio: convite direto para o cliente avaliar (com nota real se já houver avaliações internas)
  if (reviews.length === 0) {
    if (!feedbackHref && !ratingDisplay.hasReviews) return null;

    return (
      <section
        id="avaliacoes-barbearia"
        className="mt-6 pt-5 border-t border-neutral-800/80 space-y-3 scroll-mt-6"
        aria-label="Avalie sua experiência"
      >
        <div className="p-4 sm:p-5 rounded-2xl bg-neutral-950/90 border border-neutral-800/90 text-center space-y-3">
          {ratingDisplay.hasReviews ? (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-900 border border-amber-500/35 text-xs">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
              <span className="font-extrabold text-white tabular-nums">
                {ratingDisplay.formattedAvg}
              </span>
              <span className="text-neutral-300 tabular-nums">
                ({ratingDisplay.countLabel})
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-1 text-amber-400">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
            </div>
          )}
          <div>
            <h3 className="text-sm font-extrabold text-white">Sua opinião vale muito</h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Já foi atendido conosco? Avalie a barbearia ou o barbeiro em menos de 15 segundos.
            </p>
          </div>
          {feedbackHref && (
            <a
              href={feedbackHref}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all shadow-sm active:scale-95"
              style={{ backgroundColor: primaryColor, color: '#15130F' }}
            >
              <Star className="w-3.5 h-3.5 fill-current" />
              Deixar uma avaliação
            </a>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      id="avaliacoes-barbearia"
      className="mt-6 pt-5 border-t border-neutral-800/80 space-y-3 scroll-mt-6"
      aria-label="Avaliações verificadas de clientes"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span
            className="text-[10px] font-black uppercase tracking-widest"
            style={{ color: primaryColor }}
          >
            Avaliações dos Clientes
          </span>
          <h3 className="text-sm font-extrabold text-white mt-0.5">
            O que nossos clientes dizem
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {ratingDisplay.hasReviews && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-neutral-900 border border-amber-500/35 text-xs">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
              <span className="font-extrabold text-white tabular-nums">
                {ratingDisplay.formattedAvg}
              </span>
              <span className="text-neutral-400 text-[11px] tabular-nums">
                ({ratingDisplay.reviewsCount})
              </span>
            </div>
          )}
          {feedbackHref && (
            <a
              href={feedbackHref}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all shadow-sm active:scale-95"
              style={{ backgroundColor: primaryColor, color: '#15130F' }}
            >
              <Star className="w-3.5 h-3.5 fill-current" />
              <span>Avaliar</span>
            </a>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {reviews.slice(0, 4).map((review) => (
          <article
            key={review.id}
            className="p-3.5 rounded-2xl bg-neutral-950/80 border border-neutral-800/90 space-y-2 flex flex-col justify-between"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5]
                    .filter((starNumber) => starNumber <= review.rating)
                    .map((starNumber) => (
                      <Star
                        key={`${review.id}-star-${starNumber}`}
                        className="w-3 h-3 fill-[#B88A44] text-[#B88A44]"
                      />
                    ))}
                </div>
                <Quote className="w-3.5 h-3.5 text-neutral-700" />
              </div>
              {review.comment && (
                <p className="text-xs text-neutral-300 line-clamp-3 leading-relaxed">
                  “{review.comment}”
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-neutral-900 text-[11px]">
              <span className="font-bold text-[#F3E5AB] truncate">{review.author_name}</span>
              {review.relative_time_description && (
                <span className="text-neutral-500 shrink-0">
                  {review.relative_time_description}
                </span>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
