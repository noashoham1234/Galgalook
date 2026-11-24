import type { ChairTitleParts } from '../api/types.ts';
import { chairTitleParts, TITLE_SEPARATOR } from '../lib/chairTitle.ts';

/**
 * Renders "WC-000005 – patient – department" (see lib/chairTitle.ts).
 * The chair code is isolated left-to-right so it reads correctly inside Hebrew text.
 */
export function ChairTitle({ chair }: { chair: ChairTitleParts }) {
  const [code, ...rest] = chairTitleParts(chair);
  return (
    <>
      <span className="ltr-nums">{code}</span>
      {rest.map((part, i) => (
        <span key={i}>
          {TITLE_SEPARATOR}
          {part}
        </span>
      ))}
    </>
  );
}
