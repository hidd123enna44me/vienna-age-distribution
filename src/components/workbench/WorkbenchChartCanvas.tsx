import { useMemo, useState } from 'react';
import type { ProjectData } from '../../hooks/useProjectData';
import type { CohortKey, ExplorerVariableMeta } from '../../types/data';
import { COHORT_META } from '../../utils/codaMath';
import {
  formatDistrictShort,
  formatEuroSqm,
  formatPP,
  formatPctValue,
  formatSqm,
} from '../../utils/formatters';
import type { LiveRegressionResult } from '../../utils/liveRegression';
import { ViennaChoropleth } from '../map';
import { ExplanatoryFlowchart } from './ExplanatoryFlowchart';

export type GraphMode =
  | 'flowchart'
  | 'map'
  | 'cohort_fit'
  | 'ame'
  | 'calibration'
  | 'bivariate'
  | 'heatmap';

const GRAPH_MODES: Array<{ value: GraphMode; label: string }> = [
  { value: 'flowchart', label: 'Explanatory Power Flowchart' },
  { value: 'map', label: '23-District Map' },
  { value: 'cohort_fit', label: 'Cohort R² & Fit' },
  { value: 'ame', label: 'Standardized AMEs' },
  { value: 'calibration', label: 'Observed vs. Predicted' },
  { value: 'bivariate', label: 'Scatter (X vs. Cohort)' },
  { value: 'heatmap', label: 'Overlap / Correlation Matrix' },
];

export interface WorkbenchChartCanvasProps {
  data: ProjectData;
  regression: LiveRegressionResult;
  baseline5Reg: LiveRegressionResult;
  selectedVars: string[];
  varMetaMap: Record<string, ExplorerVariableMeta>;
  selectedDistrict: number;
  onSelectDistrict: (distNum: number) => void;
}

