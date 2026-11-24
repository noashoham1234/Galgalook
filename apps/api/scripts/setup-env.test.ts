import { describe, expect, it } from 'vitest';
import { computeMissingEntries, parseEnv } from './setup-env.ts';

const example = `
# comment
USER=app
PASSWORD=__RANDOM__
URL=postgresql://\${USER}:\${PASSWORD}@localhost/db
`;

describe('setup-env', () => {
  it('parses KEY=value lines and skips comments', () => {
    expect(parseEnv('# x\nA=1\n\nB = two=2\n')).toEqual([
      { key: 'A', value: '1' },
      { key: 'B', value: 'two=2' },
    ]);
  });

  it('creates every key, with random secrets and resolved references', () => {
    const added = computeMissingEntries(example, '', () => 'secret');
    expect(added).toEqual([
      { key: 'USER', value: 'app' },
      { key: 'PASSWORD', value: 'secret' },
      { key: 'URL', value: 'postgresql://app:secret@localhost/db' },
    ]);
  });

  it('never overwrites existing values and reuses them in references', () => {
    const added = computeMissingEntries(example, 'PASSWORD=keep\nUSER=me\n', () => 'new');
    expect(added).toEqual([{ key: 'URL', value: 'postgresql://me:keep@localhost/db' }]);
  });

  it('adds nothing when .env is complete', () => {
    expect(computeMissingEntries(example, 'USER=a\nPASSWORD=b\nURL=c\n')).toEqual([]);
  });

  it('generates a different random secret each time by default', () => {
    const a = computeMissingEntries(example, '')[1]?.value;
    const b = computeMissingEntries(example, '')[1]?.value;
    expect(a).toMatch(/^[0-9a-f]{48}$/);
    expect(a).not.toBe(b);
  });
});
