import { act, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { signedInAs } from '@/test/factories/auth';
import { buildCheckOrder, buildReportRow } from '@/test/factories/smart-check-report';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const MINUTE_MS = 60_000;

function serveReport(
  status: () => 'queued' | 'generating' | 'ready' | 'failed',
  lastErrorCode: string | null = null,
) {
  const report = buildReportRow({ status: 'generating', last_error_code: lastErrorCode });
  const requests: string[] = [];
  server.use(
    http.get(supabaseUrl('/rest/v1/online_reports'), () => {
      const current = status();
      requests.push(current);
      return HttpResponse.json([{ ...report, status: current }]);
    }),
  );
  return { report, requests };
}

async function renderWaiting(reportId: string) {
  const { address, latitude, longitude } = buildCheckOrder();
  const search = new URLSearchParams({
    step: 'done',
    report: reportId,
    address,
    lat: String(latitude),
    lng: String(longitude),
  });
  return renderAppRoute(`/check?${search.toString()}`, { auth: signedInAs('user') });
}

async function waitMinutes(minutes: number) {
  for (let minute = 0; minute < minutes; minute += 1) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(MINUTE_MS);
    });
  }
}

describe('CheckGeneratingStep', { timeout: 30_000 }, () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('promises a realistic wait instead of under a minute', async () => {
    const { report } = serveReport(() => 'generating');

    await renderWaiting(report.id);

    expect(
      await screen.findByText(
        ro.check.done.description.replace('{{address}}', report.address_text),
      ),
    ).toBeVisible();
    expect(screen.getByRole('main')).not.toHaveTextContent(/sub un minut|mai puțin de un minut/u);
  });

  it('says it is retrying automatically when a queued report failed an attempt', async () => {
    const { report } = serveReport(() => 'queued', 'upstream_unavailable');

    await renderWaiting(report.id);

    expect(await screen.findByText(ro.check.done.retrying)).toBeVisible();
    expect(screen.queryByText(ro.check.done.queued)).not.toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveTextContent('upstream_unavailable');
  });

  it('offers My reports and contact instead of ordering a duplicate when the report failed', async () => {
    const { report } = serveReport(() => 'failed', 'upstream_unavailable');

    await renderWaiting(report.id);

    expect(await screen.findByText(ro.check.done.failedDescription)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Încearcă din nou/u })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: ro.check.done.myReports })).toHaveAttribute(
      'href',
      '/account/reports',
    );
    expect(screen.getByRole('link', { name: ro.check.done.contact })).toHaveAttribute(
      'href',
      `mailto:${roCommon.site.footer.email}`,
    );
  });

  it('keeps checking after 15 minutes and opens a report that is ready at 16 minutes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let ready = false;
    const { report } = serveReport(() => (ready ? 'ready' : 'generating'));
    const { router } = await renderWaiting(report.id);

    await waitMinutes(5);
    expect(await screen.findByText(ro.check.done.slow)).toBeVisible();

    await waitMinutes(11);
    expect(router.state.location.pathname).toBe('/check');
    ready = true;

    await waitMinutes(1);

    expect(router.state.location.pathname).toBe(`/check/result/${report.id}`);
  });

  it('stops checking after 30 minutes and points to My reports', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { report, requests } = serveReport(() => 'generating');
    await renderWaiting(report.id);

    await waitMinutes(30);
    expect(await screen.findByText(ro.check.done.stopped)).toBeVisible();
    expect(
      screen.getByText(
        ro.check.done.stoppedDescription.replace('{{address}}', report.address_text),
      ),
    ).toBeVisible();
    expect(screen.getByRole('main')).not.toHaveTextContent('Pagina se actualizează singură');
    expect(screen.getByRole('link', { name: ro.check.done.myReports })).toHaveAttribute(
      'href',
      '/account/reports',
    );
    const checksAtStop = requests.length;

    await waitMinutes(10);

    expect(requests).toHaveLength(checksAtStop);
  });

  it('checks once more at 30 minutes and opens a report that became ready just before', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let ready = false;
    const { report } = serveReport(() => (ready ? 'ready' : 'generating'));
    const { router } = await renderWaiting(report.id);

    await waitMinutes(29);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(router.state.location.pathname).toBe('/check');
    ready = true;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });

    expect(router.state.location.pathname).toBe(`/check/result/${report.id}`);
  });

  it('checks less often after 15 minutes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { report, requests } = serveReport(() => 'generating');
    await renderWaiting(report.id);

    await waitMinutes(15);
    const checksAt15 = requests.length;
    await waitMinutes(5);

    expect(requests.length - checksAt15).toBeLessThanOrEqual(11);
    expect(requests.length - checksAt15).toBeGreaterThanOrEqual(9);
  });
});
