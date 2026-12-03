import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateUserInput,
  ManagedUser,
  TemporaryPasswordResponse,
  UpdateUserInput,
  UserAuditPage,
  UserRole,
} from '@galgalook/shared';
import { authedRequest } from '../auth/session.ts';

/** User management API (physio manager and management only – enforced by the server). */

export interface UserFilters {
  q?: string;
  role?: UserRole;
  status: 'active' | 'inactive' | 'all';
}

const usersKey = ['users'] as const;
const auditKey = ['users', 'audit'] as const;

function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function useUsers(filters: UserFilters) {
  return useQuery({
    queryKey: [...usersKey, 'list', filters],
    queryFn: () => authedRequest<ManagedUser[]>(`/users${query({ q: filters.q, role: filters.role, status: filters.status })}`),
  });
}

export function useUserAudit(userId: string | undefined) {
  return useInfiniteQuery({
    queryKey: [...auditKey, userId ?? 'all'],
    queryFn: ({ pageParam }) => authedRequest<UserAuditPage>(`/users/audit${query({ userId, before: pageParam })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Every change refreshes the list and the log. */
function useUserMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => client.invalidateQueries({ queryKey: usersKey }),
  });
}

export const useCreateUser = () =>
  useUserMutation((input: CreateUserInput) => authedRequest<TemporaryPasswordResponse>('/users', { method: 'POST', body: input }));

export const useUpdateUser = () =>
  useUserMutation(({ id, ...input }: UpdateUserInput & { id: string }) =>
    authedRequest<ManagedUser>(`/users/${id}`, { method: 'PATCH', body: input }),
  );

export const useSetUserActive = () =>
  useUserMutation(({ id, active }: { id: string; active: boolean }) =>
    authedRequest<ManagedUser>(`/users/${id}/${active ? 'reactivate' : 'deactivate'}`, { method: 'POST' }),
  );

export const useResetPassword = () =>
  useUserMutation((id: string | { id: string; requestId?: string }) => {
    const { id: userId, requestId } = typeof id === 'string' ? { id, requestId: undefined } : id;
    return authedRequest<TemporaryPasswordResponse>(`/users/${userId}/reset-password`, { method: 'POST', body: requestId ? { requestId } : {} });
  });

/** "מחיקה" of a deactivated user (after the 4R review; the history keeps the name). */
export const useDeleteUser = () => useUserMutation((id: string) => authedRequest<{ ok: true }>(`/users/${id}/delete`, { method: 'POST' }));

export const useRevokeSessions = () =>
  useUserMutation((id: string) => authedRequest<{ sessionsEnded: number }>(`/users/${id}/revoke-sessions`, { method: 'POST' }));
