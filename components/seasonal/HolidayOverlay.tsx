import type React from 'react';
import { useThemeOptional } from '../../context/ThemeContext';

interface SnowflakeSpec {
  id: number;
  leftPercent: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  swayPx: number;
  opacity: number;
  desktopOnly?: boolean;
}

interface LightBulbSpec {
  id: number;
  cx: number;
  cy: number;
  color: string;
  glow: string;
  delaySec: number;
  durationSec: number;
}

const SNOWFLAKES: SnowflakeSpec[] = [
  { id: 1, leftPercent: 4, sizePx: 4, durationSec: 15, delaySec: -2, swayPx: 14, opacity: 0.55 },
  { id: 2, leftPercent: 10, sizePx: 5, durationSec: 19, delaySec: -9, swayPx: -16, opacity: 0.42, desktopOnly: true },
  { id: 3, leftPercent: 17, sizePx: 3, durationSec: 13, delaySec: -5, swayPx: 12, opacity: 0.6 },
  { id: 4, leftPercent: 24, sizePx: 5, durationSec: 21, delaySec: -14, swayPx: -14, opacity: 0.45, desktopOnly: true },
  { id: 5, leftPercent: 31, sizePx: 4, durationSec: 16, delaySec: -7, swayPx: 18, opacity: 0.5 },
  { id: 6, leftPercent: 38, sizePx: 6, durationSec: 18, delaySec: -11, swayPx: -12, opacity: 0.38, desktopOnly: true },
  { id: 7, leftPercent: 45, sizePx: 4, durationSec: 14, delaySec: -3, swayPx: 15, opacity: 0.55 },
  { id: 8, leftPercent: 52, sizePx: 5, durationSec: 20, delaySec: -15, swayPx: -18, opacity: 0.42, desktopOnly: true },
  { id: 9, leftPercent: 59, sizePx: 3, durationSec: 13.5, delaySec: -6, swayPx: 12, opacity: 0.58 },
  { id: 10, leftPercent: 66, sizePx: 5, durationSec: 17.5, delaySec: -12, swayPx: -14, opacity: 0.46, desktopOnly: true },
  { id: 11, leftPercent: 73, sizePx: 4, durationSec: 15.5, delaySec: -4, swayPx: 16, opacity: 0.52 },
  { id: 12, leftPercent: 80, sizePx: 6, durationSec: 22, delaySec: -16, swayPx: -15, opacity: 0.36, desktopOnly: true },
  { id: 13, leftPercent: 86, sizePx: 4, durationSec: 14.5, delaySec: -8, swayPx: 14, opacity: 0.56 },
  { id: 14, leftPercent: 92, sizePx: 5, durationSec: 18.5, delaySec: -13, swayPx: -12, opacity: 0.44, desktopOnly: true },
  { id: 15, leftPercent: 96, sizePx: 3, durationSec: 16.5, delaySec: -10, swayPx: 10, opacity: 0.5 },
];

const BULB_PALETTE = [
  { color: '#F3D9A4', glow: 'rgba(217, 154, 43, 0.55)' },
  { color: '#C93A43', glow: 'rgba(201, 58, 67, 0.55)' },
  { color: '#4EA874', glow: 'rgba(78, 168, 116, 0.48)' },
  { color: '#FFF4DC', glow: 'rgba(255, 244, 220, 0.55)' },
];

const LIGHT_BULBS: LightBulbSpec[] = Array.from({ length: 18 }, (_, index) => {
  const step = 1200 / 18;
  const cx = Math.round(step * index + step / 2);
  const archOffset = Math.sin(((index % 3) / 2) * Math.PI) * 5;
  const paletteItem = BULB_PALETTE[index % BULB_PALETTE.length];

  return {
    id: index + 1,
    cx,
    cy: Math.round((10 + archOffset) * 10) / 10,
    color: paletteItem.color,
    glow: paletteItem.glow,
    delaySec: (index % 5) * 0.65,
    durationSec: 3.2 + (index % 4) * 0.55,
  };
});

export const HolidayOverlay: React.FC = () => {
  const themeContext = useThemeOptional();

  if (!themeContext?.isHolidayEffectsActive) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      data-testid="holiday-overlay"
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden select-none"
    >
      {/* Cordão discreto de luzes quentes no topo */}
      <svg
        viewBox="0 0 1200 28"
        preserveAspectRatio="none"
        className="w-full h-5 sm:h-6 block opacity-85"
      >
        <title>Luzes natalinas decorativas</title>
        <path
          d="M0,4 Q100,14 200,5 T400,6 T600,5 T800,6 T1000,5 T1200,4"
          fill="none"
          stroke="rgba(169, 111, 20, 0.35)"
          strokeWidth="1.2"
        />
        {LIGHT_BULBS.map((bulb) => (
          <g
            key={bulb.id}
            className="holiday-bulb"
            style={
              {
                '--holiday-bulb-delay': `${bulb.delaySec}s`,
                '--holiday-bulb-duration': `${bulb.durationSec}s`,
              } as React.CSSProperties
            }
          >
            <circle cx={bulb.cx} cy={bulb.cy + 3} r="6.5" fill={bulb.glow} opacity="0.45" />
            <rect x={bulb.cx - 1.4} y={bulb.cy - 2} width="2.8" height="2.6" rx="0.8" fill="#6B6252" opacity="0.7" />
            <ellipse cx={bulb.cx} cy={bulb.cy + 3} rx="2.4" ry="3.4" fill={bulb.color} />
          </g>
        ))}
      </svg>

      {/* Flocos de neve leves */}
      {SNOWFLAKES.map((flake) => (
        <span
          key={flake.id}
          className={`holiday-snow-flake ${flake.desktopOnly ? 'hidden sm:block' : ''}`}
          style={
            {
              left: `${flake.leftPercent}%`,
              width: `${flake.sizePx}px`,
              height: `${flake.sizePx}px`,
              '--holiday-flake-duration': `${flake.durationSec}s`,
              '--holiday-flake-delay': `${flake.delaySec}s`,
              '--holiday-flake-sway': `${flake.swayPx}px`,
              '--holiday-flake-opacity': flake.opacity,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};

export default HolidayOverlay;
