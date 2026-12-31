import React from 'react';

/**
 * Hidden SVG filter definitions for the real optical edge refraction layer of
 * SMG Liquid Glass (strictly used by header, mobile bottom nav, and confirmation modals).
 *
 * Channel packing uses `mix-blend-mode: lighten` over pure black so the two
 * orthogonal gradients combine cleanly as (R, G, 0): neutral center (128, 128, 0)
 * produces zero displacement, while the rim curves like a convex lens.
 *
 * Browsers that do not support SVG filters inside `backdrop-filter: url(#...)`
 * automatically ignore Layer 3 and fall back to Layer 2 (blur + saturation) or
 * Layer 1 (solid surface).
 */
const LENS_MAP_DATA_URI = (() => {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" preserveAspectRatio="none">',
    '<defs>',
    '<linearGradient id="smg-lens-r" x1="0%" y1="0%" x2="100%" y2="0%">',
    '<stop offset="0%" stop-color="rgb(255,0,0)"/>',
    '<stop offset="10%" stop-color="rgb(168,0,0)"/>',
    '<stop offset="50%" stop-color="rgb(128,0,0)"/>',
    '<stop offset="90%" stop-color="rgb(88,0,0)"/>',
    '<stop offset="100%" stop-color="rgb(0,0,0)"/>',
    '</linearGradient>',
    '<linearGradient id="smg-lens-g" x1="0%" y1="0%" x2="0%" y2="100%">',
    '<stop offset="0%" stop-color="rgb(0,255,0)"/>',
    '<stop offset="16%" stop-color="rgb(0,164,0)"/>',
    '<stop offset="50%" stop-color="rgb(0,128,0)"/>',
    '<stop offset="84%" stop-color="rgb(0,92,0)"/>',
    '<stop offset="100%" stop-color="rgb(0,0,0)"/>',
    '</linearGradient>',
    '</defs>',
    '<rect width="200" height="200" fill="rgb(0,0,0)"/>',
    '<rect width="200" height="200" fill="url(#smg-lens-r)"/>',
    '<rect width="200" height="200" fill="url(#smg-lens-g)" style="mix-blend-mode:lighten"/>',
    '</svg>',
  ].join('');
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
})();

const LiquidGlassFilterDefs: React.FC = () => (
  <svg
    width="0"
    height="0"
    aria-hidden="true"
    focusable="false"
    className="pointer-events-none fixed h-0 w-0 overflow-hidden"
  >
    <defs>
      <filter
        id="smg-liquid-lens"
        x="-10%"
        y="-10%"
        width="120%"
        height="120%"
        colorInterpolationFilters="sRGB"
      >
        <feImage
          href={LENS_MAP_DATA_URI}
          x="0"
          y="0"
          width="100%"
          height="100%"
          preserveAspectRatio="none"
          result="lensMap"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="lensMap"
          scale="12"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </defs>
  </svg>
);

export default LiquidGlassFilterDefs;
