export function ImagesToPdfIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="sth-i2p-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
        <linearGradient id="sth-i2p-shine" x1="0" y1="0" x2="40" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#sth-i2p-bg)" />
      <rect width="40" height="40" rx="8" fill="url(#sth-i2p-shine)" />

      {/* Back tilted photo card */}
      <g transform="rotate(-7 15 19)">
        <rect x="6" y="10" width="15" height="19" rx="2.5" fill="#FFFFFF" fillOpacity="0.95" />
        <rect x="7.8" y="11.8" width="11.4" height="10.5" rx="1.2" fill="#BAE6FD" />
        <circle cx="16" cy="14.6" r="1.5" fill="#F59E0B" />
        <path d="M8.2 21.5L11.4 17.6L14 20.1L16.2 18.2L19 21.5H8.2Z" fill="#0284C7" />
        <rect x="8.2" y="24" width="7" height="1.5" rx="0.75" fill="#CBD5E1" />
      </g>

      {/* Foreground PDF sheet */}
      <g>
        <rect x="17" y="9" width="17" height="22" rx="2.5" fill="#FFFFFF" />
        <path d="M29.5 9H31.5C32.88 9 34 10.12 34 11.5V13.5H29.5V9Z" fill="#E2E8F0" />
        <rect x="19" y="15" width="13" height="5.5" rx="1.4" fill="#E11D48" />
        <text
          x="25.5"
          y="19.1"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="4.3"
          fontWeight="800"
          fontFamily="Inter, system-ui, sans-serif"
        >
          PDF
        </text>
        <rect x="19.5" y="23" width="12" height="1.6" rx="0.8" fill="#94A3B8" fillOpacity="0.65" />
        <rect x="19.5" y="26.2" width="8.5" height="1.6" rx="0.8" fill="#CBD5E1" />
      </g>

      {/* Conversion badge arrow */}
      <circle cx="17" cy="29.5" r="4.8" fill="#10B981" stroke="#4F46E5" strokeWidth="1.4" />
      <path
        d="M15 29.5H19M17.4 27.9L19 29.5L17.4 31.1"
        stroke="#FFFFFF"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PdfToImageIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="sth-p2i-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id="sth-p2i-shine" x1="0" y1="0" x2="40" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#sth-p2i-bg)" />
      <rect width="40" height="40" rx="8" fill="url(#sth-p2i-shine)" />

      {/* Left PDF document */}
      <rect x="6" y="8" width="15" height="19.5" rx="2.3" fill="#F8FAFC" fillOpacity="0.95" />
      <rect x="7.8" y="10.5" width="11.4" height="4.8" rx="1.1" fill="#F43F5E" />
      <text
        x="13.5"
        y="14.1"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="3.8"
        fontWeight="800"
        fontFamily="Inter, system-ui, sans-serif"
      >
        PDF
      </text>
      <rect x="8.2" y="17.5" width="9" height="1.5" rx="0.75" fill="#94A3B8" fillOpacity="0.65" />
      <rect x="8.2" y="20.5" width="6.5" height="1.5" rx="0.75" fill="#CBD5E1" />

      {/* Right extracted JPG photo frame */}
      <rect x="16.5" y="13.5" width="17.5" height="18.5" rx="2.6" fill="#FFFFFF" />
      <rect x="18.3" y="15.3" width="13.9" height="11.5" rx="1.5" fill="#E0F2FE" />
      <circle cx="28.3" cy="18.6" r="1.9" fill="#F59E0B" />
      <path d="M18.6 26L22.6 20.6L25.8 23.7L28.5 21.3L31.9 26H18.6Z" fill="#0EA5E9" />
      <rect x="19" y="28.3" width="8.5" height="1.7" rx="0.85" fill="#94A3B8" fillOpacity="0.6" />

      {/* Export arrow pill */}
      <circle cx="14.5" cy="29.5" r="4.8" fill="#F59E0B" stroke="#0284C7" strokeWidth="1.4" />
      <path
        d="M12.5 29.5H16.5M14.9 27.9L16.5 29.5L14.9 31.1"
        stroke="#FFFFFF"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BulkCompressorIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="sth-cmp-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EA580C" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id="sth-cmp-shine" x1="0" y1="0" x2="40" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#sth-cmp-bg)" />
      <rect width="40" height="40" rx="8" fill="url(#sth-cmp-shine)" />

      {/* Top downward press arrow */}
      <path
        d="M20 5.5V12.5M16.5 9.6L20 13.1L23.5 9.6"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Compressed center document bar */}
      <rect x="8.5" y="15.5" width="23" height="9" rx="2.4" fill="#FFFFFF" />
      <rect x="11" y="18.2" width="8.5" height="3.6" rx="1" fill="#F97316" />
      <text
        x="15.25"
        y="21"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="2.8"
        fontWeight="800"
        fontFamily="Inter, system-ui, sans-serif"
      >
        ZIP
      </text>
      <rect x="21.5" y="18.3" width="7.5" height="1.3" rx="0.65" fill="#64748B" />
      <rect x="21.5" y="20.7" width="5" height="1.3" rx="0.65" fill="#CBD5E1" />

      {/* Bottom upward press arrow */}
      <path
        d="M20 34.5V27.5M16.5 30.4L20 26.9L23.5 30.4"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IdCardSheetIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="sth-nic-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="100%" stopColor="#0D9488" />
        </linearGradient>
        <linearGradient id="sth-nic-shine" x1="0" y1="0" x2="40" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#sth-nic-bg)" />
      <rect width="40" height="40" rx="8" fill="url(#sth-nic-shine)" />

      {/* A4 Sheet */}
      <rect x="8.5" y="5.5" width="23" height="29" rx="2.5" fill="#FFFFFF" />

      {/* Left vertical ID card (Front) */}
      <rect x="11" y="9" width="8.2" height="12.5" rx="1.2" fill="#ECFDF5" stroke="#10B981" strokeWidth="1" />
      <circle cx="15.1" cy="12.4" r="1.6" fill="#059669" />
      <path d="M12.6 16.2C12.6 14.9 13.7 14.2 15.1 14.2C16.5 14.2 17.6 14.9 17.6 16.2" fill="#059669" />
      <rect x="12.4" y="17.8" width="5.4" height="1" rx="0.5" fill="#6EE7B7" />
      <rect x="12.4" y="19.5" width="4" height="1" rx="0.5" fill="#A7F3D0" />

      {/* Right vertical ID card (Back) */}
      <rect x="20.8" y="9" width="8.2" height="12.5" rx="1.2" fill="#F0FDFA" stroke="#14B8A6" strokeWidth="1" />
      <rect x="22.1" y="11" width="5.6" height="1.5" rx="0.6" fill="#0D9488" fillOpacity="0.7" />
      <rect x="22.1" y="14" width="5.6" height="1" rx="0.5" fill="#5EEAD4" />
      <rect x="22.1" y="16" width="4.4" height="1" rx="0.5" fill="#99F6E4" />
      <rect x="22.1" y="18" width="5" height="1.8" rx="0.5" fill="#CBD5E1" />

      {/* Cut guide lines on lower A4 */}
      <rect x="11" y="24.5" width="18" height="1.3" rx="0.65" fill="#E2E8F0" />
      <rect x="11" y="27.5" width="12" height="1.3" rx="0.65" fill="#E2E8F0" />
      <path d="M10.5 7.5H12.5M27.5 7.5H29.5" stroke="#94A3B8" strokeWidth="0.9" strokeLinecap="round" />
    </svg>
  );
}

