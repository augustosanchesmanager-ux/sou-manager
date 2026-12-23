import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DashboardHeader } from './DashboardHeader';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { user_metadata: { first_name: 'Carlos' } },
  }),
}));

describe('DashboardHeader: mensagem sazonal de Boas Festas', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should_render_holiday_badge_and_greeting_when_in_december', () => {
    // Arrange
    vi.setSystemTime(new Date('2026-12-19T14:00:00.000Z'));

    // Act
    const html = renderToStaticMarkup(
      <DashboardHeader
        period="today"
        onPeriodChange={vi.fn()}
        openComandasCount={1}
        pendingAppointmentsCount={2}
        returningClientsCount={3}
        onNewAppointment={vi.fn()}
        onOpenCheckout={vi.fn()}
        onOpenComandas={vi.fn()}
        onOpenSmartReturn={vi.fn()}
      />,
    );

    // Assert
    expect(html).toContain('data-testid="dashboard-holiday-badge"');
    expect(html).toContain('Boas Festas!');
    expect(html).toContain('data-testid="dashboard-holiday-message"');
  });

  it('should_hide_holiday_badge_and_greeting_outside_holiday_season', () => {
    // Arrange
    vi.setSystemTime(new Date('2026-07-10T14:00:00.000Z'));

    // Act
    const html = renderToStaticMarkup(
      <DashboardHeader
        period="today"
        onPeriodChange={vi.fn()}
        openComandasCount={1}
        pendingAppointmentsCount={2}
        returningClientsCount={3}
        onNewAppointment={vi.fn()}
        onOpenCheckout={vi.fn()}
        onOpenComandas={vi.fn()}
        onOpenSmartReturn={vi.fn()}
      />,
    );

    // Assert
    expect(html).not.toContain('data-testid="dashboard-holiday-badge"');
    expect(html).not.toContain('data-testid="dashboard-holiday-message"');
  });
});
