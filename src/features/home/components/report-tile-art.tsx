import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { HomeCategory } from '../home.categories';

type ReportTileArtKind = HomeCategory | 'prices';

type ArtTone = {
  wave: string;
  soft: string;
  mid: string;
  ink: string;
  line: string;
};

const ART_TONE = {
  safety: {
    wave: 'fill-category-safety-surface',
    soft: 'fill-category-safety-surface',
    mid: 'fill-category-safety-fill',
    ink: 'fill-category-safety',
    line: 'stroke-category-safety',
  },
  city: {
    wave: 'fill-category-city-surface',
    soft: 'fill-category-city-surface',
    mid: 'fill-category-city-fill',
    ink: 'fill-category-city',
    line: 'stroke-category-city',
  },
  transport: {
    wave: 'fill-category-transport-surface',
    soft: 'fill-category-transport-surface',
    mid: 'fill-category-transport-fill',
    ink: 'fill-category-transport-strong',
    line: 'stroke-category-transport-strong',
  },
  green: {
    wave: 'fill-category-green-surface',
    soft: 'fill-category-green-surface',
    mid: 'fill-category-green-fill',
    ink: 'fill-category-green',
    line: 'stroke-category-green',
  },
  education: {
    wave: 'fill-category-education-surface',
    soft: 'fill-category-education-surface',
    mid: 'fill-category-education-fill',
    ink: 'fill-category-education',
    line: 'stroke-category-education',
  },
  health: {
    wave: 'fill-category-health-surface',
    soft: 'fill-category-health-surface',
    mid: 'fill-category-health-fill',
    ink: 'fill-category-health',
    line: 'stroke-category-health',
  },
  shopping: {
    wave: 'fill-category-shopping-surface',
    soft: 'fill-category-shopping-surface',
    mid: 'fill-category-shopping-fill',
    ink: 'fill-category-shopping',
    line: 'stroke-category-shopping',
  },
  prices: {
    wave: 'fill-category-city-surface',
    soft: 'fill-category-city-surface',
    mid: 'fill-category-city-fill',
    ink: 'fill-category-city',
    line: 'stroke-category-city',
  },
} as const satisfies Record<ReportTileArtKind, ArtTone>;

const LINE = 'fill-none [stroke-linecap:round] [stroke-linejoin:round] stroke-[2.5]';

type ReportTileArtProps = {
  kind: ReportTileArtKind;
};

export function ReportTileArt({ kind }: ReportTileArtProps) {
  const tone = ART_TONE[kind];

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      <svg
        viewBox="0 0 200 80"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 h-1/2 w-full"
      >
        <path
          d="M0 62C46 46 86 70 134 50C164 37 186 33 200 31V80H0Z"
          className={cn(tone.wave, 'opacity-50')}
        />
        <path d="M70 80C108 66 152 70 200 52V80Z" className={tone.wave} />
      </svg>
      <svg
        viewBox="0 0 96 96"
        className="absolute right-2.5 bottom-2.5 size-15 w480:right-3 w480:bottom-3 w480:size-20"
      >
        {ART[kind](tone)}
      </svg>
    </div>
  );
}

