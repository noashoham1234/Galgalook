import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { searchText } from '../lib/searchText.ts';
import { SearchField } from './SearchField.tsx';

function Harness({ onSearch }: { onSearch: (v: string | undefined) => void }) {
  const [q, setQ] = useState<string | undefined>(undefined);
  return (
    <>
      <SearchField
        label="חיפוש"
        value={q}
        onChange={(v) => {
          setQ(v);
          onSearch(v);
        }}
      />
      <button type="button" onClick={() => setQ(undefined)}>
        ניקוי
      </button>
    </>
  );
}

describe('SearchField', () => {
  it('keeps a space between words while typing, and searches without spaces at the ends', async () => {
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);
    const box = screen.getByLabelText('חיפוש');
    await userEvent.type(box, '  הדגמה מטופל ');
    expect(box).toHaveValue('  הדגמה מטופל ');
    expect(onSearch).toHaveBeenLastCalledWith('הדגמה מטופל');
    // Right after the space the search is still the first word only, and the space stays in the box.
    expect(onSearch.mock.calls.map((c) => c[0])).toContain('הדגמה');
  });

  it('a committed value that arrives late (the address) never removes what is being typed', async () => {
    function Late() {
      const [q, setQ] = useState<string | undefined>(undefined);
      // Like the chair list: the value comes back through the address a moment later.
      return <SearchField label="חיפוש" value={q} onChange={(v) => setTimeout(() => setQ(v), 30)} />;
    }
    render(<Late />);
    const box = screen.getByLabelText('חיפוש');
    await userEvent.type(box, 'הדגמה מטופל');
    expect(box).toHaveValue('הדגמה מטופל');
    await new Promise((r) => setTimeout(r, 100));
    expect(box).toHaveValue('הדגמה מטופל');
  });

  it('follows an outside reset', async () => {
    render(<Harness onSearch={() => undefined} />);
    const box = screen.getByLabelText('חיפוש');
    await userEvent.type(box, 'כהן');
    await userEvent.click(screen.getByRole('button', { name: 'ניקוי' }));
    expect(box).toHaveValue('');
  });

  it('searchText trims only the ends', () => {
    expect(searchText('  a b  ')).toBe('a b');
    expect(searchText('   ')).toBeUndefined();
  });
});
