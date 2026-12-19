import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ThemeProvider } from '../../context/ThemeContext';
import { HolidayOverlay } from './HolidayOverlay';
import { HolidayToggle } from './HolidayToggle';
import { HOLIDAY_EFFECTS_STORAGE_KEY } from '../../src/lib/theme/seasonalTheme';

const createMockWindow = (storedPreference?: string) => {
  const attributes = new Map<string, string>();
  const classes = new Set<string>();
  const storageMap = new Map<string, string>();
  if (storedPreference !== undefined) {
    storageMap.set(HOLIDAY_EFFECTS_STORAGE_KEY, storedPreference);
  }

  return {
    localStorage: {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storageMap.set(key, value);
      },
    },
    matchMedia: () => ({ matches: false }),
    document: {
      documentElement: {
        classList: {
          add: (cls: string) => classes.add(cls),
          remove: (cls: string) => classes.delete(cls),
        },
        setAttribute: (name: string, value: string) => attributes.set(name, value),
        removeAttribute: (name: string) => attributes.delete(name),
      },
    },
  };
};

describe('HolidayOverlay e HolidayToggle: renderização sazonal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should_render_overlay_with_pointer_events_none_during_holiday_season', () => {
    // Arrange
    vi.setSystemTime(new Date('2026-12-19T14:00:00.000Z'));
    vi.stubGlobal('window', createMockWindow());

    // Act
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <HolidayOverlay />
      </ThemeProvider>,
    );

    // Assert
    expect(html).toContain('data-testid="holiday-overlay"');
    expect(html).toContain('pointer-events-none');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('holiday-snow-flake');
    expect(html).toContain('holiday-bulb');
  });

  it('should_hide_overlay_when_user_paused_holiday_effects', () => {
    // Arrange
    vi.setSystemTime(new Date('2026-12-19T14:00:00.000Z'));
    vi.stubGlobal('window', createMockWindow('false'));

    // Act
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <HolidayOverlay />
      </ThemeProvider>,
    );

    // Assert
    expect(html).toBe('');
  });

  it('should_hide_overlay_and_toggle_outside_holiday_season', () => {
    // Arrange
    vi.setSystemTime(new Date('2026-06-15T14:00:00.000Z'));
    vi.stubGlobal('window', createMockWindow());

    // Act
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <HolidayToggle />
        <HolidayOverlay />
      </ThemeProvider>,
    );

    // Assert
    expect(html).toBe('');
  });

  it('should_render_holiday_toggle_with_pressed_state_during_season', () => {
    // Arrange
    vi.setSystemTime(new Date('2026-12-24T14:00:00.000Z'));
    vi.stubGlobal('window', createMockWindow('true'));

    // Act
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <HolidayToggle />
      </ThemeProvider>,
    );

    // Assert
    expect(html).toContain('data-testid="holiday-effects-toggle"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('Pausar luzes e neve natalinas');
  });
});
