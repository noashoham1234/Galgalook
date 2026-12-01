import { useState } from 'react';
import { useAuth } from '../auth/useAuth.ts';

/** The screens that remember "המחלקות שלי / כל המחלקות" each on their own. */
export type MyDepartmentsScreen = 'chairs' | 'patients' | 'locations' | 'requests';

const storageKey = (screen: MyDepartmentsScreen) => `galgalook.myDepartments.${screen}`;

function readChoice(screen: MyDepartmentsScreen): boolean {
  try {
    return localStorage.getItem(storageKey(screen)) !== 'all';
  } catch {
    return true;
  }
}

export interface MyDepartments {
  /** The toggle is offered: a physiotherapist with departments set in user management. */
  available: boolean;
  /** "המחלקות שלי" is on (the default). */
  mine: boolean;
  setMine: (mine: boolean) => void;
  /** The departments to filter by – only while the toggle is on. */
  departmentIds: readonly string[] | undefined;
}

/**
 * "המחלקות שלי" (2026-12-01): a physiotherapist's lists show their own departments by default,
 * with a switch to "כל המחלקות" that each screen remembers. A display preference only – they
 * may still work in any department. Physio managers and management always see everything.
 */
export function useMyDepartments(screen: MyDepartmentsScreen): MyDepartments {
  const auth = useAuth();
  const [mine, setMineState] = useState(() => readChoice(screen));
  const own = auth.status === 'authenticated' && auth.user.role === 'physiotherapist' ? auth.user.departmentIds : [];
  const available = own.length > 0;
  const setMine = (next: boolean) => {
    setMineState(next);
    try {
      localStorage.setItem(storageKey(screen), next ? 'mine' : 'all');
    } catch {
      // Private mode: the choice lasts until the page is left.
    }
  };
  return { available, mine: available && mine, setMine, departmentIds: available && mine ? own : undefined };
}