export function SettingsToolIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="sth-set-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#sth-set-bg)" />
      {/* Sliders */}
      <path d="M10 13.5H30" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="16" cy="13.5" r="3" fill="#6366F1" stroke="#FFFFFF" strokeWidth="1.4" />
      <path d="M10 20H30" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="25" cy="20" r="3" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.4" />
      <path d="M10 26.5H30" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="18" cy="26.5" r="3" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.4" />
    </svg>
  );
}

export function AboutToolIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="sth-abt-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id="sth-abt-shine" x1="0" y1="0" x2="40" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#sth-abt-bg)" />
      <rect width="40" height="40" rx="8" fill="url(#sth-abt-shine)" />

      <circle cx="20" cy="20" r="11" stroke="#FFFFFF" strokeWidth="2" strokeOpacity="0.92" />
      <circle cx="20" cy="14" r="1.7" fill="#FFFFFF" />
      <path d="M20 18.5V26" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function PdfOrganizerIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dn-org-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#9333EA" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#dn-org-bg)" />
      <rect x="7" y="9" width="12.5" height="16" rx="2" fill="#E0E7FF" />
      <rect x="20.5" y="9" width="12.5" height="16" rx="2" fill="#FFFFFF" />
      <rect x="22.5" y="12" width="8.5" height="2" rx="1" fill="#6366F1" />
      <rect x="22.5" y="16" width="6.5" height="1.5" rx="0.75" fill="#94A3B8" />
      <rect x="9" y="12" width="8.5" height="2" rx="1" fill="#818CF8" />
      <rect x="9" y="16" width="6" height="1.5" rx="0.75" fill="#94A3B8" />
      <path d="M13 30.5H27M24.5 28L27 30.5L24.5 33M15.5 28L13 30.5L15.5 33" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PdfWatermarkIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dn-wm-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#C026D3" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#dn-wm-bg)" />
      <rect x="10" y="6.5" width="20" height="27" rx="2.5" fill="#FFFFFF" />
      <rect x="13" y="10" width="10" height="1.6" rx="0.8" fill="#CBD5E1" />
      <rect x="13" y="13.5" width="14" height="1.6" rx="0.8" fill="#E2E8F0" />
      <rect x="13" y="25" width="9" height="1.6" rx="0.8" fill="#E2E8F0" />
      <path d="M13.5 23.5L26.5 15.5" stroke="#A855F7" strokeWidth="3.2" strokeLinecap="round" strokeOpacity="0.45" />
      <circle cx="26.5" cy="29" r="3.2" fill="#7C3AED" />
      <text x="26.5" y="30.2" textAnchor="middle" fill="#FFFFFF" fontSize="4" fontWeight="800" fontFamily="Inter, system-ui, sans-serif">#</text>
    </svg>
  );
}

