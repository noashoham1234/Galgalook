import type { ReactNode } from 'react';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-4 sm:mb-6">
      <div className="min-w-0 max-w-full">
        <h1 className="text-2xl font-bold text-navy-950 sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1 text-navy-600">{description}</p> : null}
      </div>
      {/* items-start: every button keeps its own height (a full-width hint line may follow them). */}
      {actions ? <div className="flex flex-wrap items-start gap-2">{actions}</div> : null}
    </div>
  );
}
