import { Fragment } from 'react';

const CODE = /(WC-\d{6})/g;

/**
 * Text that may contain chair codes ("WC-000012"): each code is kept on one line
 * and isolated left-to-right, so it never breaks at the hyphen or jumps around
 * inside Hebrew text (toasts, reminders).
 */
export function CodeText({ text }: { text: string }) {
  return (
    <>
      {text.split(CODE).map((part, i) =>
        i % 2 === 1 ? (
          <bdi key={i} dir="ltr" className="whitespace-nowrap">
            {part}
          </bdi>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}
