import { KeyRound, LogOut, UserCircle2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { logout } from '../auth/session.ts';
import { useAuth } from '../auth/useAuth.ts';
import { roleLabels } from '../i18n/he.ts';

/** Name, role and account actions, at the bottom of the side menu. */
export function UserPanel({ onNavigate }: { onNavigate?: () => void }) {
  const auth = useAuth();
  const navigate = useNavigate();
  if (auth.status !== 'authenticated') return null;
  const { user } = auth;

  const signOut = async () => {
    onNavigate?.();
    await logout();
    navigate('/login', { replace: true });
  };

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
      <button type="button" onClick={() => void signOut()} className={itemClass}>
        <LogOut aria-hidden="true" className="size-5" />
        יציאה
      </button>
    </section>
  );
}

/** Compact name + role for the top bar (wider screens). */
export function HeaderUser() {
  const auth = useAuth();
  if (auth.status !== 'authenticated') return null;
  return (
    <span className="hidden items-center gap-2 text-sm text-navy-700 sm:flex">
      <UserCircle2 aria-hidden="true" className="size-6 text-navy-400" />
      <span>
        {auth.user.fullName}
        <span className="text-navy-500"> · {roleLabels[auth.user.role]}</span>
      </span>
    </span>
  );
}
