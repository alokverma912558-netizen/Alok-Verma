import React, { useState } from 'react';
import { BRAND_ASSETS } from '../constants/assets';
import type { BranchConfig } from '../types';
import { isSafeHttpUrl } from '../utils/geo';

interface BrandLogoProps {
  logoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  tone?: 'light' | 'dark' | 'print';
  alt?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'w-8 h-8',
  sm: 'w-10 h-10',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
  xl: 'w-24 h-24',
};

const TONE_CLASSES: Record<NonNullable<BrandLogoProps['tone']>, string> = {
  light: 'bg-white border border-slate-900/15 shadow-xs contrast-125 brightness-[1.03] saturate-95',
  dark: 'bg-white border-2 border-white/90 shadow-md contrast-125 brightness-[1.04]',
  print: 'bg-white border border-slate-900 grayscale contrast-150',
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  logoUrl,
  size = 'md',
  tone = 'light',
  alt = 'Spicy Bite Restaurant Logo',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const normalizedUrl =
    logoUrl && logoUrl !== BRAND_ASSETS.legacyLogo ? logoUrl : BRAND_ASSETS.logo;
  const src = isSafeHttpUrl(normalizedUrl) ? normalizedUrl : BRAND_ASSETS.logo;

  if (failed) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} rounded-full bg-slate-900 border-2 border-slate-700 flex items-center justify-center shrink-0 text-white font-display font-extrabold select-none ${className}`}
        aria-label={alt}
      >
        <span className="text-sm tracking-tight">SB</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} rounded-full object-contain p-[1px] shrink-0 transition-transform duration-200 ${TONE_CLASSES[tone]} ${className}`}
    />
  );
};

interface BranchAddressProps {
  branch: Pick<BranchConfig, 'addressPrefix' | 'addressHighlight' | 'addressSuffix'>;
  size?: 'xs' | 'sm' | 'md';
  tone?: 'light' | 'dark';
  className?: string;
}

/**
 * Renders the branch address with GOPIGANJ prominently bold, larger, and highlighted,
 * while keeping the prefix and suffix in clean normal secondary styling.
 */
export const BranchAddress: React.FC<BranchAddressProps> = ({
  branch,
  size = 'sm',
  tone = 'light',
  className = '',
}) => {
  const baseText =
    size === 'xs'
      ? 'text-[11px] leading-relaxed'
      : size === 'sm'
        ? 'text-xs leading-relaxed'
        : 'text-sm leading-relaxed';

  const secondaryColor = tone === 'dark' ? 'text-slate-300' : 'text-slate-500';
  const highlightStyle =
    tone === 'dark'
      ? 'font-display font-extrabold text-white bg-red-600/90 px-1.5 py-0.5 rounded mx-0.5 tracking-wide'
      : 'font-display font-extrabold text-slate-900 bg-amber-100/90 border-b-2 border-red-600 px-1.5 py-0.5 rounded-sm mx-0.5 tracking-wide';

  const highlightSize =
    size === 'xs' ? 'text-xs' : size === 'sm' ? 'text-[13px]' : 'text-[15px]';

  return (
    <address className={`not-italic font-normal ${baseText} ${secondaryColor} ${className}`}>
      <span>{branch.addressPrefix} </span>
      <strong className={`${highlightStyle} ${highlightSize}`}>
        {branch.addressHighlight}
      </strong>
      <span>, {branch.addressSuffix}</span>
    </address>
  );
};
