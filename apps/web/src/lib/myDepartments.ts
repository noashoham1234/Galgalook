import { useState } from 'react';
import { useAuth } from '../auth/useAuth.ts';

/** The screens that remember "המחלקות שלי / כל המחלקות" (since 2026-12-02 only "מחלקות"). */
export type MyDepartmentsScreen = 'locations';

const storageKey = (screen: MyDepartmentsScreen) => `galgalook.myDepartments.${screen}`;

function readChoice(screen: MyDepartmentsScreen): boolean {
  try {
    return localStorage.getItem(storageKey(screen)) !== 'all';
  } catch {
    return true;
  }
}

export interface MyDepartments {
  /** Stars exist for this user (a physiotherapist); managers and management see everything. */
  canStar: boolean;
  /** The starred departments ("המחלקות שלי"). */
  starred: readonly string[];
  /** The toggle is offered: a physiotherapist with at least one star. */
  available: boolean;
  /** "המחלקות שלי" is on (the default). */
  mine: boolean;
  setMine: (mine: boolean) => void;
  /** The departments to filter by – only while the toggle is on. */
  departmentIds: readonly string[] | undefined;
}

/**
 * "המחלקות שלי" = stars (2026-12-02): a physiotherapist's starred departments are shown
 * first, and by default only they (plus the storage rooms), with a switch to "כל
 * המחלקות" that the screen remembers. They star / unstar departments themselves. A
 * display preference only – they may still work in any department. Physio managers and
 * management always see everything.
 */
export function useMyDepartments(screen: MyDepartmentsScreen): MyDepartments {
  const auth = useAuth();
  const [mine, setMineState] = useState(() => readChoice(screen));
  const canStar = auth.status === 'authenticated' && auth.user.role === 'physiotherapist';
  const starred = canStar ? auth.user.departmentIds : [];
  const available = starred.length > 0;
  const setMine = (next: boolean) => {
    setMineState(next);
    try {
      localStorage.setItem(storageKey(screen), next ? 'mine' : 'all');
    } catch {
      // Private mode: the choice lasts until the page is left.
    }
  };
  return { canStar, starred, available, mine: available && mine, setMine, departmentIds: available && mine ? starred : undefined };
}
