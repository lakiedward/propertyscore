import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { CATEGORY_KEYS } from '../scoring/categories.ts';
import { buildReportDocument } from './build-document.ts';
import { accessibilityChapter } from './chapters/accessibility.ts';
import { fifteenMinuteChapter } from './chapters/fifteen-minute.ts';
import { greenChapter } from './chapters/green.ts';
import { reportInputSchema, toReportData } from './report-data.ts';

async function exampleInput(): Promise<Record<string, unknown>> {
  const text = await readFile(new URL('./fixtures/example-report.json', import.meta.url), 'utf8');
  return JSON.parse(text) as Record<string, unknown>;
}

describe('buildReportDocument', () => {
  it('builds every chapter of the example report with its maps and fonts', async () => {
    const report = toReportData(reportInputSchema.parse(await exampleInput()));
    const document = await buildReportDocument(report);

    expect(report.unreadableSections).toEqual([]);
    expect(document.html).toContain('<html lang="ro">');
    expect(document.html).toContain(report.addressText);
    expect(document.html).toContain('risc moderat, nu ridicat');
    expect(document.html).toContain('preț cerut');
    expect(document.html).toContain('mai puțin sigur');
    expect(document.html).toContain('class="inv-ex">exemplu');
    expect(document.layoutWidthPx).toBe(1120);
    expect(document.allowedHosts).toEqual(['tiles.openfreemap.org']);
    expect(document.assets.has('/assets/maplibre-gl.mjs')).toBe(true);
    expect(document.assets.has('/assets/fonts/manrope-latin-ext.woff2')).toBe(true);
  });

  it('localizes the English chapters, sources and values from the same report', async () => {
    const input = reportInputSchema.parse({ ...(await exampleInput()), locale: 'en' });
    const report = toReportData(input);
    const accessibility = report.sections.accessibility;
    if (!accessibility) throw new Error('The example report has no accessibility section');
    const destinations = accessibility.destinations.map((destination) => ({
      ...destination,
      label: { ro: 'Destinație de test', en: 'Example destination' },
    }));
    const { html } = await buildReportDocument({
      ...report,
      sections: { ...report.sections, accessibility: { ...accessibility, destinations } },
    });

    expect(html).toContain('<html lang="en">');
    for (const text of [
      'generated on 4 Nov 2026',
      'All scores compared with the city',
      'Example destination',
      'Your everyday checklist',
      '9 large parks',
      'Estimate based on roads',
      'Copernicus CAMS',
      'the USGS and EMSC catalogues',
      '€123,000',
      'Gross annual yield',
      'Data from Nov 2026',
    ]) {
      expect(html).toContain(text);
    }
    expect(html).not.toMatch(/Destinație de test|catalogul USGS și EMSC|preț cerut|Surse și date/);
  });

  it.each([
    ['ro', 'Mașină personală', '3,5 km', 'traficul în timp real'],
    ['en', 'Private car', '3.5 km', 'live traffic'],
  ] as const)(
    'prints the saved car route separately in %s',
    async (locale, title, distance, note) => {
      const input = reportInputSchema.parse({ ...(await exampleInput()), locale });
      const report = toReportData(input);
      const section = report.sections.accessibility;
      if (!section?.destinations[0]) throw new Error('The example report has no destination');
      const noCar = accessibilityChapter(report);
      expect(noCar?.maps.some((map) => map.id === 'map-accessibility-car')).toBe(false);

      const { id } = section.destinations[0];
      const carRoute = { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' };
      const result = {
        ...input.result,
        accessibility: {
          ...section,
          destinations: section.destinations.map((destination) =>
            destination.id === id
              ? { ...destination, minutes: null, car_route: carRoute }
              : destination,
          ),
        },
      };
      const withCar = accessibilityChapter(toReportData({ ...input, result }));
      expect(withCar?.html).toContain(title);
      expect(withCar?.html).toContain(distance);
      expect(withCar?.html).toContain(note);
      expect(
        withCar?.maps.find((map) => map.id === 'map-accessibility-car')?.layers[0],
      ).toMatchObject({
        kind: 'line',
        data: {
          features: [
            {
              geometry: {
                type: 'LineString',
                coordinates: [
                  [21.22, 45.75],
                  [21.223, 45.751],
                  [21.224, 45.753],
                ],
              },
            },
          ],
        },
      });
    },
  );

  it.each([
    [
      'ro',
      'Mașină personală',
      '3,5 km',
      'Gară de test',
      'Datele despre transportul public nu sunt disponibile',
      'Adresa de plecare',
    ],
    [
      'en',
      'Private car',
      '3.5 km',
      'Test station',
      'Public transport data is not available',
      'Departure address',
    ],
  ] as const)(
    'prints only the driving map when transit is missing in %s',
    async (locale, title, distance, destination, noData, departure) => {
      const example = reportInputSchema.parse({ ...(await exampleInput()), locale });
      const report = toReportData({
        ...example,
        address_text: 'Example & Test Street, Test City',
        result: {
          ...example.result,
          categories: {
            ...example.result.categories,
            accessibility: {
              score: null,
              percentile: null,
              city_avg: null,
              histogram: [],
              weight: 20,
            },
          },
          accessibility: {
            status: 'car_only',
            destinations: [
              {
                id: 'test-station',
                kind: 'station',
                label: { ro: 'Gară de test', en: 'Test station' },
                location: [21.224, 45.753],
                car_route: { seconds: 480, meters: 3500, polyline6: '_njgvA_idng@o}@ozD_|Bo}@' },
                minutes: null,
                by_walking: false,
                walk: null,
                wait: null,
                ride: null,
                transfers: null,
                route: null,
                path: [],
              },
            ],
          },
        },
      });
      const chapter = accessibilityChapter(report);

      expect(report.unreadableSections).toEqual([]);
      expect(report.categories.accessibility.score).toBeNull();
      expect(chapter?.html).toContain(noData);
      expect(chapter?.html).toContain(title);
      expect(chapter?.html).toContain(distance);
      expect(chapter?.html).toContain(destination);
      expect(chapter?.html).toContain(
        `${departure}: Example &amp; Test Street, Test City</p></div></div><div class="map`,
      );
      expect(chapter?.html).not.toContain('class="card scv');
      expect(chapter?.maps.map(({ id }) => id)).toEqual(['map-accessibility-car']);
    },
  );

  it('labels saved straight-line times without drawing a walking zone', async () => {
    const input = reportInputSchema.parse(await exampleInput());
    const walking = input.result.fifteen_minute as Record<string, unknown>;
    const report = toReportData({
      ...input,
      result: {
        ...input.result,
        fifteen_minute: { ...walking, distance_method: 'straight_line', isochrones: [] },
      },
    });
    const chapter = fifteenMinuteChapter(report);
    if (!chapter) throw new Error('The example report has no 15-minute chapter');
    const { html, maps } = chapter;

    expect(html).toContain('adresă · estimare în linie dreaptă');
    expect(html).toContain('Timpii pe jos sunt estimați din distanța în linie dreaptă');
    expect(html).not.toContain('străzi și alei');
    const legend = /<div class="key">.*?<\/div>/u.exec(html)?.[0];
    expect(legend).toContain('Locuri de zi cu zi');
    expect(legend).not.toContain('15 minute pe jos');
    expect(maps[0]?.layers.map((layer) => layer.kind)).toEqual(['circle']);
  });

  it('explains routed times and only states the walking pace when saved', async () => {
    const input = reportInputSchema.parse(await exampleInput());
    const walking = input.result.fifteen_minute as Record<string, unknown>;
    const makeChapter = (speed: number | undefined) =>
      fifteenMinuteChapter(
        toReportData({
          ...input,
          result: { ...input.result, fifteen_minute: { ...walking, walk_speed_kmh: speed } },
        }),
      );

    expect(makeChapter(4.5)?.html).toContain('străzi și alei), la 75 m/min.');
    expect(makeChapter(undefined)?.html).toContain('străzi și alei).');
  });

  it.each([
    { count: 0, expected: { ro: '0 scoruri', en: '0 scores' } },
    { count: 1, expected: { ro: '1 scor', en: '1 score' } },
    { count: 2, expected: { ro: '2 scoruri', en: '2 scores' } },
  ])('uses the right score count for $count available scores', async ({ count, expected }) => {
    const report = toReportData(reportInputSchema.parse(await exampleInput()));
    const categories = { ...report.categories };
    for (const key of CATEGORY_KEYS.slice(count)) {
      categories[key] = { ...categories[key], score: null };
    }
    const zone = count === 0 ? { ...report.zone, score: null } : report.zone;

    for (const locale of ['ro', 'en'] as const) {
      const { html } = await buildReportDocument({ ...report, locale, categories, zone });
      expect(html).toContain(`${expected[locale]} ·`);
      if (count > 0) {
        expect(html).toContain(
          locale === 'ro' ? `Am calculat ${expected.ro} pe` : `We calculated ${expected.en} within`,
        );
      }
      if (count === 1) {
        expect(html).toContain(
          locale === 'ro' ? 'pe singurul scor disponibil.' : 'on the only available score.',
        );
        expect(html).not.toMatch(/1 (?:scoruri|scores)\b/u);
      }
    }
  });

  it('leaves out a section without data and reports one it cannot read', async () => {
    const input = reportInputSchema.parse(await exampleInput());
    const report = toReportData({
      ...input,
      result: { ...input.result, noise: { status: 'no_data' }, green: { status: 'scored' } },
    });

    expect(report.sections.noise).toBeNull();
    expect(report.sections.green).toBeNull();
    expect(report.unreadableSections).toEqual(['green']);
    await expect(buildReportDocument(report)).resolves.toMatchObject({
      allowedHosts: ['tiles.openfreemap.org'],
    });
  });

  it('explains missing scores and missing chapter data without drawing conclusions', async () => {
    const input = reportInputSchema.parse(await exampleInput());
    const noScore = { score: null, percentile: null, city_avg: null, histogram: [] };
    const categories = Object.fromEntries(
      CATEGORY_KEYS.map((key) => [key, { ...noScore, weight: 0 }]),
    );
    const missingSections = Object.fromEntries(
      CATEGORY_KEYS.map((key) => [key, { status: 'no_data' }]),
    );
    const report = toReportData(
      reportInputSchema.parse({
        ...input,
        result: {
          ...input.result,
          ...missingSections,
          investment: { status: 'no_data' },
          categories,
          zone: { ...noScore, city_avg: 48, city_max: 87 },
        },
      }),
    );
    const { html } = await buildReportDocument(report);

    expect(report.unreadableSections).toEqual([]);
    expect(html).toContain('Nu avem suficiente date pentru a calcula scorurile acestei adrese.');
    expect(html).toContain('Scoruri indisponibile pentru această adresă');
    expect(html).toContain('Raportul include riscul seismic ca informații de context.');
    expect(html).toContain('Nu avem date despre spațiile verzi pentru această adresă.');
    expect(html).toContain('Datele despre transportul public nu sunt disponibile');
    expect(html).toContain('Datele despre aer și industrie nu sunt disponibile');
    expect(html).not.toContain('Niciun parc mare la o plimbare de adresă');
    expect(html).not.toContain('Calitatea aerului');
    expect(html).not.toContain('Niciunul dintre scorurile disponibile nu e slab');
    expect(html).not.toContain('Toate scorurile, față de tot orașul');
    expect(html).not.toContain('Media orașului 48.');
    expect(html).not.toContain('Cel mai bun scor 87.');

    const english = (await buildReportDocument({ ...report, locale: 'en' })).html;
    expect(english).toContain('There is not enough data to calculate scores for this address.');
    expect(english).toContain('Scores are not available for this address');
    expect(english).toContain('This report includes seismic risk for context.');
    expect(english).toContain('No green space data is available for this address.');
    expect(english).toContain('Public transport data is not available for this address');
    expect(english).toContain('Air quality and industry data are not available for this address');
    expect(english).not.toContain('None of the available scores are low.');
    expect(english).not.toContain('All scores compared with the city');
    expect(english).not.toContain('City average: 48.');
    expect(english).not.toContain('Best score: 87.');
  });

  it('treats a score of zero as a weak result, not as missing data', async () => {
    const input = reportInputSchema.parse(await exampleInput());
    const report = toReportData({
      ...input,
      result: {
        ...input.result,
        categories: {
          ...input.result.categories,
          safety: { ...input.result.categories.safety, score: 0 },
        },
      },
    });
    const { html } = await buildReportDocument(report);

    expect(html).toContain('Punctul slab e siguranță.');
    expect(html).not.toContain('Scoruri indisponibile pentru această adresă');
  });

  it('uses only the industry registry for the headline when air data is missing', async () => {
    const input = reportInputSchema.parse(await exampleInput());
    const report = toReportData({
      ...input,
      result: {
        ...input.result,
        air: { status: 'no_data' },
        categories: {
          ...input.result.categories,
          air: { ...input.result.categories.air, score: null },
        },
      },
    });
    const { html } = await buildReportDocument(report);

    expect(html).toMatch(/<h2>(?:Fabrici la peste|Nicio fabrică în registru aproape)/u);
    expect(html).toContain('Datele despre aer nu sunt disponibile pentru această adresă.');
    expect(html).not.toContain('Calitatea aerului,');
  });

  it.each([
    { quality: 'gtfs', date: 'not-a-date', displayedDate: null },
    { quality: 'gtfs', date: '2026-02-30', displayedDate: null },
    { quality: 'gtfs', date: '2026-11-03', displayedDate: '3 nov. 2026' },
    { quality: 'osm_only', date: '2026-11-03', displayedDate: null },
  ])(
    'cites only the timetable used ($quality, $date)',
    async ({ quality, date, displayedDate }) => {
      const input = reportInputSchema.parse(await exampleInput());
      const accessibility = input.result.accessibility;
      if (!accessibility || typeof accessibility !== 'object') {
        throw new Error('The example report has no accessibility section');
      }
      const report = toReportData({
        ...input,
        result: {
          ...input.result,
          accessibility: { ...accessibility, data_quality: quality, reference_date: date },
          snapshot: {
            ...input.result.snapshot,
            source_dates: { gtfs: '2026-11-25', osm: '2026-11-01' },
          },
        },
      });
      const { html } = await buildReportDocument(report);

      expect(report.unreadableSections).not.toContain('accessibility');
      expect(html).not.toContain('25 nov. 2026');
      const english = (await buildReportDocument({ ...report, locale: 'en' })).html;
      expect(english).not.toContain('25 Nov 2026');
      if (displayedDate) {
        expect(html).toContain(`Orare transport public (GTFS) · ${displayedDate}`);
        expect(html).toContain(
          `Orare transport public (GTFS)</span><span class="dt">${displayedDate}`,
        );
        expect(html).toContain(`(GTFS) pentru ${displayedDate}, o zi lucrătoare.`);
        expect(english).toContain('(GTFS) for 3 Nov 2026, a weekday.');
      } else {
        expect(html).toContain(
          quality === 'osm_only'
            ? 'Raportul nu a folosit orarul operatorului, iar timpul de așteptare este estimat.'
            : 'Data orarului nu este disponibilă în raport.',
        );
        expect(html).not.toContain('Orare transport public (GTFS)');
        expect(html).not.toContain(date);
        expect(english).toContain(
          quality === 'osm_only'
            ? 'The report did not use the operator timetable, and waiting times are estimated.'
            : 'No timetable date is available in the report.',
        );
        expect(english).not.toContain('Public transport timetables (GTFS)');
        expect(english).not.toContain(quality === 'osm_only' ? '3 Nov 2026' : date);
      }
      expect(html).toContain('OpenStreetMap · 1 nov. 2026');
      expect(english).toContain('OpenStreetMap · 1 Nov 2026');
    },
  );

  it('fits the Green map to the full listed park and shows its fastest routed time', async () => {
    const report = toReportData(reportInputSchema.parse(await exampleInput()));
    const section = report.sections.green;
    const park = section?.parks[0];
    if (!section || !park) throw new Error('fixture has no green park');
    const distant = [
      [21.3, 45.9],
      [21.4, 45.9],
      [21.4, 46],
      [21.3, 45.9],
    ];
    const unlisted = [
      [22.3, 46.9],
      [22.4, 46.9],
      [22.4, 47],
      [22.3, 46.9],
    ];
    const chapter = greenChapter({
      ...report,
      sections: {
        ...report.sections,
        green: {
          ...section,
          distance_method: 'pedestrian_routing',
          parks: [{ ...park, walk_m: 1200, walk_seconds: 240 }],
          areas: {
            ...section.areas,
            features: [
              ...section.areas.features,
              {
                type: 'Feature',
                properties: { id: park.id },
                geometry: { type: 'MultiPolygon', coordinates: [[distant]] },
              },
              {
                type: 'Feature',
                properties: { id: 'unlisted' },
                geometry: { type: 'Polygon', coordinates: [unlisted] },
              },
            ],
          },
        },
      },
    });

    if (!chapter) throw new Error('Green chapter was not built');
    const points = chapter.maps[0]?.fit ?? [];
    expect(Math.max(...points.map(([lng]) => lng))).toBe(21.4);
    expect(Math.max(...points.map(([, lat]) => lat))).toBe(46);
    expect(chapter.html).toContain('4 min pe jos');
  });

  it.each([
    { scenario: 'longer estimate', routedMinutes: 4, secondMinutes: 10, estimated: true },
    { scenario: 'shorter estimate', routedMinutes: 10, secondMinutes: 8, estimated: true },
    { scenario: 'all routed', routedMinutes: 4, secondMinutes: 10, estimated: false },
  ])(
    'labels the Green walk and headline for $scenario',
    async ({ routedMinutes, secondMinutes, estimated }) => {
      const report = toReportData(reportInputSchema.parse(await exampleInput()));
      const section = report.sections.green;
      const park = section?.parks[0];
      if (!section || !park) throw new Error('fixture has no green park');
      report.sections.green = {
        ...section,
        distance_method: 'pedestrian_routing',
        parks: [
          { ...park, name: 'Routed', area_ha: 2, walk_m: 1200, walk_seconds: routedMinutes * 60 },
          {
            ...park,
            id: 'second',
            name: 'Second park',
            area_ha: 2,
            walk_m: secondMinutes * 80,
            walk_seconds: estimated ? undefined : secondMinutes * 60,
          },
        ],
      };

      const chapter = greenChapter(report);
      const limit = estimated ? 'până la circa' : 'la cel mult';
      expect(chapter?.html).toContain(`<h2>2 parcuri mari, ${limit} 10 minute pe jos</h2>`);
      expect(chapter?.html).toContain(
        `<span>·</span>${estimated ? 'circa ' : ''}${String(secondMinutes)} min pe jos`,
      );
      expect(chapter?.html).toContain(`<span>·</span>${String(routedMinutes)} min pe jos`);
      const english = greenChapter({ ...report, locale: 'en' });
      expect(english?.html).toContain(
        `<h2>2 large parks, within ${estimated ? 'about ' : ''}a 10-minute walk</h2>`,
      );
      expect(english?.html).toContain(
        `<span>·</span>${estimated ? 'about ' : ''}${String(secondMinutes)} min on foot`,
      );
      expect(english?.html).toContain(`<span>·</span>${String(routedMinutes)} min on foot`);
    },
  );

  it('draws the city reach card and leaves out the neighbourhoods line when the city has none', async () => {
    const input = reportInputSchema.parse(await exampleInput());
    const withPlaces = toReportData(input);
    expect((await buildReportDocument(withPlaces)).html).toContain('din 23</b> cartiere');

    const section = withPlaces.sections.accessibility;
    const reach = section?.status === 'scored' ? section.reach : null;
    if (!reach) throw new Error('The example report has no reach block');
    const accessibility = input.result.accessibility as Record<string, unknown>;
    const withoutPlaces = toReportData({
      ...input,
      result: {
        ...input.result,
        accessibility: {
          ...accessibility,
          reach: {
            ...reach,
            neighbourhoods_reached: 0,
            neighbourhoods_total: 0,
            neighbourhoods: [],
          },
        },
      },
    });
    const { html } = await buildReportDocument(withoutPlaces);

    expect(html).toContain('Orașul, în minute de la ușa ta');
    expect(html).not.toContain('cartiere, plecând la 8 dimineața');
  });

  it.each([
    {
      locale: 'ro',
      floor: 0,
      meta: 'Calculat pe datele din noiembrie 2026, formula v1',
      title: 'De întrebat la vizionare',
      noise: 'Dormitorul dă spre stradă sau spre curte?',
      seismic: 'Blocul are o clasă de risc seismic?',
      topics: {
        'report-noise': 'Zgomot',
        'report-closing-building': 'Clădirea',
        'report-seismic': 'Seismic',
      },
      building: [
        'Anul construcției: 1974 (declarat)',
        'Normativul seismic al perioadei: 1963–1977',
        'Ce mai trebuie verificat',
      ],
      declared: [
        'Ce ai declarat',
        'Suprafață declarată: 58,5 m²',
        '<dt>Camere</dt><dd>3</dd>',
        '<dd>58,5 m²</dd>',
        '<dd>parter</dd>',
        '<dd>8</dd>',
        '<dt>Lift</dt><dd>Nu</dd>',
        '<dd>1974</dd>',
      ],
    },
    {
      locale: 'en',
      floor: -1,
      meta: 'Calculated on data from November 2026, formula v1',
      title: 'Questions for the viewing',
      noise: 'Does the bedroom face the street or the courtyard?',
      seismic: 'Does the building have a seismic risk class?',
      topics: {
        'report-noise': 'Noise',
        'report-closing-building': 'The building',
        'report-seismic': 'Seismic',
      },
      building: [
        'Year built: 1974 (declared)',
        'Seismic design code of the period: 1963–1977',
        'What still needs checking',
      ],
      declared: [
        'What you declared',
        'Declared floor area: 58.5 m²',
        '<dt>Rooms</dt><dd>3</dd>',
        '<dd>58.5 m²</dd>',
        '<dd>basement</dd>',
        '<dd>8</dd>',
        '<dt>Lift</dt><dd>No</dd>',
        '<dd>1974</dd>',
      ],
    },
  ] as const)('prints viewing advice and frozen report details in $locale', async (expected) => {
    const input = reportInputSchema.parse(await exampleInput());
    const seismic = toReportData(input).sections.seismic;
    if (!seismic) throw new Error('The example report has no seismic section');
    const { html } = await buildReportDocument(
      toReportData({
        ...input,
        locale: expected.locale,
        declared_rooms: 3,
        declared_area_m2: 58.5,
        declared_floor: expected.floor,
        declared_building_floors: 8,
        declared_has_elevator: false,
        declared_construction_year: 1974,
        result: {
          ...input.result,
          questions: { codes: ['bedroom_facade_side', 'construction_year', 'unknown_question'] },
          seismic: {
            ...seismic,
            building: { construction_year: 1974, period: 'p13' },
            question_codes: ['seismic_risk_class', 'bedroom_facade_side'],
          },
        },
      }),
    );

    for (const text of [
      expected.meta,
      expected.title,
      ...expected.building,
      ...expected.declared,
    ]) {
      expect(html).toContain(text);
    }
    for (const [destination, topic] of Object.entries(expected.topics)) {
      expect(html).toMatch(new RegExp(`<a href="#${destination}" aria-label="[^"]+">${topic}</a>`));
      expect(html.split(`id="${destination}"`)).toHaveLength(2);
    }
    expect(html.split(expected.noise)).toHaveLength(2);
    expect(html).toContain(expected.seismic);
    expect(html.indexOf(expected.noise)).toBeLessThan(html.indexOf(expected.seismic));
    expect(html).not.toContain('unknown_question');
  });

  it('keeps older reports without viewing or formula data readable', async () => {
    const input = reportInputSchema.parse(await exampleInput());
    const { html } = await buildReportDocument(
      toReportData({
        ...input,
        declared_area_m2: null,
        result: { ...input.result, formula: undefined, questions: undefined, seismic: null },
      }),
    );

    expect(html).toContain('Calculat pe datele din noiembrie 2026 ·');
    expect(html).toContain('Nu avem întrebări în plus pentru această adresă.');
    expect(html).toContain('Anul construcției nu e declarat.');
    expect(html).toContain('Scorul de zonă nu descrie clădirea.');
    expect(html).toContain('Nu ai declarat detalii despre locuință.');
    expect(html).toContain('Fără detalii declarate');
  });

  it('shows undeclared values when an older report includes only one detail', async () => {
    const input = reportInputSchema.parse(await exampleInput());
    const { html } = await buildReportDocument(
      toReportData({ ...input, declared_area_m2: null, declared_has_elevator: false }),
    );

    expect(html).toContain('<dt>Lift</dt><dd>Nu</dd>');
    expect(html).toContain('<dt>Camere</dt><dd>nedeclarat</dd>');
    expect(html).toContain('<dt>Suprafață</dt><dd>nedeclarat</dd>');
    expect(html).toContain('Detalii declarate, la finalul raportului');
    expect(html).not.toContain('Fără detalii declarate');
  });

  it('acknowledges declared rooms without an area in the English header', async () => {
    const input = reportInputSchema.parse(await exampleInput());
    const { html } = await buildReportDocument(
      toReportData({ ...input, locale: 'en', declared_area_m2: null, declared_rooms: 3 }),
    );

    expect(html).toContain('Declared details at the end of the report');
    expect(html).not.toContain('No details declared');
  });
});
