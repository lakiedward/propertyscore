import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { closingChapter } from './chapters/closing.ts';
import { fifteenMinuteChapter } from './chapters/fifteen-minute.ts';
import { investmentChapter } from './chapters/investment.ts';
import { safetyChapter } from './chapters/safety.ts';
import { WEAK_POINT_LABELS } from './chapters/summary.ts';
import { reportInputSchema, toReportData } from './report-data.ts';

async function siteWeakPointLabels(locale: 'ro' | 'en') {
  const file = new URL(`../../../src/i18n/locales/${locale}/smartCheck.json`, import.meta.url);
  const messages = JSON.parse(await readFile(file, 'utf8')) as {
    report: { categories: Record<string, { weakness: string }> };
  };
  return Object.fromEntries(
    Object.entries(messages.report.categories).map(([key, value]) => [key, value.weakness]),
  );
}

const SITE_FIXTURE = new URL(
  '../../../src/test/factories/fixtures/smart-check-report-freidorf.json',
  import.meta.url,
);

async function freidorfReport() {
  const result = JSON.parse(await readFile(SITE_FIXTURE, 'utf8')) as unknown;
  return reportInputSchema.parse({
    number: 1,
    address_text: 'Freidorf, Timișoara',
    latitude: 45.72912,
    longitude: 21.18007,
    generated_at: '2026-11-19T13:59:23.517Z',
    result,
  });
}

