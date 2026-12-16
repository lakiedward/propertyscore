type Position = [number, number];

export type LabelSide =
  'right' | 'left' | 'top' | 'bottom' | 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

export type AddressSide = 'top' | 'bottom' | 'right' | 'left';

export type SeismicMapQuake = {
  location: Position;
  magnitude: number;
  label: string | null;
  isStrong: boolean;
  isNearest?: boolean;
};

export type SeismicMapTown = { name: string; position: Position };

export type SeismicMapLayout = {
  fit: Position[];
  sizes: number[];
  sides: (LabelSide | null)[];
  addressSide: AddressSide;
  towns: SeismicMapTown[];
};

type Box = { left: number; right: number; bottom: number; top: number };

export const SEISMIC_MAP_PADDING = { top: 62, right: 44, bottom: 76, left: 44 };
export const SEISMIC_MAP_RINGS_KM = [25, 50] as const;

const KM_PER_DEGREE = 111.2;
const VIEW_WIDTH_PX = 358;
const VIEW_HEIGHT_PX = 520;
const FRAME_INSET_PX = 4;
const ATTRIBUTION_PX = 58;
const ZOOM_CONTROL = { width: 44, height: 78 };
const LABEL_HEIGHT_PX = 16;
const LABEL_CHAR_PX = 8.2;
const LABEL_GAP_PX = 3;
const DIAGONAL_SHARE = 0.7;
const DOT_PX_PER_MAGNITUDE = 8.5;
const DOT_MIN_PX = 6;
const ADDRESS_CHAR_PX = 7.4;
const ADDRESS_PADDING_PX = 20;
const ADDRESS_LABEL_HEIGHT_PX = 24;
const ADDRESS_PIN_HEIGHT_PX = 34;
const ADDRESS_PIN_HALF_WIDTH_PX = 14;
const RING_LABEL_SHARE = 0.72;
const RING_LABEL_WIDTH_PX = 44;
const TOWN_CHAR_PX = 7;
const TOWN_DOT_PX = 9;
const TOWN_MIN_KM = 12;
const SIDES: readonly LabelSide[] = [
  'right',
  'left',
  'top',
  'bottom',
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left',
];
const ADDRESS_SIDES: readonly AddressSide[] = ['top', 'bottom', 'right', 'left'];

const TOWNS: readonly [string, number, number, number][] = [
  ['București', 26.1, 44.43, 1],
  ['Ploiești', 26.02, 44.94, 1],
  ['Buzău', 26.82, 45.15, 1],
  ['Focșani', 27.18, 45.7, 1],
  ['Brașov', 25.59, 45.65, 1],
  ['Târgoviște', 25.46, 44.93, 1],
  ['Pitești', 24.87, 44.86, 1],
  ['Slobozia', 27.37, 44.56, 1],
  ['Călărași', 27.33, 44.2, 1],
  ['Giurgiu', 25.97, 43.9, 1],
  ['Alexandria', 25.33, 43.97, 1],
  ['Brăila', 27.96, 45.27, 1],
  ['Galați', 28.05, 45.44, 1],
  ['Bacău', 26.91, 46.57, 1],
  ['Iași', 27.59, 47.16, 1],
  ['Vaslui', 27.73, 46.64, 1],
  ['Piatra Neamț', 26.37, 46.93, 1],
  ['Miercurea Ciuc', 25.8, 46.36, 1],
  ['Sfântu Gheorghe', 25.79, 45.86, 1],
  ['Sibiu', 24.15, 45.79, 1],
  ['Râmnicu Vâlcea', 24.37, 45.1, 1],
  ['Slatina', 24.36, 44.43, 1],
  ['Craiova', 23.8, 44.32, 1],
  ['Constanța', 28.63, 44.18, 1],
  ['Tulcea', 28.8, 45.18, 1],
  ['Suceava', 26.25, 47.65, 1],
  ['Botoșani', 26.67, 47.75, 1],
  ['Cluj-Napoca', 23.6, 46.77, 1],
  ['Târgu Mureș', 24.56, 46.54, 1],
  ['Alba Iulia', 23.57, 46.07, 1],
  ['Deva', 22.9, 45.88, 1],
  ['Târgu Jiu', 23.27, 45.04, 1],
  ['Drobeta-Turnu Severin', 22.66, 44.63, 1],
  ['Timișoara', 21.23, 45.75, 1],
  ['Urziceni', 26.64, 44.72, 2],
  ['Râmnicu Sărat', 27.06, 45.38, 2],
  ['Câmpina', 25.74, 45.13, 2],
  ['Oltenița', 26.64, 44.09, 2],
  ['Tecuci', 27.43, 45.85, 2],
  ['Onești', 26.77, 46.25, 2],
  ['Adjud', 27.18, 46.1, 2],
  ['Bârlad', 27.67, 46.23, 2],
  ['Roman', 26.92, 46.92, 2],
  ['Pașcani', 26.72, 47.25, 2],
  ['Făgăraș', 24.97, 45.84, 2],
  ['Mizil', 26.44, 45.01, 3],
  ['Nehoiu', 26.3, 45.42, 3],
  ['Sinaia', 25.55, 45.35, 3],
  ['Târgu Secuiesc', 26.14, 46.0, 3],
  ['Hârlău', 26.9, 47.43, 3],
];

