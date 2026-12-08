interface SitabLogoProps {
  size?: number;
  variant?: 'light' | 'dark';
  showText?: boolean;
  logoUrl?: string;
  schoolName?: string;
}

/**
 * Custom SITAB emblem combining a savings passbook, wallet clasp, gold coin, and mortarboard cap.
 * When an institution logo has been uploaded by the Admin, renders that logo cleanly in a framed badge.
 */
export function SitabLogo({
  size = 40,
  variant = 'dark',
  showText = true,
  logoUrl,
  schoolName,
}: SitabLogoProps) {
  const titleColor = variant === 'light' ? 'text-white' : 'text-[#0B1F3A]';
  const subtitleColor = variant === 'light' ? 'text-slate-300' : 'text-slate-500';

  return (
    <div className="inline-flex items-center gap-3 select-none">
      {logoUrl ? (
        <div
          style={{ width: size, height: size }}
          className="shrink-0 rounded-xl bg-white border border-slate-200/80 p-1 flex items-center justify-center overflow-hidden shadow-xs"
        >
          <img
            src={logoUrl}
            alt={schoolName ? `Logo ${schoolName}` : 'Logo Lembaga'}
            className="w-full h-full object-contain"
          />
        </div>
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="shrink-0"
          aria-label="Logo SITAB"
        >
        {/* Outer shield / passbook base */}
        <rect x="4" y="4" width="56" height="56" rx="14" fill="#0B1F3A" />
        <rect x="5" y="5" width="54" height="54" rx="13" stroke="#C89B3C" strokeOpacity="0.45" strokeWidth="1.5" />

        {/* Education cap (mortarboard) crest at top */}
        <path d="M32 11L50 18.5L32 26L14 18.5L32 11Z" fill="#1D4ED8" />
        <path d="M32 11L50 18.5L32 26L14 18.5L32 11Z" stroke="#93C5FD" strokeWidth="1" strokeLinejoin="round" />
        <path d="M47 20V27.5" stroke="#C89B3C" strokeWidth="2" strokeLinecap="round" />
        <circle cx="47" cy="28.5" r="2" fill="#C89B3C" />

        {/* Savings passbook & wallet body */}
        <rect x="14" y="27" width="36" height="24" rx="5" fill="#FFFFFF" />
        <rect x="14" y="27" width="8" height="24" rx="3" fill="#1D4ED8" />
        <path d="M26 35H38" stroke="#0B1F3A" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M26 41H34" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />

        {/* Gold coin & wallet clasp */}
        <circle cx="43.5" cy="40.5" r="7.5" fill="#C89B3C" stroke="#0B1F3A" strokeWidth="2" />
        <text
          x="43.5"
          y="43.8"
          textAnchor="middle"
          fill="#0B1F3A"
          fontSize="8.5"
          fontWeight="800"
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          Rp
        </text>
        </svg>
      )}

      {showText && (
        <div className="leading-tight">
          <div className={`text-lg font-extrabold tracking-tight ${titleColor}`}>SITAB</div>
          <div className={`text-[11px] font-medium tracking-wide ${subtitleColor}`}>
            Sistem Informasi Tabungan Siswa
          </div>
        </div>
      )}
    </div>
  );
}
