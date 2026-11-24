import { describe, expect, it } from 'vitest';
import { can, createUserSchema, PERMISSIONS, updateUserSchema } from './permissions.ts';

describe('permissions (spec matrix)', () => {
  it('physiotherapist: edits chairs, assignments, patients, labels; no retire, reports, users or request handling', () => {
    expect(can('physiotherapist', 'chairs.edit')).toBe(true);
    expect(can('physiotherapist', 'assignments.manage')).toBe(true);
    expect(can('physiotherapist', 'patients.edit')).toBe(true);
    expect(can('physiotherapist', 'labels.print')).toBe(true);
    expect(can('physiotherapist', 'requests.create')).toBe(true);
    for (const p of ['chairs.retire', 'reports.view', 'users.manage', 'requests.manage', 'qr.rotate'] as const) {
      expect(can('physiotherapist', p)).toBe(false);
    }
  });

  it('physio manager: everything', () => {
    for (const p of Object.keys(PERMISSIONS) as Array<keyof typeof PERMISSIONS>) {
      expect(can('physio_manager', p)).toBe(true);
    }
  });

  it('management: only users and reports (view); no change to inventory', () => {
    expect(can('management', 'users.manage')).toBe(true);
    expect(can('management', 'reports.view')).toBe(true);
    for (const p of ['chairs.edit', 'chairs.retire', 'assignments.manage', 'patients.edit', 'labels.print', 'requests.create'] as const) {
      expect(can('management', p)).toBe(false);
    }
  });

  it('nobody without a role', () => {
    expect(can(null, 'chairs.edit')).toBe(false);
  });
});

describe('user schemas', () => {
  it('create: full name, username (normalized) and role', () => {
    expect(createUserSchema.parse({ fullName: ' יוסי כהן ', username: 'Yossi', role: 'management' })).toEqual({
      fullName: 'יוסי כהן',
      username: 'yossi',
      role: 'management',
    });
    expect(createUserSchema.safeParse({ fullName: 'יוסי', username: 'yossi', role: 'admin' }).success).toBe(false);
  });

  it('update: at least one field', () => {
    expect(updateUserSchema.safeParse({}).success).toBe(false);
    expect(updateUserSchema.safeParse({ role: 'physiotherapist' }).success).toBe(true);
  });
});
