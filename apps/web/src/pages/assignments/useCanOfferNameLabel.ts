import { useCan } from '../../auth/useCan.ts';
import { useIsPhone } from '../../lib/device.ts';

/** Printing a new name label is offered on computers only, to users who may print. */
export function useCanOfferNameLabel(): boolean {
  const canPrint = useCan('labels.print');
  const phone = useIsPhone();
  return canPrint && !phone;
}
