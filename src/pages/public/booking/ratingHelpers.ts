import type { PublicTenantRatingSummary } from './hooks/types';

export interface ResolvedRatingDisplay {
  avgRating: number | null;
  formattedAvg: string | null;
  reviewsCount: number;
  countLabel: string;
  hasReviews: boolean;
}

const PT_BR_RATING_FORMATTER = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const formatRatingScore = (avgRating: number | null | undefined): string | null => {
  if (typeof avgRating !== 'number' || !Number.isFinite(avgRating) || avgRating <= 0) {
    return null;
  }
  const rounded = Math.round(avgRating * 10) / 10;
  return PT_BR_RATING_FORMATTER.format(rounded);
};

export const formatReviewsCountLabel = (count: number): string => {
  const safeCount = Math.max(0, Math.floor(count));
  return safeCount === 1 ? '1 avaliação' : `${safeCount} avaliações`;
};

/**
 * Resolves the barbershop rating summary using the backend aggregate first,
 * falling back to visible cached reviews when the backend summary is absent.
 */
export const resolveRatingDisplayData = (
  ratingSummary?: PublicTenantRatingSummary | null,
  fallbackReviews: ReadonlyArray<{ rating: number }> = [],
): ResolvedRatingDisplay => {
  const summaryCount = Number(ratingSummary?.reviews_count ?? 0);
  const summaryAvg =
    ratingSummary?.avg_rating !== null && ratingSummary?.avg_rating !== undefined
      ? Number(ratingSummary.avg_rating)
      : null;

  if (summaryCount > 0 && summaryAvg !== null && Number.isFinite(summaryAvg) && summaryAvg > 0) {
    return {
      avgRating: Math.round(summaryAvg * 10) / 10,
      formattedAvg: formatRatingScore(summaryAvg),
      reviewsCount: summaryCount,
      countLabel: formatReviewsCountLabel(summaryCount),
      hasReviews: true,
    };
  }

  const validFallback = fallbackReviews.filter(
    (item) => typeof item.rating === 'number' && Number.isFinite(item.rating) && item.rating >= 1 && item.rating <= 5,
  );
  if (validFallback.length > 0) {
    const sum = validFallback.reduce((acc, item) => acc + item.rating, 0);
    const avg = Math.round((sum / validFallback.length) * 10) / 10;
    return {
      avgRating: avg,
      formattedAvg: formatRatingScore(avg),
      reviewsCount: validFallback.length,
      countLabel: formatReviewsCountLabel(validFallback.length),
      hasReviews: true,
    };
  }

  return {
    avgRating: null,
    formattedAvg: null,
    reviewsCount: 0,
    countLabel: formatReviewsCountLabel(0),
    hasReviews: false,
  };
};

export const buildPublicFeedbackHref = (tenantSlug?: string | null): string | null => {
  const clean = (tenantSlug || '').trim();
  if (!clean) return null;
  return `/#/feedback/${encodeURIComponent(clean)}`;
};
