/** Overlapping time spans, like a waterfall. */
export const BrandMark = () => (
  <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden className="shrink-0 text-sidebar-primary">
    <g fill="currentColor">
      <rect y={1} width={20} height={4} rx={1.5} />
      <rect x={3} y={8} width={9} height={4} rx={1.5} opacity={0.6} />
      <rect x={9} y={15} width={8} height={4} rx={1.5} />
    </g>
  </svg>
)
