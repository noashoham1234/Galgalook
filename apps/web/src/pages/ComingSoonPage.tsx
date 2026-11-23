import { Construction } from 'lucide-react';
import { Link } from 'react-router';
import { allNavItems } from '../app/navigation.ts';
import { PageHeader } from '../components/PageHeader.tsx';
import { buttonClass, cardClass } from '../components/ui.ts';

/** Placeholder for screens that are planned for a later phase. */
export function ComingSoonPage({ path, title, phase, description }: { path?: string; title?: string; phase?: number; description?: string }) {
  const item = path ? allNavItems.find((i) => i.to === path) : undefined;
  const pageTitle = title ?? item?.label ?? '';
  const pagePhase = phase ?? item?.phase ?? 2;
  const Icon = item?.icon ?? Construction;
  return (
    <>
      <PageHeader title={pageTitle} description={description ?? item?.description} />
      <section className={`${cardClass} flex flex-col items-center gap-4 px-6 py-14 text-center`}>
        <span className="flex size-16 items-center justify-center rounded-full bg-teal-50 text-teal-700">
          <Icon aria-hidden="true" className="size-8" />
        </span>
        <p className="text-xl font-semibold text-navy-900">המסך הזה ייבנה בשלב {pagePhase}</p>
        <p className="max-w-lg text-navy-600">
          בשלב 1 בונים את המעטפת, לוח הבקרה ורשימת הכיסאות. המסך הזה מופיע כבר עכשיו בתפריט כדי שאפשר יהיה לבדוק את
          הניווט המלא.
        </p>
        <Link to="/wheelchairs" className={buttonClass('secondary')}>
          מעבר לרשימת הכיסאות
        </Link>
      </section>
    </>
  );
}
