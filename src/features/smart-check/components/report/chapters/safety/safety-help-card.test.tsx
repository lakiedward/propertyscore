import { screen, within } from '@testing-library/react';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { FREIDORF_REPORT_RESULT } from '@/test/factories/smart-check-report';
import { renderWithProviders } from '@/test/render';
import { parseReportResult } from '../../../../report.utils';
import { helpRows } from '../../../../safety.utils';
import { SafetyHelpCard } from './safety-help-card';

type HealthLayer = { key: string; minutes: number | null; mode: 'walk' | 'car' | null };
type Health = { layers: HealthLayer[] } & Record<string, unknown>;

const HELP = ro.report.chapters.safety.help;
const freidorfHealth = FREIDORF_REPORT_RESULT.health as Health;

const v1Health: Health = {
  ...freidorfHealth,
  layers: freidorfHealth.layers.map((layer) =>
    layer.key === 'h5' ? { ...layer, mode: 'walk' } : layer,
  ),
};

const DISTANCE_METHOD = { walk: 'pedestrian_routing', car: 'car_routing' } as const;

const v2Health = {
  status: 'scored',
  schema_version: 2,
  missing: v1Health.missing,
  layers: v1Health.layers.map((layer) => ({
    ...layer,
    distance_method: layer.mode === null ? null : DISTANCE_METHOD[layer.mode],
  })),
};

function minutes(count: number) {
  return HELP.minutes.replace('{{count}}', String(count));
}

async function helpListFor(health: unknown) {
  const result = parseReportResult({ ...FREIDORF_REPORT_RESULT, health });
  if (!result) throw new Error('report does not parse');
  await renderWithProviders(
    <SafetyHelpCard
      rows={helpRows(result)}
      addressTimes={result.sections.health?.schema_version === 2}
    />,
  );
  return screen.getByRole('list', { name: HELP.listLabel });
}

function rowOf(list: HTMLElement, title: string) {
  const row = within(list)
    .getAllByRole('listitem')
    .find((item) => within(item).queryByText(title));
  if (!row) throw new Error(`no help row for ${title}`);
  return row;
}

describe('SafetyHelpCard with the health section', () => {
  it.each([
    ['v1', v1Health],
    ['v2', v2Health],
  ])('shows the place, the minutes and the mode from health %s', async (_, health) => {
    const list = await helpListFor(health);

    const hospital = rowOf(list, HELP.h4);
    expect(
      within(hospital).getByText(
        'Spitalul Clinic Militar de Urgență „Dr. Victor Popescu” Timișoara',
      ),
    ).toBeVisible();
    expect(within(hospital).getByText(minutes(15))).toBeVisible();
    expect(within(hospital).getByText(HELP.car)).toBeVisible();

    const pharmacy = rowOf(list, HELP.h5);
    expect(within(pharmacy).getByText('Farmacia Vlad')).toBeVisible();
    expect(within(pharmacy).getByText(minutes(7))).toBeVisible();
    expect(within(pharmacy).getByText(HELP.walk.replace('{{minutes}}', minutes(7)))).toBeVisible();
  });

  it.each([
    ['v1', v1Health, 0],
    ['v2', v2Health, 1],
  ] as const)('formats zero pharmacy minutes for health %s', async (_, health, shown) => {
    const list = await helpListFor({
      ...health,
      layers: health.layers.map((layer) => (layer.key === 'h5' ? { ...layer, minutes: 0 } : layer)),
    });

    const pharmacy = within(rowOf(list, HELP.h5));
    expect(pharmacy.getByText(minutes(shown))).toBeVisible();
    expect(pharmacy.getByText(HELP.walk.replace('{{minutes}}', minutes(shown)))).toBeVisible();
  });
});
