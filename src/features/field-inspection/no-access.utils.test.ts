import {
  callsSinceArrival,
  callsStillUnsent,
  isLateArrival,
  minutesLeftToWait,
  needsWait,
  timeText,
  visitInstant,
} from './no-access.utils';

const START = '2026-11-24T07:30:00.000Z';

describe('minutesLeftToWait', () => {
  it.each([
    ['2026-11-24T07:20:00.000Z', '2026-11-24T07:30:00.000Z', 15],
    ['2026-11-24T07:20:00.000Z', '2026-11-24T07:44:10.000Z', 1],
    ['2026-11-24T07:20:00.000Z', '2026-11-24T07:45:00.000Z', 0],
    ['2026-11-24T07:40:00.000Z', '2026-11-24T07:45:00.000Z', 10],
  ])('counts from the later of the visit and the arrival at %s', (arrived, now, expected) => {
    expect(minutesLeftToWait(START, new Date(arrived), new Date(now))).toBe(expected);
  });
});

describe('needsWait', () => {
  it('asks to wait only for the four reasons of the server', () => {
    expect(needsWait('nobody_answers')).toBe(true);
    expect(needsWait('nobody_can_sign')).toBe(true);
    expect(needsWait('wrong_address')).toBe(true);
    expect(needsWait('wrong_phone')).toBe(true);
    expect(needsWait('entry_refused')).toBe(false);
    expect(needsWait('told_cancelled')).toBe(false);
    expect(needsWait('unsafe')).toBe(false);
    expect(needsWait(null)).toBe(false);
  });
});

describe('isLateArrival', () => {
  it('accepts exactly fifteen minutes', () => {
    expect(isLateArrival(START, new Date('2026-11-24T07:45:00.000Z'))).toBe(false);
    expect(isLateArrival(START, new Date('2026-11-24T07:46:00.000Z'))).toBe(true);
  });
});

describe('times of the visit day', () => {
  it('reads and writes Romanian time', () => {
    expect(timeText(START)).toBe('09:30');
    expect(visitInstant(START, '09:05')?.toISOString()).toBe('2026-11-24T07:05:00.000Z');
    expect(visitInstant(START, '')).toBeNull();
  });
});

describe('callsSinceArrival', () => {
  it('leaves out the call made before the arrival', () => {
    expect(
      callsSinceArrival(
        ['2026-11-24T07:00:00.000Z', '2026-11-24T07:20:10.000Z', '2026-11-24T07:35:00.000Z'],
        new Date('2026-11-24T07:20:40.000Z'),
      ),
    ).toBe(2);
  });
});

describe('callsStillUnsent', () => {
  const lost = { at: '2026-11-24T07:31:00.000Z', known: ['a'], isUnsure: true };
  const failed = { at: '2026-11-24T07:33:00.000Z', known: ['a'], isUnsure: false };

  it('drops a lost call once the server shows a new one', () => {
    expect(callsStillUnsent([lost, failed], ['a', 'b'])).toEqual([failed]);
  });

  it('drops only as many calls as the server has', () => {
    const second = { ...lost, at: '2026-11-24T07:32:00.000Z' };
    expect(callsStillUnsent([lost, second], ['a', 'b'])).toEqual([second]);
  });

  it('keeps everything while the server has nothing new', () => {
    expect(callsStillUnsent([lost, failed], ['a'])).toEqual([lost, failed]);
  });
});
