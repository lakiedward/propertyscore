import {
  buildAwaitingInspection,
  buildMarkedInspection,
  buildMissedInspection,
  buildVisitDecision,
} from '@/test/factories/missed-inspection';
import {
  areLateTermsValid,
  correctionOptions,
  decisionOptions,
  decisionWarnings,
  isChosenDecision,
  isLateArrival,
  orderAwaiting,
  orderMissed,
  visitTimeAt,
  visitTimeText,
} from './visit-decisions.utils';

const STARTS_AT = '2026-12-10T12:00:00.000Z';

const mark = (overrides: Parameters<typeof buildMarkedInspection>[0] = {}) =>
  buildMarkedInspection({
    starts_at: STARTS_AT,
    arrived_at: '2026-12-10T12:00:00.000Z',
    access_reported_at: '2026-12-10T12:20:00.123456+00:00',
    ...overrides,
  });

const subject = (
  overrides: Parameters<typeof buildMarkedInspection>[0] = {},
  previousNoAccessAt: string | null = null,
) => ({ startsAt: STARTS_AT, mark: mark(overrides), previousNoAccessAt });

describe('visit order', () => {
  it('puts the clients to call first, then the ones without an answer', () => {
    const running = buildAwaitingInspection({ informed_at: STARTS_AT, choose_by: STARTS_AT });
    const overdue = buildAwaitingInspection({ informed_at: STARTS_AT, is_overdue: true });
    const toInform = buildAwaitingInspection();
    expect(orderAwaiting([running, overdue, toInform])).toEqual([toInform, overdue, running]);
  });

  it('puts the marked visits before the older unmarked ones', () => {
    const plain = buildMissedInspection();
    const marked = buildMarkedInspection();
    expect(orderMissed([plain, marked])).toEqual([marked, plain]);
  });
});

describe('visit times', () => {
  it('reads and writes the hour of the visit day in Romanian time', () => {
    expect(visitTimeText(STARTS_AT)).toBe('14:00');
    expect(visitTimeAt(STARTS_AT, '14:25')?.toISOString()).toBe('2026-12-10T12:25:00.000Z');
    expect(visitTimeAt(STARTS_AT, '')).toBeNull();
  });

  it('counts an arrival as late only after 15 minutes', () => {
    expect(isLateArrival(STARTS_AT, '2026-12-10T12:15:00.000Z')).toBe(false);
    expect(isLateArrival(STARTS_AT, '2026-12-10T12:15:01.000Z')).toBe(true);
    expect(isLateArrival(STARTS_AT, null)).toBe(false);
  });

  it.each([
    ['11:50', '12:30', true],
    ['12:30', '12:30', true],
    ['12:31', '12:30', false],
    ['11:50', '12:00', false],
    ['13:30', '13:40', false],
  ])('checks a call at %s for a visit at %s', (call, agreed, isValid) => {
    const at = (time: string) => new Date(`2026-12-10T${time}:00.000Z`);
    expect(areLateTermsValid(STARTS_AT, at(call), at(agreed), at('13:00'))).toBe(isValid);
  });
});

describe('decision options', () => {
  const before = new Date('2026-12-10T11:00:00.000Z');
  const after = new Date('2026-12-10T12:00:00.000Z');

  it('allows only our own cancellation for an unmarked future visit', () => {
    expect(decisionOptions(STARTS_AT, false, before)).toEqual(['we_cannot_come']);
    expect(decisionOptions(STARTS_AT, true, before)).toContain('we_cannot_come');
    expect(decisionOptions(STARTS_AT, false, after)).not.toContain('we_cannot_come');
  });

  it('lets a correction give up the visit only while the client can still choose', () => {
    const decision = buildVisitDecision();
    expect(correctionOptions(decision, true)).toContain('client_declined');
    expect(correctionOptions(decision, false)).not.toContain('client_declined');
    const early = buildVisitDecision({
      visit_starts_at: STARTS_AT,
      decided_at: before.toISOString(),
    });
    expect(correctionOptions(early, false)).toEqual(['we_cannot_come']);
  });
});

describe('decision warnings', () => {
  it('says why a visit does not count', () => {
    const plain = { startsAt: STARTS_AT, mark: null, previousNoAccessAt: STARTS_AT };
    expect(decisionWarnings(plain, 'no_access_client', null)).toEqual(['unmarked']);
    expect(
      decisionWarnings(subject({ access_reason: 'unsafe' }), 'no_access_client', null),
    ).toEqual(['unsafe']);
    const late = subject({ arrived_at: '2026-12-10T12:40:00.000Z' }, STARTS_AT);
    expect(decisionWarnings(late, 'no_access_client', null)).toEqual(['late']);
    expect(
      decisionWarnings(late, 'no_access_client', new Date('2026-12-10T12:20:00.000Z')),
    ).toEqual(['lateBeyond']);
    expect(
      decisionWarnings(late, 'no_access_client', new Date('2026-12-10T12:30:00.000Z')),
    ).toEqual(['finalIfCounted']);
  });

  it('warns about a second visit without access and about giving up', () => {
    expect(decisionWarnings(subject({}, STARTS_AT), 'no_access_client', null)).toEqual([
      'finalIfCounted',
    ]);
    expect(decisionWarnings(subject({}, STARTS_AT), 'no_access_other', null)).toEqual([]);
    expect(decisionWarnings(subject(), 'client_declined', null)).toEqual(['final']);
  });

  it('separates what the client said from what someone else said', () => {
    const told = { access_reason: 'told_cancelled' } as const;
    expect(decisionWarnings(subject({ ...told, told_by: 'other' }), null, null)).toEqual([
      'toldByOther',
    ]);
    expect(
      decisionWarnings(subject({ ...told, told_by: 'client' }), 'no_access_client', null),
    ).toEqual(['toldAfter']);
    expect(
      decisionWarnings(
        subject({ ...told, told_by: 'client', access_reported_at: '2026-12-10T11:40:00Z' }),
        'no_access_client',
        null,
      ),
    ).toEqual(['toldBefore']);
  });
});

it('recognises the decision that was sent', () => {
  const decision = buildVisitDecision({
    late_call_at: '2026-12-10T12:10:00+00:00',
    late_agreed_start: '2026-12-10T12:30:00+00:00',
  });
  const choice = {
    outcome: decision.outcome,
    reason: '',
    lateCallAt: '2026-12-10T12:10:00.000Z',
    lateAgreedStart: '2026-12-10T12:30:00.000Z',
  };
  expect(isChosenDecision(decision, choice)).toBe(true);
  expect(isChosenDecision(decision, { ...choice, reason: 'Altceva' })).toBe(false);
});
