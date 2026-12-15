/**
 * The Wheelit logo (icon + the word), from the brand files as they are – never redrawn as text
 * (user, 2026-12-15). `color` for light backgrounds, `white` for the navy strip. The height comes from
 * the class (e.g. h-7); the width follows the file's proportions.
 */
export function BrandLogo({ variant = 'color', className = '' }: { variant?: 'color' | 'white'; className?: string }) {
  return (
    <img
      src={variant === 'white' ? '/brand/wheelit-logo-white.svg' : '/brand/wheelit-logo.svg'}
      alt="Wheelit"
      className={`block w-auto max-w-full shrink-0 ${className}`}
      data-app-logo={variant}
    />
  );
}
