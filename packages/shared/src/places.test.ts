import { describe, expect, it } from 'vitest';
import { duplicatePatientNameMessage, formatPatientName, patientFormSchema } from './patients.ts';
import { createPlaceSchema, formatPlaceWithFloor, updatePlaceSchema } from './places.ts';

describe('places', () => {
  it('shows the floor with the name, or just the name', () => {
    expect(formatPlaceWithFloor({ name: 'ספיר', floor: '2' })).toBe('ספיר · קומה 2');
    expect(formatPlaceWithFloor({ name: 'ספיר', floor: null })).toBe('ספיר');
  });

  it('floor is optional; an empty floor clears it', () => {
    expect(createPlaceSchema.parse({ name: 'פנינה' })).toEqual({ name: 'פנינה' });
    expect(createPlaceSchema.parse({ name: 'פנינה', floor: ' מינוס 1 ' })).toEqual({ name: 'פנינה', floor: 'מינוס 1' });
    expect(updatePlaceSchema.parse({ floor: '' })).toEqual({ floor: null });
  });
});

describe('patients', () => {
  it('no internal ID: first name, last name, department, in the institution', () => {
    const parsed = patientFormSchema.parse({ firstName: ' דנה ', lastName: 'כהן', departmentId: 'd1', active: true, internalId: 'x' });
    expect(parsed).toEqual({
      firstName: 'דנה',
      lastName: 'כהן',
      firstNameEn: null,
      lastNameEn: null,
      departmentId: 'd1',
      active: true,
      presence: 'present',
      // Nothing suggested automatically unless the form says so.
      nameAuto: { firstName: false, lastName: false, firstNameEn: false, lastNameEn: false },
    });
    expect(formatPatientName(parsed)).toBe('כהן דנה');
  });

  it('same-name warning names the department(s)', () => {
    expect(duplicatePatientNameMessage(['ספיר'])).toBe('קיים/ת כבר מטופל/ת בשם הזה במחלקה ספיר.');
  });
});
