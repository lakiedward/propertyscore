import type { MyInspection } from '@/features/inspections';
import { buildAgendaInspection } from '@/test/factories/agenda-inspection';
import { bucharestDay } from '@/lib/bucharest-time';
import { bucharestDate } from '@/test/bucharest-date';
import { buildMyInspection } from '@/test/factories/my-inspection';
import {
  agendaDayBounds,
  appointmentOptions,
  sortAppointments,
  agendaRange,
  directionsUrl,
  inspectionCityIdAt,
  inspectionsOn,
  knownAccessTags,
  nextInspection,
  phoneHref,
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

  describe('what the client can change', () => {
    const until = '2026-11-20T09:00:00.000Z';
    const at = (offset: number) => new Date(new Date(until).getTime() + offset);
    const visit = (overrides: Partial<MyInspection> = {}) =>
      buildMyInspection({
        starts_at: '2026-11-21T09:00:00.000Z',
        reschedule_until: until,
        ...overrides,
      });
    const readBefore = at(-60_000).getTime();

    it('keeps the move up to the exact limit and drops it right after', () => {
      expect(appointmentOptions(visit(), at(0), readBefore)).toEqual({
        canReschedule: true,
        canCancel: true,
        notice: null,
      });
      expect(appointmentOptions(visit(), at(1), readBefore)).toEqual({
        canReschedule: false,
        canCancel: true,
        notice: 'tooLate',
      });
    });

    it('trusts what the server said after the limit, even with a wrong phone clock', () => {
      expect(appointmentOptions(visit(), at(120_000), at(60_000).getTime()).canReschedule).toBe(
        true,
      );
    });

    it.each([
      ['reschedule_already_used', 'alreadyMoved'],
      ['reschedule_too_late', 'tooLate'],
    ])('explains %s and keeps the cancellation', (reason, notice) => {
      const row = visit({
        can_reschedule: false,
        reschedule_until: null,
        reschedule_blocked_by: reason,
      });
      expect(appointmentOptions(row, at(0), readBefore)).toEqual({
        canReschedule: false,
        canCancel: true,
        notice,
      });
    });

    it('closes the booking at its start time', () => {
      const start = new Date('2026-11-21T09:00:00.001Z');
      expect(appointmentOptions(visit(), start, readBefore)).toEqual({
        canReschedule: false,
        canCancel: false,
        notice: 'locked',
      });
    });

    it.each([
      ['in_progress', 'started'],
      ['completed', 'done'],
      ['book_ready', 'done'],
      ['cancelled', null],
    ] as const)('allows nothing when it is %s', (status, notice) => {
      expect(appointmentOptions(visit({ status }), at(0), readBefore)).toEqual({
        canReschedule: false,
        canCancel: false,
        notice,
      });
    });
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
