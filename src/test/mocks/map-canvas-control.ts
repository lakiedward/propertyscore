type StubTilePin = {
  id: string;
  position: [number, number];
  price: number;
  currency: string;
};

export const STUB_PICK_LABEL = 'stub-map-pick';

export const mapCanvasStubControl: {
  shouldFail: boolean;
  tilePins: StubTilePin[];
  pickPosition: [number, number];
} = {
  shouldFail: false,
  tilePins: [],
  pickPosition: [21.22571, 45.75372],
};
