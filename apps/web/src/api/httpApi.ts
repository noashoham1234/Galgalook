import { toWheelchairSearchParams, type WheelchairFormValues, type WheelchairQuery } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';
import { ApiError } from './http.ts';
import { NotFoundError, type WheelitApi } from './types.ts';

/** A 404 from the API becomes NotFoundError, which the chair page shows as "הכיסא לא נמצא". */
async function notFoundAware<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) throw new NotFoundError(error.message);
    throw error;
  }
}

/** The real data source: the NestJS API (always as the logged-in user). */
export function createHttpApi(): WheelitApi {
  return {
    getCatalogs: () => authedRequest('/catalogs'),
    listWheelchairs: (query: WheelchairQuery) => {
      const params = toWheelchairSearchParams(query).toString();
      return authedRequest(`/wheelchairs${params ? `?${params}` : ''}`);
    },
    getWheelchair: (id) => notFoundAware(authedRequest(`/wheelchairs/${encodeURIComponent(id)}`)),
    createWheelchair: (values: WheelchairFormValues & { requestId?: string | null }) => authedRequest('/wheelchairs', { method: 'POST', body: values }),
    updateWheelchair: (id, values) => notFoundAware(authedRequest(`/wheelchairs/${encodeURIComponent(id)}`, { method: 'PUT', body: values })),
    retireWheelchair: (id, reason) =>
      notFoundAware(authedRequest(`/wheelchairs/${encodeURIComponent(id)}/retire`, { method: 'POST', body: { reason } })),
    getDashboard: () => authedRequest('/dashboard'),
    findWheelchairByQrToken: (token) => notFoundAware(authedRequest(`/wheelchairs/by-qr/${encodeURIComponent(token)}`)),
    getQrLabels: (ids) => authedRequest('/wheelchairs/qr-labels', { method: 'POST', body: { ids } }),
    rotateWheelchairQr: (id) => notFoundAware(authedRequest(`/wheelchairs/${encodeURIComponent(id)}/rotate-qr`, { method: 'POST' })),
  };
}
