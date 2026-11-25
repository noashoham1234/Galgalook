import { useSearchParams } from 'react-router';
import { PageHeader } from '../../components/PageHeader.tsx';
import { DEFAULT_QR_TEMPLATE_ID } from '../../labels/qrLabels.ts';
import { QrLabelsSection } from './QrLabelsSection.tsx';

/**
 * "הדפסת מדבקות". The address holds the choice, so it survives a refresh:
 * ?chairs=<id>,<id>…&template=a4-6&start=1
 */
export function LabelsPage() {
  const [params, setParams] = useSearchParams();
  const ids = (params.get('chairs') ?? '').split(',').filter(Boolean);
  const templateId = params.get('template') ?? DEFAULT_QR_TEMPLATE_ID;
  const startAt = Number(params.get('start') ?? '1') || 1;

  const onChange = (next: { template?: string; start?: number }) =>
    setParams(
      (current) => {
        const p = new URLSearchParams(current);
        if (next.template !== undefined) p.set('template', next.template);
        if (next.start !== undefined) p.set('start', String(next.start));
        return p;
      },
      { replace: true },
    );

  return (
    <>
      <PageHeader title="הדפסת מדבקות" description="קובץ PDF מוכן להדפסה: מדבקות QR לכיסאות." />
      <QrLabelsSection ids={ids} templateId={templateId} startAt={startAt} onChange={onChange} />
    </>
  );
}
