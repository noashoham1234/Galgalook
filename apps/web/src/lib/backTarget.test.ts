import { describe, expect, it } from 'vitest';
import { parentPath } from './backTarget.ts';

describe('parentPath ("חזרה" with nothing open before)', () => {
  it('has none on the start screen', () => {
    expect(parentPath('/locations')).toBeNull();
    expect(parentPath('/')).toBeNull();
  });
  it('goes to the logical parent', () => {
    expect(parentPath('/wheelchairs/abc')).toBe('/wheelchairs');
    expect(parentPath('/wheelchairs/abc/edit')).toBe('/wheelchairs/abc');
    expect(parentPath('/wheelchairs/add')).toBe('/wheelchairs');
    expect(parentPath('/c/token123')).toBe('/wheelchairs');
    expect(parentPath('/stocktake/5')).toBe('/stocktake');
    expect(parentPath('/locations/department/x')).toBe('/locations');
    expect(parentPath('/patients/x')).toBe('/locations');
    expect(parentPath('/wheelchairs')).toBe('/locations');
    expect(parentPath('/dashboard')).toBe('/locations');
  });
});
