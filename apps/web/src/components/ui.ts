/** Shared Tailwind class recipes so buttons and inputs look the same everywhere. */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const base =
  'inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-11 text-base font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-navy-900 text-white hover:bg-navy-800 active:bg-navy-950',
  secondary: 'border border-navy-200 bg-white text-navy-900 hover:bg-navy-50',
  ghost: 'text-navy-800 hover:bg-navy-50',
  danger: 'bg-red-700 text-white hover:bg-red-800',
};

export function buttonClass(variant: ButtonVariant = 'primary', extra = ''): string {
  return `${base} ${variants[variant]} ${extra}`.trim();
}

export const inputClass =
  'block w-full min-h-11 rounded-lg border border-navy-200 bg-white px-3 text-base text-navy-950 placeholder:text-navy-400 aria-[invalid=true]:border-red-600 disabled:bg-navy-50';

export const cardClass = 'rounded-xl border border-navy-100 bg-white shadow-sm';
