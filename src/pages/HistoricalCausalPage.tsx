import { useMemo, useState } from 'react';
import type { ProjectData } from '../hooks/useProjectData';
import type { CohortKey } from '../types/data';
import { COHORT_META } from '../utils/codaMath';
import { formatDistrictShort, formatInteger, formatPP, formatPValue } from '../utils/formatters';
import {
  CAUSAL_PRESETS,
  computeHistoricalCausalAnalysis,
  type CohortDidResult,
  type DistrictGrowthRow,
} from '../utils/historicalCausal';
import {
  DataTable,
  EditorialSection,
  InfoNote,
  SegmentedControl,
  StatCallout,
  type DataTableColumn,
} from '../components/common';

export interface HistoricalCausalPageProps {
  data: ProjectData;
  selectedDistrict?: number;
  onSelectDistrict?: (distNum: number) => void;
}

type CausalChartView = 'event_study' | 'trajectories' | 'persistence';

const CUTOFF_OPTIONS = [2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021];

export function HistoricalCausalPage({
  data,
  selectedDistrict,
  onSelectDistrict,
}: HistoricalCausalPageProps) {
  const [activeCohort, setActiveCohort] = useState<CohortKey>('u15');
  const [treatedDistricts, setTreatedDistricts] = useState<number[]>([2, 10, 22]);
  const [cutoffYear, setCutoffYear] = useState<number>(2015);
  const [chartView, setChartView] = useState<CausalChartView>('event_study');

  const result = useMemo(
    () =>
      computeHistoricalCausalAnalysis(
        data.historical,
        treatedDistricts,
        cutoffYear,
        activeCohort,
      ),
    [data.historical, treatedDistricts, cutoffYear, activeCohort],
  );

  const toggleDistrict = (dnum: number) => {
    if (treatedDistricts.includes(dnum)) {
      if (treatedDistricts.length <= 1) return;
      setTreatedDistricts(treatedDistricts.filter((d) => d !== dnum));
    } else {
      if (treatedDistricts.length >= 22) return;
      setTreatedDistricts([...treatedDistricts, dnum].sort((a, b) => a - b));
    }
  };

  const didColumns: DataTableColumn<CohortDidResult>[] = useMemo(
    () => [
      {
        key: 'cohortLabel',
        header: 'Age Cohort',
        sortValue: (r) => r.cohortLabel,
        render: (r) => (
          <strong style={{ color: r.cohortKey === activeCohort ? 'var(--accent-terracotta)' : undefined }}>
            {r.cohortLabel}
          </strong>
        ),
      },
      {
        key: 'attPP',
        header: 'TWFE DiD (ATT)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.attPP,
        render: (r) => (
          <strong>
            {r.attPP >= 0 ? '+' : ''}
            {r.attPP.toFixed(2)} pp{' '}
            <span style={{ color: 'var(--accent-terracotta)' }}>{r.stars}</span>
          </strong>
        ),
      },
      {
        key: 'seCR1',
        header: 'CR1 SE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.seCR1,
        render: (r) => `(${r.seCR1.toFixed(2)})`,
      },
      {
        key: 'pValue',
        header: 'DiD p-val',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.pValue,
        render: (r) => formatPValue(r.pValue),
      },
      {
        key: 'preTrendFailCount',
        header: 'Pre-Trends',
        align: 'center',
        sortValue: (r) => r.preTrendFailCount,
        render: (r) => (
          <span className={`m3-badge ${r.parallelTrendsPass ? 'm3-badge--sage' : 'm3-badge--terracotta'}`}>
            {r.parallelTrendsPass ? 'Parallel Pass' : `${r.preTrendFailCount} sig. lead`}
          </span>
        ),
      },
      {
        key: 'cont10PctPP',
        header: '+10% Pop Supply Shock (TWFE)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.cont10PctPP,
        render: (r) => (
          <strong>
            {r.cont10PctPP >= 0 ? '+' : ''}
            {r.cont10PctPP.toFixed(2)} pp{' '}
            <span style={{ color: 'var(--accent-sage)' }}>{r.contStars}</span>
          </strong>
        ),
      },
      {
        key: 'contPValue',
        header: 'Shock p-val',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.contPValue,
        render: (r) => formatPValue(r.contPValue),
      },
      {
        key: 'r2Persistence91to24',
        header: '1991→2024 R²',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.r2Persistence91to24,
        render: (r) => `${r.r2Persistence91to24.toFixed(1)}%`,
      },
    ],
    [activeCohort],
  );

  const growthColumns: DataTableColumn<DistrictGrowthRow>[] = useMemo(
    () => [
      {
        key: 'dist_num',
        header: 'District',
        sortValue: (r) => r.dist_num,
        render: (r) => (
          <span>
            <strong>{formatDistrictShort(r.dist_num, r.district_name)}</strong>{' '}
            {r.isTreated && (
              <span className="m3-badge m3-badge--terracotta" style={{ marginLeft: '0.25rem' }}>
                Treated
              </span>
            )}
          </span>
        ),
      },
      {
        key: 'pop1991',
        header: '1991 Pop',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.pop1991,
        render: (r) => formatInteger(r.pop1991),
      },
      {
        key: 'pop2011',
        header: '2011 Pop',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.pop2011,
        render: (r) => formatInteger(r.pop2011),
      },
      {
        key: 'pop2024',
        header: '2024 Pop',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.pop2024,
        render: (r) => <strong>{formatInteger(r.pop2024)}</strong>,
      },
      {
        key: 'growth11to24Pct',
        header: '2011→24 Growth',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.growth11to24Pct,
        render: (r) => (
          <strong
            style={{
              color:
                r.growth11to24Pct >= 20
                  ? 'var(--accent-terracotta)'
                  : r.growth11to24Pct <= 5
                    ? 'var(--ink-muted)'
                    : 'var(--accent-sage)',
            }}
          >
            {r.growth11to24Pct >= 0 ? '+' : ''}
            {r.growth11to24Pct.toFixed(1)}%
          </strong>
        ),
      },
      {
        key: 'growth91to24Pct',
        header: '1991→24 Growth',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.growth91to24Pct,
        render: (r) =>
          `${r.growth91to24Pct >= 0 ? '+' : ''}${r.growth91to24Pct.toFixed(1)}%`,
      },
      {
        key: 'deltaU15_11to24_pp',
        header: 'Δ <15 (11→24)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.deltaU15_11to24_pp,
        render: (r) => formatPP(r.deltaU15_11to24_pp, 2),
      },
      {
        key: 'delta65p_11to24_pp',
        header: 'Δ 65+ (11→24)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.delta65p_11to24_pp,
        render: (r) => formatPP(r.delta65p_11to24_pp, 2),
      },
    ],
    [],
  );

  // Event-Study Chart SVG geometry
  const esW = 920;
  const esH = 340;
  const esMargin = { top: 28, right: 34, bottom: 48, left: 66 };
  const esPlotW = esW - esMargin.left - esMargin.right;
  const esPlotH = esH - esMargin.top - esMargin.bottom;

  const esVals = result.eventStudy.flatMap((p) => [p.ciLow, p.ciHigh, 0]);
  const esMinY = Math.floor(Math.min(...esVals) * 2) / 2 - 0.3;
  const esMaxY = Math.ceil(Math.max(...esVals) * 2) / 2 + 0.3;
  const esSpanY = Math.max(1, esMaxY - esMinY);
  const esScaleX = (idx: number) =>
    esMargin.left + (idx / Math.max(1, result.eventStudy.length - 1)) * esPlotW;
  const esScaleY = (v: number) => esMargin.top + ((esMaxY - v) / esSpanY) * esPlotH;

  // Trajectory Chart SVG geometry
  const trVals = result.trajectories.flatMap((t) => [t.treatedMeanPct, t.controlMeanPct]);
  const trMinY = Math.floor(Math.min(...trVals) - 1);
  const trMaxY = Math.ceil(Math.max(...trVals) + 1);
  const trSpanY = Math.max(2, trMaxY - trMinY);
  const trScaleX = (yr: number) => esMargin.left + ((yr - 1991) / (2024 - 1991)) * esPlotW;
  const trScaleY = (v: number) => esMargin.top + ((trMaxY - v) / trSpanY) * esPlotH;

  // Persistence Scatter SVG geometry
  const psVals = result.persistenceScatter.flatMap((p) => [p.y1991Pct, p.y2024Pct]);
  const psMin = Math.floor(Math.min(...psVals) - 1);
  const psMax = Math.ceil(Math.max(...psVals) + 1);
  const psSpan = Math.max(2, psMax - psMin);
  const psW = 540;
  const psH = 400;
  const psM = { top: 24, right: 30, bottom: 48, left: 58 };
  const psPW = psW - psM.left - psM.right;
  const psPH = psH - psM.top - psM.bottom;
  const psScaleX = (v: number) => psM.left + ((v - psMin) / psSpan) * psPW;
  const psScaleY = (v: number) => psM.top + ((psMax - v) / psSpan) * psPH;

  return (
    <div className="wb-main" data-testid="historical-causal-page">
      <EditorialSection
        id="historical-causal"
        eyebrow="Long-Panel Causal Design · STATcube 1991, 2001 & 2011–2024 (N = 368)"
        title="Historical Causal Analysis: Two-Way FE DiD, Event Study & 33-Year Lock-In"
        subtitle="Tests whether major within-district housing & population supply shocks (2011–2024 annual panel, N = 322, District + Year FE with CR1 district-clustered SEs) causally shift demographic age shares, and measures 33-year spatial persistence back to 1991."
      >
        <div className="m3-stack">
          {/* 4 Live Causal KPI Cards */}
          <div className="grid-kpi">
            <StatCallout
              label={`TWFE DiD Effect (${result.activeDid.shortLabel})`}
              value={`${result.activeDid.attPP >= 0 ? '+' : ''}${result.activeDid.attPP.toFixed(2)} pp${result.activeDid.stars}`}
              detail={`CR1 SE = ${result.activeDid.seCR1.toFixed(2)} pp · p = ${formatPValue(result.activeDid.pValue)}`}
              badge={`Post ≥ ${cutoffYear}`}
              accent={result.activeDid.pValue < 0.05 ? 'terracotta' : 'slate'}
              testId="causal-kpi-did"
            />
            <StatCallout
              label="Parallel Pre-Trends Test"
              value={result.activeDid.parallelTrendsPass ? 'Pass (Flat Leads)' : `${result.activeDid.preTrendFailCount} Sig. Lead(s)`}
              detail={`Event-study pre-${cutoffYear} leads vs. ${cutoffYear - 1} baseline`}
              badge={result.activeDid.parallelTrendsPass ? 'Valid DiD' : 'Caution'}
              accent={result.activeDid.parallelTrendsPass ? 'sage' : 'ochre'}
            />
            <StatCallout
              label={`Continuous Supply Shock (+10% Pop)`}
              value={`${result.activeDid.cont10PctPP >= 0 ? '+' : ''}${result.activeDid.cont10PctPP.toFixed(2)} pp${result.activeDid.contStars}`}
              detail={`Within-district log(Pop) TWFE · p = ${formatPValue(result.activeDid.contPValue)}`}
              badge="2011–2024 TWFE"
              accent="terracotta"
            />
            <StatCallout
              label={`33-Year Lock-In (1991 → 2024)`}
              value={`${result.activeDid.r2Persistence91to24.toFixed(1)}% R²`}
              detail={`2001 → 2024 R² = ${result.activeDid.r2Persistence01to24.toFixed(1)}% (r = ${result.activeDid.rPersistence91to24 >= 0 ? '+' : ''}${result.activeDid.rPersistence91to24.toFixed(2)})`}
              badge="Spatial Inertia"
              accent="ochre"
            />
          </div>

          {/* Main Split: 2/3 Left Interactive Chart + 1/3 Right Treatment Designer */}
          <div className="wb-hero-split">
            <div className="m3-chart-card">
              <div className="m3-chart-header">
                <div>
                  <h3 className="m3-chart-title">
                    {chartView === 'event_study'
                      ? `Dynamic Event Study (${result.activeDid.cohortLabel}, 2011–2024)`
                      : chartView === 'trajectories'
                        ? `33-Year Treated vs. Control Means (${result.activeDid.cohortLabel}, 1991–2024)`
                        : `33-Year Persistence: 1991 vs. 2024 Share (${result.activeDid.cohortLabel})`}
                  </h3>
                  <p className="m3-chart-subtitle">
                    Treated ({treatedDistricts.length} districts:{' '}
                    {treatedDistricts.map((d) => `D${d}`).join(', ')}) vs. Remaining{' '}
                    {23 - treatedDistricts.length} Control Districts · Baseline {cutoffYear - 1}.
                  </p>
                </div>
                <SegmentedControl<CausalChartView>
                  label="Select causal visualization"
                  options={[
                    { value: 'event_study', label: 'Event Study (2011–24)' },
                    { value: 'trajectories', label: '33-Yr Paths (1991–24)' },
                    { value: 'persistence', label: '1991 vs. 2024 Lock-In' },
                  ]}
                  value={chartView}
                  onChange={setChartView}
                  testId="historical-chart-view"
                />
              </div>

              {chartView === 'event_study' && (
                <div data-testid="causal-event-study-chart">
                  <div className="m3-chart-svg-wrap">
                    <svg
                      className="m3-chart-svg"
                      viewBox={`0 0 ${esW} ${esH}`}
                      role="img"
                      aria-label="Dynamic Event Study plot showing yearly treatment leads and lags with 95% CR1 clustered confidence intervals"
                    >
                      {/* Horizontal grid & zero line */}
                      {Array.from({ length: 5 }, (_, i) => esMinY + (i / 4) * esSpanY).map((tick) => {
                        const py = esScaleY(tick);
                        return (
                          <g key={tick.toFixed(2)}>
                            <line
                              x1={esMargin.left}
                              y1={py}
                              x2={esW - esMargin.right}
                              y2={py}
                              stroke="#E2DBD0"
                              strokeDasharray="3 3"
                            />
                            <text
                              x={esMargin.left - 8}
                              y={py + 4}
                              textAnchor="end"
                              fontSize={10.5}
                              fill="#6E665D"
                            >
                              {tick.toFixed(1)} pp
                            </text>
                          </g>
                        );
                      })}
                      <line
                        x1={esMargin.left}
                        y1={esScaleY(0)}
                        x2={esW - esMargin.right}
                        y2={esScaleY(0)}
                        stroke="#24211E"
                        strokeWidth={1.4}
                      />

                      {/* Vertical treatment cutoff line */}
                      {(() => {
                        const cutIdx = result.eventStudy.findIndex((p) => p.year === cutoffYear);
                        if (cutIdx <= 0) return null;
                        const cx = (esScaleX(cutIdx - 1) + esScaleX(cutIdx)) / 2;
                        return (
                          <g>
                            <line
                              x1={cx}
                              y1={esMargin.top}
                              x2={cx}
                              y2={esH - esMargin.bottom}
                              stroke="#B85038"
                              strokeWidth={1.6}
                              strokeDasharray="5 4"
                            />
                            <text
                              x={cx + 6}
                              y={esMargin.top + 12}
                              fontSize={10.5}
                              fontWeight={700}
                              fill="#B85038"
                            >
                              Treatment Start ({cutoffYear})
                            </text>
                          </g>
                        );
                      })()}

                      {/* CI Whiskers, Line, and Dots */}
                      <polyline
                        fill="none"
                        stroke="#4A725D"
                        strokeWidth={2}
                        strokeOpacity={0.65}
                        points={result.eventStudy
                          .map((p, idx) => `${esScaleX(idx)},${esScaleY(p.betaPP)}`)
                          .join(' ')}
                      />

                      {result.eventStudy.map((p, idx) => {
                        const px = esScaleX(idx);
                        const py = esScaleY(p.betaPP);
                        const pyLow = esScaleY(p.ciLow);
                        const pyHigh = esScaleY(p.ciHigh);
                        const col = p.isReference
                          ? '#24211E'
                          : p.isPre
                            ? '#5C768D'
                            : p.pValue < 0.05
                              ? '#B85038'
                              : '#4A725D';
                        return (
                          <g key={p.year}>
                            {!p.isReference && (
                              <g>
                                <line
                                  x1={px}
                                  y1={pyLow}
                                  x2={px}
                                  y2={pyHigh}
                                  stroke={col}
                                  strokeWidth={2}
                                  strokeOpacity={0.75}
                                />
                                <line x1={px - 4} y1={pyLow} x2={px + 4} y2={pyLow} stroke={col} strokeWidth={1.5} />
                                <line x1={px - 4} y1={pyHigh} x2={px + 4} y2={pyHigh} stroke={col} strokeWidth={1.5} />
                              </g>
                            )}
                            <circle
                              cx={px}
                              cy={py}
                              r={p.isReference ? 5.5 : 5}
                              fill={col}
                              stroke="#FFFFFF"
                              strokeWidth={1.4}
                            >
                              <title>
                                {`${p.year} (t=${p.relYear >= 0 ? '+' : ''}${p.relYear}): ${p.betaPP.toFixed(2)} pp (SE ${p.seCR1.toFixed(2)}, p=${formatPValue(p.pValue)})`}
                              </title>
                            </circle>
                            <text
                              x={px}
                              y={esH - esMargin.bottom + 18}
                              textAnchor="middle"
                              fontSize={10.5}
                              fontWeight={p.isReference ? 700 : 400}
                              fill={p.isReference ? '#24211E' : '#6E665D'}
                            >
                              {p.year}
                            </text>
                          </g>
                        );
                      })}

                      <text
                        x={esMargin.left + esPlotW / 2}
                        y={esH - 8}
                        textAnchor="middle"
                        fontSize={11.5}
                        fontWeight={600}
                        fill="#433D37"
                      >
                        Year (District &amp; Year FE · 95% CR1 Clustered CIs · Baseline = {cutoffYear - 1})
                      </text>
                    </svg>
                  </div>
                  <div className="m3-chart-legend">
                    <span className="m3-legend-item">
                      <span className="m3-legend-swatch" style={{ backgroundColor: '#5C768D', borderRadius: '50%' }} />
                      Pre-Treatment Leads
                    </span>
                    <span className="m3-legend-item">
                      <span className="m3-legend-swatch" style={{ backgroundColor: '#24211E', borderRadius: '50%' }} />
                      Reference Year ({cutoffYear - 1} = 0 pp)
                    </span>
                    <span className="m3-legend-item">
                      <span className="m3-legend-swatch" style={{ backgroundColor: '#B85038', borderRadius: '50%' }} />
                      Post Effect (p &lt; 0.05)
                    </span>
                    <span className="m3-legend-item">
                      <span className="m3-legend-swatch" style={{ backgroundColor: '#4A725D', borderRadius: '50%' }} />
                      Post Effect (n.s.)
                    </span>
                  </div>
                </div>
              )}

              {chartView === 'trajectories' && (
                <div data-testid="causal-trajectories-chart">
                  <div className="m3-chart-svg-wrap">
                    <svg
                      className="m3-chart-svg"
                      viewBox={`0 0 ${esW} ${esH}`}
                      role="img"
                      aria-label="33-year trajectories comparing treated and control district mean shares from 1991 to 2024"
                    >
                      {Array.from({ length: 5 }, (_, i) => trMinY + (i / 4) * trSpanY).map((tick) => {
                        const py = trScaleY(tick);
                        return (
                          <g key={tick.toFixed(1)}>
                            <line
                              x1={esMargin.left}
                              y1={py}
                              x2={esW - esMargin.right}
                              y2={py}
                              stroke="#E2DBD0"
                              strokeDasharray="3 3"
                            />
                            <text x={esMargin.left - 8} y={py + 4} textAnchor="end" fontSize={10.5} fill="#6E665D">
                              {tick.toFixed(1)}%
                            </text>
                          </g>
                        );
                      })}

                      <line
                        x1={trScaleX(cutoffYear)}
                        y1={esMargin.top}
                        x2={trScaleX(cutoffYear)}
                        y2={esH - esMargin.bottom}
                        stroke="#B85038"
                        strokeWidth={1.5}
                        strokeDasharray="5 4"
                      />

                      <polyline
                        fill="none"
                        stroke="#5C768D"
                        strokeWidth={2.5}
                        points={result.trajectories
                          .map((t) => `${trScaleX(t.year)},${trScaleY(t.controlMeanPct)}`)
                          .join(' ')}
                      />
                      <polyline
                        fill="none"
                        stroke="#B85038"
                        strokeWidth={2.8}
                        points={result.trajectories
                          .map((t) => `${trScaleX(t.year)},${trScaleY(t.treatedMeanPct)}`)
                          .join(' ')}
                      />

                      {result.trajectories.map((t) => (
                        <g key={t.year}>
                          <circle cx={trScaleX(t.year)} cy={trScaleY(t.controlMeanPct)} r={3.8} fill="#5C768D" stroke="#FFF" strokeWidth={1} />
                          <circle cx={trScaleX(t.year)} cy={trScaleY(t.treatedMeanPct)} r={4.2} fill="#B85038" stroke="#FFF" strokeWidth={1} />
                        </g>
                      ))}

                      {[1991, 2001, 2011, 2015, 2020, 2024].map((yr) => (
                        <text
                          key={yr}
                          x={trScaleX(yr)}
                          y={esH - esMargin.bottom + 18}
                          textAnchor="middle"
                          fontSize={10.5}
                          fill="#6E665D"
                        >
                          {yr}
                        </text>
                      ))}

                      <text
                        x={esMargin.left + esPlotW / 2}
                        y={esH - 8}
                        textAnchor="middle"
                        fontSize={11.5}
                        fontWeight={600}
                        fill="#433D37"
                      >
                        Year (1991 &amp; 2001 Census + 2011–2024 Annual STATcube Panel)
                      </text>
                    </svg>
                  </div>
                  <div className="m3-chart-legend">
                    <span className="m3-legend-item">
                      <span className="m3-legend-swatch" style={{ backgroundColor: '#B85038' }} />
                      Treated Mean ({treatedDistricts.length} districts)
                    </span>
                    <span className="m3-legend-item">
                      <span className="m3-legend-swatch" style={{ backgroundColor: '#5C768D' }} />
                      Control Mean ({23 - treatedDistricts.length} districts)
                    </span>
                  </div>
                </div>
              )}

              {chartView === 'persistence' && (
                <div data-testid="causal-persistence-chart">
                  <div className="m3-chart-svg-wrap" style={{ maxWidth: '540px' }}>
                    <svg
                      className="m3-chart-svg"
                      viewBox={`0 0 ${psW} ${psH}`}
                      role="img"
                      aria-label="Scatter plot of 1991 vs 2024 age cohort shares across all 23 districts"
                    >
                      {Array.from({ length: 5 }, (_, i) => psMin + (i / 4) * psSpan).map((t) => (
                        <g key={t.toFixed(1)}>
                          <line x1={psScaleX(t)} y1={psM.top} x2={psScaleX(t)} y2={psH - psM.bottom} stroke="#E2DBD0" strokeDasharray="3 3" />
                          <line x1={psM.left} y1={psScaleY(t)} x2={psW - psM.right} y2={psScaleY(t)} stroke="#E2DBD0" strokeDasharray="3 3" />
                          <text x={psScaleX(t)} y={psH - psM.bottom + 16} textAnchor="middle" fontSize={10} fill="#6E665D">
                            {t.toFixed(0)}%
                          </text>
                          <text x={psM.left - 8} y={psScaleY(t) + 4} textAnchor="end" fontSize={10} fill="#6E665D">
                            {t.toFixed(0)}%
                          </text>
                        </g>
                      ))}

                      {/* 45-degree no-change line */}
                      <line
                        x1={psScaleX(psMin)}
                        y1={psScaleY(psMin)}
                        x2={psScaleX(psMax)}
                        y2={psScaleY(psMax)}
                        stroke="#6E665D"
                        strokeDasharray="4 4"
                        strokeWidth={1.2}
                      />

                      {/* OLS persistence line */}
                      <line
                        x1={psScaleX(psMin)}
                        y1={psScaleY(result.persistenceIntercept + result.persistenceSlope * psMin)}
                        x2={psScaleX(psMax)}
                        y2={psScaleY(result.persistenceIntercept + result.persistenceSlope * psMax)}
                        stroke="#4A725D"
                        strokeWidth={2}
                      />

                      {result.persistenceScatter.map((pt) => {
                        const cx = psScaleX(pt.y1991Pct);
                        const cy = psScaleY(pt.y2024Pct);
                        const col = pt.isTreated ? '#B85038' : '#5C768D';
                        return (
                          <g key={pt.dist_num}>
                            <circle cx={cx} cy={cy} r={pt.isTreated ? 6 : 4.5} fill={col} stroke="#FFF" strokeWidth={1.2}>
                              <title>{`${pt.district_name}: 1991=${pt.y1991Pct.toFixed(1)}% -> 2024=${pt.y2024Pct.toFixed(1)}%`}</title>
                            </circle>
                            <text x={cx + 7} y={cy + 3} fontSize={9.5} fontWeight={pt.isTreated ? 700 : 500} fill="#24211E">
                              D{pt.dist_num}
                            </text>
                          </g>
                        );
                      })}

                      <text x={psM.left + psPW / 2} y={psH - 8} textAnchor="middle" fontSize={11} fontWeight={600} fill="#433D37">
                        1991 Cohort Share (%) — R² = {result.activeDid.r2Persistence91to24.toFixed(1)}% vs. 2024
                      </text>
                      <text
                        x={16}
                        y={psM.top + psPH / 2}
                        textAnchor="middle"
                        fontSize={11}
                        fontWeight={600}
                        fill="#433D37"
                        transform={`rotate(-90 16 ${psM.top + psPH / 2})`}
                      >
                        2024 Cohort Share (%)
                      </text>
                    </svg>
                  </div>
                </div>
              )}
            </div>

            {/* Right 1/3 Sticky Design Panel */}
            <aside className="wb-selector-panel" data-testid="causal-controls-panel">
              <div style={{ borderBottom: '1px solid var(--border-warm)', paddingBottom: '0.5rem' }}>
                <h2 style={{ fontSize: '1.05rem' }}>Causal Design Controls</h2>
                <p style={{ margin: '0.15rem 0 0', fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                  Test different age cohorts, treatment groups, and cutoff years on the 2011–2024
                  District + Year FE panel.
                </p>
              </div>

              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--ink-secondary)' }}>
                  TARGET AGE COHORT
                </div>
                <div className="wb-var-pills">
                  {COHORT_META.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      className={`wb-preset-btn${activeCohort === c.key ? ' is-active' : ''}`}
                      onClick={() => setActiveCohort(c.key)}
                      data-testid={`causal-cohort-${c.key}`}
                    >
                      {c.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--ink-secondary)' }}>
                  HISTORICAL SHOCK PRESETS
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  {CAUSAL_PRESETS.map((p) => {
                    const isSel =
                      p.cutoffYear === cutoffYear &&
                      p.treatedDistricts.length === treatedDistricts.length &&
                      p.treatedDistricts.every((d) => treatedDistricts.includes(d));
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`wb-preset-btn${isSel ? ' is-active' : ''}`}
                        style={{ textAlign: 'left', padding: '0.4rem 0.6rem' }}
                        onClick={() => {
                          setTreatedDistricts(p.treatedDistricts);
                          setCutoffYear(p.cutoffYear);
                        }}
                        data-testid={`causal-preset-${p.id}`}
                      >
                        <div style={{ fontWeight: 700, fontSize: '0.8rem' }}>{p.label}</div>
                        <div style={{ fontSize: '0.7rem', opacity: 0.85 }}>{p.description}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <label htmlFor="causal-cutoff-select" style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                  Post-Treatment Cutoff:
                </label>
                <select
                  id="causal-cutoff-select"
                  className="m3-select"
                  value={cutoffYear}
                  onChange={(e) => setCutoffYear(Number(e.target.value))}
                  data-testid="causal-cutoff-select"
                >
                  {CUTOFF_OPTIONS.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr} (Ref: {yr - 1})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--ink-secondary)' }}>
                  TREATED DISTRICTS ({treatedDistricts.length}/23 — click to toggle)
                </div>
                <div className="wb-var-pills">
                  {Array.from({ length: 23 }, (_, i) => i + 1).map((d) => {
                    const on = treatedDistricts.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        className={`wb-var-pill${on ? ' is-selected' : ''}`}
                        onClick={() => toggleDistrict(d)}
                        data-testid={`causal-dist-pill-${d}`}
                      >
                        D{d}
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          </div>

          {/* All-5-Cohort TWFE DiD + Continuous Supply-Shock Table */}
          <DataTable
            caption={`Two-Way Fixed Effects (District + Year FE, N = 322) DiD & Continuous Population Supply-Shock Results (${treatedDistricts.map((d) => `D${d}`).join(', ')}, Post ≥ ${cutoffYear})`}
            columns={didColumns}
            rows={result.cohortResults}
            rowKey={(r) => r.cohortKey}
            selectedKey={activeCohort}
            onRowClick={(r) => setActiveCohort(r.cohortKey)}
            testId="historical-did-table"
          />

          <InfoNote title="What This Proves & What Its Boundaries Are" tone="caution">
            <strong>District + Year Fixed Effects</strong> remove all permanent neighborhood differences
            (distance to center, historic building stock) and all citywide demographic trends. Significance
            stars (<code>*** p&lt;0.001, ** p&lt;0.01, * p&lt;0.05</code>) use CR1 standard errors clustered across all 23 districts.
            <br />
            <strong>Interpretation Caveat:</strong> At the whole-district level, mega-projects like
            Seestadt Aspern (~10k residents) sit inside a ~227k-person district (Donaustadt), which
            dilutes district-wide percentage-point shifts compared to sub-district (<em>Zählbezirk</em>)
            data — and where pre-trend leads are significant, urban expansion occurred on pre-existing
            demographic growth trajectories rather than an exogenous surprise.
          </InfoNote>

          {/* 23-District Historical Population Growth Table */}
          <DataTable
            caption="23-District Long-Run Population Growth & Age Shift (1991 → 2011 → 2024)"
            columns={growthColumns}
            rows={result.districtGrowth}
            rowKey={(r) => r.dist_num}
            initialSortKey="growth11to24Pct"
            initialSortDir="desc"
            selectedKey={selectedDistrict ?? null}
            onRowClick={onSelectDistrict ? (r) => onSelectDistrict(r.dist_num) : undefined}
            testId="historical-districts-table"
          />
        </div>
      </EditorialSection>
    </div>
  );
}

export default HistoricalCausalPage;
