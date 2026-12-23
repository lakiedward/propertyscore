const BUILDING_WINDOWS = [
  { x: 214, width: 38, top: 34, rows: 6, columns: 3 },
  { x: 258, width: 30, top: 58, rows: 4, columns: 2 },
  { x: 176, width: 30, top: 74, rows: 3, columns: 2 },
] as const;

export function ReportOverallScene() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 320 140"
      preserveAspectRatio="xMaxYMax meet"
      className="pointer-events-none absolute right-0 bottom-0 -z-10 h-28 w-full overflow-visible w560:h-36 w820:h-40 w1080:h-44"
    >
      <path
        d="M-2400 116C-1900 104 -1400 124 -1000 114C-760 106 -560 126 -400 122C-240 108 -80 126 0 118C62 100 112 112 164 98C214 84 262 66 320 60V140H-2400Z"
        className="fill-on-info-soft opacity-15"
      />
      <rect x="208" y="26" width="50" height="114" rx="3" className="fill-on-info-soft" />
      <rect x="254" y="50" width="40" height="90" rx="3" className="fill-on-info-muted" />
      <rect x="170" y="66" width="42" height="74" rx="3" className="fill-on-info-soft opacity-85" />
      {BUILDING_WINDOWS.map((building) =>
        Array.from({ length: building.rows }, (_, row) =>
          Array.from({ length: building.columns }, (_, column) => (
            <rect
              key={`${building.x}-${row}-${column}`}
              x={building.x + column * (building.width / building.columns) + 2}
              y={building.top + row * 14}
              width="7"
              height="8"
              rx="1.5"
              className="fill-info-highlight"
            />
          )),
        ),
      )}
      <rect x="150" y="96" width="4" height="30" rx="2" className="fill-category-green" />
      <circle cx="152" cy="92" r="16" className="fill-category-green-fill" />
      <rect x="298" y="104" width="3.5" height="24" rx="1.75" className="fill-category-green" />
      <circle cx="300" cy="100" r="12" className="fill-category-green-fill" />
      <path
        d="M-2400 132C-1900 120 -1400 138 -1000 126C-760 120 -560 136 -400 128C-260 138 -110 118 0 132C70 116 132 126 192 114C244 104 286 108 320 100V140H-2400Z"
        className="fill-category-green-fill opacity-70"
      />
      <path
        d="M-2400 138C-1900 130 -1400 142 -1000 134C-760 130 -560 140 -400 136C-220 126 -80 142 0 140C88 126 206 136 320 122V140H-2400Z"
        className="fill-category-green-surface"
      />
    </svg>
  );
}
