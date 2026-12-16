import { describe, expect, it } from 'vitest';

import avrig from '../report-pdf/fixtures/seismic-vrancea-avrig.json' with { type: 'json' };
import {
  SEISMIC_MAP_RINGS_KM,
  boundsOf,
  drawOrder,
  ringTagPosition,
  seismicDotSize,
  seismicMapLayout,
  seismicMapQuakes,
} from './seismic-map-layout.ts';
import { listedVranceaEvents } from './vrancea-display.ts';

type Position = [number, number];

const center: Position = [avrig.longitude, avrig.latitude];
const vrancea = avrig.vrancea.events.map((event) => ({
  ...event,
  location: event.location as Position,
}));
const local = avrig.earthquakes.events.map((event) => ({
  ...event,
  location: event.location as Position,
}));
const strongestLocal = [...local]
  .sort((left, right) => right.magnitude - left.magnitude || left.distance_km - right.distance_km)
  .slice(0, 6);

function avrigItems() {
  return seismicMapQuakes({
    vrancea,
    vranceaListed: listedVranceaEvents(vrancea, {
      ...avrig.vrancea.latest,
      location: avrig.vrancea.latest.location as Position,
    }),
    local,
    localListed: strongestLocal,
  });
}

describe('seismicMapQuakes', () => {
  it('labels the four strongest Vrancea quakes and the nearest local one with their year', () => {
    const labels = avrigItems()
      .filter((item) => item.quake.label)
      .map((item) => item.quake.label);
    expect(labels).toEqual(expect.arrayContaining(['1940', '1977', '1986', '1990', '2011']));
    const nearest = avrigItems().find((item) => item.quake.isNearest);
    expect(nearest?.event.date).toBe('2011-02-14');
    expect(nearest?.quake.isStrong).toBe(true);
  });

  it('draws the faint circles first and the strong ones on top', () => {
    const items = avrigItems();
    const order = drawOrder(items).map((index) => items[index]?.quake.isStrong);
    expect(order.indexOf(true)).toBeGreaterThan(order.lastIndexOf(false));
  });
});

describe('seismicMapLayout', () => {
  const items = avrigItems();
  const layout = seismicMapLayout(
    center,
    items.map((item) => item.quake),
    'Strada Avrig 62',
    SEISMIC_MAP_RINGS_KM,
  );

  it('always shows the year of the quake nearest to the address', () => {
    const nearest = items.findIndex((item) => item.quake.isNearest);
    expect(layout.sides[nearest]).not.toBeNull();
  });

  it('keeps the strongest Vrancea years and gives no year to unlabelled circles', () => {
    items.forEach((item, index) => {
      if (!item.quake.label) expect(layout.sides[index]).toBeNull();
    });
    const shown = items
      .filter((item, index) => item.quake.label && layout.sides[index])
      .map((item) => item.quake.label);
    expect(shown).toEqual(expect.arrayContaining(['1940', '1977', '1986']));
  });

  it('frames the address, every quake and the outer ring', () => {
    const [[west, south], [east, north]] = boundsOf(layout.fit);
    for (const position of [center, ...items.map((item) => item.quake.location)]) {
      expect(position[0]).toBeGreaterThanOrEqual(west);
      expect(position[0]).toBeLessThanOrEqual(east);
      expect(position[1]).toBeGreaterThanOrEqual(south);
      expect(position[1]).toBeLessThanOrEqual(north);
    }
  });

  it('names nearby towns but not the city of the address itself', () => {
    const names = layout.towns.map((town) => town.name);
    expect(names).toContain('Ploiești');
    expect(names).not.toContain('București');
  });

  it('moves the address label away from the nearest quake when it would cover it', () => {
    const near = seismicMapLayout(
      center,
      [
        {
          location: [center[0], center[1] + 15 / 111.2],
          magnitude: 3.8,
          label: '2011',
          isStrong: true,
          isNearest: true,
        },
      ],
      'Strada Avrig 62',
      SEISMIC_MAP_RINGS_KM,
    );
    expect(near.sides[0]).not.toBeNull();
    expect(near.addressSide).not.toBe('top');
  });
});

describe('sizes and ring tags', () => {
  it('grows the circle with the magnitude', () => {
    expect(seismicDotSize(7.7)).toBeGreaterThan(seismicDotSize(4));
    expect(seismicDotSize(3.5)).toBe(6);
  });

  it('puts the ring tag south-east of the address', () => {
    const [longitude, latitude] = ringTagPosition(center, 25);
    expect(longitude).toBeGreaterThan(center[0]);
    expect(latitude).toBeLessThan(center[1]);
  });
});

describe('seismicMapQuakes with a separate latest event', () => {
  it('marks the latest Vrancea quake as strong even when it is a copy', () => {
    const latest = { ...avrig.vrancea.latest, location: avrig.vrancea.latest.location as Position };
    const items = seismicMapQuakes({
      vrancea,
      vranceaListed: listedVranceaEvents(vrancea, latest),
      local: [],
      localListed: [],
    });
    const recent = items.find((item) => item.event.date === latest.date);
    expect(recent?.quake.isStrong).toBe(true);
    expect(recent?.quake.label).toBeNull();
  });
});

describe('quakes at the same spot', () => {
  it('gives one year to quakes a few kilometres apart and keeps it on the nearest', () => {
    const spot = (date: string, magnitude: number, distance: number, shift: number) => ({
      date,
      magnitude,
      distance_km: distance,
      location: [27.5 + shift, 46.95] as Position,
    });
    const nearest = spot('2021-01-01', 3.6, 25, 0);
    const local = [nearest, spot('2020-05-01', 3.9, 26, 0.01), spot('2020-07-01', 3.7, 26, 0.02)];
    const items = seismicMapQuakes({ vrancea: [], vranceaListed: [], local, localListed: local });
    expect(items.filter((item) => item.quake.label).map((item) => item.quake.label)).toEqual([
      '2021',
    ]);
  });
});