export function PdfSignStampIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dn-sig-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#dn-sig-bg)" />
      <rect x="8.5" y="6.5" width="21" height="27" rx="2.5" fill="#FFFFFF" />
      <rect x="11.5" y="10" width="13" height="1.8" rx="0.9" fill="#CBD5E1" />
      <rect x="11.5" y="13.8" width="10" height="1.6" rx="0.8" fill="#E2E8F0" />
      <path d="M11.5 24.5C13 21.5 14.8 25.5 16.5 22.8C17.8 20.8 19 24.8 21.5 23" stroke="#1D4ED8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="25.5" cy="27.5" r="5" fill="#F43F5E" fillOpacity="0.16" stroke="#E11D48" strokeWidth="1.4" strokeDasharray="2 1.2" />
      <circle cx="25.5" cy="27.5" r="2.1" fill="#E11D48" />
    </svg>
  );
}

export function PassportPhotoIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dn-pp-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E11D48" />
          <stop offset="100%" stopColor="#F43F5E" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#dn-pp-bg)" />
      <rect x="8" y="6.5" width="24" height="27" rx="2.4" fill="#FFFFFF" />
      {/* 2x2 portrait slots */}
      <rect x="10.5" y="9" width="8.5" height="10.5" rx="1" fill="#E0F2FE" />
      <circle cx="14.75" cy="12.6" r="1.8" fill="#0369A1" />
      <path d="M12 18.2C12 16.2 13.2 15.2 14.75 15.2C16.3 15.2 17.5 16.2 17.5 18.2" fill="#0369A1" />
      <rect x="21" y="9" width="8.5" height="10.5" rx="1" fill="#E0F2FE" />
      <circle cx="25.25" cy="12.6" r="1.8" fill="#0369A1" />
      <path d="M22.5 18.2C22.5 16.2 23.7 15.2 25.25 15.2C26.8 15.2 28 16.2 28 18.2" fill="#0369A1" />
      <rect x="10.5" y="21" width="8.5" height="10" rx="1" fill="#E0F2FE" />
      <circle cx="14.75" cy="24.4" r="1.7" fill="#0369A1" />
      <path d="M12 29.8C12 27.9 13.2 26.9 14.75 26.9C16.3 26.9 17.5 27.9 17.5 29.8" fill="#0369A1" />
      <rect x="21" y="21" width="8.5" height="10" rx="1" fill="#E0F2FE" />
      <circle cx="25.25" cy="24.4" r="1.7" fill="#0369A1" />
      <path d="M22.5 29.8C22.5 27.9 23.7 26.9 25.25 26.9C26.8 26.9 28 27.9 28 29.8" fill="#0369A1" />
    </svg>
  );
}

