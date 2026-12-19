import type React from 'react';
import { useThemeOptional } from '../../context/ThemeContext';

interface HolidayToggleProps {
  isEsteticaApp?: boolean;
}

export const HolidayToggle: React.FC<HolidayToggleProps> = ({ isEsteticaApp = false }) => {
  const themeContext = useThemeOptional();

  if (!themeContext?.isHolidaySeason) {
    return null;
  }

  const { holidayEffectsEnabled, toggleHolidayEffects } = themeContext;
  const label = holidayEffectsEnabled
    ? 'Pausar luzes e neve natalinas'
    : 'Ativar luzes e neve natalinas';

  return (
    <button
      type="button"
      onClick={toggleHolidayEffects}
      aria-pressed={holidayEffectsEnabled}
      aria-label={label}
      title={label}
      data-testid="holiday-effects-toggle"
      className={`relative p-2 rounded-lg transition-colors cursor-pointer ${
        holidayEffectsEnabled
          ? isEsteticaApp
            ? 'text-[#881820] bg-[#F9E6E8]/80 hover:bg-[#F9E6E8]'
            : 'text-[var(--color-holiday-crimson-text)] bg-[var(--color-holiday-crimson-soft)] hover:brightness-95'
          : isEsteticaApp
            ? 'text-[#6F6758] hover:text-[#6F6845] hover:bg-[#EFE8D8]'
            : 'text-ink-soft hover:text-primary hover:bg-gold-pale dark:hover:bg-card-dark'
      }`}
    >
      <span className="material-symbols-outlined text-[20px] leading-none block">
        ac_unit
      </span>
      {holidayEffectsEnabled && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-[var(--color-holiday-crimson)]"
        />
      )}
    </button>
  );
};

export default HolidayToggle;
