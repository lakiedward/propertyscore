import { screen, within } from '@testing-library/react';
import { http } from 'msw';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/inspectionReview.json';
import { signedInAs } from '@/test/factories/auth';
import { buildReviewListItem } from '@/test/factories/inspection-review';
import { reviewListHandlers } from '@/test/msw/handlers/inspection-review';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

describe('InspectionReviewsPage', { timeout: 20_000 }, () => {
  it('lists the inspections to review with the score, the problems and the N/A count', async () => {
    server.use(
      ...reviewListHandlers([buildReviewListItem({ resubmitted_at: '2026-12-21T10:00:00Z' })]),
    );
    await renderAppRoute('/admin/inspections', { auth: signedInAs('admin') });

    const row = await screen.findByRole('link', { name: /#1001/u });
    expect(row).toHaveTextContent('8,5');
    expect(row).toHaveTextContent('1 problemă');
    expect(row).toHaveTextContent('2 N/A');
    expect(row).toHaveTextContent(/retrimisă/u);
    expect(row).toHaveAttribute(
      'href',
      '/admin/inspections/d1000000-0000-4000-8000-000000000001?tab=submitted',
    );
  });

  it('marks only the requests left with an inactive inspector', async () => {
    server.use(
      ...reviewListHandlers([
        buildReviewListItem({
          id: 'd1',
          number: 2001,
          review_status: 'changes_requested',
          is_inspector_active: false,
        }),
        buildReviewListItem({ id: 'd2', number: 2002, review_status: 'changes_requested' }),
      ]),
    );
    await renderAppRoute('/admin/inspections?tab=changes_requested', {
      auth: signedInAs('admin'),
    });

    expect(await screen.findByRole('link', { name: /#2001/u })).toHaveTextContent(
      ro.list.inactiveInspector,
    );
    expect(screen.getByRole('link', { name: /#2002/u })).not.toHaveTextContent(
      ro.list.inactiveInspector,
    );
  });

  it('keeps the tab in the address and shows its empty state', async () => {
    server.use(...reviewListHandlers());
    const { user, router } = await renderAppRoute('/admin/inspections', {
      auth: signedInAs('admin'),
    });

    await user.click(await screen.findByRole('tab', { name: new RegExp(ro.tabs.approved, 'u') }));

    expect(await screen.findByText(ro.list.empty.approved.title)).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ tab: 'approved' });
  });

  it('loads the next page of a long list', async () => {
    const items = Array.from({ length: 21 }, (_, index) =>
      buildReviewListItem({ id: `d${String(index)}`, number: 2000 + index }),
    );
    server.use(...reviewListHandlers(items));
    const { user } = await renderAppRoute('/admin/inspections', { auth: signedInAs('admin') });

    const list = await screen.findByRole('list', { name: ro.tabs.submitted });
    expect(within(list).getAllByRole('link')).toHaveLength(20);
    await user.click(screen.getByRole('button', { name: ro.list.more }));

    expect(await screen.findByRole('link', { name: /#2020/u })).toBeInTheDocument();
  });

  it('shows an error, not an empty list, when the list cannot load', async () => {
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/admin_inspection_reviews'), () =>
        postgrestErrorResponse('XX000', 'boom', 500),
      ),
      ...reviewListHandlers(),
    );
    await renderAppRoute('/admin/inspections', { auth: signedInAs('admin') });

    expect(await screen.findByText(roCommon.pages.error.title)).toBeInTheDocument();
    expect(screen.queryByText(ro.list.empty.submitted.title)).not.toBeInTheDocument();
  });
});
