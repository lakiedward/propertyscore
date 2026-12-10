export type ReachShareDisplay = {
  under: boolean;
  value: number;
  fractionDigits: 0 | 1;
};

export type ReachScaleKey = 'all' | 'twoThirds' | 'half' | 'third' | 'tenth' | 'around';

export function reachShareDisplay(sharePct: number): ReachShareDisplay {
  if (!(sharePct > 0)) return { under: true, value: 1, fractionDigits: 0 };
  if (sharePct < 0.1) return { under: true, value: 0.1, fractionDigits: 1 };
  if (sharePct >= 10) return { under: false, value: Math.round(sharePct), fractionDigits: 0 };
  const value = Math.round(sharePct * 10) / 10;
  return { under: false, value, fractionDigits: Number.isInteger(value) ? 0 : 1 };
}

export function reachScaleKey(
  sharePct: number,
  neighbourhoodsReached: number,
  neighbourhoodsTotal: number,
): ReachScaleKey {
  if (neighbourhoodsTotal > 0 && neighbourhoodsReached === 0) return 'around';
  if (sharePct >= 75) return 'all';
  if (sharePct >= 66) return 'twoThirds';
  if (sharePct >= 45) return 'half';
  if (sharePct >= 30) return 'third';
  if (sharePct >= 10) return 'tenth';
  return 'around';
}