describe('report contract with the site', () => {
  it('renders every section of the real report the site validates', async () => {
    expect(toReportData(await freidorfReport()).unreadableSections).toEqual([]);
  });

  it('keeps the saved cell scores in a new PDF of a version 1 Safety report', async () => {
    const report = toReportData(await freidorfReport());
    const safety = report.sections.safety;
    if (safety?.schema_version !== 1) throw new Error('Missing version 1 Safety fixture');
    const html = safetyChapter(report)?.html;
    expect(html).toContain(
      `Ziua adresa are ${Math.round(safety.day)}, noaptea ${Math.round(safety.night)}.`,
    );
    expect(html).not.toContain('Ajustare după vecini');
  });

  it('uses the adjusted address scores in the version 2 Safety lead, badges and waterfall', async () => {
    const input = await freidorfReport();
    const oldSafety = input.result.safety as Record<string, unknown>;
    const { day: cellDay, night: cellNight, ...baseSafety } = oldSafety;
    expect([cellDay, cellNight]).not.toEqual([82, 47]);
    const report = toReportData({
      ...input,
      result: {
        ...input.result,
        safety: { ...baseSafety, schema_version: 2, address_day: 82, address_night: 47 },
      },
    });
    const safety = report.sections.safety;
    if (safety?.schema_version !== 2) throw new Error('Missing version 2 Safety fixture');
    const html = safetyChapter(report)?.html;
    expect(html).toContain('Ziua adresa are 82, noaptea 47.');
    expect(html).toContain('Ziua <b>82</b>');
    expect(html).toContain('Noaptea <b>47</b>');
    expect(html).toContain('De ce are adresa 82 ziua');
    expect(html).toContain('De ce are adresa 47 noaptea');
    const rawRows = Array.from(
      html?.matchAll(/<div class="sfwfc">(.+?)<p class="sfeq"><b>Ajustare după vecini/gu) ?? [],
      ([, section]) =>
        Array.from(
          section?.matchAll(/class="p">([+−]\d+)<\/span>/gu) ?? [],
          ([, points]) => points,
        ),
    );
    expect(rawRows).toEqual([
      ['+9', '−2', '−1'],
      ['+2', '−6', '−2'],
    ]);
    expect(html).toContain('<i style="flex:6;background:');
    expect(html).toContain(
      '<b class="u">+2</b> ce ridică <b class="d">−8</b> ce coboară = <b>44</b>',
    );
    for (const [raw, final] of [
      [safety.address.day.score, 82],
      [safety.address.night.score, 47],
    ] as const) {
      const difference = final - raw;
      expect(html).toContain(
        `Ajustare după vecini</b> ${raw} ${difference < 0 ? '−' : '+'} ${Math.abs(difference)} = <b>${final}</b>`,
      );
    }
    const english = safetyChapter({ ...report, locale: 'en' })?.html;
    expect(english).toContain('The address scores 82 by day and 47 at night.');
    expect(english).toContain('Neighbourhood adjustment');
    expect(html).not.toContain('Întindere pe scara națională');
  });

  it('notes the recalibrated scale only in a version 5 PDF', async () => {
    const input = await freidorfReport();
    const withLabel = (label: string) =>
      toReportData({
        ...input,
        result: { ...input.result, formula: { label, weights: {} } },
      });
    const v5 = closingChapter(withLabel('v5'))?.html;
    expect(v5).toContain('Raportul tău păstrează scorul calculat azi.');
    expect(v5).toContain('Scara recalibrată în decembrie 2026.');
    expect(closingChapter({ ...withLabel('v5'), locale: 'en' })?.html).toContain(
      'Scale recalibrated in December 2026.',
    );
    expect(closingChapter(withLabel('v4'))?.html).not.toContain('Scara recalibrată');
    expect(closingChapter(toReportData(input))?.html).not.toContain('Aceeași adresă');
  });

  it('ends a version 5 Safety waterfall with the national scale step', async () => {
    const input = await freidorfReport();
    const baseSafety = input.result.safety as Record<string, unknown>;
    const report = toReportData({
      ...input,
      result: {
        ...input.result,
        safety: {
          ...baseSafety,
          schema_version: 2,
          address_day: 81,
          address_night: 44,
          scale_adjustment: { day: 23, night: 0 },
        },
      },
    });
    const html = safetyChapter(report)?.html;
    expect(html).toContain('De ce are adresa 81 ziua');
    expect(html).toContain('Ajustare după vecini</b> 56 + 2 = <b>58</b>');
    expect(html).toContain('Întindere pe scara națională</b> 58 + 23 = <b>81</b>');
    expect(html).not.toContain('Întindere pe scara națională</b> 44');
    expect(html?.match(/Întindere pe scara națională/gu)).toHaveLength(1);
    expect(html).toContain(
      '<i style="flex:50;background:#D9DDC9"></i><i style="flex:31;background:',
    );
    expect(html).toContain('<i class="lost" style="flex:3"></i>');
    const english = safetyChapter({ ...report, locale: 'en' })?.html;
    expect(english).toContain('National scale adjustment</b> 58 + 23 = <b>81</b>');
  });

  it('explains nonzero special steps in the version 2 waterfall without place metadata', async () => {
    const input = await freidorfReport();
    const source = toReportData(input).sections.safety;
    if (!source) throw new Error('Missing Safety fixture');
    const raw = input.result.safety as { address: { day: unknown } };
    const report = toReportData({
      ...input,
      result: {
        ...input.result,
        safety: {
          ...source,
          schema_version: 2,
          address_day: 58,
          address_night: 44,
          address: {
            ...source.address,
            day: raw.address.day,
            night: {
              ...source.address.night,
              waterfall: [
                { key: 'start', points: 50 },
                { key: 'shop', points: 2 },
                { key: 'night_offset', points: -4 },
                { key: 'far_types', points: 1 },
                { key: 'limit', points: -5 },
              ],
              far_types: ['lighting'],
            },
          },
        },
      },
    });
    const ro = safetyChapter(report)?.html;
    expect(ro).toContain('<b>Ajustare pentru noapte</b></span><span class="p">−4</span>');
    expect(ro).toContain('<b>Elemente îndepărtate</b></span><span class="p">+1</span>');
    expect(ro).toContain('<b>Limită de scor</b></span><span class="p">−5</span>');
    expect(ro).toMatch(/iluminat[^<]*\. Efectul lor apare cumulat în cascadă\./u);
    const en = safetyChapter({ ...report, locale: 'en' })?.html;
    expect(en).toContain('<b>Night-time adjustment</b></span><span class="p">−4</span>');
    expect(en).toContain('<b>Distant features</b></span><span class="p">+1</span>');
    expect(en).toContain('<b>Score limit</b></span><span class="p">−5</span>');
  });

  it('prints the summary score for both versions of the 15 minute chapter', async () => {
    const input = await freidorfReport();
    const section: Record<string, unknown> = {
      ...(input.result.fifteen_minute as Record<string, unknown>),
      schema_version: 2,
    };
    delete section.score;
    delete section.city_avg;
    delete section.city_percentile;
    const report = toReportData(input);
    const summary = report.categories.fifteen_minute.score;
    expect(summary).not.toBeNull();
    const legacy = fifteenMinuteChapter(report)?.html;
    const current = fifteenMinuteChapter(
      toReportData({
        ...input,
        result: { ...input.result, fifteen_minute: section },
      }),
    )?.html;
    expect(current).toBe(legacy);
    expect(current).toContain(`15 minute · ${summary} / 100`);
  });

  it('preserves the declared decimal and stored estimates in the PDF chapter', async () => {
    const html = investmentChapter(toReportData(await freidorfReport()))?.html;
    expect(html).toContain('Pentru 58,5 m², cam 116.000 €, preț cerut.');
    expect(html).toContain('Suprafața declarată</span><b>58,5 m²');
    expect(html).toContain('circa 480 €');
  });

  it('prints the actual same-room rent and total-price yield calculation for 84 m²', async () => {
    const report = toReportData(await freidorfReport());
    const section = report.sections.investment;
    if (!section) throw new Error('Missing Investment fixture');
    section.declared = { area_m2: 84 };
    section.sale = { precision: 'radius', median_eur_m2: 2250, estimate_eur: 189000 };
    section.rent = {
      precision: 'radius',
      basis: 'same_rooms',
      median_eur: 620,
      median_eur_m2: 7.6,
    };
    section.yield = { gross_pct: 3.9 };

    const html = investmentChapter(report)?.html;
    expect(html).toContain('circa 620 €');
    expect(html).not.toContain('circa 640 €');
    expect(html).toContain('Mediana chiriilor pentru același număr de camere.');
    expect(html).toContain('Calcul pentru suprafața declarată: 12 × 620 € pe lună ÷ 189.000 €.');
    expect(html).toContain('3,9%');
  });

  it('renders radius precision and excludes rent without a home estimate or area basis', async () => {
    const report = toReportData(await freidorfReport());
    const section = report.sections.investment;
    if (!section?.sale) throw new Error('Missing Investment fixture');
    section.sale = { ...section.sale, precision: 'radius' };
    section.rent = { basis: 'all', median_eur: 420 };

    const html = investmentChapter(report)?.html;
    expect(html).toContain('În jurul adresei se cer');
    expect(html).not.toContain('tot orașul');
    expect(html).not.toContain('Chirie cerută estimată');
  });

  it.each([
    ['radius', 'city', 'Preț în jurul adresei · chirie la nivelul orașului'],
    ['city', 'radius', 'Preț la nivelul orașului · chirie în jurul adresei'],
    ['radius', 'radius', 'În jurul adresei'],
    ['city', 'city', 'Timișoara'],
    ['radius', undefined, 'Date de piață'],
  ] as const)('labels the yield inputs for sale %s and rent %s', async (sale, rent, label) => {
    const report = toReportData(await freidorfReport());
    const section = report.sections.investment;
    if (!section?.sale || !section.rent) throw new Error('Missing Investment fixture');
    section.sale = { ...section.sale, precision: sale };
    section.rent = { ...section.rent, precision: rent };
    expect(investmentChapter(report)?.html).toContain(
      `<div class="inv-yb z"><span>${label}</span>`,
    );
  });

  it('uses elapsed months and retains the actual price and history sources', async () => {
    const report = toReportData(await freidorfReport());
    const section = report.sections.investment;
    if (!section?.sale || !section.rent || !section.history)
      throw new Error('Missing Investment fixture');
    const source = {
      source: 'apartamente_org_index',
      period: '2026-11-01',
      url: 'https://apartamente.org/raport-piata/2026-11.csv',
    };
    section.sale = { ...section.sale, source, count: 102 };
    section.rent = { ...section.rent, source, count: 19 };
    section.yield = {
      gross_pct: 4.5,
      basis: { sale_eur_m2: 1872.4, rent_eur_m2: 7, sale_source: source, rent_source: source },
    };
    section.history.months = section.history.months.filter(({ period }) =>
      /-(08|11)-01$/.test(period),
    );

    const html = investmentChapter(report)?.html;
    expect(html).toContain('în 3 luni');
    expect(html).toContain('Istoricul prețurilor cerute');
    expect(html).toContain('Timișoara · vânzare · 102 apartamente');
    expect(html).toContain('Timișoara · închiriere · 19 apartamente');
    expect(html).toMatch(/Calcul: 12 × 7 €\/m².*÷ 1\.872,4 €\/m².*2026/);
  });

  it.each([
    ['ro', 'ediția noiembrie 2026', 'Date prelucrate de PropertyScore', 'deed.ro'],
    ['en', 'November 2026 edition', 'Data processed by PropertyScore', ''],
  ] as const)(
    'credits the Imospot index with its license in %s',
    async (locale, edition, note, deed) => {
      const report = { ...toReportData(await freidorfReport()), locale };
      const html = investmentChapter(report)?.html ?? '';
      expect(html).toContain('(www.imospot.ro/indicele-imospot)');
      expect(html).toContain(
        `<a href="https://creativecommons.org/licenses/by/4.0/${deed}">CC BY 4.0</a>`,
      );
      expect(html).toContain(edition);
      expect(html).toContain(note);
      expect(html.match(/CC BY 4\.0/g)).toHaveLength(1);
    },
  );

  it('credits Imospot only when a figure comes from it', async () => {
    const report = toReportData(await freidorfReport());
    report.sections.investment = JSON.parse(
      JSON.stringify(report.sections.investment).replaceAll(
        'imospot_index',
        'apartamente_org_index',
      ),
    ) as typeof report.sections.investment;

    expect(investmentChapter(report)?.html).not.toContain('CC BY 4.0');
  });

  it.each([
    [2, false],
    [4, false],
    [5, false],
    [12, true],
  ] as const)('draws every price of %s months at its own height', async (count, dense) => {
    const report = toReportData(await freidorfReport());
    const history = report.sections.investment?.history;
    if (!history) throw new Error('Missing Investment history');
    history.months = Array.from({ length: count }, (_, index) => ({
      period: `2026-${String(index + 1).padStart(2, '0')}-01`,
      median_eur_m2: 1900 + index * 10,
    }));

    const html = investmentChapter(report)?.html ?? '';
    const heights = [...html.matchAll(/<i style="height:([\d.]+)%"><\/i><span>/g)].map((match) =>
      Number(match[1]),
    );
    expect(heights).toHaveLength(count);
    expect(new Set(heights).size).toBe(count);
    expect(heights).toEqual([...heights].sort((a, b) => a - b));
    expect(heights.at(-1)).toBeLessThanOrEqual(64);
    expect(html.includes('inv-x1 dense')).toBe(dense);
  });

  it.each([
    ['small', [2000, 2020], ['25.6', '29.4']],
    ['large', [2000, 2400], ['25.6', '64.0']],
    ['missing', [2000, 2000], ['25.6', '25.6']],
  ] as const)('draws a %s price difference at its real weight', async (_, prices, heights) => {
    const report = toReportData(await freidorfReport());
    const history = report.sections.investment?.history;
    if (!history) throw new Error('Missing Investment history');
    history.months = prices.map((price, index) => ({
      period: `2026-0${String(index + 8)}-01`,
      median_eur_m2: price,
    }));

    const html = investmentChapter(report)?.html ?? '';
    expect(
      [...html.matchAll(/<i style="height:([\d.]+)%"><\/i><span>/g)].map((match) => match[1]),
    ).toEqual(heights);
  });

  it.each([
    ['ro', 'Din august, prețul cerut a rămas la fel</h3>'],
    ['en', 'Since August, the asking price has not changed</h3>'],
  ] as const)('says an unchanged price stayed the same in %s', async (locale, title) => {
    const report = { ...toReportData(await freidorfReport()), locale };
    const history = report.sections.investment?.history;
    if (!history) throw new Error('Missing Investment history');
    history.months = [
      { period: '2026-08-01', median_eur_m2: 1984 },
      { period: '2026-11-01', median_eur_m2: 1984 },
    ];

    expect(investmentChapter(report)?.html).toContain(title);
  });

  it.each([
    [
      'ro',
      'Graficul folosește altă sursă decât prețul de la începutul capitolului: Indicele Imospot, până în septembrie 2026. Prețul de la început vine de la apartamente.org, noiembrie 2026. Cele două cifre nu se compară direct.',
    ],
    [
      'en',
      'This chart uses a different source from the price at the start of the chapter: the Imospot Index, up to September 2026. The price at the start comes from apartamente.org, November 2026. The two figures are not directly comparable.',
    ],
  ] as const)('explains a history from another source in %s', async (locale, note) => {
    const report = { ...toReportData(await freidorfReport()), locale };
    const section = report.sections.investment;
    if (!section?.sale || !section.history) throw new Error('Missing Investment fixture');
    section.sale.source = { source: 'apartamente_org', period: '2026-11-01', url: null };
    section.history = {
      source: 'imospot_index',
      months: [
        { period: '2026-09-01', median_eur_m2: 2188 },
        { period: '2026-08-01', median_eur_m2: 2143 },
      ],
    };

    expect(investmentChapter(report)?.html).toContain(note);
  });

  it('names Imospot as the source of the price when the chart comes from apartamente.org', async () => {
    const report = toReportData(await freidorfReport());
    const section = report.sections.investment;
    if (!section?.sale || !section.history) throw new Error('Missing Investment fixture');
    section.sale.source = { source: 'imospot_index', period: '2027-01-01', url: null };
    section.history.source = 'apartamente_org';

    expect(investmentChapter(report)?.html).toContain(
      'capitolului: apartamente.org, până în noiembrie 2026. Prețul de la început vine din Indicele Imospot, ianuarie 2027.',
    );
  });

  it.each([
    ['the same source', 'imospot_index', 'imospot_index'],
    ['two codes of one publisher', 'apartamente_org', 'apartamente_org_index'],
    ['no history source', 'apartamente_org', undefined],
    ['no price source', undefined, 'imospot_index'],
    ['an unknown source', 'other_source', 'imospot_index'],
  ] as const)('leaves the source note out for %s', async (_, saleSource, historySource) => {
    const report = toReportData(await freidorfReport());
    const section = report.sections.investment;
    if (!section?.sale || !section.history) throw new Error('Missing Investment fixture');
    section.sale.source = saleSource && { source: saleSource, period: '2026-11-01', url: null };
    section.history.source = historySource;

    const html = investmentChapter(report)?.html;
    expect(html).toContain('inv-hist');
    expect(html).not.toContain('Graficul folosește altă sursă');
  });

  it('uses the singular for an adjacent month in the PDF', async () => {
    const report = toReportData(await freidorfReport());
    const history = report.sections.investment?.history;
    if (!history) throw new Error('Missing Investment history');
    history.months = history.months.slice(0, 2);

    expect(investmentChapter(report)?.html).toContain('în 1 lună');
  });

  it.each([
    ['ro', 0],
    ['en', 1],
  ] as const)('names the weak point with the site labels in %s', async (locale, index) => {
    const pdf = Object.fromEntries(
      Object.entries(WEAK_POINT_LABELS).map(([key, copy]) => [key, copy[index]]),
    );

    expect(pdf).toEqual(await siteWeakPointLabels(locale));
  });

  it.each([33, 0.23])('reads a reach share of %s percent', async (sharePct) => {
    const input = await freidorfReport();
    const accessibility = input.result.accessibility as Record<string, unknown>;
    const reach = accessibility.reach as Record<string, unknown>;
    const report = toReportData({
      ...input,
      result: {
        ...input.result,
        accessibility: { ...accessibility, reach: { ...reach, share_pct: sharePct } },
      },
    });

    expect(report.unreadableSections).toEqual([]);
    expect(report.sections.accessibility).toMatchObject({ reach: { share_pct: sharePct } });
  });
});
