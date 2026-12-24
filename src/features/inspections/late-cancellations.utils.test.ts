import { bucharestDate } from '@/test/bucharest-date';
import { buildCancelledInspection } from '@/test/factories/missed-inspection';
import { lateCancellationDay, lateCancellations } from './late-cancellations.utils';

const NOW = bucharestDate(2027, 0, 14, 12);

function visit(startsAt: Date, cancelledAt: Date, overrides = {}) {
  return buildCancelledInspection({
    starts_at: startsAt.toISOString(),
    cancelled_at: cancelledAt.toISOString(),
    inspector_name: 'Mihai Dobre',
    ...overrides,
  });
}

describe('lateCancellations', () => {
  it.each([
    ['today, cancelled last evening', visit(at(14, 17), at(13, 20)), true],
    ['tomorrow, cancelled today', visit(at(15, 10), at(14, 11)), true],
    ['today, cancelled more than 24 hours before', visit(at(14, 17), at(13, 16)), false],
    ['exactly 24 hours before', visit(at(15, 11), at(14, 11)), false],
    ['yesterday', visit(at(13, 23), at(13, 20)), false],
    ['today, time already passed', visit(at(14, 9), at(14, 8)), true],
    ['closed after its time', visit(at(14, 9), at(14, 10)), false],
    ['started', visit(at(14, 17), at(14, 11), { started_at: at(14, 10).toISOString() }), false],
    ['refused agreement', visit(at(14, 17), at(14, 11), { cancel_code: 'consent_refused' }), false],
    ['without an inspector', visit(at(14, 17), at(14, 11), { inspector_name: null }), false],
    ['inspector without a phone', visit(at(14, 17), at(14, 11), { inspector_phone: null }), true],
  ])('%s', (_name, row, isListed) => {
    expect(lateCancellations([row], NOW)).toHaveLength(isListed ? 1 : 0);
  });

  it('keeps a visit cancelled on its long autumn day', () => {
    const startsAt = bucharestDate(2027, 9, 31, 23, 30);
    const cancelledAt = bucharestDate(2027, 9, 31, 0, 10);

    expect(lateCancellations([visit(startsAt, cancelledAt)], cancelledAt)).toHaveLength(1);
  });

  it('puts the nearest visit first and the passed ones last', () => {
    const passed = visit(at(14, 9), at(14, 8));
    const tomorrow = visit(at(15, 9), at(14, 11));
    const evening = visit(at(14, 17), at(14, 11));

    expect(lateCancellations([passed, tomorrow, evening], NOW)).toEqual([
      evening,
      tomorrow,
      passed,
    ]);
  });

  it('names the day in Romanian time', () => {
    expect(lateCancellationDay(at(14, 23).toISOString(), NOW)).toBe('today');
    expect(lateCancellationDay(at(15, 0).toISOString(), NOW)).toBe('tomorrow');
  });
});

function at(day: number, hour: number) {
  return bucharestDate(2027, 0, day, hour);
}
