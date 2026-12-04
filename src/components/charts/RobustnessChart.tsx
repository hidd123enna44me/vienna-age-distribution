import type { LodoCohortMaeRow } from '../../types/data';
import type { DynamicRobustnessRow } from '../../utils/liveRobustness';
import { formatPP, formatPctValue } from '../../utils/formatters';

export type RobustnessChartView = 'specs' | 'lodo_r2' | 'lodo_mae';

export interface RobustnessChartProps {
  specifications: DynamicRobustnessRow[];
  lodoCohortMae: LodoCohortMaeRow[];
  view: RobustnessChartView;
  onDeleteRow?: (id: string) => void;
  activeLabel?: string;
  baselineLabel?: string;
}

export function RobustnessChart({
  specifications,
  lodoCohortMae,
  view,
  onDeleteRow,
  activeLabel = 'Active Selection',
  baselineLabel = 'Baseline Reference',
}: RobustnessChartProps) {
  if (view === 'specs') {
    const width = 720;
    const rowH = 30;
    const margin = { top: 26, right: 102, bottom: 42, left: 252 };
    const height = margin.top + margin.bottom + specifications.length * rowH;
    const plotW = width - margin.left - margin.right;

    const allVals = specifications.flatMap((s) => [s.R2_CoDa_pct, s.R2_50_64_pct]);
    const minObserved = allVals.length > 0 ? Math.min(...allVals) : 0;
    const minDomain = Math.min(0, Math.floor(minObserved / 10) * 10);
    const maxDomain = 100;
    const span = Math.max(10, maxDomain - minDomain);
    const scaleX = (v: number) =>
      margin.left + ((Math.max(minDomain, Math.min(maxDomain, v)) - minDomain) / span) * plotW;
    const zeroX = scaleX(0);

    const xTicks: number[] = [];
    const step = minDomain < -60 ? 25 : 20;
    for (let t = Math.ceil(minDomain / step) * step; t <= 100; t += step) {
      xTicks.push(t);
    }
    if (!xTicks.includes(0)) xTicks.push(0);
    if (!xTicks.includes(100)) xTicks.push(100);
    xTicks.sort((a, b) => a - b);

    const firstCustomIdx = specifications.findIndex((s) => s.isCustom);

    return (
      <div data-testid="robustness-spec-chart">
        <div className="m3-chart-svg-wrap">
          <svg
            className="m3-chart-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Dynamic robustness dumbbell chart comparing overall CoDa R-squared and 50 to 64 cohort R-squared across econometric tests and custom variable sets"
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
                    y={height - margin.bottom + 17}
                    textAnchor="middle"
                    fontSize={10}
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
              const isPrimary = spec.id === 'primary_fe';
              const isCustom = Boolean(spec.isCustom);
              const xOverall = scaleX(spec.R2_CoDa_pct);
              const x5064 = scaleX(spec.R2_50_64_pct);
              const canDelete = Boolean(onDeleteRow && specifications.length > 1);
              const labelColor = isPrimary
                ? '#B85038'
                : isCustom
                  ? '#8B5A2B'
                  : '#24211E';

              return (
                <g key={spec.id}>
                  {idx % 2 === 0 && (
                    <rect
                      x={4}
                      y={margin.top + idx * rowH}
                      width={width - 8}
                      height={rowH}
                      fill={isCustom ? '#F7EFE6' : '#FAF7F2'}
                      rx={2}
                    />
                  )}

                  {firstCustomIdx === idx && idx > 0 && (
                    <line
                      x1={8}
                      y1={margin.top + idx * rowH}
                      x2={width - 8}
                      y2={margin.top + idx * rowH}
                      stroke="#B85038"
                      strokeOpacity={0.45}
                      strokeWidth={1.2}
                      strokeDasharray="4 3"
                    />
                  )}

                  <text
                    x={margin.left - 10}
                    y={cy + 3.5}
                    textAnchor="end"
                    fontSize={10.5}
                    fontWeight={isPrimary || isCustom ? 700 : 500}
                    fill={labelColor}
                  >
                    {spec.specification.length > 42
                      ? `${spec.specification.slice(0, 40)}…`
                      : spec.specification}
                  </text>

                  {/* Connector between Overall and 50-64 */}
                  <line
                    x1={Math.min(xOverall, x5064)}
                    y1={cy}
                    x2={Math.max(xOverall, x5064)}
                    y2={cy}
                    stroke={isCustom ? '#D99B66' : '#C9BFAE'}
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
                    r={4.8}
                    fill={isNegative50_64 ? '#B85038' : '#5C768D'}
                    stroke="#FFFFFF"
                    strokeWidth={1.2}
                  />

                  {/* Overall CoDa R2 marker */}
                  <circle
                    cx={xOverall}
                    cy={cy}
                    r={5.3}
                    fill={isCustom ? '#D9822B' : '#4A725D'}
                    stroke="#FFFFFF"
                    strokeWidth={1.2}
                  />

                  <text
                    x={Math.max(xOverall, x5064) + 7}
                    y={cy + 3.5}
                    fontSize={9.5}
                    fontWeight={600}
                    fill="#24211E"
                    className="tabular-nums"
                  >
                    {spec.R2_CoDa_pct.toFixed(1)}% / {spec.R2_50_64_pct.toFixed(1)}%
                  </text>

                  {canDelete && (
                    <g
                      role="button"
                      tabIndex={0}
                      aria-label={`Remove ${spec.specification}`}
                      style={{ cursor: 'pointer' }}
                      data-testid={`robustness-delete-row-${spec.id}`}
                      onClick={() => onDeleteRow?.(spec.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onDeleteRow?.(spec.id);
                        }
                      }}
                    >
                      <circle
                        cx={width - 14}
                        cy={cy}
                        r={8}
                        fill="#EFE7DA"
                        stroke="#D8CEC0"
                        strokeWidth={0.8}
                      />
                      <text
                        x={width - 14}
                        y={cy + 3.5}
                        textAnchor="middle"
                        fontSize={10.5}
                        fontWeight={700}
                        fill="#6E665D"
                      >
                        ×
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            <text
              x={margin.left + plotW / 2}
              y={height - 6}
              textAnchor="middle"
              fontSize={11}
              fontWeight={600}
              fill="#433D37"
            >
              Signed R² (%) — Overall CoDa R² / 50–64 Cohort R² (Click × to remove any row)
            </text>
          </svg>
        </div>

        <div className="m3-chart-legend">
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#4A725D', borderRadius: '50%' }} />
            Overall CoDa R² (Active Spec)
          </span>
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#D9822B', borderRadius: '50%' }} />
            Custom Comparison Set R²
          </span>
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#5C768D', borderRadius: '50%' }} />
            50–64 Cohort R² (≥ 0%)
          </span>
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#B85038', borderRadius: '50%' }} />
            50–64 Out-of-Sample Collapse (&lt; 0%)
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
            aria-label="23-fold Leave-One-District-Out Cross-Validation cohort R-squared comparison"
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
                { label: baselineLabel, val: row.r2_5var_pct, color: '#D9822B', y: yTop },
                { label: activeLabel, val: row.r2_6var_pct, color: '#4A725D', y: yTop + barH + 4 },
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
                    const clamped = Math.max(minVal, Math.min(maxVal, b.val));
                    const xVal = scaleX(clamped);
                    const bx = clamped >= 0 ? zeroX : xVal;
                    const bw = Math.max(2, Math.abs(xVal - zeroX));
                    const fill = b.val < 0 ? '#B85038' : b.color;
                    const txtX = clamped >= 0 ? bx + bw + 6 : bx - 6;
                    return (
                      <g key={b.label}>
                        <rect x={bx} y={b.y} width={bw} height={barH} rx={2} fill={fill} />
                        <text
                          x={txtX}
                          y={b.y + barH - 2}
                          textAnchor={clamped >= 0 ? 'start' : 'end'}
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
            {baselineLabel} LODO R² (≥ 0%)
          </span>
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#B85038' }} />
            Out-of-Sample Collapse (&lt; 0%)
          </span>
          <span className="m3-legend-item">
            <span className="m3-legend-swatch" style={{ backgroundColor: '#4A725D' }} />
            {activeLabel} LODO R²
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
              { label: baselineLabel, val: row.mae_5var_pp, color: '#B85038', y: yTop },
              { label: activeLabel, val: row.mae_6var_pp, color: '#4A725D', y: yTop + barH + 4 },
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
          {baselineLabel} LODO MAE (pp)
        </span>
        <span className="m3-legend-item">
          <span className="m3-legend-swatch" style={{ backgroundColor: '#4A725D' }} />
          {activeLabel} LODO MAE (pp)
        </span>
      </div>
    </div>
  );
}