export function WorkbenchChartCanvas({
  data,
  regression,
  baseline5Reg,
  selectedVars,
  varMetaMap,
  selectedDistrict,
  onSelectDistrict,
}: WorkbenchChartCanvasProps) {
  const [graphMode, setGraphMode] = useState<GraphMode>('flowchart');
  const [mapMetric, setMapMetric] = useState<string>('res:u15');
  const [calibCohort, setCalibCohort] = useState<'all' | CohortKey>('50_64');
  const [bivX, setBivX] = useState<string>(selectedVars[0] ?? 'share_academic');
  const [bivY, setBivY] = useState<CohortKey>('50_64');

  const safeBivX = selectedVars.includes(bivX)
    ? bivX
    : (selectedVars[0] ?? 'share_academic');

  const predByDist = useMemo(() => {
    const out: Record<number, (typeof regression.districtPredictions)[number]> = {};
    for (const r of regression.districtPredictions) out[r.dist_num] = r;
    return out;
  }, [regression.districtPredictions]);

  const mapValues = useMemo(() => {
    const vals: Record<number, number> = {};
    for (const d of data.explorer.districts) {
      if (mapMetric.startsWith('obs:')) {
        const ck = mapMetric.slice(4) as CohortKey;
        vals[d.dist_num] = (predByDist[d.dist_num]?.observed[ck] ?? 0) * 100;
      } else if (mapMetric.startsWith('pred:')) {
        const ck = mapMetric.slice(5) as CohortKey;
        vals[d.dist_num] = (predByDist[d.dist_num]?.predicted[ck] ?? 0) * 100;
      } else if (mapMetric.startsWith('res:')) {
        const ck = mapMetric.slice(4) as CohortKey;
        vals[d.dist_num] = predByDist[d.dist_num]?.residualPP[ck] ?? 0;
      } else if (mapMetric === 'mae') {
        vals[d.dist_num] = predByDist[d.dist_num]?.maePP ?? 0;
      } else {
        const raw = Number(d[mapMetric] ?? 0);
        const unit = varMetaMap[mapMetric]?.unit ?? 'share';
        vals[d.dist_num] = unit === 'share' ? raw * 100 : raw;
      }
    }
    return vals;
  }, [data.explorer.districts, mapMetric, predByDist, varMetaMap]);

  const mapIsDiverging = mapMetric.startsWith('res:');

  const formatMapVal = (v: number): string => {
    if (mapMetric.startsWith('res:')) return `${v >= 0 ? '+' : ''}${v.toFixed(2)} pp`;
    if (mapMetric === 'mae') return `${v.toFixed(2)} pp`;
    if (mapMetric.startsWith('obs:') || mapMetric.startsWith('pred:')) return `${v.toFixed(1)}%`;
    const unit = varMetaMap[mapMetric]?.unit ?? 'share';
    if (unit === 'sqm') return formatSqm(v, 1);
    if (unit === 'eur_sqm') return formatEuroSqm(v, 2);
    if (unit === 'share') return `${v.toFixed(1)}%`;
    return v.toFixed(2);
  };

  return (
    <section className="wb-graph-card" data-testid="workbench-graph-card">
      <div className="wb-graph-header">
        <div>
          <h2 style={{ fontSize: '1.15rem' }}>Interactive Visual Canvas</h2>
          <p style={{ margin: '0.15rem 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            All charts reflect the live variable, category, and estimator selection above ({regression.n}{' '}
            observations · CoDa R² = {regression.overallR2Pct.toFixed(2)}%).
          </p>
        </div>

        <div className="wb-graph-mode-tabs" role="tablist" aria-label="Switch visualization style">
          {GRAPH_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              role="tab"
              aria-selected={graphMode === m.value}
              className={`wb-graph-tab${graphMode === m.value ? ' is-active' : ''}`}
              onClick={() => setGraphMode(m.value)}
              data-testid={`graph-tab-${m.value}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. Sankey Explanatory Flowchart */}
      {graphMode === 'flowchart' && <ExplanatoryFlowchart regression={regression} />}

      {/* 2. 23-District Choropleth */}
      {graphMode === 'map' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div className="wb-graph-subcontrols">
            <label htmlFor="wb-map-metric" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              Map Variable / Diagnostic:
            </label>
            <select
              id="wb-map-metric"
              className="m3-select"
              value={mapMetric}
              onChange={(e) => setMapMetric(e.target.value)}
              data-testid="wb-map-metric-select"
            >
              <optgroup label="Live Model Residuals (Observed − Predicted)">
                {COHORT_META.map((c) => (
                  <option key={`res:${c.key}`} value={`res:${c.key}`}>
                    Residual: {c.label} (pp)
                  </option>
                ))}
                <option value="mae">District Mean Absolute Error (MAE, pp)</option>
              </optgroup>
              <optgroup label="Selected Predictor Variables">
                {Object.values(varMetaMap).map((v) => (
                  <option key={v.key} value={v.key}>
                    {v.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Observed Age Cohorts (%)">
                {COHORT_META.map((c) => (
                  <option key={`obs:${c.key}`} value={`obs:${c.key}`}>
                    Observed: {c.label} (%)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Live Model Predicted Cohorts (%)">
                {COHORT_META.map((c) => (
                  <option key={`pred:${c.key}`} value={`pred:${c.key}`}>
                    Predicted: {c.label} (%)
                  </option>
                ))}
              </optgroup>
            </select>
            <span style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
              Focused District:{' '}
              <strong>
                {formatDistrictShort(
                  selectedDistrict,
                  predByDist[selectedDistrict]?.district_name ?? '',
                )}
              </strong>{' '}
              (MAE {formatPP(predByDist[selectedDistrict]?.maePP ?? 0, 2)} · Cook&apos;s D ={' '}
              {(predByDist[selectedDistrict]?.cooksD ?? 0).toFixed(3)})
            </span>
          </div>

          <div style={{ maxWidth: '580px', width: '100%', margin: '0 auto' }}>
            <ViennaChoropleth
              geojson={data.geojson}
              colorMode={mapIsDiverging ? 'diverging' : 'sequential'}
              sequentialPalette="terracotta"
              valuesByDistrict={mapValues}
              formatValue={formatMapVal}
              metricLabel={mapMetric}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={onSelectDistrict}
              testId="wb-choropleth-map"
            />
          </div>
        </div>
      )}

      {/* 3. Cohort R² & Fit Comparison vs Baseline */}
      {graphMode === 'cohort_fit' && (
        <div className="wb-svg-stage" data-testid="wb-cohort-fit-chart">
          {(() => {
            const W = 980;
            const H = 360;
            const m = { top: 28, right: 24, bottom: 48, left: 54 };
            const pw = W - m.left - m.right;
            const ph = H - m.top - m.bottom;
            const step = pw / 5;
            const bw = Math.min(54, step * 0.34);
            const scaleY = (v: number) => m.top + ph - (Math.max(0, Math.min(100, v)) / 100) * ph;

            return (
              <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Per-cohort R2 comparison">
                {[0, 20, 40, 60, 80, 100].map((t) => (
                  <g key={t}>
                    <line
                      x1={m.left}
                      y1={scaleY(t)}
                      x2={W - m.right}
                      y2={scaleY(t)}
                      stroke="#E2DBD0"
                      strokeDasharray={t === 80 ? '5 4' : undefined}
                    />
                    <text x={m.left - 8} y={scaleY(t) + 4} textAnchor="end" fontSize={11} fill="#6E665D">
                      {t}%
                    </text>
                  </g>
                ))}
                {COHORT_META.map((c, idx) => {
                  const cx = m.left + idx * step + step / 2;
                  const rBase = baseline5Reg.cohortMetrics[c.key].r2Pct;
                  const rCur = regression.cohortMetrics[c.key].r2Pct;
                  const diff = rCur - rBase;
                  return (
                    <g key={c.key}>
                      <rect
                        x={cx - bw - 3}
                        y={scaleY(rBase)}
                        width={bw}
                        height={scaleY(0) - scaleY(rBase)}
                        rx={3}
                        fill="#C9BFAE"
                      />
                      <text
                        x={cx - bw / 2 - 3}
                        y={scaleY(rBase) - 5}
                        textAnchor="middle"
                        fontSize={10.5}
                        fill="#6E665D"
                        className="tabular-nums"
                      >
                        {rBase.toFixed(1)}%
                      </text>
                      <rect
                        x={cx + 3}
                        y={scaleY(rCur)}
                        width={bw}
                        height={scaleY(0) - scaleY(rCur)}
                        rx={3}
                        fill={c.color}
                      />
                      <text
                        x={cx + bw / 2 + 3}
                        y={scaleY(rCur) - 5}
                        textAnchor="middle"
                        fontSize={11}
                        fontWeight={700}
                        fill="#24211E"
                        className="tabular-nums"
                      >
                        {rCur.toFixed(1)}% ({diff >= 0 ? '+' : ''}
                        {diff.toFixed(1)})
                      </text>
                      <text
                        x={cx}
                        y={H - 18}
                        textAnchor="middle"
                        fontSize={12}
                        fontWeight={700}
                        fill="#24211E"
                      >
                        {c.label}
                      </text>
                    </g>
                  );
                })}
                <text x={m.left} y={14} fontSize={11.5} fill="#6E665D">
                  Gray: 5-Var Baseline R² ({baseline5Reg.overallR2Pct.toFixed(2)}%) · Colored: Active Selection R² (
                  {regression.overallR2Pct.toFixed(2)}%)
                </text>
              </svg>
            );
          })()}
        </div>
      )}

      {/* 4. Live Standardized AMEs (Multi-Column Compact Grid) */}
      {graphMode === 'ame' && (
        <div className="wb-ame-grid" data-testid="wb-ame-grid">
          {regression.coefficients.map((row) => {
            const vals = COHORT_META.map((c) => ({
              cohort: c,
              val: row.byCohort[c.key].amePP,
            }));
            const maxAbs = Math.max(0.5, ...vals.map((v) => Math.abs(v.val)));
            const W = 360;
            const H = 128;
            const m = { top: 6, right: 52, bottom: 10, left: 96 };
            const pw = W - m.left - m.right;
            const zeroX = m.left + pw / 2;
            const halfW = pw / 2;
            const step = (H - m.top - m.bottom) / 5;

            return (
              <div key={row.predictorKey} className="wb-ame-card">
                <div className="m3-ame-row-head">
                  <strong style={{ fontSize: '0.82rem' }}>{row.shortLabel}</strong>
                  <span className="m3-badge tabular-nums">VIF {row.vif.toFixed(2)}</span>
                </div>
                <svg viewBox={`0 0 ${W} ${H}`}>
                  <line x1={zeroX} y1={m.top} x2={zeroX} y2={H - m.bottom} stroke="#433D37" strokeWidth={1.1} />
                  {vals.map((item, i) => {
                    const y = m.top + i * step + 2;
                    const bh = Math.max(10, step - 5);
                    const dx = (item.val / maxAbs) * halfW;
                    const bx = item.val >= 0 ? zeroX : zeroX + dx;
                    const bw = Math.max(1.5, Math.abs(dx));
                    return (
                      <g key={item.cohort.key}>
                        <text x={m.left - 5} y={y + bh * 0.78} textAnchor="end" fontSize={10} fill="#24211E">
                          {item.cohort.shortLabel}
                        </text>
                        <rect
                          x={bx}
                          y={y}
                          width={bw}
                          height={bh}
                          rx={2}
                          fill={item.val >= 0 ? '#4A725D' : '#B85038'}
                        />
                        <text
                          x={item.val >= 0 ? bx + bw + 4 : bx - 4}
                          y={y + bh * 0.78}
                          textAnchor={item.val >= 0 ? 'start' : 'end'}
                          fontSize={9.5}
                          fontWeight={600}
                          fill="#24211E"
                          className="tabular-nums"
                        >
                          {item.val >= 0 ? '+' : ''}
                          {item.val.toFixed(2)} pp
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. Observed vs Predicted Calibration */}
      {graphMode === 'calibration' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div className="wb-graph-subcontrols">
            <label htmlFor="wb-calib-cohort" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              Cohort Filter:
            </label>
            <select
              id="wb-calib-cohort"
              className="m3-select"
              value={calibCohort}
              onChange={(e) => setCalibCohort(e.target.value as 'all' | CohortKey)}
            >
              <option value="all">All 5 Cohorts (115 pts)</option>
              {COHORT_META.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label} (R² = {regression.cohortMetrics[c.key].r2Pct.toFixed(1)}%)
                </option>
              ))}
            </select>
          </div>
          <div className="wb-svg-stage" style={{ maxWidth: '480px', margin: '0 auto' }}>
            {(() => {
              const pts: Array<{ obs: number; pred: number; dist: number; name: string; color: string; clabel: string }> = [];
              const activeCohorts =
                calibCohort === 'all' ? COHORT_META : COHORT_META.filter((c) => c.key === calibCohort);
              for (const dp of regression.districtPredictions) {
                for (const c of activeCohorts) {
                  pts.push({
                    obs: dp.observed[c.key] * 100,
                    pred: dp.predicted[c.key] * 100,
                    dist: dp.dist_num,
                    name: dp.district_name,
                    color: c.color,
                    clabel: c.shortLabel,
                  });
                }
              }
              const minV = Math.max(0, Math.floor(Math.min(...pts.map((p) => Math.min(p.obs, p.pred))) - 2));
              const maxV = Math.ceil(Math.max(...pts.map((p) => Math.max(p.obs, p.pred))) + 2);
              const S = 520;
              const m = 52;
              const scX = (v: number) => m + ((v - minV) / Math.max(1, maxV - minV)) * (S - 2 * m);
              const scY = (v: number) => S - scX(v);
              const ticks = Array.from({ length: 5 }, (_, idx) =>
                Math.round(minV + (idx * (maxV - minV)) / 4),
              );
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <svg viewBox={`0 0 ${S} ${S}`} role="img" aria-label="Observed vs Predicted calibration scatter">
                    <rect x={m} y={m} width={S - 2 * m} height={S - 2 * m} fill="#FAF7F2" stroke="#E2DBD0" />
                    {ticks.map((t) => (
                      <g key={t}>
                        <line x1={scX(t)} y1={m} x2={scX(t)} y2={S - m} stroke="#E2DBD0" strokeWidth={0.8} />
                        <line x1={m} y1={scY(t)} x2={S - m} y2={scY(t)} stroke="#E2DBD0" strokeWidth={0.8} />
                        <text x={scX(t)} y={S - m + 16} textAnchor="middle" fontSize={10.5} fill="#6E665D">
                          {t}%
                        </text>
                        <text x={m - 8} y={scY(t) + 3.5} textAnchor="end" fontSize={10.5} fill="#6E665D">
                          {t}%
                        </text>
                      </g>
                    ))}
                    <line x1={m} y1={S - m} x2={S - m} y2={m} stroke="#433D37" strokeDasharray="5 4" strokeWidth={1.6} />
                    <text x={S - m - 8} y={m + 18} textAnchor="end" fontSize={10.5} fontWeight={600} fill="#433D37">
                      Perfect fit (y = x)
                    </text>
                    {pts.map((p, idx) => (
                      <circle
                        key={`${p.dist}-${idx}`}
                        cx={scX(p.obs)}
                        cy={scY(p.pred)}
                        r={p.dist === selectedDistrict ? 6.5 : 4.6}
                        fill={p.color}
                        stroke="#FFFFFF"
                        strokeWidth={1.2}
                        style={{ cursor: 'pointer' }}
                        onClick={() => onSelectDistrict(p.dist)}
                      >
                        <title>{`${p.name} (${p.clabel}): Obs ${p.obs.toFixed(2)}% vs Pred ${p.pred.toFixed(2)}%`}</title>
                      </circle>
                    ))}
                    <text x={S / 2} y={S - 10} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="#24211E">
                      Observed Cohort Share (%)
                    </text>
                    <text
                      x={15}
                      y={S / 2}
                      textAnchor="middle"
                      fontSize={11.5}
                      fontWeight={600}
                      fill="#24211E"
                      transform={`rotate(-90 15 ${S / 2})`}
                    >
                      Predicted Cohort Share (%)
                    </text>
                  </svg>
                  <div className="m3-chart-legend" style={{ justifyContent: 'center', marginTop: 0 }}>
                    {COHORT_META.map((c) => (
                      <span key={c.key} className="m3-legend-item">
                        <span className="m3-legend-swatch" style={{ backgroundColor: c.color, borderRadius: '50%' }} />
                        {c.shortLabel}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* 6. Bivariate X vs Y Explorer */}
      {graphMode === 'bivariate' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div className="wb-graph-subcontrols">
            <label htmlFor="wb-biv-x" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              X Predictor:
            </label>
            <select
              id="wb-biv-x"
              className="m3-select"
              value={safeBivX}
              onChange={(e) => setBivX(e.target.value)}
            >
              {Object.values(varMetaMap).map((v) => (
                <option key={v.key} value={v.key}>
                  {v.label}
                </option>
              ))}
            </select>
            <label htmlFor="wb-biv-y" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              Y Age Cohort:
            </label>
            <select
              id="wb-biv-y"
              className="m3-select"
              value={bivY}
              onChange={(e) => setBivY(e.target.value as CohortKey)}
            >
              {COHORT_META.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="wb-svg-stage" style={{ maxWidth: '820px', margin: '0 auto' }}>
            {(() => {
              const unit = varMetaMap[safeBivX]?.unit ?? 'share';
              const pts = data.explorer.districts.map((d) => ({
                dist: d.dist_num,
                name: d.district_name,
                x: unit === 'share' ? Number(d[safeBivX] ?? 0) * 100 : Number(d[safeBivX] ?? 0),
                y: Number(d[`p_${bivY}`] ?? 0) * 100,
              }));
              const n = pts.length;
              const mx = pts.reduce((s, p) => s + p.x, 0) / n;
              const my = pts.reduce((s, p) => s + p.y, 0) / n;
              let num = 0;
              let dx2 = 0;
              let dy2 = 0;
              for (const p of pts) {
                num += (p.x - mx) * (p.y - my);
                dx2 += (p.x - mx) ** 2;
                dy2 += (p.y - my) ** 2;
              }
              const r = Math.sqrt(dx2 * dy2) > 0 ? num / Math.sqrt(dx2 * dy2) : 0;
              const slope = dx2 > 0 ? num / dx2 : 0;
              const intercept = my - slope * mx;
              const minX = Math.min(...pts.map((p) => p.x));
              const maxX = Math.max(...pts.map((p) => p.x));
              const minY = Math.min(...pts.map((p) => p.y)) - 1.5;
              const maxY = Math.max(...pts.map((p) => p.y)) + 1.5;

              const W = 760;
              const H = 360;
              const m = { top: 26, right: 24, bottom: 44, left: 54 };
              const scX = (x: number) => m.left + ((x - minX) / Math.max(1e-6, maxX - minX)) * (W - m.left - m.right);
              const scY = (y: number) => H - m.bottom - ((y - minY) / Math.max(1e-6, maxY - minY)) * (H - m.top - m.bottom);

              return (
                <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Bivariate scatter">
                  <line
                    x1={scX(minX)}
                    y1={scY(intercept + slope * minX)}
                    x2={scX(maxX)}
                    y2={scY(intercept + slope * maxX)}
                    stroke="#B85038"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                  {pts.map((p) => (
                    <g key={p.dist} style={{ cursor: 'pointer' }} onClick={() => onSelectDistrict(p.dist)}>
                      <circle
                        cx={scX(p.x)}
                        cy={scY(p.y)}
                        r={p.dist === selectedDistrict ? 7 : 5}
                        fill={p.dist === selectedDistrict ? '#D9822B' : '#24211E'}
                        stroke="#FFFFFF"
                        strokeWidth={1.3}
                      >
                        <title>{`${p.name}: X=${p.x.toFixed(2)}, Y=${p.y.toFixed(2)}%`}</title>
                      </circle>
                      <text x={scX(p.x) + 7} y={scY(p.y) - 4} fontSize={10} fill="#433D37">
                        D{p.dist}
                      </text>
                    </g>
                  ))}
                  <text x={m.left} y={16} fontSize={11.5} fontWeight={700} fill="#24211E">
                    Pearson r = {r >= 0 ? '+' : ''}
                    {r.toFixed(3)} (r² = {formatPctValue(r * r * 100, 1)})
                  </text>
                  <text x={W / 2} y={H - 10} textAnchor="middle" fontSize={11.5} fontWeight={600}>
                    {varMetaMap[safeBivX]?.label ?? safeBivX}
                  </text>
                </svg>
              );
            })()}
          </div>
        </div>
      )}

      {/* 7. Pairwise Overlap / Correlation Matrix Heatmap */}
      {graphMode === 'heatmap' && (
        <div className="table-scroll" data-testid="wb-correlation-heatmap">
          <table className="editorial-table">
            <caption>Pairwise Pearson Correlation Matrix (r) Across Active Predictors</caption>
            <thead>
              <tr>
                <th>Predictor</th>
                {regression.varianceDecomposition.map((v) => (
                  <th key={v.predictorKey} className="align-right">
                    {v.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {regression.varianceDecomposition.map((rowVar, i) => (
                <tr key={rowVar.predictorKey}>
                  <td>
                    <strong>{rowVar.shortLabel}</strong>
                  </td>
                  {regression.correlationMatrix[i]?.map((rVal, j) => {
                    const absR = Math.abs(rVal);
                    const bg =
                      i === j
                        ? 'var(--surface-subtle)'
                        : absR > 0.7
                          ? 'rgba(184, 80, 56, 0.22)'
                          : absR > 0.4
                            ? 'rgba(217, 130, 43, 0.16)'
                            : 'rgba(74, 114, 93, 0.10)';
                    return (
                      <td
                        key={`${i}-${j}`}
                        className="align-right tabular-nums"
                        style={{ backgroundColor: bg, fontWeight: absR > 0.7 && i !== j ? 700 : 500 }}
                      >
                        {rVal.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
