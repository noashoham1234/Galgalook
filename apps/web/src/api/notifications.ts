import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationsResponse } from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

const notificationsKey = ['notifications'] as const;

/** The bell: checked every 30 seconds while the app is open (and when it gets focus). */
export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: notificationsKey,
    queryFn: () => authedRequest<NotificationsResponse>('/notifications'),
    enabled,
    // Often enough that a request another manager handled disappears quickly.
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkNotificationRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => authedRequest<NotificationsResponse>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
    onSuccess: (data) => client.setQueryData(notificationsKey, data),
  });
}

export function useMarkAllNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => authedRequest<NotificationsResponse>('/notifications/read-all', { method: 'POST' }),
    onSuccess: (data) => client.setQueryData(notificationsKey, data),
  });
}

/** After a password reset the server marks the matching requests read – refresh the bell. */
export function useRefreshNotifications() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: notificationsKey });
}
