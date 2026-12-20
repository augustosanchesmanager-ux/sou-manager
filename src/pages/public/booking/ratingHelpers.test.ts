import { describe, expect, it } from 'vitest';
import {
  buildPublicFeedbackHref,
  formatRatingScore,
  formatReviewsCountLabel,
  resolveRatingDisplayData,
} from './ratingHelpers';

describe('ratingHelpers', () => {
  it('should_format_rating_score_in_pt_br_when_positive', () => {
    expect(formatRatingScore(4.85)).toBe('4,9');
    expect(formatRatingScore(5)).toBe('5,0');
    expect(formatRatingScore(0)).toBeNull();
    expect(formatRatingScore(null)).toBeNull();
  });

  it('should_format_singular_and_plural_review_count_labels', () => {
    expect(formatReviewsCountLabel(0)).toBe('0 avaliações');
    expect(formatReviewsCountLabel(1)).toBe('1 avaliação');
    expect(formatReviewsCountLabel(42)).toBe('42 avaliações');
  });

  it('should_prefer_backend_rating_summary_when_reviews_exist', () => {
    const result = resolveRatingDisplayData(
      { avg_rating: 4.7, reviews_count: 15 },
      [{ rating: 5 }, { rating: 5 }],
    );

    expect(result).toEqual({
      avgRating: 4.7,
      formattedAvg: '4,7',
      reviewsCount: 15,
      countLabel: '15 avaliações',
      hasReviews: true,
    });
  });

  it('should_compute_real_average_from_fallback_reviews_when_summary_is_empty', () => {
    const result = resolveRatingDisplayData(null, [
      { rating: 5 },
      { rating: 4 },
      { rating: 4 },
    ]);

    expect(result).toEqual({
      avgRating: 4.3,
      formattedAvg: '4,3',
      reviewsCount: 3,
      countLabel: '3 avaliações',
      hasReviews: true,
    });
  });

  it('should_return_empty_state_when_neither_summary_nor_reviews_exist', () => {
    expect(resolveRatingDisplayData({ avg_rating: null, reviews_count: 0 }, [])).toEqual({
      avgRating: null,
      formattedAvg: null,
      reviewsCount: 0,
      countLabel: '0 avaliações',
      hasReviews: false,
    });
  });

  it('should_build_encoded_feedback_hash_url_when_slug_is_valid', () => {
    expect(buildPublicFeedbackHref('sanchez barber')).toBe('/#/feedback/sanchez%20barber');
    expect(buildPublicFeedbackHref('  ')).toBeNull();
  });
});