function kmOffset(origin: Position, position: Position): { x: number; y: number } {
  const latitude = (origin[1] * Math.PI) / 180;
  return {
    x: (position[0] - origin[0]) * KM_PER_DEGREE * Math.cos(latitude),
    y: (position[1] - origin[1]) * KM_PER_DEGREE,
  };
}

function positionAt(origin: Position, xKm: number, yKm: number): Position {
  const latitude = (origin[1] * Math.PI) / 180;
  return [origin[0] + xKm / (KM_PER_DEGREE * Math.cos(latitude)), origin[1] + yKm / KM_PER_DEGREE];
}

function overlaps(left: Box, right: Box): boolean {
  return (
    left.left < right.right &&
    right.left < left.right &&
    left.bottom < right.top &&
    right.bottom < left.top
  );
}

function contains(outer: Box, inner: Box): boolean {
  return (
    inner.left >= outer.left &&
    inner.right <= outer.right &&
    inner.bottom >= outer.bottom &&
    inner.top <= outer.top
  );
}

export function seismicDotSize(magnitude: number): number {
  return Math.round(Math.max(DOT_MIN_PX, (magnitude - 3) * DOT_PX_PER_MAGNITUDE));
}

export function ringTagPosition(center: Position, ringKm: number): Position {
  const offset = ringKm * RING_LABEL_SHARE;
  return positionAt(center, offset, -offset);
}

export function ringPoints(center: Position, ringKm: number): Position[] {
  return [0, 1, 2, 3].map((quarter) => {
    const angle = (quarter * Math.PI) / 2;
    return positionAt(center, ringKm * Math.cos(angle), ringKm * Math.sin(angle));
  });
}

function labelBox(x: number, y: number, radius: number, width: number, side: LabelSide): Box {
  const half = LABEL_HEIGHT_PX / 2;
  const reach = radius + LABEL_GAP_PX;
  if (side === 'right')
    return { left: x + reach, right: x + reach + width, bottom: y - half, top: y + half };
  if (side === 'left')
    return { left: x - reach - width, right: x - reach, bottom: y - half, top: y + half };
  if (side === 'top')
    return {
      left: x - width / 2,
      right: x + width / 2,
      bottom: y + reach,
      top: y + reach + LABEL_HEIGHT_PX,
    };
  if (side === 'bottom')
    return {
      left: x - width / 2,
      right: x + width / 2,
      bottom: y - reach - LABEL_HEIGHT_PX,
      top: y - reach,
    };
  const corner = radius * DIAGONAL_SHARE + LABEL_GAP_PX;
  const left = side.endsWith('right') ? x + corner : x - corner - width;
  const bottom = side.startsWith('top') ? y + corner : y - corner - LABEL_HEIGHT_PX;
  return { left, right: left + width, bottom, top: bottom + LABEL_HEIGHT_PX };
}

function addressBox(width: number, side: AddressSide): Box {
  const half = width / 2;
  if (side === 'top')
    return {
      left: -half,
      right: half,
      bottom: ADDRESS_PIN_HEIGHT_PX,
      top: ADDRESS_PIN_HEIGHT_PX + ADDRESS_LABEL_HEIGHT_PX,
    };
  if (side === 'bottom')
    return { left: -half, right: half, bottom: -ADDRESS_LABEL_HEIGHT_PX - 4, top: -4 };
  const middle = ADDRESS_PIN_HEIGHT_PX / 2;
  const bottom = middle - ADDRESS_LABEL_HEIGHT_PX / 2;
  const top = middle + ADDRESS_LABEL_HEIGHT_PX / 2;
  return side === 'right'
    ? { left: ADDRESS_PIN_HALF_WIDTH_PX, right: ADDRESS_PIN_HALF_WIDTH_PX + width, bottom, top }
    : { left: -ADDRESS_PIN_HALF_WIDTH_PX - width, right: -ADDRESS_PIN_HALF_WIDTH_PX, bottom, top };
}

