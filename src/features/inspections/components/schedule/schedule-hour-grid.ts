import type { CSSProperties } from 'react';
import { GRID_HOURS, HOUR_HEIGHT } from '../../schedule.utils';

export const HOUR_LINES_CLASS =
  'bg-[linear-gradient(to_bottom,var(--color-border-subtle)_0_1px,transparent_1px)]';

export const HOUR_GRID_STYLE: CSSProperties = {
  height: GRID_HOURS * HOUR_HEIGHT,
  backgroundSize: `100% ${String(HOUR_HEIGHT)}px`,
};
