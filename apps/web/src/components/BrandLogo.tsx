const FILES = {
  /** Light backgrounds. */
  color: '/brand/wheelit-logo.svg',
  /** The navy strip (menu): without the dark square behind the chair (user, 2026-12-15). */
  bar: '/brand/wheelit-logo-bar.svg',
  /** Other dark backgrounds, if any. */
  white: '/brand/wheelit-logo-white.svg',
} as const;

/**
 * The Wheelit logo (icon + the word), from the brand files as they are – never redrawn as text
 * (user, 2026-12-15). The height comes from the class (e.g. h-7); the width follows the file's proportions.
 */
export function BrandLogo({ variant = 'color', className = '' }: { variant?: keyof typeof FILES; className?: string }) {
  return (
    <img
      src={FILES[variant]}
      alt="Wheelit"
      className={`block w-auto max-w-full shrink-0 ${className}`}
      data-app-logo={variant}
    />
  );
}
