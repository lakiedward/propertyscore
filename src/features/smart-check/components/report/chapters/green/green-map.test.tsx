import { act, screen } from '@testing-library/react';
import { useImperativeHandle, type ReactNode, type Ref } from 'react';
import type { LngLat, LngLatBounds } from '@/components/map/map.config';
import type { MapCanvasController, MapOverlay } from '@/components/map/map-canvas';
import {
  CORESSI_ADDRESS,
  CORESSI_PARKS,
  buildCoressiResult,
  buildReportRow,
} from '@/test/factories/smart-check-report';
import { renderWithProviders } from '@/test/render';
import { listedParks, parkExtent, type GreenPark } from '../../../../green.utils';
import type { ReportResult } from '../../../../report.types';
import { parseReportResult } from '../../../../report.utils';
import { GreenParksBlock } from './green-parks-block';

type GreenSection = NonNullable<ReportResult['sections']['green']>;
type StubMarker = { id: string; position: LngLat; anchor?: string; node: ReactNode };
type StubProps = {
  label: string;
  markers: readonly StubMarker[];
  overlays?: readonly MapOverlay[];
  boundsRequestId?: number;
  onViewportChange?: (viewport: { bounds: LngLatBounds; zoom: number }) => void;
  ref?: Ref<MapCanvasController>;
};

const stub = vi.hoisted(() => ({
  fitBounds: vi.fn<(bounds: LngLatBounds) => void>(),
  last: undefined as StubProps | undefined,
}));

vi.mock('@/components/map/map-canvas', () => ({
  MapCanvas: (props: StubProps) => {
    stub.last = props;
    useImperativeHandle(props.ref, () => ({
      zoomIn: vi.fn(),
      zoomOut: vi.fn(),
      fitBounds: stub.fitBounds,
    }));
    return (
      <div role="region" aria-label={props.label}>
        {props.markers.map((marker) => (
          <span key={marker.id}>{marker.node}</span>
        ))}
      </div>
    );
  },
}));

const [titeica, , tineretului] = CORESSI_PARKS;
if (!titeica || !tineretului) throw new Error('fixture has too few parks');

function mapLoads() {
  act(() => {
    stub.last?.onViewportChange?.({
      bounds: [
        [0, 0],
        [1, 1],
      ],
      zoom: 15,
    });
  });
}

function marker(id: string): StubMarker {
  const found = stub.last?.markers.find((item) => item.id === id);
  if (!found) throw new Error(`no marker ${id}`);
  return found;
}

function parsedPark(section: GreenSection, id: string): GreenPark {
  const park = section.parks.find((item) => item.id === id);
  if (!park) throw new Error(`no park ${id}`);
  return park;
}

function contains([[west, south], [east, north]]: LngLatBounds, [lng, lat]: LngLat) {
  return lng >= west && lng <= east && lat >= south && lat <= north;
}

async function renderCoressiMap({ isLoaded = true } = {}) {
  const result = parseReportResult(buildCoressiResult());
  const section = result?.sections.green;
  if (!result || !section) throw new Error('fixture has no green section');
  const report = { ...buildReportRow(CORESSI_ADDRESS), status: 'ready' as const, result };
  const { user } = await renderWithProviders(
    <GreenParksBlock report={report} parks={listedParks(section)} />,
  );
  await screen.findByRole('region', { name: /Harta spațiilor verzi/ });
  if (isLoaded) mapLoads();
  return { user, section };
}

describe('GreenMap', () => {
  beforeEach(() => {
    stub.fitBounds.mockClear();
    stub.last = undefined;
  });

  it('puts the badge of the park next to the address beside its outline, away from the pin', async () => {
    const { section } = await renderCoressiMap();
    const extent = parkExtent(section, parsedPark(section, titeica.id));
    const [[, south], [east, north]] = extent;

    expect(marker(titeica.id).position).toEqual([east, (south + north) / 2]);
    expect(marker(titeica.id).position[0]).toBeGreaterThan(CORESSI_ADDRESS.longitude);
    expect(marker(tineretului.id).position).toEqual(tineretului.center);
    expect(marker('address').anchor).toBe('bottom');
    expect(screen.getByText('Strada Diaconul Coressi')).toBeInTheDocument();
    expect(stub.last?.overlays?.find((overlay) => overlay.id === 'green-areas')).toMatchObject({
      outlineWidth: 2,
      outlineColorToken: '--ps-leaf-800',
    });
  });

  it('zooms onto the pressed small park, shrinks the pin and returns to the overview', async () => {
    const { user, section } = await renderCoressiMap();
    const card = screen.getByRole('button', { name: /Parcul Gheorghe Țițeica/ });

    await user.click(card);

    expect(stub.fitBounds).toHaveBeenCalledTimes(1);
    const frame = stub.fitBounds.mock.calls[0]?.[0];
    if (!frame) throw new Error('the map did not move');
    const [[west, south], [east, north]] = parkExtent(section, parsedPark(section, titeica.id));
    expect(contains(frame, [west, south]) && contains(frame, [east, north])).toBe(true);
    expect(contains(frame, [CORESSI_ADDRESS.longitude, CORESSI_ADDRESS.latitude])).toBe(true);
    expect(frame[1][0] - frame[0][0]).toBeLessThan(0.003);
    expect(marker('address').anchor).toBe('center');
    expect(screen.queryByText('Strada Diaconul Coressi')).not.toBeInTheDocument();
    expect(stub.last?.boundsRequestId).toBe(0);

    await user.click(card);

    expect(stub.last?.boundsRequestId).toBe(1);
    expect(stub.fitBounds).toHaveBeenCalledTimes(1);
    expect(marker('address').anchor).toBe('bottom');
    expect(screen.getByText('Strada Diaconul Coressi')).toBeInTheDocument();
  });

  it('zooms onto a park pressed while the map is still loading once the map is ready', async () => {
    const { user, section } = await renderCoressiMap({ isLoaded: false });
    const card = screen.getByRole('button', { name: /Parcul Gheorghe Țițeica/ });

    await user.click(card);

    expect(card).toHaveAttribute('aria-pressed', 'true');
    expect(stub.fitBounds).not.toHaveBeenCalled();

    mapLoads();

    expect(stub.fitBounds).toHaveBeenCalledTimes(1);
    const frame = stub.fitBounds.mock.calls[0]?.[0];
    if (!frame) throw new Error('the map did not move');
    const [[west, south], [east, north]] = parkExtent(section, parsedPark(section, titeica.id));
    expect(contains(frame, [west, south]) && contains(frame, [east, north])).toBe(true);

    await user.click(card);
    mapLoads();

    expect(stub.fitBounds).toHaveBeenCalledTimes(1);
    expect(stub.last?.boundsRequestId).toBe(1);
  });

  it('zooms onto a large park and keeps the full address pin', async () => {
    const { user, section } = await renderCoressiMap();

    await user.click(screen.getByRole('button', { name: /Parcul Tineretului/ }));

    const frame = stub.fitBounds.mock.calls[0]?.[0];
    if (!frame) throw new Error('the map did not move');
    const [[west, south], [east, north]] = parkExtent(section, parsedPark(section, tineretului.id));
    expect(contains(frame, [west, south]) && contains(frame, [east, north])).toBe(true);
    expect(marker('address').anchor).toBe('bottom');
    expect(screen.getByText('Strada Diaconul Coressi')).toBeInTheDocument();
  });
});
