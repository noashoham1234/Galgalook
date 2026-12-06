import { PageHeader } from '../../components/PageHeader.tsx';
import { StocktakeList } from './StocktakeList.tsx';

/**
 * "ספירת מלאי" (Phase 5d): the open stocktakes and the history, on phones and computers – for
 * everyone who counts (physiotherapists too). Managers on a computer also have it as the tab
 * "ספירות מלאי" of "ספירת מלאי והזמנות".
 */
export function StocktakePage() {
  return (
    <>
      <PageHeader title="ספירת מלאי" />
      <StocktakeList />
    </>
  );
}
