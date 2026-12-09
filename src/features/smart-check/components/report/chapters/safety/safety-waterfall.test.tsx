import { screen } from '@testing-library/react';
import en from '@/i18n/locales/en/smartCheck.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { FREIDORF_REPORT_RESULT } from '@/test/factories/smart-check-report';
import { renderWithProviders } from '@/test/render';
import { parseReportResult } from '../../../../report.utils';
import { safetyBreakdown } from '../../../../safety.utils';
import { SafetyWaterfall } from './safety-waterfall';

const NIGHT_STEPS = [
  { key: 'start', points: 50 },
  { key: 'night_offset', points: -3 },
  { key: 'shop', points: 2 },
  { key: 'park', points: -6 },
  { key: 'isolated_passage', points: -2 },
  { key: 'far_types', points: -1 },
];

function nightBreakdown(version: 1 | 2) {
  const raw = FREIDORF_REPORT_RESULT.safety as { address: { night: object } };
  const safety =
    version === 1
      ? raw
      : {
          ...raw,
          address: { ...raw.address, night: { ...raw.address.night, waterfall: NIGHT_STEPS } },
          schema_version: 2,
          address_day: 58,
          address_night: 40,
        };
  const parsed = parseReportResult({ ...FREIDORF_REPORT_RESULT, safety })?.sections.safety;
  if (!parsed) throw new Error('safety does not parse');
  return safetyBreakdown(parsed, 'night');
}

async function renderNight(version: 1 | 2, locale: 'ro' | 'en' = 'ro') {
  await renderWithProviders(
    <SafetyWaterfall
      breakdown={nightBreakdown(version)}
      when="night"
      focusedType={null}
      onFocusType={() => undefined}
    />,
    { locale },
  );
}

describe('SafetyWaterfall', () => {
  it.each([
    ['ro', ro],
    ['en', en],
  ] as const)('shows the v2 formula steps as plain rows in %s', async (locale, copy) => {
    const waterfall = copy.report.chapters.safety.waterfall;
    await renderNight(2, locale);

    expect(screen.getByText(waterfall.steps.night_offset)).toBeVisible();
    expect(screen.getByText(waterfall.steps.far_types)).toBeVisible();
    expect(screen.getByText('−3')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: new RegExp(waterfall.steps.night_offset) }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/−12/)).toBeVisible();
    const combined = waterfall.farCombined.split('{{list}}')[1] ?? '';
    expect(screen.getByText(combined, { exact: false })).toBeVisible();
  });

  it('keeps the v1 note that far features do not change the score', async () => {
    await renderNight(1);

    const waterfall = ro.report.chapters.safety.waterfall;
    expect(screen.queryByText(waterfall.steps.far_types)).not.toBeInTheDocument();
    const note = waterfall.far.split('{{list}}')[1] ?? '';
    expect(screen.getByText(note, { exact: false })).toBeVisible();
  });
});
