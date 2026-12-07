import { PageHeader } from '../../components/PageHeader.tsx';
import { StocktakeList } from './StocktakeList.tsx';

/**
 * "ספירת מלאי" (Phase 5d): the open stocktakes and the history, on phones and computers – for
 * everyone who counts (physiotherapists too); the physio manager and management open and close.
 */
export function StocktakePage() {
  return (
    <>
      <PageHeader title="ספירת מלאי" />
      <StocktakeList />
    </>
  );
}
