/**
 * "אוזן קשבת" logo: an ear that listens (sound waves reaching it) with a small heart inside it,
 * for listening with care. Drawn on a 32×32 grid; also used as the favicon (public/logo.svg).
 */
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="אוזן קשבת">
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6d6af5" />
          <stop offset="1" stopColor="#a35cf0" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#logo-bg)" />
      {/* sound waves arriving at the ear */}
      <path d="M7.2 12.5a6 6 0 0 0 0 7" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M4.6 10.4a9.5 9.5 0 0 0 0 11.2" fill="none" stroke="#fff" strokeOpacity="0.3" strokeWidth="1.8" strokeLinecap="round" />
      {/* the ear */}
      <path
        d="M11.5 13.2a7 7 0 0 1 14 0c0 3.1-1.7 4.4-3 5.8-1.2 1.3-1.4 2.4-1.9 3.8-.6 1.7-1.9 2.9-3.8 2.9-1.7 0-3-1-3.4-2.4"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* heart in the ear */}
      <path d="M18.5 17.6c-.2 0-2.9-1.7-2.9-3.6a1.6 1.6 0 0 1 2.9-.9 1.6 1.6 0 0 1 2.9.9c0 1.9-2.7 3.6-2.9 3.6z" fill="#fff" />
    </svg>
  );
}
