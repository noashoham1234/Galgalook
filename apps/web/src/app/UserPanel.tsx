import { ChevronDown, KeyRound, LogOut, UserCircle2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { logout } from '../auth/session.ts';
import { useAuth } from '../auth/useAuth.ts';
import { roleLabels } from '../i18n/he.ts';

/** Logs out and goes to the login page. */
function useSignOut() {
  const navigate = useNavigate();
  return async (before?: () => void) => {
    before?.();
    await logout();
    navigate('/login', { replace: true });
  };
}

/** Name, role and account actions, at the bottom of the side menu. */
export function UserPanel({ onNavigate }: { onNavigate?: () => void }) {
  const auth = useAuth();
  const signOut = useSignOut();
  if (auth.status !== 'authenticated') return null;
  const { user } = auth;

  const itemClass =
    'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-navy-100 hover:bg-white/10 hover:text-white';
  return (
    <section aria-label="החשבון שלי" className="border-t border-white/10 px-3 py-4">
      <div className="mb-2 flex items-center gap-3 px-3">
        <UserCircle2 aria-hidden="true" className="size-8 shrink-0 text-navy-300" />
        <div className="min-w-0">
          <p className="truncate font-semibold text-white">{user.fullName}</p>
          <p className="text-sm text-navy-200">{roleLabels[user.role]}</p>
        </div>
      </div>
      <Link to="/change-password" onClick={onNavigate} className={itemClass}>
        <KeyRound aria-hidden="true" className="size-5" />
        החלפת סיסמה
      </Link>
      <button type="button" onClick={() => void signOut(onNavigate)} className={itemClass}>
        <LogOut aria-hidden="true" className="size-5" />
        יציאה
      </button>
    </section>
  );
}

/**
 * Name + role in the top bar (left corner). A click opens a small menu with
 * "החלפת סיסמה" and "יציאה". Closes with Escape, a click outside, or after a choice.
 */
export function HeaderUserMenu() {
  const auth = useAuth();
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLAnchorElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    firstItemRef.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (auth.status !== 'authenticated') return null;
  const { user } = auth;
  const close = () => setOpen(false);
  const itemClass =
    'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-start text-navy-900 hover:bg-navy-50 focus-visible:bg-navy-50';

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-navy-800 hover:bg-navy-50"
      >
        <UserCircle2 aria-hidden="true" className="size-6 shrink-0 text-navy-400" />
        <span className="max-w-[7.5rem] truncate font-medium sm:max-w-[14rem]">{user.fullName}</span>
        <span className="hidden text-navy-500 sm:inline">· {roleLabels[user.role]}</span>
        <span className="sr-only"> – תפריט החשבון</span>
        <ChevronDown aria-hidden="true" className={`size-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? (
        <div
          id={menuId}
          className="absolute end-0 top-full z-50 mt-2 w-64 rounded-xl border border-navy-100 bg-white p-2 shadow-lg"
        >
          <div className="mb-1 border-b border-navy-100 px-3 pt-1 pb-2">
            <p className="truncate font-semibold text-navy-950">{user.fullName}</p>
            <p className="text-sm text-navy-600">{roleLabels[user.role]}</p>
          </div>
          <Link ref={firstItemRef} to="/change-password" onClick={close} className={itemClass}>
            <KeyRound aria-hidden="true" className="size-5 text-navy-500" />
            החלפת סיסמה
          </Link>
          <button type="button" onClick={() => void signOut(close)} className={itemClass}>
            <LogOut aria-hidden="true" className="size-5 text-navy-500" />
            יציאה
          </button>
        </div>
      ) : null}
    </div>
  );
}