const ART = {
  safety: (tone) => (
    <>
      <path d="M6 38C6 26 90 26 90 38L76 60H20Z" className={tone.mid} />
      <path d="M6 38C6 26 90 26 90 38L76 60H20Z" className={cn(LINE, tone.line)} />
      <path d="M18 60H78C78 71 65 78 48 78C31 78 18 71 18 60Z" className={tone.ink} />
      <path d="M18 60H78C78 71 65 78 48 78C31 78 18 71 18 60Z" className={cn(LINE, tone.line)} />
      <path
        d="M48 36.5L50 41.7L55.6 42L51.2 45.6L52.7 51L48 47.9L43.3 51L44.8 45.6L40.4 42L46 41.7Z"
        className="fill-category-transport-fill stroke-category-transport-strong stroke-[1.5] [stroke-linejoin:round]"
      />
    </>
  ),
  city: (tone) => (
    <>
      <path
        d="M8 88C30 90 36 74 56 74"
        className={cn(LINE, tone.line, 'stroke-3 [stroke-dasharray:5_6]')}
      />
      <circle cx="8" cy="88" r="4" className={tone.ink} />
      <path
        d="M62 6C46 6 36 18 36 32C36 52 62 72 62 72C62 72 88 52 88 32C88 18 78 6 62 6Z"
        className={tone.mid}
      />
      <path
        d="M62 6C46 6 36 18 36 32C36 52 62 72 62 72C62 72 88 52 88 32C88 18 78 6 62 6Z"
        className={cn(LINE, tone.line)}
      />
      <circle cx="62" cy="32" r="9" className="fill-card" />
      <circle cx="62" cy="32" r="9" className={cn(LINE, tone.line)} />
    </>
  ),
  transport: (tone) => (
    <>
      <rect x="34" y="12" width="28" height="7" rx="3.5" className={tone.ink} />
      <rect x="16" y="18" width="64" height="58" rx="11" className={tone.mid} />
      <rect x="16" y="18" width="64" height="58" rx="11" className={cn(LINE, tone.line)} />
      <rect x="23" y="26" width="50" height="24" rx="4" className="fill-card" />
      <path d="M48 26V50" className={cn(LINE, tone.line)} />
      <circle cx="28" cy="62" r="4" className="fill-card" />
      <circle cx="68" cy="62" r="4" className="fill-card" />
      <path d="M40 63H56" className={cn(LINE, tone.line)} />
      <rect x="22" y="74" width="13" height="11" rx="3" className={tone.ink} />
      <rect x="61" y="74" width="13" height="11" rx="3" className={tone.ink} />
    </>
  ),
  green: (tone) => (
    <>
      <path d="M22 80C20 42 48 18 84 14C84 50 62 80 22 80Z" className={tone.mid} />
      <path d="M22 80C20 42 48 18 84 14C84 50 62 80 22 80Z" className={cn(LINE, tone.line)} />
      <path d="M22 80C40 60 56 44 74 26" className={cn(LINE, tone.line)} />
      <path d="M42 58H58M52 47L52 34" className={cn(LINE, tone.line)} />
      <path d="M22 80L12 90" className={cn(LINE, tone.line)} />
    </>
  ),
  education: (tone) => (
    <>
      <path d="M8 28V80C24 77 38 79 48 86C58 79 72 77 88 80V28Z" className={tone.mid} />
      <path d="M48 30C38 22 24 20 12 22V72C24 70 38 72 48 80Z" className="fill-card" />
      <path d="M48 30C58 22 72 20 84 22V72C72 70 58 72 48 80Z" className="fill-card" />
      <path
        d="M48 30C38 22 24 20 12 22V72C24 70 38 72 48 80C58 72 72 70 84 72V22C72 20 58 22 48 30V80"
        className={cn(LINE, tone.line)}
      />
      <path
        d="M20 34C27 33 34 35 40 38M20 46C27 45 34 47 40 50M56 38C62 35 69 33 76 34M56 50C62 47 69 45 76 46"
        className={cn(LINE, tone.line, 'opacity-60')}
      />
    </>
  ),
  health: (tone) => (
    <>
      <path d="M36 26V18H60V26" className={cn(LINE, tone.line)} />
      <rect x="14" y="26" width="68" height="56" rx="11" className="fill-card" />
      <rect x="14" y="26" width="68" height="56" rx="11" className={cn(LINE, tone.line)} />
      <path d="M41 40H55V49H64V61H55V70H41V61H32V49H41Z" className={tone.mid} />
      <path d="M41 40H55V49H64V61H55V70H41V61H32V49H41Z" className={cn(LINE, tone.line)} />
    </>
  ),
  shopping: (tone) => (
    <>
      <path d="M24 30H84L76 62H30Z" className={tone.mid} />
      <path d="M8 18H19L30 62H76L84 30H22" className={cn(LINE, tone.line)} />
      <path d="M44 30L46 62M62 30L60 62M27 46H80" className={cn(LINE, tone.line, 'opacity-60')} />
      <path d="M30 62L27 72H78" className={cn(LINE, tone.line)} />
      <circle cx="34" cy="80" r="5" className="fill-card" />
      <circle cx="34" cy="80" r="5" className={cn(LINE, tone.line)} />
      <circle cx="72" cy="80" r="5" className="fill-card" />
      <circle cx="72" cy="80" r="5" className={cn(LINE, tone.line)} />
    </>
  ),
  prices: (tone) => (
    <>
      <rect x="58" y="40" width="28" height="48" rx="3" className={tone.soft} />
      <rect x="58" y="40" width="28" height="48" rx="3" className={cn(LINE, tone.line)} />
      <rect x="18" y="12" width="44" height="76" rx="3" className={tone.mid} />
      <rect x="18" y="12" width="44" height="76" rx="3" className={cn(LINE, tone.line)} />
      {[22, 36, 50, 64].map((y) =>
        [25, 37, 49].map((x) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="7" height="8" rx="1.5" className="fill-card" />
        )),
      )}
      <rect x="35" y="76" width="10" height="12" rx="1.5" className={tone.ink} />
      <path d="M66 52H78M66 64H78M66 76H78" className={cn(LINE, tone.line, 'opacity-60')} />
    </>
  ),
} as const satisfies Record<ReportTileArtKind, (tone: ArtTone) => ReactNode>;
