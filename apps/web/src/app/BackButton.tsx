import { ArrowRight } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { parentPath } from '../lib/backTarget.ts';
import { useAuth } from '../auth/useAuth.ts';
import { homePathFor } from './navigation.ts';

/**
 * "חזרה" at the top of every page except "מחלקות" (user, 2026-12-10): the same place and look on
 * every page, computer and phone. It goes back to the page that was really open before (like the
 * browser's back button – filters of the same page are skipped). With no earlier page in the app
 * (opened from a link or a scan) it goes to the page's logical parent.
 */

interface Entry {
  key: string;
  path: string;
}

interface BackState {
  /** How many history steps back to the previous page (0 = none in the app). */
  stepsBack: () => number;
  parent: { path: string; to: string } | null;
  setParent: (parent: { path: string; to: string } | null) => void;
}

const BackContext = createContext<BackState | null>(null);

/** Keeps the pages opened in this app (the frame stays mounted while the pages change). */
export function BackProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const type = useNavigationType();
  const stack = useRef<Entry[]>([]);
  const [parent, setParent] = useState<{ path: string; to: string } | null>(null);

  // Recorded during render, so the button of this very page already knows its history.
  const top = stack.current.at(-1);
  if (!top || top.key !== location.key) {
    const entry = { key: location.key, path: location.pathname };
    const known = stack.current.findIndex((e) => e.key === location.key);
    if (known >= 0) stack.current = stack.current.slice(0, known + 1);
    else if (type === 'REPLACE' && top) stack.current = [...stack.current.slice(0, -1), entry];
    else if (type === 'POP' && stack.current.length > 0) stack.current = [entry];
    else stack.current = [...stack.current, entry];
  }

  const stepsBack = () => {
    const list = stack.current;
    for (let i = list.length - 2; i >= 0; i -= 1) if (list[i]!.path !== location.pathname) return list.length - 1 - i;
    return 0;
  };
  return <BackContext.Provider value={{ stepsBack, parent, setParent }}>{children}</BackContext.Provider>;
}

/** A page whose parent depends on its data (a patient → their department). */
export function useBackParent(to: string | null | undefined) {
  const ctx = useContext(BackContext);
  const { pathname } = useLocation();
  const setParent = ctx?.setParent;
  useEffect(() => {
    if (!setParent || !to) return;
    setParent({ path: pathname, to });
    return () => setParent(null);
  }, [setParent, pathname, to]);
}

export function BackButton() {
  const ctx = useContext(BackContext);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const auth = useAuth();
  const fallback = ctx?.parent && ctx.parent.path === pathname ? ctx.parent.to : parentPath(pathname);
  // Not on the first screen of this role (management: the dashboard – 2026-12-15).
  const role = auth.status === 'authenticated' ? auth.user.role : null;
  if (!fallback || pathname === homePathFor(role)) return null;
  return (
    <button
      type="button"
      data-back-button
      aria-label="חזרה לדף הקודם"
      onClick={() => {
        const steps = ctx?.stepsBack() ?? 0;
        if (steps > 0) void navigate(-steps);
        // "הנהלה בכירה" has only the dashboard and the reports – its parent is always the dashboard (2026-12-17).
        else void navigate(role === 'senior_management' ? homePathFor(role) : fallback);
      }}
      className="-ms-2 mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-medium text-teal-800 hover:bg-teal-50 hover:text-teal-950"
    >
      <ArrowRight aria-hidden="true" className="size-5" />
      חזרה
    </button>
  );
}
