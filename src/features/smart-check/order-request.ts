import { AppError } from '@/lib/errors';

type OrderRecord = {
  requestId: string;
  leftReportId: string | null;
  receivedReportId: string | null;
  isAnnounced: boolean;
  waitingAttempts: number;
};

export type OrderAttempt = {
  readonly key: string;
  readonly record: OrderRecord;
  readonly session: number;
  phase: 'waiting' | 'left' | 'over';
  reportId: string | null;
};

export type OrderScreen = { name: 'reports' } | { name: 'generating' | 'report'; reportId: string };

export type OrderNotice = { kind: 'ordered' | 'repeated'; reportId: string };

const records = new Map<string, OrderRecord>();
const screens = new Set<OrderScreen>();
const noticeListeners = new Set<(notice: OrderNotice) => void>();
const screenListeners = new Set<(screen: OrderScreen) => void>();
const repeatedListeners = new Set<() => void>();

let account: string | null = null;
let session = 0;
let repeatedReportId: string | null = null;

function newRecord(requestId: string): OrderRecord {
  return {
    requestId,
    leftReportId: null,
    receivedReportId: null,
    isAnnounced: false,
    waitingAttempts: 0,
  };
}

function subscribeTo<TListener>(listeners: Set<TListener>, listener: TListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function announce(notice: OrderNotice) {
  noticeListeners.forEach((listener) => {
    listener(notice);
  });
}

function setRepeatedReport(reportId: string | null) {
  if (repeatedReportId === reportId) return;
  repeatedReportId = reportId;
  repeatedListeners.forEach((listener) => {
    listener();
  });
}

function isShowing(name: 'generating' | 'report', reportId: string) {
  return [...screens].some(
    (screen) => screen.name !== 'reports' && screen.name === name && screen.reportId === reportId,
  );
}

export function hidesOrderedNotice(screen: OrderScreen, reportId: string) {
  return screen.name !== 'report' || screen.reportId === reportId;
}

function finishWaiting(attempt: OrderAttempt, phase: 'left' | 'over') {
  if (attempt.phase === 'waiting') {
    attempt.record.waitingAttempts -= 1;
  }
  attempt.phase = phase;
}

function tellWhoLeft({ record, session: attemptSession }: OrderAttempt) {
  if (attemptSession !== session || record.leftReportId === null) return;
  const reportId = record.leftReportId;

  if (record.receivedReportId !== null) {
    if (record.receivedReportId !== reportId) return;
    if (isShowing('generating', reportId)) {
      setRepeatedReport(reportId);
    } else if (isShowing('report', reportId)) {
      announce({ kind: 'repeated', reportId });
    }
    return;
  }

  if (record.isAnnounced || record.waitingAttempts > 0) return;
  record.isAnnounced = true;
  if (![...screens].some((screen) => hidesOrderedNotice(screen, reportId))) {
    announce({ kind: 'ordered', reportId });
  }
}

export function setOrderAccount(userId: string | null) {
  if (account === userId) return;
  account = userId;
  session += 1;
  records.forEach((record, key) => {
    records.set(key, newRecord(record.requestId));
  });
  setRepeatedReport(null);
}

export function startOrder(order: unknown): OrderAttempt {
  const key = JSON.stringify([account, order]);
  const record = records.get(key) ?? newRecord(crypto.randomUUID());
  records.set(key, record);
  record.waitingAttempts += 1;
  return { key, record, session, phase: 'waiting', reportId: null };
}

export async function sendOrder(
  attempt: OrderAttempt,
  send: (requestId: string) => Promise<string>,
): Promise<string> {
  if (attempt.session !== session) {
    throw new AppError('conflict', 'The account changed before the order was sent');
  }
  try {
    attempt.reportId = await send(attempt.record.requestId);
  } catch (error) {
    if (attempt.phase === 'waiting') {
      finishWaiting(attempt, 'over');
    }
    tellWhoLeft(attempt);
    throw error;
  }
  if (attempt.phase === 'left') {
    attempt.record.leftReportId = attempt.reportId;
    tellWhoLeft(attempt);
  }
  return attempt.reportId;
}

export function leaveOrder(attempt: OrderAttempt) {
  if (attempt.phase !== 'waiting') return;
  finishWaiting(attempt, 'left');
  if (attempt.reportId !== null) {
    attempt.record.leftReportId = attempt.reportId;
  }
  tellWhoLeft(attempt);
}

export function receiveReport(attempt: OrderAttempt, reportId: string) {
  finishWaiting(attempt, 'over');
  if (records.get(attempt.key) === attempt.record) {
    records.delete(attempt.key);
  }
  attempt.record.receivedReportId = reportId;
  if (attempt.session === session && attempt.record.leftReportId === reportId) {
    setRepeatedReport(reportId);
  }
}

export function openOrderScreen(screen: OrderScreen) {
  screens.add(screen);
  screenListeners.forEach((listener) => {
    listener(screen);
  });
  return () => {
    screens.delete(screen);
    if (screen.name !== 'generating') return;
    queueMicrotask(() => {
      if (repeatedReportId === screen.reportId && !isShowing('generating', screen.reportId)) {
        setRepeatedReport(null);
      }
    });
  };
}

export function moveRepeatedNoticeToReport(reportId: string) {
  if (repeatedReportId !== reportId) return;
  setRepeatedReport(null);
  announce({ kind: 'repeated', reportId });
}

export function getRepeatedReport() {
  return repeatedReportId;
}

export function subscribeToRepeatedReport(listener: () => void) {
  return subscribeTo(repeatedListeners, listener);
}

export function subscribeToOrderNotices(listener: (notice: OrderNotice) => void) {
  return subscribeTo(noticeListeners, listener);
}

export function subscribeToOrderScreens(listener: (screen: OrderScreen) => void) {
  return subscribeTo(screenListeners, listener);
}
