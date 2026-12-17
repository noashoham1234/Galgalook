import type { UserAuditEntry } from '@galgalook/shared';
import { describe, expect, it } from 'vitest';
import { describeAuditEntry, describeChanges } from './userAudit.ts';

const entry = (over: Partial<UserAuditEntry>): UserAuditEntry => ({
  id: '1',
  at: '2026-11-24T10:00:00Z',
  action: 'user.updated',
  actor: { id: 'a', fullName: 'דנה לוי' },
  target: { id: 't', fullName: 'יוסי כהן' },
  before: null,
  after: null,
  ...over,
});

describe('user audit wording', () => {
  it('writes a Hebrew sentence with who did what to whom', () => {
    expect(describeAuditEntry(entry({ action: 'user.created' }))).toBe('דנה לוי הוסיף/ה את יוסי כהן');
    expect(describeAuditEntry(entry({ action: 'user.sessions_revoked' }))).toBe('דנה לוי ניתק/ה את יוסי כהן מכל המכשירים');
    expect(describeAuditEntry(entry({ action: 'auth.logout_all' }))).toBe('יוסי כהן יצא/ה מכל המכשירים');
    expect(describeAuditEntry(entry({ action: 'user.bootstrap', actor: null }))).toBe('נוצר/ה המשתמש/ת הראשון/ה במערכת: יוסי כהן');
  });

  it('lists role and name changes as before ← after, with Hebrew role names', () => {
    const changes = describeChanges(
      entry({ before: { role: 'physiotherapist', fullName: 'יוסי' }, after: { role: 'management', fullName: 'יוסי כהן' } }),
    );
    expect(changes).toEqual(['תפקיד: פיזיותרפיסט/ית ← מנהל/ת מוסד', 'שם מלא: יוסי ← יוסי כהן']);
  });

  it('shows the initial values of a new user, and never technical fields', () => {
    expect(
      describeChanges(entry({ action: 'user.created', after: { role: 'physio_manager', fullName: 'דנה', mobilePhone: '+972501234567' } })),
    ).toEqual(['תפקיד: מנהל/ת פיזיותרפיה', 'שם מלא: דנה', 'טלפון נייד: 050-123-4567']);
    // Entries from before the full-name login still read well.
    expect(describeChanges(entry({ action: 'user.created', after: { username: 'dana' } }))).toEqual(['שם משתמש: dana']);
    expect(describeChanges(entry({ action: 'user.updated', before: { mobilePhone: '+972501234567' }, after: { mobilePhone: null } }))).toEqual([
      'טלפון נייד: 050-123-4567 ← ללא',
    ]);
    expect(describeChanges(entry({ action: 'user.password_reset', after: { mustChangePassword: true, sessionsEnded: 2 } }))).toEqual([]);
  });
});
