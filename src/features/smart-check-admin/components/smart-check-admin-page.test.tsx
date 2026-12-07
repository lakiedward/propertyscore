import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/staff.json';
import { buildAdminReport } from '@/test/factories/admin-report';
import { signedInAs } from '@/test/factories/auth';
import { postgrestErrorResponse } from '@/test/msw/postgrest-error';
import { adminReportsResponse } from '@/test/msw/handlers/smart-check-admin';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const copy = ro.smartCheck;

const FAILED = buildAdminReport({ number: 27 });
const STUCK = buildAdminReport({
  number: 18,
  status: 'generating',
  is_stuck: true,
  error_code: null,
  last_error_code: null,
  generation_attempts: 1,
  address_text: 'Bulevardul Take Ionescu 4, Timișoara',
});
const RETRYING = buildAdminReport({
  number: 41,
  status: 'queued',
  is_retrying: true,
  can_retry: false,
  error_code: null,
  generation_attempts: 1,
  address_text: 'Strada Paris 3, Timișoara',
});

function rowOf(number: number) {
  return screen.getByRole('row', { name: new RegExp(`#${String(number)}\\b`, 'u') });
}

function openLabel(number: number) {
  return copy.reports.open.replace('{{number}}', String(number));
}

describe('SmartCheckAdminPage', { timeout: 20_000 }, () => {
  it('lists the reports that need attention with their state, attempts and error', async () => {
    server.use(adminReportsResponse([FAILED, STUCK, RETRYING]));
    await renderAppRoute('/admin/smart-check', { auth: signedInAs('admin') });

    expect(await screen.findByRole('button', { name: openLabel(27) })).toBeVisible();
    expect(within(rowOf(27)).getByText(copy.reports.state.failed)).toBeVisible();
    expect(within(rowOf(27)).getByText('3/3')).toBeVisible();
    expect(within(rowOf(27)).getByText('upstream_unavailable')).toBeVisible();
    expect(within(rowOf(18)).getByText(copy.reports.state.stuck)).toBeVisible();
    expect(within(rowOf(41)).getByText(copy.reports.state.retrying)).toBeVisible();
    expect(
      screen
        .getAllByRole('link', { name: new RegExp(roCommon.panel.admin.nav.smartCheck, 'u') })
        .map((link) => link.getAttribute('href')),
    ).toContain('/admin/smart-check');
  });

  it('says plainly when nothing needs attention', async () => {
    await renderAppRoute('/admin/smart-check', { auth: signedInAs('admin') });

    expect(await screen.findByText(copy.reports.empty.attention)).toBeVisible();
  });

  it('asks for the chosen status and the search term', async () => {
    const requests: { p_status?: string; p_search?: string }[] = [];
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/admin_list_online_reports'), async ({ request }) => {
        requests.push((await request.json()) as { p_status?: string; p_search?: string });
        return HttpResponse.json([]);
      }),
    );
    const { user, router } = await renderAppRoute('/admin/smart-check', {
      auth: signedInAs('admin'),
    });

    await user.click(
      await screen.findByRole('button', {
        name: new RegExp(`^${copy.reports.filters.ready}`, 'u'),
      }),
    );
    await user.type(screen.getByRole('searchbox', { name: copy.reports.search.label }), 'Arieș');

    await waitFor(() => {
      expect(requests.at(-1)).toEqual(
        expect.objectContaining({ p_status: 'ready', p_search: 'Arieș' }),
      );
    });
    expect(router.state.location.search).toEqual(
      expect.objectContaining({ filter: 'ready', q: 'Arieș' }),
    );
    expect(requests[0]).toEqual(expect.objectContaining({ p_status: 'attention' }));
  });

  it('restarts a failed report after confirmation', async () => {
    let retried: unknown;
    server.use(
      adminReportsResponse([FAILED]),
      http.post(supabaseUrl('/rest/v1/rpc/admin_retry_online_report'), async ({ request }) => {
        retried = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await renderAppRoute('/admin/smart-check', { auth: signedInAs('admin') });

    await user.click(await screen.findByRole('button', { name: openLabel(27) }));
    const sheet = await screen.findByRole('dialog', {
      name: copy.reports.sheet.title.replace('{{number}}', '27'),
    });
    expect(
      within(sheet).getByRole('link', { name: copy.reports.sheet.openReport }),
    ).toHaveAttribute('href', `/check/result/${FAILED.id}`);
    await user.click(within(sheet).getByRole('button', { name: copy.reports.retry.action }));
    const confirm = await screen.findByRole('alertdialog', {
      name: copy.reports.retry.title.replace('{{number}}', '27'),
    });
    expect(within(confirm).getByText(copy.reports.retry.description)).toBeVisible();
    await user.click(within(confirm).getByRole('button', { name: copy.reports.retry.confirm }));

    expect(
      await screen.findByText(copy.reports.retry.done.replace('{{number}}', '27')),
    ).toBeVisible();
    expect(retried).toEqual({ p_report_id: FAILED.id });
  });

  it('explains when the report can no longer be restarted', async () => {
    server.use(
      adminReportsResponse([FAILED]),
      http.post(supabaseUrl('/rest/v1/rpc/admin_retry_online_report'), () =>
        postgrestErrorResponse('P0001', 'report_not_retryable', 400),
      ),
    );
    const { user } = await renderAppRoute('/admin/smart-check', { auth: signedInAs('admin') });

    await user.click(await screen.findByRole('button', { name: openLabel(27) }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: copy.reports.retry.action,
      }),
    );
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: copy.reports.retry.confirm }));

    expect(
      await within(confirm).findByText(roCommon.errors.reasons.report_not_retryable),
    ).toBeVisible();
  });

  it('offers no restart for a report that is already retrying', async () => {
    server.use(adminReportsResponse([RETRYING]));
    const { user } = await renderAppRoute('/admin/smart-check', { auth: signedInAs('admin') });

    await user.click(await screen.findByRole('button', { name: openLabel(41) }));

    const sheet = await screen.findByRole('dialog');
    expect(
      within(sheet).queryByRole('button', { name: copy.reports.retry.action }),
    ).not.toBeInTheDocument();
  });

  it('gives and removes free access by email', async () => {
    const calls: unknown[] = [];
    server.use(
      http.post(supabaseUrl('/rest/v1/rpc/list_smartcheck_unlimited_accounts'), () =>
        HttpResponse.json([
          {
            user_id: 'a0000000-0000-4000-8000-000000000002',
            email: 'emma.en@example.test',
            full_name: 'Emma English',
            granted_at: '2026-12-01T09:00:00.000Z',
          },
        ]),
      ),
      http.post(supabaseUrl('/rest/v1/rpc/set_smartcheck_unlimited'), async ({ request }) => {
        const body = (await request.json()) as { p_email: string };
        calls.push(body);
        return body.p_email === 'nobody@example.test'
          ? postgrestErrorResponse('P0001', 'account_not_found', 400)
          : HttpResponse.json('a0000000-0000-4000-8000-000000000001');
      }),
    );
    const { user } = await renderAppRoute('/admin/smart-check?tab=access', {
      auth: signedInAs('admin'),
    });

    const email = await screen.findByRole('textbox', { name: copy.access.grant.label });
    await user.type(email, 'nobody@example.test');
    await user.click(screen.getByRole('button', { name: copy.access.grant.action }));
    expect(await screen.findByText(roCommon.errors.reasons.account_not_found)).toBeVisible();

    await user.clear(email);
    await user.type(email, 'ana.ro@example.test');
    await user.click(screen.getByRole('button', { name: copy.access.grant.action }));
    expect(
      await screen.findByText(copy.access.grant.done.replace('{{email}}', 'ana.ro@example.test')),
    ).toBeVisible();

    await user.click(
      screen.getByRole('button', {
        name: copy.access.revoke.label.replace('{{email}}', 'emma.en@example.test'),
      }),
    );
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: copy.access.revoke.confirm }));

    await waitFor(() => {
      expect(calls).toEqual([
        { p_email: 'nobody@example.test', p_is_unlimited: true },
        { p_email: 'ana.ro@example.test', p_is_unlimited: true },
        { p_email: 'emma.en@example.test', p_is_unlimited: false },
      ]);
    });
  });
});
