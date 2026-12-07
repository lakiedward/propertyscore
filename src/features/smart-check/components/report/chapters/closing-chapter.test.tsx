import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import en from '@/i18n/locales/en/smartCheck.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { signedInAs } from '@/test/factories/auth';
import { buildProfile } from '@/test/factories/profile';
import { buildReportRow, FREIDORF_REPORT_RESULT } from '@/test/factories/smart-check-report';
import { SEEDED_REPORT } from '@/test/msw/handlers/smart-check';
import { server } from '@/test/msw/server';
import { supabaseUrl } from '@/test/msw/supabase-url';
import { renderAppRoute } from '@/test/render';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const DECLARED = {
  declared_rooms: 3,
  declared_area_m2: 72,
  declared_floor: 0,
  declared_building_floors: 8,
  declared_has_elevator: false,
  declared_construction_year: 1978,
};

const WITHOUT_DETAILS_RESULT = {
  ...FREIDORF_REPORT_RESULT,
  questions: null,
  seismic: Object.assign({}, FREIDORF_REPORT_RESULT.seismic, {
    building: null,
    question_codes: [],
  }),
};

async function renderReport(row: ReturnType<typeof buildReportRow>, locale: 'ro' | 'en' = 'ro') {
  server.use(
    http.get(supabaseUrl('/rest/v1/online_reports'), () => HttpResponse.json([row])),
    http.get(supabaseUrl('/rest/v1/profiles'), () => HttpResponse.json(buildProfile({ locale }))),
  );
  return renderAppRoute(`/check/result/${row.id}?chapter=safety`, { auth: signedInAs(), locale });
}

describe('ClosingChapter', { timeout: 20_000 }, () => {
  it('shows the next step and the method', async () => {
    await renderAppRoute(`/check/result/${SEEDED_REPORT.id}?chapter=safety`, {
      auth: signedInAs(),
    });

    expect(
      await screen.findByRole('heading', { level: 2, name: ro.report.chapters.closing.next.title }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: ro.report.chapters.closing.method.title }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Verifică altă adresă')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Programează inspecția/ })).not.toHaveLength(0);
  });

  it.each([
    { locale: 'ro' as const, copy: ro, floor: 'parter', elevator: 'Nu' },
    { locale: 'en' as const, copy: en, floor: 'ground floor', elevator: 'No' },
  ])(
    'shows the viewing questions, the building and the declared answers in $locale',
    async ({ locale, copy, floor, elevator }) => {
      const closing = copy.report.chapters.closing;
      await renderReport(buildReportRow(DECLARED), locale);

      const questions = within(
        await screen.findByRole('region', { name: closing.questions.title }),
      );
      expect(questions.getByText(closing.questions.items.bedroom_facade_side)).toBeVisible();
      expect(questions.getByText(closing.questions.items.stairs_without_elevator)).toBeVisible();
      expect(
        questions.getByText(closing.questions.items.consolidation_and_expertise),
      ).toBeVisible();
      expect(
        questions.getByRole('button', {
          name: closing.questions.openTopic.replace('{{topic}}', closing.questions.topics.noise),
        }),
      ).toBeVisible();
      expect(
        questions.getByRole('link', {
          name: closing.questions.openBuilding,
        }),
      ).toHaveAttribute('href', '#report-closing-building');

      const building = within(await screen.findByRole('region', { name: closing.building.title }));
      expect(building.getByText(closing.building.year.replace('{{year}}', '1978'))).toBeVisible();
      expect(
        building.getByText(
          closing.building.period.replace('{{period}}', closing.building.periods.p100_1978.name),
        ),
      ).toBeVisible();
      expect(building.getByText(closing.building.periods.p100_1978.check)).toBeVisible();

      const declared = within(await screen.findByRole('region', { name: closing.declared.title }));
      expect(declared.getByText(floor)).toBeVisible();
      expect(declared.getByText(elevator)).toBeVisible();
      expect(declared.getByText('72 m²')).toBeVisible();
      expect(declared.queryByText(closing.declared.notDeclared)).not.toBeInTheDocument();

      expect(screen.getByText(/formula v3/)).toBeVisible();
    },
  );

  it('opens the chapter a viewing question belongs to', async () => {
    const closing = ro.report.chapters.closing;
    const { user, router } = await renderReport(buildReportRow(DECLARED));

    await user.click(
      await screen.findByRole('button', {
        name: closing.questions.openTopic.replace('{{topic}}', closing.questions.topics.noise),
      }),
    );

    expect(router.state.location.search).toEqual(expect.objectContaining({ chapter: 'noise' }));
  });

  it('says plainly what is not declared and what is unknown', async () => {
    const closing = ro.report.chapters.closing;
    await renderReport(buildReportRow({ result: WITHOUT_DETAILS_RESULT }));

    const questions = within(await screen.findByRole('region', { name: closing.questions.title }));
    expect(questions.getByText(closing.questions.empty)).toBeVisible();
    expect(screen.getByText(closing.building.unknownYear)).toBeVisible();
    expect(screen.getByText(closing.declared.none)).toBeVisible();
    expect(screen.getByText(closing.building.notTheBuilding)).toBeVisible();
  });

  it('marks each missing answer as not declared', async () => {
    const closing = ro.report.chapters.closing;
    await renderReport(buildReportRow({ declared_area_m2: 54 }));

    const declared = within(await screen.findByRole('region', { name: closing.declared.title }));
    expect(declared.getByText('54 m²')).toBeVisible();
    expect(declared.getAllByText(closing.declared.notDeclared)).toHaveLength(5);
  });

  it('does not call a report without a floor area undeclared when other details are', async () => {
    await renderReport(buildReportRow({ declared_rooms: 3 }));

    expect(await screen.findByText(ro.report.frame.hero.declaredSome)).toBeVisible();
    expect(screen.queryByText(ro.report.frame.hero.noDetails)).not.toBeInTheDocument();
  });

  it('says no details were declared when none were', async () => {
    await renderReport(buildReportRow());

    expect(await screen.findByText(ro.report.frame.hero.noDetails)).toBeVisible();
  });
});
