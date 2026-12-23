import { useId } from 'react';

interface AbhayaLogoProps {
  size?: number;
  className?: string;
}

/**
 * ABHAYA responsive vector shield emblem derived from the official branding:
 * deep midnight navy core, beveled metallic silver-white shield frame,
 * inner emergency red trim, stylized geometric "A" monogram, red swoosh arc,
 * and glowing crimson diamond spark.
 */
export function AbhayaLogo({ size = 32, className = '' }: AbhayaLogoProps) {
  const uid = useId().replace(/:/g, '');
  const silverId = `abhaya-silver-${uid}`;
  const redId = `abhaya-red-${uid}`;
  const letterId = `abhaya-a-${uid}`;
  const auraId = `abhaya-aura-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      <defs>
        <radialGradient id={auraId} cx="50%" cy="42%" r="52%">
          <stop offset="0%" stopColor="#2563EB" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#040B1A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={silverId} x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="48%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
        <linearGradient id={redId} x1="14" y1="8" x2="50" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF4D4D" />
          <stop offset="55%" stopColor="#DC2626" />
          <stop offset="100%" stopColor="#991B1B" />
        </linearGradient>
        <linearGradient id={letterId} x1="20" y1="18" x2="44" y2="45" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
      </defs>

      <circle cx="32" cy="32" r="30" fill={`url(#${auraId})`} />

      {/* Outer beveled silver-white angular shield */}
      <path
        d="M32 6L52 14.8V31.5C52 43.8 43 52.5 32 57.5C21 52.5 12 43.8 12 31.5V14.8L32 6Z"
        fill="#071229"
        stroke={`url(#${silverId})`}
        strokeWidth="3.2"
        strokeLinejoin="round"
      />

      {/* Inner emergency red accent rim */}
      <path
        d="M32 10.2L48.2 17.4V31C48.2 41.2 40.9 48.6 32 53C23.1 48.6 15.8 41.2 15.8 31V17.4L32 10.2Z"
        fill="none"
        stroke={`url(#${redId})`}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />

      {/* Stylized geometric metallic "A" monogram */}
      <path
        d="M32 18L44.2 42.5H37.8L32 29.8L26.2 42.5H19.8L32 18Z"
        fill={`url(#${letterId})`}
      />

      {/* Sweeping emergency red arc swoosh */}
      <path
        d="M17.2 42.2C21.8 33.4 30.8 29.2 41.4 30.6C32.4 31.8 26.2 35.8 22.8 42.2H17.2Z"
        fill={`url(#${redId})`}
      />

      {/* Glowing crimson diamond spark */}
      <path d="M32 37.2L35.4 40.6L32 45.2L28.6 40.6L32 37.2Z" fill="#EF4444" />
      <path d="M32 38.6L33.9 40.6L32 43.2L30.1 40.6L32 38.6Z" fill="#FCA5A5" />
    </svg>
  );
}
