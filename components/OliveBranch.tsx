/**
 * A single restrained olive sprig, drawn in line. Decorative only: it takes its
 * colour from `currentColor` and is hidden from assistive technology.
 */
const LEAF = "M0 0C11 -9 30 -10 44 0C30 10 11 9 0 0Z";

const leaves: Array<[x: number, y: number, rotate: number, scale: number]> = [
  [28, 166, -62, 0.95],
  [40, 148, 12, 1],
  [58, 124, -70, 1.05],
  [70, 108, 4, 1.1],
  [90, 86, -76, 1],
  [100, 72, -6, 1.05],
  [122, 52, -80, 0.9],
  [130, 42, -18, 0.95],
  [150, 26, -48, 0.85],
];

export function OliveBranch({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 190 190"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 184C44 136 92 78 172 14" />
      {leaves.map(([x, y, rotate, scale], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}>
          <path d={LEAF} />
          <path d="M4 0H38" strokeWidth="0.6" />
        </g>
      ))}
      <path d="M82 96C86 104 88 110 87 118" />
      <ellipse cx="87" cy="125" rx="5.5" ry="7.5" />
      <path d="M112 62C118 68 122 74 123 81" />
      <ellipse cx="124" cy="88" rx="5" ry="7" />
    </svg>
  );
}
