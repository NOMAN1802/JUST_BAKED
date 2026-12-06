export interface SparklineProps {
  /** The figure for each day of the period, oldest first (display only, already summed). */
  values: number[];
  color: string;
  /** Text for screen readers and the hover title, such as "Daily sales, 01/12 to 06/12". */
  label: string;
  variant?: 'bars' | 'line';
  width?: number;
  height?: number;
}

/**
 * A tiny trend for a stat card. The exact numbers are in the dashboard's charts and table view,
 * so this only shows the shape. Bars grow from a zero baseline (negative days point down).
 */
export const Sparkline = ({
  values,
  color,
  label,
  variant = 'bars',
  width = 84,
  height = 48,
}: SparklineProps) => {
  // A trend needs at least two days with a figure; one lone bar reads as a glitch.
  if (values.filter((v) => v !== 0).length < 2) return null;
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const span = max - min || 1;
  const y = (v: number) => ((max - v) / span) * (height - 2) + 1;
  const zero = y(0);
  const step = width / values.length;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img">
      <title>{label}</title>
      {variant === 'bars' ? (
        values.map((v, i) => {
          const top = Math.min(y(v), zero);
          const h = Math.max(Math.abs(zero - y(v)), v === 0 ? 0 : 1.5);
          return (
            <rect
              key={i}
              x={i * step + step * 0.18}
              y={top}
              width={Math.max(step * 0.64, 1)}
              height={h}
              rx={Math.min(2, step * 0.3)}
              fill={color}
            />
          );
        })
      ) : (
        <polyline
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={values.map((v, i) => `${(i + 0.5) * step},${y(v)}`).join(' ')}
        />
      )}
    </svg>
  );
};
