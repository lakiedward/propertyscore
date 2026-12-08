export type BrandProduct = 'core' | 'physical' | 'smartcheck';

export type BrandTone = 'color' | 'inverse';

export type BrandMarkPart = {
  d: string;
  className: string;
  strokeWidth?: number;
  fillRule?: 'evenodd';
};

const CORE_HOUSE = 'M4 40.8V23.4L24 7.3l20 16.1v17.4h-3.6V24.9L24 11.9 7.6 24.9v15.9Z';
const CORE_WINDOWS_AND_BARS =
  'M19.6 19.3h2.9v2.9h-2.9ZM23.9 19.3h2.9v2.9h-2.9ZM19.6 23.5h2.9v2.9h-2.9ZM23.9 23.5h2.9v2.9h-2.9ZM13.9 36.6h5.4v4.2h-5.4ZM22.7 32.1h5.3v8.7h-5.3ZM31.4 27h5.3v13.8h-5.3Z';

const PHYSICAL_HOUSE = 'M4.5 23.5 22 9l17.5 14.5M8.5 20.5V40h11';
const PHYSICAL_WINDOWS =
  'M12 24.5h2.5v2.5H12ZM15.3 24.5h2.5v2.5h-2.5ZM12 27.8h2.5v2.5H12ZM15.3 27.8h2.5v2.5h-2.5Z';
const PHYSICAL_LENS = 'M24 31.5a7 7 0 1 0 14 0a7 7 0 1 0-14 0Z';
const PHYSICAL_HANDLE = 'M36.3 36.8l6.2 6.2';

const SMARTCHECK_PIN =
  'M24 46 10.82 30.51A17.3 17.3 0 1 1 37.18 30.51ZM10.99 20.79 24 11.5l13.01 9.29A13.1 13.1 0 1 0 10.99 20.79ZM24 16.2l9 6.43v6.32L24 39.5l-9-10.55v-6.32ZM20.9 22.6h2.7v2.7h-2.7ZM24.4 22.6h2.7v2.7h-2.7ZM20.9 26.1h2.7v2.7h-2.7ZM24.4 26.1h2.7v2.7h-2.7Z';

export const BRAND_MARK_FRAMES: Readonly<Record<BrandProduct, string>> = {
  core: 'translate(24 24) scale(1.0746) translate(-24 -24.05)',
  physical: 'translate(24 24) scale(0.95) translate(-23.65 -26.15)',
  smartcheck: 'translate(24 24) scale(0.8182) translate(-24 -24)',
};

export const BRAND_MARK_VIEWBOXES: Readonly<Record<BrandProduct, string>> = {
  core: '0.5 0 47 48',
  physical: '2.1 0 43.8 48',
  smartcheck: '7.85 0 32.3 48',
};

export const BRAND_MARKS: Readonly<
  Record<BrandProduct, Record<BrandTone, readonly BrandMarkPart[]>>
> = {
  core: {
    color: [
      { d: CORE_HOUSE, className: 'fill-brand' },
      { d: CORE_WINDOWS_AND_BARS, className: 'fill-brand' },
    ],
    inverse: [
      { d: CORE_HOUSE, className: 'fill-on-inverse' },
      { d: CORE_WINDOWS_AND_BARS, className: 'fill-cta' },
    ],
  },
  physical: {
    color: [
      { d: PHYSICAL_HOUSE, className: 'fill-none stroke-brand', strokeWidth: 3.8 },
      { d: PHYSICAL_WINDOWS, className: 'fill-brand' },
      { d: PHYSICAL_LENS, className: 'fill-none stroke-brand', strokeWidth: 3.8 },
      { d: PHYSICAL_HANDLE, className: 'fill-none stroke-brand', strokeWidth: 4.4 },
    ],
    inverse: [
      { d: PHYSICAL_HOUSE, className: 'fill-none stroke-cta', strokeWidth: 3.8 },
      { d: PHYSICAL_WINDOWS, className: 'fill-cta' },
      { d: PHYSICAL_LENS, className: 'fill-none stroke-on-inverse', strokeWidth: 3.8 },
      { d: PHYSICAL_HANDLE, className: 'fill-none stroke-on-inverse', strokeWidth: 4.4 },
    ],
  },
  smartcheck: {
    color: [{ d: SMARTCHECK_PIN, className: 'fill-info', fillRule: 'evenodd' }],
    inverse: [{ d: SMARTCHECK_PIN, className: 'fill-on-inverse', fillRule: 'evenodd' }],
  },
};
