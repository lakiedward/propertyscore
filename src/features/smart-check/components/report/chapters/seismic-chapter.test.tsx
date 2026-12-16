import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import en from '@/i18n/locales/en/smartCheck.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { signedInAs } from '@/test/factories/auth';
import { buildReportRow, FREIDORF_REPORT_RESULT } from '@/test/factories/smart-check-report';
import { SEEDED_REPORT } from '@/test/msw/handlers/smart-check';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';
import avrig from '../../../../../../worker/src/report-pdf/fixtures/seismic-vrancea-avrig.json';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const copy = ro.report.chapters.seismic;

function avrigReport(withVrancea: boolean) {
  const seismic = FREIDORF_REPORT_RESULT.seismic as Record<string, unknown>;
  return buildReportRow({
    address_text: avrig.address_text,
    latitude: avrig.latitude,
    longitude: avrig.longitude,
    result: {
      ...FREIDORF_REPORT_RESULT,
      city: avrig.city,
      seismic: {
        ...seismic,
        ag_g: avrig.ag_g,
        level: avrig.level,
        building: null,
        earthquakes: avrig.earthquakes,
        ...(withVrancea ? { vrancea: avrig.vrancea } : {}),
      },
    },
  });
}

async function openSeismic(withVrancea: boolean) {
  const report = avrigReport(withVrancea);
  server.use(http.get(supabaseUrl('/rest/v1/online_reports'), () => HttpResponse.json([report])));
  await renderAppRoute(`/check/result/${report.id}?chapter=seismic`, { auth: signedInAs() });
}

describe('SeismicChapter', { timeout: 20_000 }, () => {
  it('shows the strongest earthquakes, the conclusion and the nine-city scale', async () => {
    await renderAppRoute(`/check/result/${SEEDED_REPORT.id}?chapter=seismic`, {
      auth: signedInAs(),
    });

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: copy.headline.nearModerate,
      }),
    ).toBeInTheDocument();
    const list = screen.getByRole('list', { name: copy.list.label });
    expect(within(list).getAllByRole('listitem')).toHaveLength(6);
    expect(screen.queryByRole('list', { name: copy.vrancea.label })).not.toBeInTheDocument();
    expect(screen.getByText(copy.conclusion.moderate.title)).toBeInTheDocument();
    expect(screen.getByText(/Anul declarat al construcției: 1978/)).toBeInTheDocument();
    expect(screen.getByText(/P100-78, P100-81 și P100-90/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: copy.scale.track })).toBeInTheDocument();
  });

  it('leads with the Vrancea earthquakes for Strada Avrig 62 and keeps the nearby list below', async () => {
    await openSeismic(true);

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Cel mai puternic cutremur din Vrancea: 7,7, în 1940, la circa 140 km',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Cutremurele mari vin din Vrancea, de la 120–160 km distanță și de la 90–150 km adâncime. Ultimul de cel puțin 5: 5,3, pe 18 noiembrie 2026.',
      ),
    ).toBeInTheDocument();
    const vrancea = within(screen.getByRole('list', { name: copy.vrancea.label }));
    const rows = vrancea.getAllByRole('listitem').map((row) => row.textContent);
    expect(rows).toHaveLength(5);
    expect(rows[1]).toMatch(/4 martie 1977.*lângă Spulber · la 94 km adâncime.*156/);
    expect(rows[4]).toMatch(
      /18 noiembrie 2026.*cel mai recent · lângă Comandău · la 127 km adâncime/,
    );
    expect(
      screen.getByRole('heading', { level: 3, name: 'În jur, sub 60 km' }),
    ).toBeInTheDocument();
    const nearby = within(screen.getByRole('list', { name: copy.list.label }));
    const nearbyRows = nearby.getAllByRole('listitem').map((row) => row.textContent);
    expect(nearbyRows.find((row) => row.includes('26 ianuarie 2008'))).not.toMatch(/adâncime/);
    expect(nearby.getAllByRole('listitem')[0]?.textContent).toMatch(
      /29 august 2013.*la 9 km adâncime/,
    );
    expect(screen.getByText(/din 1900 încoace, magnitudine de cel puțin 3,5/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Vrancea: catalogul USGS, din 1900 încoace, magnitudine de cel puțin 5, focar la cel puțin 60 km adâncime, citite pe 16 decembrie 2026.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/din cauza cutremurelor mari din Vrancea, aflată la circa 140 km\./),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('img', { name: 'Cutremur de magnitudine 3,8, în 2011' }),
    ).toBeInTheDocument();
  });

  it('keeps the nearby headline of an older report without the Vrancea block', async () => {
    await openSeismic(false);

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Cel mai puternic cutremur din jur: 4,0, în 2013',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: copy.vrancea.label })).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: /Cele mai puternice cutremure/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Spre Vrancea/ })).not.toBeInTheDocument();
    expect(screen.getByText(copy.conclusion.high.body)).toBeInTheDocument();
    expect(screen.queryByText(/din cauza cutremurelor mari din Vrancea/)).not.toBeInTheDocument();
  });

  it('has every Vrancea text in English too', () => {
    expect(Object.keys(en.report.chapters.seismic.vrancea)).toEqual(Object.keys(copy.vrancea));
    expect(en.report.chapters.seismic.vrancea.title).toBe('The major earthquakes from Vrancea');
  });
});
