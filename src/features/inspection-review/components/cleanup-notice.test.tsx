import { act, screen, waitFor } from '@testing-library/react';
import { focusManager } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import type { Locale } from '@/i18n/i18n';
import roCommon from '@/i18n/locales/ro/common.json';
import en from '@/i18n/locales/en/inspectionReview.json';
import ro from '@/i18n/locales/ro/inspectionReview.json';
import { signedInAs } from '@/test/factories/auth';
import { cleanupStatusHandler, reviewListHandlers } from '@/test/msw/handlers/inspection-review';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const STATUS_URL = supabaseUrl('/rest/v1/rpc/admin_unused_inspection_file_status');

const failingStatus = () =>
  http.post(STATUS_URL, () => postgrestErrorResponse('XX000', 'boom', 500));

async function openPage(status: Parameters<typeof cleanupStatusHandler>[0], locale: Locale = 'ro') {
  server.use(cleanupStatusHandler(status), ...reviewListHandlers());
  const view = await renderAppRoute('/admin/inspections', { auth: signedInAs('admin'), locale });
  await screen.findByRole('link', { name: /#1001/u });
  return view;
}

function returnToWindow() {
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

describe('CleanupNotice', { timeout: 20_000 }, () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it('says since when the deletion is off, on the Bucharest date', async () => {
    await openPage({ is_paused: true, switched_at: '2026-12-20T22:30:00.000Z' });

    expect(await screen.findByText(ro.cleanup.paused.title)).toBeInTheDocument();
    expect(screen.getByText(/oprit-o pe 21 decembrie 2026\./u)).toBeInTheDocument();
    expect(screen.queryByText(ro.cleanup.overdue.title)).not.toBeInTheDocument();
  });

  it.each([
    ['ro', 1, ro.cleanup.overdue.files_one],
    ['ro', 5, ro.cleanup.overdue.files_few.replace('{{count}}', '5')],
    ['ro', 23, ro.cleanup.overdue.files_other.replace('{{count}}', '23')],
    ['ro', 999, ro.cleanup.overdue.files_other.replace('{{count}}', '999')],
    ['ro', 1000, ro.cleanup.overdue.limit],
    ['en', 1, en.cleanup.overdue.files_one],
    ['en', 5, en.cleanup.overdue.files_other.replace('{{count}}', '5')],
    ['en', 1000, en.cleanup.overdue.limit],
  ] as const)('warns in %s about %i late files', async (locale, count, text) => {
    await openPage({ overdue_count: count }, locale);

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it.each([
    ['everything is on time', {}],
    ['the server gives no row', undefined],
  ])('stays silent when %s', async (_name, status) => {
    const { queryClient } = await openPage(status);
    await waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });

    expect(screen.queryByText(ro.cleanup.paused.title)).not.toBeInTheDocument();
    expect(screen.queryByText(ro.cleanup.overdue.title)).not.toBeInTheDocument();
    expect(screen.queryByText(ro.cleanup.failed)).not.toBeInTheDocument();
  });

  it('stays on every tab', async () => {
    const { user } = await openPage({ overdue_count: 3 });
    await user.click(screen.getByRole('tab', { name: new RegExp(ro.tabs.approved, 'u') }));

    expect(await screen.findByText(ro.list.empty.approved.title)).toBeInTheDocument();
    expect(screen.getByText(ro.cleanup.overdue.title)).toBeInTheDocument();
  });

  it('keeps the list and checks again only this when the reading fails', async () => {
    server.use(failingStatus(), ...reviewListHandlers());
    const { user } = await renderAppRoute('/admin/inspections', { auth: signedInAs('admin') });

    expect(await screen.findByText(ro.cleanup.failed)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /#1001/u })).toBeInTheDocument();

    let listReads = 0;
    server.use(
      http.post(STATUS_URL, async () => {
        await delay(100);
        return HttpResponse.json([
          { is_paused: false, switched_at: '2026-12-20T09:00:00.000Z', overdue_count: 2 },
        ]);
      }),
      http.post(supabaseUrl('/rest/v1/rpc/admin_inspection_reviews'), () => {
        listReads += 1;
        return HttpResponse.json([]);
      }),
    );
    await user.click(screen.getByRole('button', { name: roCommon.actions.retry }));

    expect(screen.getByRole('button', { name: roCommon.actions.retry })).toBeDisabled();
    expect(screen.getByText(ro.cleanup.failed)).toBeInTheDocument();
    expect(await screen.findByText(ro.cleanup.overdue.title)).toBeInTheDocument();
    expect(screen.queryByText(ro.cleanup.failed)).not.toBeInTheDocument();
    expect(listReads).toBe(0);
  });

  it('keeps the known warning when a later check fails, and reads again on return', async () => {
    await openPage({ overdue_count: 4 });
    expect(await screen.findByText(ro.cleanup.overdue.title)).toBeInTheDocument();

    server.use(failingStatus());
    returnToWindow();
    const failed = await screen.findByText(ro.cleanup.failed);
    const warning = screen.getByText(ro.cleanup.overdue.title);
    expect(warning.compareDocumentPosition(failed)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    server.use(cleanupStatusHandler({}));
    returnToWindow();
    await waitFor(() => {
      expect(screen.queryByText(ro.cleanup.overdue.title)).not.toBeInTheDocument();
    });
    expect(screen.queryByText(ro.cleanup.failed)).not.toBeInTheDocument();
  });
});
