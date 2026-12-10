import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import en from '@/i18n/locales/en/smartCheck.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { signedInAs } from '@/test/factories/auth';
import { buildProfile } from '@/test/factories/profile';
import {
  CORESSI_PARKS,
  buildCoressiResult,
  buildReportRow,
} from '@/test/factories/smart-check-report';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const strings = { ro, en } as const;
const GREEN_RO = 'În zonă e puțin verde în total, dar ai Parcul Gheorghe Țițeica la 1 min pe jos.';

async function openReport(result: Record<string, unknown>, locale: 'ro' | 'en' = 'ro') {
  const row = buildReportRow({ overall_score: 61, result });
  server.use(
    http.get(supabaseUrl('/rest/v1/online_reports'), () => HttpResponse.json([row])),
    http.get(supabaseUrl('/rest/v1/profiles'), () => HttpResponse.json(buildProfile({ locale }))),
  );
  await renderAppRoute(`/check/result/${row.id}`, { auth: signedInAs(), locale });
  await screen.findByRole('heading', { level: 1, name: row.address_text });
  const [title] = within(screen.getByRole('tabpanel')).getAllByRole('heading', { level: 2 });
  if (!title) throw new Error('the summary chapter has no title');
  return { title, hero: strings[locale].report.frame.hero };
}

function leadEndingWith(text: string) {
  return screen.getByText((content) => content.endsWith(text));
}

const [titeica, ...otherParks] = CORESSI_PARKS;
if (!titeica) throw new Error('fixture has no nearby park');

describe('Weak point with a park next to the address', { timeout: 20_000 }, () => {
  it.each([
    {
      locale: 'ro',
      weak: 'Punctul slab e transportul public.',
      green: GREEN_RO,
      title: /, cu un singur punct slab: transportul public$/,
      greenWeak: 'spațiile verzi',
    },
    {
      locale: 'en',
      weak: 'Its weak point is public transport.',
      green:
        'There is little green space in the area overall, but Parcul Gheorghe Țițeica is 1 min away on foot.',
      title: /, with a single weak point: public transport$/,
      greenWeak: 'green space',
    },
  ] as const)(
    'names the next score below 55 and the nearby park in $locale',
    async ({ locale, weak, green, title: titleText, greenWeak }) => {
      const { title, hero } = await openReport(buildCoressiResult(), locale);

      const lead = leadEndingWith(` ${weak} ${green}`);
      expect(lead.textContent).not.toContain(hero.leadWeak.replace('{{weak}}', greenWeak));
      expect(title).toHaveTextContent(titleText);
      expect(title.textContent).not.toContain(greenWeak);
      expect(
        screen.getByLabelText(hero.zoneScoreLabel.replace('{{score}}', '61')),
      ).toBeInTheDocument();
    },
  );

  it('drops the weak point when green was the only low score, without saying none is weak', async () => {
    const { title, hero } = await openReport(
      buildCoressiResult({ scores: { safety: 60, accessibility: 60 } }),
    );

    const lead = leadEndingWith(GREEN_RO);
    expect(lead.textContent).not.toContain(hero.leadNoWeak);
    expect(lead.textContent).not.toContain('Punctul slab');
    expect(title.textContent).not.toContain('punct slab');
  });

  it('keeps green as the weak point when the nearest park is 301 m away', async () => {
    const { title } = await openReport(
      buildCoressiResult({
        parks: [{ ...titeica, walk_m: 301, walk_seconds: 230 }, ...otherParks],
      }),
    );

    expect(leadEndingWith('Punctul slab e spațiile verzi.')).toBeInTheDocument();
    expect(screen.queryByText(/În zonă e puțin verde/)).not.toBeInTheDocument();
    expect(title).toHaveTextContent(/cu un singur punct slab: spațiile verzi$/);
  });

  it('keeps a lower score as the weak point and adds no green sentence', async () => {
    const { title } = await openReport(buildCoressiResult({ scores: { accessibility: 10 } }));

    expect(leadEndingWith('Punctul slab e transportul public.')).toBeInTheDocument();
    expect(screen.queryByText(/În zonă e puțin verde/)).not.toBeInTheDocument();
    expect(title).toHaveTextContent(/cu un singur punct slab: transportul public$/);
  });

  it('keeps the old wording when green has no data', async () => {
    const { title } = await openReport({
      ...buildCoressiResult(),
      green: { status: 'no_data' },
    });

    expect(leadEndingWith('Punctul slab e spațiile verzi.')).toBeInTheDocument();
    expect(screen.queryByText(/În zonă e puțin verde/)).not.toBeInTheDocument();
    expect(title).toHaveTextContent(/cu un singur punct slab: spațiile verzi$/);
  });
});
