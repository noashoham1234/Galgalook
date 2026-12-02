import { useSearchParams } from 'react-router';
import { PageHeader } from '../../components/PageHeader.tsx';
import { DEFAULT_QR_TEMPLATE_ID } from '../../labels/qrLabels.ts';
import { NameLabelsSection } from './NameLabelsSection.tsx';
import { QrLabelsSection } from './QrLabelsSection.tsx';
import { LabelsStart } from './LabelsStart.tsx';

/**
 * "הדפסת מדבקות". The address holds the choice, so it survives a refresh:
 * ?chairs=<id>,<id>…&template=a4-6 (QR labels) or ?patients=<id>,<id>… (name labels).
 */
export function LabelsPage() {
  const [params, setParams] = useSearchParams();
  const ids = (params.get('chairs') ?? '').split(',').filter(Boolean);
  const patientIds = (params.get('patients') ?? '').split(',').filter(Boolean);
  const templateId = params.get('template') ?? DEFAULT_QR_TEMPLATE_ID;

  const update = (change: (p: URLSearchParams) => void) =>
    setParams(
      (current) => {
        const p = new URLSearchParams(current);
        change(p);
        return p;
      },
      { replace: true },
    );

  // Nothing chosen yet: "מדבקות שם" or "ברקודים לכיסאות" (4R-f – also on phones).
  if (patientIds.length === 0 && ids.length === 0) {
    return (
      <>
        <PageHeader title="הדפסת מדבקות" />
        <LabelsStart
          onPatients={(chosen) => update((p) => p.set('patients', chosen.join(',')))}
          onChairs={(chosen) => update((p) => p.set('chairs', chosen.join(',')))}
        />
      </>
    );
  }

  if (patientIds.length > 0) {
    return (
      <>
        <PageHeader title="הדפסת מדבקות" />
        <NameLabelsSection ids={patientIds} onRemove={(id) => update((p) => p.set('patients', patientIds.filter((x) => x !== id).join(',')))} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="הדפסת מדבקות" />
      <QrLabelsSection
        ids={ids}
        templateId={templateId}
        onTemplateChange={(id) => update((p) => p.set('template', id))}
        onRemove={(id) => update((p) => p.set('chairs', ids.filter((x) => x !== id).join(',')))}
      />
    </>
  );
}
