'use client';

import type { EquityPoint } from '../../src/judge.js';

interface EquityChartProps {
  redName: string;
  blueName: string;
  redCurve?: EquityPoint[];
  blueCurve?: EquityPoint[];
  capital: number;
}

function buildPolyline(
  points: EquityPoint[],
  width: number,
  height: number,
  pad: number,
  minVal: number,
  maxVal: number,
): string {
  if (points.length < 2) return '';
  const span = Math.max(1, maxVal - minVal);
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  return points
    .map((pt, i) => {
      const x = pad + (i / (points.length - 1)) * innerW;
      const y = pad + innerH - ((pt.equity - minVal) / span) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function EquityChart({
  redName,
  blueName,
  redCurve = [],
  blueCurve = [],
  capital,
}: EquityChartProps) {
  const hasRed = redCurve.length >= 2;
  const hasBlue = blueCurve.length >= 2;
  if (!hasRed && !hasBlue) return null;

  const allValues = [
    capital,
    ...redCurve.map((p) => p.equity),
    ...blueCurve.map((p) => p.equity),
  ];
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);
  const width = 680;
  const height = 220;
  const pad = 16;

  const redLine = hasRed ? buildPolyline(redCurve, width, height, pad, minVal, maxVal) : '';
  const blueLine = hasBlue ? buildPolyline(blueCurve, width, height, pad, minVal, maxVal) : '';
  const baseSpan = Math.max(1, maxVal - minVal);
  const baseY = pad + (height - pad * 2) - ((capital - minVal) / baseSpan) * (height - pad * 2);
  const startDay = redCurve[0]?.day ?? blueCurve[0]?.day ?? '';
  const endDay = redCurve[redCurve.length - 1]?.day ?? blueCurve[blueCurve.length - 1]?.day ?? '';

  return (
    <div className="equity-panel">
      <div className="equity-head">
        <span>Equity Curve (from Krexa API)</span>
        <div className="equity-legend">
          {hasRed ? <span className="legend-red">{redName}</span> : null}
          {hasBlue ? <span className="legend-blue">{blueName}</span> : null}
        </div>
      </div>

      <svg
        className="equity-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Equity curve comparing ${redName} and ${blueName}`}
      >
        <line
          x1={pad}
          y1={baseY}
          x2={width - pad}
          y2={baseY}
          stroke="var(--rule-soft)"
          strokeDasharray="4 4"
          strokeWidth="1.5"
        />
        {redLine ? (
          <polyline fill="none" stroke="var(--red)" strokeWidth="2.5" points={redLine} />
        ) : null}
        {blueLine ? (
          <polyline fill="none" stroke="var(--blue)" strokeWidth="2.5" points={blueLine} />
        ) : null}
      </svg>

      <div className="equity-axis">
        <span>{startDay}</span>
        <span>
          Range: ${minVal.toFixed(0)} – ${maxVal.toFixed(0)} (start ${capital.toLocaleString()})
        </span>
        <span>{endDay}</span>
      </div>
    </div>
  );
}
