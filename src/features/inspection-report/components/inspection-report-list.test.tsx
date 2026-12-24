import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import roCommon from '@/i18n/locales/ro/common.json';
import ro from '@/i18n/locales/ro/inspectionReport.json';
import { signedInAs } from '@/test/factories/auth';
import { buildMyInspection } from '@/test/factories/my-inspection';
import { SEEDED_REPORT } from '@/test/msw/handlers/smart-check';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

const MY_INSPECTIONS = supabaseUrl('/rest/v1/rpc/my_inspections');

describe('InspectionReportList', { timeout: 20_000 }, () => {
  it('lists only the approved inspections, above the Smart Check reports', async () => {
    const ready = buildMyInspection({ status: 'book_ready', address_text: 'Str. Gata 1' });
    const waiting = buildMyInspection({ status: 'completed', address_text: 'Str. Verificare 2' });
    server.use(http.post(MY_INSPECTIONS, () => HttpResponse.json([ready, waiting])));
    await renderAppRoute('/account/reports', { auth: signedInAs() });

    const section = await screen.findByRole('region', { name: ro.list.title });
    expect(within(section).getAllByRole('link')).toHaveLength(1);
    expect(within(section).getByRole('link', { name: /Str\. Gata 1/u })).toHaveAttribute(
      'href',
      `/account/inspections/${ready.id}`,
    );
    expect(screen.getByRole('article', { name: SEEDED_REPORT.address_text })).toBeInTheDocument();
  });

  it('keeps the Smart Check reports and offers a retry when the inspections fail', async () => {
    let isBroken = true;
    server.use(
      http.post(MY_INSPECTIONS, () =>
        isBroken
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json([buildMyInspection({ status: 'book_ready' })]),
      ),
    );
    const { user } = await renderAppRoute('/account/reports', { auth: signedInAs() });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(ro.list.error);
    expect(screen.getByRole('article', { name: SEEDED_REPORT.address_text })).toBeInTheDocument();
    isBroken = false;
    await user.click(within(alert).getByRole('button', { name: roCommon.actions.retry }));
    expect(await screen.findByRole('region', { name: ro.list.title })).toBeInTheDocument();
  });
});
