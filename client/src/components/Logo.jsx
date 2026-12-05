import { useId } from 'react';

/**
 * Kelela mark: a protective shield (safety) cradling a woman (her) whose heart is held (care),
 *. Violet gradient from the brand palette.
 */
export function Logo({ className = 'h-9 w-9' }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`kg-${id}`} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#A07BE0" />
          <stop offset="0.55" stopColor="#825AC6" />
          <stop offset="1" stopColor="#5B3A9E" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#kg-${id})`} />
      {/* shield */}
      <path d="M32 9.5c5.6 4.3 11.6 6 17.5 6.3v13.4c0 11.8-7.4 20.6-17.5 25.3C21.9 49.8 14.5 41 14.5 29.2V15.8c5.9-.3 11.9-2 17.5-6.3z" fill="#F8F4FE" />
      {/* woman: head + shoulders */}
      <circle cx="32" cy="22.5" r="5" fill="#825AC6" />
      <path d="M21.5 41.5c1.2-7.2 5.4-11.2 10.5-11.2s9.3 4 10.5 11.2c-3 3.4-6.6 6-10.5 7.9-3.9-1.9-7.5-4.5-10.5-7.9z" fill="#825AC6" />
      {/* heart held at the chest */}
      <path d="M32 42.2s-4.6-2.8-4.6-5.9a2.5 2.5 0 0 1 4.6-1.4 2.5 2.5 0 0 1 4.6 1.4c0 3.1-4.6 5.9-4.6 5.9z" fill="#F8F4FE" />
    </svg>
  );
}

/** Logo + wordmark, used in the header and footer. */
export function BrandMark({ size = 'md' }) {
  const big = size === 'md';
  return (
    <span className="inline-flex items-center gap-2.5">
      <Logo className={big ? 'h-10 w-10' : 'h-8 w-8'} />
      <span className={`font-extrabold tracking-tight text-brand-darker ${big ? 'text-2xl' : 'text-xl'}`}>
        Kel<span className="bg-gradient-to-r from-brand to-[#A07BE0] bg-clip-text text-transparent">ela</span>
      </span>
    </span>
  );
}
