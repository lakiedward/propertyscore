import { buildAgendaInspection } from '@/test/factories/agenda-inspection';
import { bucharestDay } from '@/lib/bucharest-time';
import { bucharestDate } from '@/test/bucharest-date';
import {
  agendaDayBounds,
  canChangeAppointment,
  currentInspectionOf,
  sortAppointments,
  agendaRange,
  directionsUrl,
  inspectionCityIdAt,
  inspectionsOn,
  knownAccessTags,
  nextInspection,
  phoneHref,
  splitAgenda,
} from './inspection.utils';

const NOW = bucharestDate(2026, 10, 24, 8, 0);

function at(day: number, hour: number, minute = 0) {
  return bucharestDate(2026, 10, day, hour, minute).toISOString();
}

describe('inspection.utils', () => {
  it('covers seven days from the start of today', () => {
    expect(agendaRange(NOW)).toEqual({
      from: bucharestDate(2026, 10, 24).toISOString(),
      to: bucharestDate(2026, 11, 1).toISOString(),
    });
  });

  it('bounds today, tomorrow and the week', () => {
    expect(agendaDayBounds('tomorrow', NOW)).toEqual({
      from: bucharestDate(2026, 10, 25),
      to: bucharestDate(2026, 10, 26),
    });
    expect(agendaDayBounds('week', NOW).to).toEqual(bucharestDate(2026, 11, 1));
  });

  it('keeps the inspections that start in the chosen day', () => {
    const today = buildAgendaInspection({ starts_at: at(24, 9, 30), ends_at: at(24, 11, 30) });
    const tomorrow = buildAgendaInspection({ starts_at: at(25, 8), ends_at: at(25, 10) });

    expect(inspectionsOn([today, tomorrow], 'today', NOW)).toEqual([today]);
    expect(inspectionsOn([today, tomorrow], 'tomorrow', NOW)).toEqual([tomorrow]);
    expect(inspectionsOn([today, tomorrow], 'week', NOW)).toEqual([today, tomorrow]);
  });

  it('finds the next assigned inspection that has not ended', () => {
    const finished = buildAgendaInspection({ starts_at: at(24, 5), ends_at: at(24, 7) });
    const submitted = buildAgendaInspection({
      status: 'completed',
      starts_at: at(24, 9, 30),
      ends_at: at(24, 11, 30),
    });
    const next = buildAgendaInspection({ starts_at: at(24, 14), ends_at: at(24, 16) });

    expect(nextInspection([finished, submitted, next], NOW)).toBe(next);
    expect(nextInspection([next], NOW, bucharestDate(2026, 10, 25))).toBeUndefined();
  });

  it('leaves a visit marked without access out of what comes next', () => {
    const now = new Date('2026-11-24T08:00:00.000Z');
    const marked = buildAgendaInspection({ access_reported_at: '2026-11-24T07:50:00.000Z' });
    const next = buildAgendaInspection({
      starts_at: '2026-11-24T10:00:00.000Z',
      ends_at: '2026-11-24T12:00:00.000Z',
    });
    expect(nextInspection([marked, next], now)).toBe(next);
    expect(currentInspectionOf([marked, next], now)).toBe(next);
    expect(currentInspectionOf([marked], now)).toBeUndefined();
  });

  describe('unfinished work', () => {
    const startedToday = buildAgendaInspection({ status: 'in_progress', starts_at: at(24, 13) });
    const assignedToday = buildAgendaInspection({ starts_at: at(24, 9) });
    const startedBefore = buildAgendaInspection({ status: 'in_progress', starts_at: at(14, 9) });
    const sentBack = (requestedAt: string) =>
      buildAgendaInspection({
        status: 'completed',
        review_status: 'changes_requested',
        changes_requested_at: requestedAt,
        starts_at: at(24, 7),
      });
    const newer = sentBack(at(23, 18));
    const older = sentBack(at(22, 18));
    const agenda = [startedBefore, newer, older, assignedToday, startedToday];

    it('keeps sent back and older started inspections out of the day lists', () => {
      const { toComplete, byDay } = splitAgenda(agenda, NOW);
      expect(toComplete).toEqual([older, newer, startedBefore]);
      expect(byDay).toEqual([assignedToday, startedToday]);
      expect(inspectionsOn(byDay, 'today', NOW)).toHaveLength(2);
    });

    it('opens the current inspection in the agreed order', () => {
      expect(currentInspectionOf(agenda, NOW)).toBe(startedToday);
      expect(currentInspectionOf([startedBefore, newer, older, assignedToday], NOW)).toBe(
        assignedToday,
      );
      expect(currentInspectionOf([newer, older, startedBefore], NOW)).toBe(startedBefore);
      expect(currentInspectionOf([newer, older], NOW)).toBe(older);
      expect(currentInspectionOf([], NOW)).toBeUndefined();
    });
  });

  it('links directions to the pin, or to the address without one', () => {
    expect(directionsUrl(buildAgendaInspection({ latitude: 45.75, longitude: 21.22 }))).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=45.75%2C21.22',
    );
    expect(
      directionsUrl(
        buildAgendaInspection({ latitude: null, longitude: null, address_text: 'Str. Paris 3' }),
      ),
    ).toContain('destination=Str.+Paris+3%2C+Timi%C8%99oara');
  });

  it('builds a phone link and keeps only the known access tags', () => {
    expect(phoneHref('+40 722 000 001')).toBe('tel:+40722000001');
    expect(knownAccessTags(['pet', 'unknown', 'intercom'])).toEqual(['intercom', 'pet']);
  });
});

describe('appointment helpers', () => {
  const now = bucharestDate(2026, 10, 20, 12, 0);
  const row = (status: string, day: number) => ({
    status,
    starts_at: bucharestDate(2026, 10, day, 9, 30).toISOString(),
  });

  it('puts upcoming bookings first, soonest first, then the rest newest first', () => {
    const sorted = sortAppointments(
      [row('completed', 10), row('scheduled', 25), row('cancelled', 28), row('scheduled', 22)],
      now,
    );
    expect(sorted.map((item) => Number(bucharestDay(new Date(item.starts_at)).slice(8)))).toEqual([
      22, 25, 28, 10,
    ]);
  });

  it('allows changes only to future bookings that are not done or cancelled', () => {
    expect(canChangeAppointment(row('inspector_assigned', 22), now)).toBe(true);
    expect(canChangeAppointment(row('scheduled', 19), now)).toBe(false);
    expect(canChangeAppointment(row('cancelled', 22), now)).toBe(false);
  });

  it('finds the inspection city that covers a pin', () => {
    const cities = [
      {
        id: 'city-timisoara',
        slug: 'timisoara',
        name: 'Timișoara',
        latitude: 45.7558,
        longitude: 21.229,
        has_inspectors: true,
      },
    ];

    expect(inspectionCityIdAt([21.22571, 45.75372], cities)).toBe('city-timisoara');
    expect(inspectionCityIdAt([26.10254, 44.42677], cities)).toBe('');
    expect(inspectionCityIdAt([23.0, 47.5], cities)).toBe('');
    expect(inspectionCityIdAt(null, cities)).toBe('');
  });
});
