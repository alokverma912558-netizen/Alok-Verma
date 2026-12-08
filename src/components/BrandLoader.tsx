import React, { useEffect, useState } from 'react';
import { BrandLogo } from './BrandMark';

interface BrandLoaderProps {
  visible: boolean;
  logoUrl?: string;
}

export const BrandLoader: React.FC<BrandLoaderProps> = ({ visible, logoUrl }) => {
  const [rendered, setRendered] = useState(visible);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      return;
    }
    const timer = window.setTimeout(() => setRendered(false), 340);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!rendered) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center sb-loader-backdrop backdrop-blur-md transition-opacity duration-300 ease-out no-print ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
      role="status"
      aria-live="polite"
      aria-label="Loading Spicy Bite"
    >
      {/* Compact liquid-prism badge (phone-friendly 56px footprint, no extra lines or text) */}
      <div
        className={`relative flex items-center justify-center w-14 h-14 transition-transform duration-300 ease-out ${
          visible ? 'scale-100' : 'scale-110'
        }`}
      >
        {/* Soft breathing dual-tone aurora halo behind the logo */}
        <span
          className="pointer-events-none absolute -inset-3 rounded-full blur-xl sb-loader-aura"
          aria-hidden="true"
        />

        {/* Tight concentric ripple echoes */}
        <span
          className="pointer-events-none absolute inset-0 rounded-full border border-orange-400/50 sb-loader-ripple"
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute inset-0 rounded-full border border-blue-500/45 sb-loader-ripple-delayed"
          aria-hidden="true"
        />

        {/* Subtle orbiting light spark hugging the perimeter */}
        <span
          className="pointer-events-none absolute -inset-1.5 sb-loader-orbit"
          aria-hidden="true"
        >
          <span className="block w-1.5 h-1.5 mx-auto rounded-full bg-gradient-to-tr from-orange-500 to-amber-300 shadow-[0_0_8px_rgba(249,115,22,0.9)] sb-loader-spark" />
        </span>

        {/* Organic morphing 3D tilt shell with razor-thin rotating iridescent conic edge */}
        <div className="relative w-14 h-14 p-[2.5px] overflow-hidden sb-loader-shell">
          <span
            className="pointer-events-none absolute -inset-4 sb-loader-conic"
            aria-hidden="true"
          />

          {/* Inner glossy enamelled logo core */}
          <div className="relative w-full h-full rounded-[inherit] overflow-hidden bg-white ring-1 ring-white/80 flex items-center justify-center">
            <BrandLogo
              logoUrl={logoUrl}
              size="md"
              tone="light"
              className="w-full h-full border-0 shadow-none p-[2px]"
            />
            <span
              className="pointer-events-none absolute inset-0 sb-loader-gloss"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
