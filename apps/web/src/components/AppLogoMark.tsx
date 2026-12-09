/**
 * The GalgaLook logo drawn inline (the same drawing as public/icons/favicon.svg), so it is part of
 * the page itself – nothing to load, always there on the screen and in the print window (report
 * headers, user 2026-12-09). Decorative: the name "גלגלוק" is written next to it.
 */
export function AppLogoMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" focusable="false" className={className} data-app-logo>
      <rect width="512" height="512" rx="112" fill="#1b3354" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="228" cy="326" r="104" stroke="#2dd4bf" strokeWidth="30" />
        <circle cx="228" cy="326" r="14" fill="#2dd4bf" stroke="none" />
        <path d="M128 112 H168 L188 288 H330 L372 392 H412" stroke="#ffffff" strokeWidth="30" />
      </g>
      <circle cx="392" cy="432" r="22" fill="#2dd4bf" />
    </svg>
  );
}
