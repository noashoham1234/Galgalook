import type { ChairTitleParts } from '../api/types.ts';
import { chairTitleParts, TITLE_SEPARATOR } from '../lib/chairTitle.ts';

/** "פרטי" – a private chair (4R-e), only ever with its owner. */
export function PrivateTag() {
  return (
    <span data-private className="ms-2 inline-block rounded-full bg-violet-100 px-2.5 py-0.5 align-middle text-sm font-semibold text-violet-900 ring-1 ring-violet-300 ring-inset">
      פרטי
    </span>
  );
}

/**
 * Renders "WC-5 – patient – department" (see lib/chairTitle.ts).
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
      {chair.ownership === 'private' ? <PrivateTag /> : null}
    </>
  );
}
