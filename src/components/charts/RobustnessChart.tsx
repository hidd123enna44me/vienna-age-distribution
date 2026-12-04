import type { LodoCohortMaeRow, RobustnessSpecRow } from '../../types/data';
import { formatPP, formatPctValue } from '../../utils/formatters';

export type RobustnessChartView = 'specs' | 'lodo_r2' | 'lodo_mae';

export interface RobustnessChartProps {
  specifications: RobustnessSpecRow[];
  lodoCohortMae: LodoCohortMaeRow[];
  view: RobustnessChartView;
}

export function RobustnessChart({
  specifications,
  lodoCohortMae,
  view,
}: RobustnessChartProps) {
  if (view === 'specs') {
    const width = 680;
    const rowH = 32;
    const margin = { top: 28, right: 64, bottom: 42, left: 245 };
    const height = margin.top + margin.bottom + specifications.length * rowH;
    const plotW = width - margin.left - margin.right;

    const allVals = specifications.flatMap((s) => [s.R2_CoDa_pct, s.R2_50_64_pct]);
    const minDomain = Math.min(0, Math.floor(Math.min(...allVals) / 10) * 10);
    const maxDomain = 100;
    const span = maxDomain - minDomain;
    const scaleX = (v: number) => margin.left + ((v - minDomain) / span) * plotW;
    const zeroX = scaleX(0);

    const xTicks: number[] = [];
    for (let t = minDomain; t <= 100; t += 20) {
      xTicks.push(t);
    }
    if (!xTicks.includes(0)) xTicks.push(0);
    xTicks.sort((a, b) => a - b);

    return (
      <div data-testid="robustness-spec-chart">
        <div className="m3-chart-svg-wrap">
          <svg
            className="m3-chart-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="14-specification robustness chart comparing overall CoDa R-squared and 50 to 64 cohort R-squared including negative LODO values"
          >
            {xTicks.map((t) => {
              const px = scaleX(t);
              const isZero = t === 0;
              return (
                <g key={t}>
                  <line
                    x1={px}
                    y1={margin.top - 4}
                    x2={px}
                    y2={height - margin.bottom}
                    stroke={isZero ? '#433D37' : '#E2DBD0'}
                    strokeWidth={isZero ? 1.5 : 1}
                    strokeDasharray={isZero ? '4 3' : undefined}
                  />
                  <text
                    x={px}
                    y={height - margin.bottom + 18}
                    textAnchor="middle"
                    fontSize={10.5}
                    fontWeight={isZero ? 700 : 400}
                    fill={isZero ? '#24211E' : '#6E665D'}
                  >
                    {t}%
                  </text>
                </g>
              );
            })}

            {specifications.map((spec, idx) => {
              const cy = margin.top + idx * rowH + rowH / 2;
              const isNegative50_64 = spec.R2_50_64_pct < 0;
              const isPrimary = spec.specification.startsWith('1. Extended');
              const xOverall = scaleX(spec.R2_CoDa_pct);
              const x5064 = scaleX(spec.R2_50_64_pct);

              return (
                <g key={spec.specification}>
                  {idx % 2 === 0 && (
                    <rect
                      x={4}
                      y={margin.top + idx * rowH}
                      width={width - 8}
                      height={rowH}
                      fill="#FAF7F2"
                      rx={2}
                    />
                  )}
                  <text
                    x={margin.left - 10}
                    y={cy + 4}
                    textAnchor="end"
                    fontSize={11}
                    fontWeight={isPrimary ? 700 : 500}
                    fill={isPrimary ? '#B85038' : '#24211E'}
                  >
                    {spec.specification}
                  </text>

                  {/* Connector between Overall and 50-64 */}
                  <line
                    x1={Math.min(xOverall, x5064)}
                    y1={cy}
                    x2={Math.max(xOverall, x5064)}
                    y2={cy}
                    stroke="#C9BFAE"
                    strokeWidth={2}
                  />

                  {/* Negative 50-64 stem from 0 if < 0 */}
                  {isNegative50_64 && (
                    <line
                      x1={zeroX}
                      y1={cy}
                      x2={x5064}
                      y2={cy}
                      stroke="#B85038"
                      strokeWidth={2.5}
                    />
                  )}

                  {/* 50-64 marker */}
                  <circle
                    cx={x5064}
                    cy={cy}
                    r={5}
                    fill={isNegative50_64 ? '#B85038' : '#5C768D'}
                    stroke="#FFFFFF"
                    strokeWidth={1.2}
                  />

                  {/* Overall CoDa R2 marker */}
                  <circle
                    cx={xOverall}
                    cy={cy}
                    r={5.5}
                    fill="#4A725D"
                    stroke="#FFFFFF"
                    strokeWidth={1.2}
                  />

                  <text
                    x={Math.max(xOverall, x5064) + 8}
                    y={cy + 4}
                    fontSize={10}
                    fontWeight={600}
                    fill="#24211E"
                    className="tabular-nums"
                  >
                    {spec.R2_CoDa_pct.toFixed(1)}% / {spec.R2_50_64_pct.toFixed(1)}%
                  </text>
                </g>
              );
            })}

            <text
              x={margin.left + plotW / 2}
              y={height - 6}
              textAnchor="middle"
              fontSize={11.5}
              fontWeight={600}
              fill="#433D37"
            >
              Signed R² (%) — Negative Out-of-Sample R² Preserved Without Clipping
            </text>
          </svg>
        </div>

        <div className="m3-chart-legend">
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#4A725D', borderRadius: '50%' }} />
            Overall CoDa R² (%)
          </span>
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#5C768D', borderRadius: '50%' }} />
            50–64 Cohort R² (≥ 0%)
          </span>
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#B85038', borderRadius: '50%' }} />
            50–64 Out-of-Sample Collapse (&lt; 0%, e.g. −44.0%)
          </span>
        </div>
      </div>
    );
  }

  // LODO per-cohort R2 (signed negative domain) or LODO MAE
  const width = 640;
  const height = 270;
  const margin = { top: 22, right: 64, bottom: 42, left: 108 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const rowStep = plotH / Math.max(lodoCohortMae.length, 1);
  const barH = 13;

  if (view === 'lodo_r2') {
    const minVal = Math.min(
      -50,
      Math.floor(
        Math.min(...lodoCohortMae.flatMap((r) => [r.r2_5var_pct, r.r2_6var_pct])) / 10,
      ) * 10,
    );
    const maxVal = 100;
    const scaleX = (v: number) => margin.left + ((v - minVal) / (maxVal - minVal)) * plotW;
    const zeroX = scaleX(0);
    const ticks = [-50, -25, 0, 25, 50, 75, 100];

    return (
      <div data-testid="robustness-spec-chart">
        <div className="m3-chart-svg-wrap">
          <svg
            className="m3-chart-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="23-fold Leave-One-District-Out Cross-Validation cohort R-squared comparison showing negative 5-variable values"
          >
            {ticks.map((t) => {
              const px = scaleX(t);
              const isZero = t === 0;
              return (
                <g key={t}>
                  <line
                    x1={px}
                    y1={margin.top}
                    x2={px}
                    y2={margin.top + plotH}
                    stroke={isZero ? '#24211E' : '#E2DBD0'}
                    strokeWidth={isZero ? 1.6 : 1}
                  />
                  <text
                    x={px}
                    y={margin.top + plotH + 17}
                    textAnchor="middle"
                    fontSize={10.5}
                    fontWeight={isZero ? 700 : 400}
                    fill={isZero ? '#24211E' : '#6E665D'}
                  >
                    {t}%
                  </text>
                </g>
              );
            })}

            {lodoCohortMae.map((row, idx) => {
              const yTop = margin.top + idx * rowStep + (rowStep - barH * 2 - 4) / 2;
              const bars = [
                { label: '5-Var', val: row.r2_5var_pct, color: '#D9822B', y: yTop },
                { label: '6-Var', val: row.r2_6var_pct, color: '#4A725D', y: yTop + barH + 4 },
              ];
              return (
                <g key={row.cohort}>
                  <text
                    x={margin.left - 10}
                    y={yTop + barH + 3}
                    textAnchor="end"
                    fontSize={12}
                    fontWeight={600}
                    fill="#24211E"
                  >
                    {row.cohort}
                  </text>
                  {bars.map((b) => {
                    const xVal = scaleX(b.val);
                    const bx = b.val >= 0 ? zeroX : xVal;
                    const bw = Math.max(2, Math.abs(xVal - zeroX));
                    const fill = b.val < 0 ? '#B85038' : b.color;
                    const txtX = b.val >= 0 ? bx + bw + 6 : bx - 6;
                    return (
                      <g key={b.label}>
                        <rect x={bx} y={b.y} width={bw} height={barH} rx={2} fill={fill} />
                        <text
                          x={txtX}
                          y={b.y + barH - 2}
                          textAnchor={b.val >= 0 ? 'start' : 'end'}
                          fontSize={10}
                          fontWeight={700}
                          fill={fill}
                          className="tabular-nums"
                        >
                          {formatPctValue(b.val, 1)}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}

            <text
              x={margin.left + plotW / 2}
              y={height - 5}
              textAnchor="middle"
              fontSize={11.5}
              fontWeight={600}
              fill="#433D37"
            >
              23-Fold LODO Out-of-Sample R² (%) — Signed Scale [−50%, +100%]
            </text>
          </svg>
        </div>

        <div className="m3-chart-legend">
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#D9822B' }} />
            5-Var LODO R² (≥ 0%)
          </span>
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#B85038' }} />
            5-Var LODO R² (&lt; 0%: 15–29 −2.0%, 50–64 −44.0%, 65+ −21.5%)
          </span>
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#4A725D' }} />
            6-Var LODO R² (+share_mid_flat)
          </span>
        </div>
      </div>
    );
  }

  // LODO MAE view
  const maxMae = Math.max(
    2.5,
    Math.ceil(Math.max(...lodoCohortMae.flatMap((r) => [r.mae_5var_pp, r.mae_6var_pp])) * 2) / 2,
  );
  const scaleMaeX = (v: number) => margin.left + (v / maxMae) * plotW;

  return (
    <div data-testid="robustness-spec-chart">
      <div className="m3-chart-svg-wrap">
        <svg
          className="m3-chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="23-fold LODO out-of-sample Mean Absolute Error comparison in percentage points"
        >
          {[0, 0.5, 1.0, 1.5, 2.0, 2.5].map((t) => {
            if (t > maxMae) return null;
            const px = scaleMaeX(t);
            return (
              <g key={t}>
                <line x1={px} y1={margin.top} x2={px} y2={margin.top + plotH} stroke="#E2DBD0" />
                <text x={px} y={margin.top + plotH + 17} textAnchor="middle" fontSize={10.5} fill="#6E665D">
                  {t.toFixed(1)} pp
                </text>
              </g>
            );
          })}

          {lodoCohortMae.map((row, idx) => {
            const yTop = margin.top + idx * rowStep + (rowStep - barH * 2 - 4) / 2;
            const bars = [
              { label: '5-Var', val: row.mae_5var_pp, color: '#B85038', y: yTop },
              { label: '6-Var', val: row.mae_6var_pp, color: '#4A725D', y: yTop + barH + 4 },
            ];
            return (
              <g key={row.cohort}>
                <text
                  x={margin.left - 10}
                  y={yTop + barH + 3}
                  textAnchor="end"
                  fontSize={12}
                  fontWeight={600}
                  fill="#24211E"
                >
                  {row.cohort}
                </text>
                {bars.map((b) => {
                  const bw = Math.max(2, scaleMaeX(b.val) - margin.left);
                  return (
                    <g key={b.label}>
                      <rect x={margin.left} y={b.y} width={bw} height={barH} rx={2} fill={b.color} />
                      <text
                        x={margin.left + bw + 6}
                        y={b.y + barH - 2}
                        fontSize={10}
                        fontWeight={700}
                        fill="#24211E"
                        className="tabular-nums"
                      >
                        {formatPP(b.val, 3)}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}

          <text
            x={margin.left + plotW / 2}
            y={height - 5}
            textAnchor="middle"
            fontSize={11.5}
            fontWeight={600}
            fill="#433D37"
          >
            Out-of-Sample 23-Fold LODO Mean Absolute Error (pp, lower is better)
          </text>
        </svg>
      </div>

      <div className="m3-chart-legend">
        <span className="m3-legend-item">
          <span className="m3-legend-swatch" style={{ backgroundColor: '#B85038' }} />
          5-Var LODO MAE (pp)
        </span>
        <span className="m3-legend-item">
          <span className="m3-legend-swatch" style={{ backgroundColor: '#4A725D' }} />
          6-Var LODO MAE (pp) — 65+ drops from 2.116 pp to 0.881 pp
        </span>
      </div>
    </div>
  );
}
