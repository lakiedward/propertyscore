import { QueryClient, QueryClientProvider, type QueryKey } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { inspectionReviewQueries } from '@/features/inspection-review';
import { useBlockUser, useRemoveInspector, useSetInspector, useUnblockUser } from './staff.queries';

const USER_ID = 'a0000000-0000-4000-8000-000000000001';

describe('staff mutations', () => {
  it.each([
    [
      'set_inspector',
      () => {
        const { mutateAsync } = useSetInspector();
        return () => mutateAsync({ userId: USER_ID, cityId: 'c1' });
      },
    ],
    [
      'remove_inspector',
      () => {
        const { mutateAsync } = useRemoveInspector();
        return () => mutateAsync(USER_ID);
      },
    ],
    [
      'block_user',
      () => {
        const { mutateAsync } = useBlockUser();
        return () => mutateAsync({ userId: USER_ID, reason: 'Spam' });
      },
    ],
    [
      'unblock_user',
      () => {
        const { mutateAsync } = useUnblockUser();
        return () => mutateAsync(USER_ID);
      },
    ],
  ] as const)('refreshes the inspection reviews after %s', async (_name, useAction) => {
    const queryClient = new QueryClient();
    const keys: QueryKey[] = [
      inspectionReviewQueries.detail('i1').queryKey,
      inspectionReviewQueries.list('changes_requested').queryKey,
    ];
    keys.forEach((key) => queryClient.setQueryData(key, {}));
    const { result } = renderHook(useAction, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });

    await act(() => result.current());

    expect(keys.map((key) => queryClient.getQueryState(key)?.isInvalidated)).toEqual([true, true]);
  });
});