export function seismicMapLayout(
  center: Position,
  quakes: readonly SeismicMapQuake[],
  addressLabel: string,
  ringsKm: readonly number[],
): SeismicMapLayout {
  const outerRing = Math.max(0, ...ringsKm);
  const fit: Position[] = [
    center,
    ...quakes.map((quake) => quake.location),
    ...(outerRing > 0 ? ringPoints(center, outerRing) : []),
  ];
  const offsets = fit.map((position) => kmOffset(center, position));
  const xs = offsets.map((offset) => offset.x);
  const ys = offsets.map((offset) => offset.y);
  const spanX = Math.max(1, Math.max(...xs) - Math.min(...xs));
  const spanY = Math.max(1, Math.max(...ys) - Math.min(...ys));
  const pxPerKm = Math.min(
    (VIEW_WIDTH_PX - SEISMIC_MAP_PADDING.left - SEISMIC_MAP_PADDING.right) / spanX,
    (VIEW_HEIGHT_PX - SEISMIC_MAP_PADDING.top - SEISMIC_MAP_PADDING.bottom) / spanY,
  );
  const midX =
    ((Math.min(...xs) + Math.max(...xs)) / 2) * pxPerKm +
    (SEISMIC_MAP_PADDING.right - SEISMIC_MAP_PADDING.left) / 2;
  const midY =
    ((Math.min(...ys) + Math.max(...ys)) / 2) * pxPerKm +
    (SEISMIC_MAP_PADDING.top - SEISMIC_MAP_PADDING.bottom) / 2;
  const frame: Box = {
    left: midX - VIEW_WIDTH_PX / 2 + FRAME_INSET_PX,
    right: midX + VIEW_WIDTH_PX / 2 - FRAME_INSET_PX,
    bottom: midY - VIEW_HEIGHT_PX / 2 + ATTRIBUTION_PX,
    top: midY + VIEW_HEIGHT_PX / 2 - FRAME_INSET_PX,
  };
  const sizes = quakes.map((quake) => seismicDotSize(quake.magnitude));
  const points = quakes.map((quake) => {
    const { x, y } = kmOffset(center, quake.location);
    return { x: x * pxPerKm, y: y * pxPerKm };
  });
  const dots: Box[] = points.map((point, index) => {
    const radius = (sizes[index] ?? DOT_MIN_PX) / 2;
    return {
      left: point.x - radius,
      right: point.x + radius,
      bottom: point.y - radius,
      top: point.y + radius,
    };
  });
  const placed: Box[] = [
    {
      left: frame.right - ZOOM_CONTROL.width,
      right: frame.right + FRAME_INSET_PX,
      bottom: frame.top - ZOOM_CONTROL.height,
      top: frame.top + FRAME_INSET_PX,
    },
    {
      left: -ADDRESS_PIN_HALF_WIDTH_PX,
      right: ADDRESS_PIN_HALF_WIDTH_PX,
      bottom: 0,
      top: ADDRESS_PIN_HEIGHT_PX,
    },
    ...ringsKm.map((km) => {
      const offset = km * RING_LABEL_SHARE * pxPerKm;
      return {
        left: offset,
        right: offset + RING_LABEL_WIDTH_PX,
        bottom: -offset - LABEL_HEIGHT_PX / 2,
        top: -offset + LABEL_HEIGHT_PX / 2,
      };
    }),
  ];
  const labelled = (index: number) => Boolean(quakes[index]?.label);
  const placeLabel = (index: number): LabelSide | null => {
    const quake = quakes[index];
    const point = points[index];
    if (!quake?.label || !point) return null;
    const width = quake.label.length * LABEL_CHAR_PX + 4;
    const radius = (sizes[index] ?? DOT_MIN_PX) / 2;
    for (const side of SIDES) {
      const box = labelBox(point.x, point.y, radius, width, side);
      if (!contains(frame, box)) continue;
      if (placed.some((taken) => overlaps(taken, box))) continue;
      if (dots.some((dot, other) => other !== index && labelled(other) && overlaps(dot, box)))
        continue;
      placed.push(box);
      return side;
    }
    return null;
  };
  const sides: (LabelSide | null)[] = quakes.map(() => null);
  const nearest = quakes.findIndex((quake) => quake.isNearest);
  if (nearest >= 0) sides[nearest] = placeLabel(nearest);
  const addressWidth = addressLabel.length * ADDRESS_CHAR_PX + ADDRESS_PADDING_PX;
  const addressSide =
    ADDRESS_SIDES.find((side) => {
      const box = addressBox(addressWidth, side);
      return (
        contains(frame, box) &&
        !placed.some((taken) => overlaps(taken, box)) &&
        !dots.some((dot, index) => labelled(index) && overlaps(dot, box))
      );
    }) ?? 'top';
  placed.push(addressBox(addressWidth, addressSide));
  quakes
    .map((quake, index) => ({ quake, index }))
    .filter((item) => item.index !== nearest && item.quake.label)
    .sort((left, right) => right.quake.magnitude - left.quake.magnitude)
    .forEach((item) => {
      sides[item.index] = placeLabel(item.index);
    });
  const towns: SeismicMapTown[] = [];
  for (const [name, longitude, latitude] of [...TOWNS].sort((left, right) => left[3] - right[3])) {
    const { x: xKm, y: yKm } = kmOffset(center, [longitude, latitude]);
    if (Math.hypot(xKm, yKm) < TOWN_MIN_KM) continue;
    const x = xKm * pxPerKm;
    const y = yKm * pxPerKm;
    const box: Box = {
      left: x - TOWN_DOT_PX / 2,
      right: x + TOWN_DOT_PX + name.length * TOWN_CHAR_PX,
      bottom: y - LABEL_HEIGHT_PX / 2,
      top: y + LABEL_HEIGHT_PX / 2,
    };
    if (!contains(frame, box)) continue;
    if (placed.some((taken) => overlaps(taken, box))) continue;
    if (dots.some((dot, index) => quakes[index]?.isStrong && overlaps(dot, box))) continue;
    placed.push(box);
    towns.push({ name, position: [longitude, latitude] });
  }
  return { fit, sizes, sides, addressSide, towns };
}

