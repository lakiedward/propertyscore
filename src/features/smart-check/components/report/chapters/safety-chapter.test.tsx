import { screen, within } from '@testing-library/react';
import en from '@/i18n/locales/en/smartCheck.json';
import ro from '@/i18n/locales/ro/smartCheck.json';
import { FREIDORF_REPORT_RESULT, buildReportRow } from '@/test/factories/smart-check-report';
import { renderWithProviders } from '@/test/render';
import type { ReadyReport } from '../../../report.types';
import { parseReportResult } from '../../../report.utils';
import { SafetyChapter } from './safety-chapter';

vi.mock('@/components/map/map-canvas', () => import('@/test/mocks/map-canvas'));

const SAFETY_V1 = FREIDORF_REPORT_RESULT.safety as Record<string, unknown>;

function withoutKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
}

function smoothedSafety(addressDay: number, addressNight: number, withAliases = false) {
  return {
    ...withoutKeys(SAFETY_V1, ['day', 'night']),
    schema_version: 2,
    address_score: 50,
    address_day: addressDay,
    address_night: addressNight,
    ...(withAliases ? { day: addressDay, night: addressNight } : {}),
  };
}

function readyReport(safety: unknown): ReadyReport {
  const result = parseReportResult({ ...FREIDORF_REPORT_RESULT, safety });
  if (!result?.sections.safety) throw new Error('The safety section does not parse');
  return { ...buildReportRow(), status: 'ready', result };
}

function momentBadge(label: string) {
  const group = screen.getByRole('radiogroup', { name: ro.report.chapters.safety.map.moment });
  return within(group).getByRole('radio', { name: new RegExp(`^${label}`) });
}

const copy = ro.report.chapters.safety;

describe('SafetyChapter', { timeout: 20_000 }, () => {
  it.each([
    ['with a version', SAFETY_V1],
    ['without a version', withoutKeys(SAFETY_V1, ['schema_version'])],
  ])('keeps the raw address scores and no adjustment row for a v1 report %s', async (_, safety) => {
    await renderWithProviders(
      <SafetyChapter report={readyReport(safety)} onOpenChapter={vi.fn()} />,
    );

    expect(
      await screen.findByText(copy.waterfall.titleDay.replace('{{score}}', '56')),
    ).toBeVisible();
    expect(momentBadge(copy.map.day)).toHaveTextContent('56');
    expect(momentBadge(copy.map.night)).toHaveTextContent('44');
    expect(screen.queryByText(copy.waterfall.adjustment.label)).not.toBeInTheDocument();
  });

  it.each([
    ['ro', ro, false],
    ['en', en, true],
  ] as const)(
    'shows the smoothed day and night scores and ends the steps with the neighbourhood adjustment in %s',
    async (locale, strings, withAliases) => {
      const labels = strings.report.chapters.safety;
      const { user } = await renderWithProviders(
        <SafetyChapter
          report={readyReport(smoothedSafety(58, 44, withAliases))}
          onOpenChapter={vi.fn()}
        />,
        { locale },
      );

      expect(
        await screen.findByText(labels.waterfall.titleDay.replace('{{score}}', '58')),
      ).toBeVisible();
      const group = screen.getByRole('radiogroup', { name: labels.map.moment });
      expect(
        within(group).getByRole('radio', { name: new RegExp(`^${labels.map.day}`) }),
      ).toHaveTextContent('58');
      expect(screen.getByText(labels.waterfall.adjustment.label)).toBeVisible();
      expect(screen.getAllByText('+2')).toHaveLength(2);

      await user.click(
        within(group).getByRole('radio', { name: new RegExp(`^${labels.map.night}`) }),
      );
      expect(
        await screen.findByText(labels.waterfall.titleNight.replace('{{score}}', '44')),
      ).toBeVisible();
      expect(screen.getByText(labels.waterfall.adjustment.label)).toBeVisible();
      expect(screen.getAllByText('+0')).toHaveLength(2);
      expect(screen.queryByText(labels.waterfall.scale.label)).not.toBeInTheDocument();
    },
  );

  it('ends a v5 day with the national scale step after the neighbourhood adjustment', async () => {
    const { user } = await renderWithProviders(
      <SafetyChapter
        report={readyReport({ ...smoothedSafety(81, 44), scale_adjustment: { day: 23, night: 0 } })}
        onOpenChapter={vi.fn()}
      />,
    );

    expect(
      await screen.findByText(copy.waterfall.titleDay.replace('{{score}}', '81')),
    ).toBeVisible();
    expect(screen.getByText(copy.waterfall.adjustment.label)).toBeVisible();
    expect(screen.getByText(copy.waterfall.scale.label)).toBeVisible();
    expect(screen.getAllByText('+23')).toHaveLength(2);

    await user.click(momentBadge(copy.map.night));
    expect(
      await screen.findByText(copy.waterfall.titleNight.replace('{{score}}', '44')),
    ).toBeVisible();
    expect(screen.getByText(copy.waterfall.adjustment.label)).toBeVisible();
    expect(screen.queryByText(copy.waterfall.scale.label)).not.toBeInTheDocument();
  });
});