export function RepeatGridIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dn-grd-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0D9488" />
          <stop offset="100%" stopColor="#0891B2" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#dn-grd-bg)" />
      <rect x="8.5" y="6" width="23" height="28" rx="2.4" fill="#FFFFFF" />
      <rect x="11" y="8.8" width="8" height="6" rx="1" fill="#14B8A6" />
      <rect x="21" y="8.8" width="8" height="6" rx="1" fill="#14B8A6" />
      <rect x="11" y="17" width="8" height="6" rx="1" fill="#2DD4BF" />
      <rect x="21" y="17" width="8" height="6" rx="1" fill="#2DD4BF" />
      <rect x="11" y="25.2" width="8" height="6" rx="1" fill="#5EEAD4" />
      <rect x="21" y="25.2" width="8" height="6" rx="1" fill="#5EEAD4" />
    </svg>
  );
}

export function QrStudioIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dn-qr-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="100%" stopColor="#4338CA" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#dn-qr-bg)" />
      <rect x="8" y="8" width="24" height="24" rx="3" fill="#FFFFFF" />
      {/* QR Finder squares */}
      <rect x="10.5" y="10.5" width="7" height="7" rx="1" stroke="#0F172A" strokeWidth="1.6" />
      <rect x="12.7" y="12.7" width="2.6" height="2.6" fill="#4F46E5" />
      <rect x="22.5" y="10.5" width="7" height="7" rx="1" stroke="#0F172A" strokeWidth="1.6" />
      <rect x="24.7" y="12.7" width="2.6" height="2.6" fill="#0F172A" />
      <rect x="10.5" y="22.5" width="7" height="7" rx="1" stroke="#0F172A" strokeWidth="1.6" />
      <rect x="12.7" y="24.7" width="2.6" height="2.6" fill="#0F172A" />
      {/* Data dots */}
      <rect x="22" y="22" width="3" height="3" rx="0.5" fill="#4F46E5" />
      <rect x="26.5" y="22" width="3" height="3" rx="0.5" fill="#0F172A" />
      <rect x="22" y="26.5" width="3" height="3" rx="0.5" fill="#0F172A" />
      <rect x="26.5" y="26.5" width="3" height="3" rx="0.5" fill="#4F46E5" />
    </svg>
  );
}

export function OcrToolIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dn-ocr-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#dn-ocr-bg)" />
      {/* Corner scanner brackets */}
      <path d="M9 13V9H13M27 9H31V13M9 27V31H13M27 31H31V27" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      {/* Document box + OCR text */}
      <rect x="12.5" y="12" width="15" height="16" rx="2" fill="#FFFFFF" fillOpacity="0.95" />
      <text x="20" y="20.5" textAnchor="middle" fill="#0284C7" fontSize="7.5" fontWeight="800" fontFamily="Inter, system-ui, sans-serif">T</text>
      <path d="M14 23.5H26" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
      <rect x="15" y="25.8" width="10" height="1.4" rx="0.7" fill="#94A3B8" />
    </svg>
  );
}

export function BulkCropIcon({ className = 'h-8 w-8' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="dn-crop-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="8" fill="url(#dn-crop-bg)" />
      {/* Outer faded margin */}
      <rect x="7.5" y="7.5" width="25" height="25" rx="2.5" stroke="#FFFFFF" strokeOpacity="0.4" strokeDasharray="2.5 2" strokeWidth="1.4" />
      {/* Cropped crisp center document */}
      <rect x="12" y="12" width="16" height="16" rx="2" fill="#FFFFFF" />
      <circle cx="17" cy="17" r="1.6" fill="#F59E0B" />
      <path d="M13.5 25.5L17.8 20.5L21 23.5L23.5 21.2L26.5 25.5H13.5Z" fill="#0284C7" />
      {/* Crop corner handles */}
      <path d="M10.5 16V10.5H16" stroke="#FDE047" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M29.5 24V29.5H24" stroke="#FDE047" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