export function boundsOf(positions: readonly Position[]): [Position, Position] {
  const longitudes = positions.map((position) => position[0]);
  const latitudes = positions.map((position) => position[1]);
  return [
    [Math.min(...longitudes), Math.min(...latitudes)],
    [Math.max(...longitudes), Math.max(...latitudes)],
  ];
}

type MapEvent = { date: string; magnitude: number; distance_km: number; location: Position };

const LABELLED_PER_GROUP = 4;
const SHARED_LABEL_KM = 4;

function kmApart(left: Position, right: Position): number {
  const { x, y } = kmOffset(left, right);
  return Math.hypot(x, y);
}

export function seismicMapQuakes<T extends MapEvent>(groups: {
  vrancea: readonly T[];
  vranceaListed: readonly T[];
  local: readonly T[];
  localListed: readonly T[];
}): { event: T; quake: SeismicMapQuake }[] {
  const byMagnitude = (events: readonly T[]) =>
    [...events].sort(
      (left, right) => right.magnitude - left.magnitude || left.distance_km - right.distance_km,
    );
  const vranceaLabelled = byMagnitude(groups.vrancea).slice(0, LABELLED_PER_GROUP);
  const localLabelled = byMagnitude(groups.localListed).slice(0, LABELLED_PER_GROUP);
  const vranceaListed = new Set(groups.vranceaListed.map((event) => event.date));
  const nearest = [...groups.local].sort((left, right) => left.distance_km - right.distance_km)[0];
  const quake = (event: T, isLabelled: boolean, isStrong: boolean, isNearest: boolean) => ({
    event,
    quake: {
      location: event.location,
      magnitude: event.magnitude,
      label: isLabelled || isNearest ? event.date.slice(0, 4) : null,
      isStrong: isStrong || isNearest,
      isNearest,
    },
  });
  const items = [
    ...groups.vrancea.map((event) =>
      quake(event, vranceaLabelled.includes(event), vranceaListed.has(event.date), false),
    ),
    ...groups.local.map((event) =>
      quake(
        event,
        localLabelled.includes(event),
        groups.localListed.includes(event),
        event === nearest,
      ),
    ),
  ];
  const kept: Position[] = [];
  const priority = [...items].sort(
    (left, right) =>
      Number(right.quake.isNearest) - Number(left.quake.isNearest) ||
      right.quake.magnitude - left.quake.magnitude,
  );
  for (const item of priority) {
    if (!item.quake.label) continue;
    if (kept.some((position) => kmApart(position, item.quake.location) <= SHARED_LABEL_KM)) {
      item.quake.label = null;
      continue;
    }
    kept.push(item.quake.location);
  }
  return items;
}

export function drawOrder(items: readonly { quake: SeismicMapQuake }[]): number[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (left, right) =>
        Number(left.item.quake.isStrong) - Number(right.item.quake.isStrong) ||
        right.item.quake.magnitude - left.item.quake.magnitude,
    )
    .map((entry) => entry.index);
}
