import { describe, expect, it } from 'vitest';

import avrig from '../report-pdf/fixtures/seismic-vrancea-avrig.json' with { type: 'json' };
import {
  isLatestVranceaEvent,
  kmRange,
  listedVranceaEvents,
  nearbyDepthKm,
  pointTowardsVrancea,
  roundedKm,
  vranceaBearingDegrees,
  vranceaSpan,
} from './vrancea-display.ts';

const { vrancea } = avrig;

function event(date: string, magnitude: number, distance_km = 150, depth_km: number | null = 120) {
  return { date, magnitude, distance_km, depth_km };
}

describe('listedVranceaEvents', () => {
  it('lists the four strongest Vrancea earthquakes and then the latest one for Strada Avrig 62', () => {
    const listed = listedVranceaEvents(vrancea.events, vrancea.latest);
    expect(listed.map((item) => [item.date, item.magnitude])).toEqual([
      ['1940-11-10', 7.7],
      ['1977-03-04', 7.5],
      ['1986-08-30', 7.2],
      ['1990-05-30', 7],
      ['2026-11-18', 5.3],
    ]);
    expect(listed.map((item, index) => isLatestVranceaEvent(item, vrancea.latest, index))).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it('does not repeat the latest earthquake when it is already among the strongest', () => {
    const latest = event('2030-01-01', 7.9);
    const listed = listedVranceaEvents([event('1940-11-10', 7.7), latest], latest);
    expect(listed.map((item) => item.date)).toEqual(['2030-01-01', '1940-11-10']);
    expect(isLatestVranceaEvent(listed[0] ?? latest, latest, 0)).toBe(false);
  });

  it('adds the latest earthquake even when the list holds only the strongest ones', () => {
    const latest = event('2026-11-18', 5.3);
    const listed = listedVranceaEvents([event('1940-11-10', 7.7)], latest);
    expect(listed.map((item) => item.date)).toEqual(['1940-11-10', '2026-11-18']);
  });
});

describe('vranceaSpan', () => {
  it('rounds the distances and depths of the listed earthquakes to 10 km', () => {
    const span = vranceaSpan(listedVranceaEvents(vrancea.events, vrancea.latest));
    expect(span).toEqual({ distanceKm: { min: 120, max: 160 }, depthKm: { min: 90, max: 150 } });
  });

  it('leaves out the depth when no listed earthquake has one', () => {
    expect(vranceaSpan([event('1940-11-10', 7.7, 144, null)])).toEqual({
      distanceKm: { min: 140, max: 140 },
      depthKm: null,
    });
    expect(vranceaSpan([])).toBeNull();
  });
});

describe('kmRange', () => {
  it('writes one number when both ends are the same', () => {
    expect(kmRange({ min: 120, max: 160 })).toBe('120–160');
    expect(kmRange({ min: 140, max: 140 })).toBe('140');
    expect(roundedKm(144)).toBe(140);
  });
});

describe('nearbyDepthKm', () => {
  it('leaves out the 5 and 10 km depths that catalogues fix by default', () => {
    expect(nearbyDepthKm(5)).toBeNull();
    expect(nearbyDepthKm(10)).toBeNull();
    expect(nearbyDepthKm(null)).toBeNull();
    expect(nearbyDepthKm(9)).toBe(9);
    expect(nearbyDepthKm(24)).toBe(24);
  });
});

describe('Vrancea direction', () => {
  it('points north-east from București and south-west from Iași', () => {
    expect(vranceaBearingDegrees(26.1327, 44.4432)).toBeGreaterThan(0);
    expect(vranceaBearingDegrees(26.1327, 44.4432)).toBeLessThan(45);
    expect(vranceaBearingDegrees(27.5183, 47.1845)).toBeGreaterThan(180);
    expect(vranceaBearingDegrees(27.5183, 47.1845)).toBeLessThan(270);
  });

  it('places the pointer the given distance from the address, towards Vrancea', () => {
    const [longitude, latitude] = pointTowardsVrancea(26.1327, 44.4432, 42);
    const kmNorth = (latitude - 44.4432) * 111.2;
    const kmEast = (longitude - 26.1327) * 111.2 * Math.cos((44.4432 * Math.PI) / 180);
    expect(Math.hypot(kmNorth, kmEast)).toBeCloseTo(42, 0);
    expect(kmNorth).toBeGreaterThan(kmEast);
  });
});
