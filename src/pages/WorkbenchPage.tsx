import { useMemo, useState } from 'react';
import type { ProjectData } from '../hooks/useProjectData';
import type { ExplorerVariableMeta } from '../types/data';
import { COHORT_META } from '../utils/codaMath';
import { formatPP, formatPValue, formatPctValue } from '../utils/formatters';
import {
  COHORT_KEYS,
  ESTIMATOR_OPTIONS,
  type EstimatorId,
  type LiveRegressionResult,
} from '../utils/liveRegression';
import {
  runModelOptimizer,
  type OptimizerCandidateResult,
  type OptimizerObjective,
} from '../utils/modelOptimizer';
import { DataTable, SegmentedControl, StatCallout, type DataTableColumn } from '../components/common';
import { WorkbenchChartCanvas } from '../components/workbench/WorkbenchChartCanvas';

export interface WorkbenchPageProps {
  data: ProjectData;
  selectedVars: string[];
  onChangeVars: (next: string[]) => void;
  estimator: EstimatorId;
  onChangeEstimator: (next: EstimatorId) => void;
  regression: LiveRegressionResult;
  baseline5Reg: LiveRegressionResult;
  selectedDistrict: number;
  onSelectDistrict: (distNum: number) => void;
}

interface PresetSpec {
  id: string;
  label: string;
  vars: string[];
}

const PRESETS: PresetSpec[] = [
  {
    id: 'baseline5',
    label: '4-Var Open Baseline',
    vars: ['share_academic', 'avg_dwelling_size', 'share_migration', 'share_municipal'],
  },
  {
    id: 'ext6_mid',
    label: '5-Var (+Mid-Flats)',
    vars: [
      'share_academic',
      'avg_dwelling_size',
      'share_migration',
      'share_municipal',
      'share_mid_flat',
    ],
  },
  {
    id: 'min_2var',
    label: '2-Var (Pre-1919 + 130+ m²)',
    vars: ['cp_pre1919', 'dw_130p'],
  },
  {
    id: 'size_cohorts',
    label: 'Size Cohorts (<60 & 60–110)',
    vars: [
      'share_academic',
      'dw_small',
      'share_mid_flat',
      'share_migration',
      'share_municipal',
    ],
  },
  {
    id: 'cp_postwar',
    label: '+ Post-War (1945–1980)',
    vars: [
      'share_academic',
      'avg_dwelling_size',
      'share_migration',
      'share_municipal',
      'cp_postwar_45_80',
    ],
  },
  {
    id: 'tenure_owner',
    label: '+ Owner Tenure',
    vars: [
      'share_academic',
      'avg_dwelling_size',
      'share_migration',
      'share_municipal',
      'ten_owner_total',
    ],
  },
];

const DEFAULT_VAR_BY_GROUP: Record<string, string> = {
  dwelling_size: 'avg_dwelling_size',
  education: 'share_academic',
  migration: 'share_migration',
  ownership: 'share_municipal',
  construction_period: 'cp_postwar_45_80',
  tenure: 'ten_owner_total',
  morphology: 'log_pop_density',
};

const OPTIMIZER_OBJECTIVES: Array<{ value: OptimizerObjective; label: string }> = [
  { value: 'min_vars_80', label: 'Fewest Variables for ≥ 80% CoDa R²' },
  { value: 'min_vars_85', label: 'Fewest Variables for ≥ 85% CoDa R²' },
  { value: 'max_total_r2', label: 'Highest Overall CoDa R²' },
  { value: 'max_unique_r2', label: 'Highest Unique Explanatory Power (Minimal Overlap)' },
  { value: 'max_min_cohort_r2', label: 'Raise Weakest Age Cohort (Max–Min Cohort R²)' },
];

export function WorkbenchPage({
  data,
  selectedVars,
  onChangeVars,
  estimator,
  onChangeEstimator,
  regression,
  baseline5Reg,
  selectedDistrict,
  onSelectDistrict,
}: WorkbenchPageProps) {
  const [regTableMode, setRegTableMode] = useState<'regression' | 'models'>('regression');
  const [powerTableMode, setPowerTableMode] = useState<'total' | 'unique'>('total');

  // Auto-Optimizer state
  const [optOpen, setOptOpen] = useState<boolean>(false);
  const [optObj, setOptObj] = useState<OptimizerObjective>('min_vars_80');
  const [optMaxVars, setOptMaxVars] = useState<number>(6);
  const [optVifCap, setOptVifCap] = useState<number>(10);
  const [optLockBase, setOptLockBase] = useState<boolean>(false);
  const [optResults, setOptResults] = useState<OptimizerCandidateResult[] | null>(null);

  const varMetaMap = useMemo(() => {
    const map: Record<string, ExplorerVariableMeta> = {};
    for (const g of data.explorer.groups) {
      for (const v of g.variables) map[v.key] = v;
    }
    return map;
  }, [data.explorer.groups]);

  const toggleFamily = (groupId: string, groupVars: ExplorerVariableMeta[]) => {
    const groupKeys = new Set(groupVars.map((v) => v.key));
    const activeInGroup = selectedVars.filter((k) => groupKeys.has(k));
    if (activeInGroup.length > 0) {
      const remaining = selectedVars.filter((k) => !groupKeys.has(k));
      if (remaining.length === 0) return;
      onChangeVars(remaining);
    } else {
      const defaultKey = DEFAULT_VAR_BY_GROUP[groupId] ?? groupVars[0]?.key;
      if (defaultKey) onChangeVars([...selectedVars, defaultKey]);
    }
  };

  const toggleVar = (key: string) => {
    if (selectedVars.includes(key)) {
      if (selectedVars.length <= 1) return;
      onChangeVars(selectedVars.filter((k) => k !== key));
    } else {
      onChangeVars([...selectedVars, key]);
    }
  };

  const handleRunOptimizer = () => {
    const res = runModelOptimizer(data.explorer, estimator, data.models.psi, {
      objective: optObj,
      maxVars: optMaxVars,
      maxVifCap: optVifCap,
      lockBaseline5: optLockBase,
    });
    setOptResults(res);
  };

  // Table 1: Multivariate F-Test, Explanatory Power, VIF & Cohort AMEs (no CLR slopes)
  const coeffColumns: DataTableColumn<(typeof regression.coefficients)[number]>[] = useMemo(
    () => [
      {
        key: 'label',
        header: 'Variable',
        sortValue: (r) => r.label,
        render: (r) => (
          <div>
            <strong>{r.shortLabel}</strong>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              <code>{r.predictorKey}</code>
            </div>
          </div>
        ),
      },
      {
        key: 'manovaF',
        header: 'Multivariate F (MANOVA)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.manovaF,
        render: (r) => (
          <div>
            <strong>
              F = {r.manovaF.toFixed(2)}{' '}
              <span style={{ color: 'var(--accent-terracotta)' }}>{r.manovaStars}</span>
            </strong>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              p = {formatPValue(r.manovaP)} · Λ = {r.manovaWilks.toFixed(3)}
            </div>
          </div>
        ),
      },
      {
        key: 'uniqueDeltaR2Pct',
        header: 'Explanatory Power',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.shapleySharePct,
        render: (r) => (
          <div>
            <strong style={{ color: 'var(--accent-sage)' }}>
              {r.shapleySharePct.toFixed(1)}% LMG
            </strong>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              Unique: {r.uniqueDeltaR2Pct.toFixed(2)}%
            </div>
          </div>
        ),
      },
      {
        key: 'vif',
        header: 'VIF',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.vif,
        render: (r) => (
          <span
            className={`m3-badge ${
              r.vif < 5 ? 'm3-badge--sage' : r.vif < 10 ? 'm3-badge--ochre' : 'm3-badge--terracotta'
            }`}
          >
            {r.vif > 99 ? '>99' : r.vif.toFixed(2)}
          </span>
        ),
      },
      ...COHORT_META.map((c): DataTableColumn<(typeof regression.coefficients)[number]> => ({
        key: c.key,
        header: `${c.shortLabel} AME`,
        align: 'right',
        numeric: true,
        sortValue: (r) => r.byCohort[c.key].amePP,
        render: (r) => {
          const ame = r.byCohort[c.key].amePP;
          return (
            <strong
              style={{ color: ame >= 0 ? 'var(--accent-sage)' : 'var(--accent-terracotta)' }}
            >
              {ame >= 0 ? '+' : ''}
              {ame.toFixed(2)} pp
            </strong>
          );
        },
      })),
    ],
    [],
  );

  // Table 1B: Model Comparison & Robustness Specifications
  const modelCompColumns: DataTableColumn<(typeof regression.modelComparison)[number]>[] = useMemo(
    () => [
      {
        key: 'label',
        header: 'Model / Robustness Spec',
        sortValue: (r) => r.label,
        render: (r) => (
          <div>
            <strong>{r.label}</strong>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>{r.notes}</div>
          </div>
        ),
      },
      {
        key: 'n',
        header: 'N',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.n,
        render: (r) => String(r.n),
      },
      {
        key: 'r2',
        header: 'CoDa R²',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.r2CodaPct,
        render: (r) => <strong>{formatPctValue(r.r2CodaPct, 2)}</strong>,
      },
      {
        key: 'adj',
        header: 'Adj. R²',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.adjR2CodaPct,
        render: (r) => formatPctValue(r.adjR2CodaPct, 2),
      },
      {
        key: 'mae',
        header: 'Mean MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.maePP,
        render: (r) => formatPP(r.maePP, 2),
      },
      {
        key: 'c50',
        header: '50–64 R²',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.cohortR2Pct['50_64'],
        render: (r) => <strong>{formatPctValue(r.cohortR2Pct['50_64'], 1)}</strong>,
      },
      {
        key: 'c65',
        header: '65+ R²',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.cohortR2Pct['65p'],
        render: (r) => <strong>{formatPctValue(r.cohortR2Pct['65p'], 1)}</strong>,
      },
    ],
    [],
  );

  // Table 2A: Total Explanatory Power (Marginal R² Alone Across Model & Every Age Cohort, in %)
  const totalPowerColumns: DataTableColumn<(typeof regression.varianceDecomposition)[number]>[] =
    useMemo(
      () => [
        {
          key: 'shortLabel',
          header: 'Variable',
          sortValue: (r) => r.shortLabel,
          render: (r) => <strong>{r.shortLabel}</strong>,
        },
        {
          key: 'marginalR2Pct',
          header: 'Overall Model R²',
          align: 'right',
          numeric: true,
          sortValue: (r) => r.marginalR2Pct,
          render: (r) => <strong>{r.marginalR2Pct.toFixed(2)}%</strong>,
        },
        ...COHORT_KEYS.map((ck, idx): DataTableColumn<(typeof regression.varianceDecomposition)[number]> => ({
          key: `tot_${ck}`,
          header: `${COHORT_META[idx].shortLabel} R²`,
          align: 'right',
          numeric: true,
          sortValue: (r) => r.cohortMarginalR2Pct[ck],
          render: (r) => `${r.cohortMarginalR2Pct[ck].toFixed(1)}%`,
        })),
        {
          key: 'shapleySharePct',
          header: 'LMG Share',
          align: 'right',
          numeric: true,
          sortValue: (r) => r.shapleySharePct,
          render: (r) => (
            <strong style={{ color: 'var(--accent-sage)' }}>
              {r.shapleySharePct.toFixed(1)}%
            </strong>
          ),
        },
        {
          key: 'sharedOverlapR2Pct',
          header: 'Shared / Overlap',
          align: 'right',
          numeric: true,
          sortValue: (r) => r.sharedOverlapR2Pct,
          render: (r) => (
            <span style={{ color: 'var(--accent-ochre)', fontWeight: 600 }}>
              {r.sharedOverlapR2Pct.toFixed(2)}%
            </span>
          ),
        },
      ],
      [],
    );

  // Table 2B: Unique Explanatory Power (Drop-One ΔR² Across Model & Every Age Cohort, in %)
  const uniquePowerColumns: DataTableColumn<(typeof regression.varianceDecomposition)[number]>[] =
    useMemo(
      () => [
        {
          key: 'shortLabel',
          header: 'Variable',
          sortValue: (r) => r.shortLabel,
          render: (r) => <strong>{r.shortLabel}</strong>,
        },
        {
          key: 'uniqueDeltaR2Pct',
          header: 'Overall Unique ΔR²',
          align: 'right',
          numeric: true,
          sortValue: (r) => r.uniqueDeltaR2Pct,
          render: (r) => (
            <strong style={{ color: 'var(--accent-sage)' }}>
              {r.uniqueDeltaR2Pct.toFixed(2)}%
            </strong>
          ),
        },
        ...COHORT_KEYS.map((ck, idx): DataTableColumn<(typeof regression.varianceDecomposition)[number]> => ({
          key: `uniq_${ck}`,
          header: `${COHORT_META[idx].shortLabel} Uniq.`,
          align: 'right',
          numeric: true,
          sortValue: (r) => r.cohortUniqueDeltaPct[ck],
          render: (r) => `${r.cohortUniqueDeltaPct[ck].toFixed(2)}%`,
        })),
        {
          key: 'vif',
          header: 'VIF',
          align: 'right',
          numeric: true,
          sortValue: (r) => r.vif,
          render: (r) => (r.vif > 99 ? '>99' : r.vif.toFixed(2)),
        },
        {
          key: 'maxAbsR',
          header: 'Max |r|',
          align: 'right',
          numeric: true,
          sortValue: (r) => r.maxAbsR,
          render: (r) => r.maxAbsR.toFixed(2),
        },
      ],
      [],
    );

  return (
    <div className="wb-main" data-testid="workbench-page">
      {/* Compact Top Control Strip: Estimator + Quick Presets + Auto-Optimizer Trigger */}
      <section className="wb-controls-card" data-testid="workbench-top-strip">
        <div className="wb-controls-head" style={{ borderBottom: 'none', paddingBottom: 0 }}>
          <div className="wb-presets-row" role="group" aria-label="Model presets">
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-muted)', marginRight: '0.2rem' }}>
              Presets:
            </span>
            {PRESETS.map((p) => {
              const isActive =
                selectedVars.length === p.vars.length && p.vars.every((k) => selectedVars.includes(k));
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`wb-preset-btn${isActive ? ' is-active' : ''}`}
                  onClick={() => onChangeVars(p.vars)}
                  data-testid={`preset-${p.id}`}
                >
                  {p.label}
                </button>
              );
            })}
            <button
              type="button"
              className={`wb-preset-btn${optOpen ? ' is-active' : ''}`}
              style={{ borderColor: 'var(--accent-ochre)' }}
              onClick={() => setOptOpen((v) => !v)}
              aria-expanded={optOpen}
              data-testid="wb-optimizer-toggle"
            >
              {optOpen ? 'Hide Auto-Optimizer' : 'Auto-Optimize Search'}
            </button>
          </div>

          <SegmentedControl<EstimatorId>
            label="Select regression estimator"
            options={ESTIMATOR_OPTIONS.map((o) => ({ value: o.value, label: o.shortLabel }))}
            value={estimator}
            onChange={onChangeEstimator}
            testId="wb-estimator-selector"
          />
        </div>
      </section>

      {/* Auto-Optimizer Drawer */}
      {optOpen && (
        <section className="wb-optimizer-panel" data-testid="wb-optimizer-panel">
          <div className="wb-optimizer-controls">
            <div>
              <h2 style={{ fontSize: '1rem' }}>Automatic Variable &amp; Cohort Subset Optimizer</h2>
              <p style={{ margin: '0.1rem 0 0', fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                Searches across all individual variables &amp; cohorts for optimal trade-offs under a max VIF cap.
              </p>
            </div>
            <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>
              Goal:{' '}
              <select
                className="m3-select"
                value={optObj}
                onChange={(e) => setOptObj(e.target.value as OptimizerObjective)}
                data-testid="wb-opt-objective"
              >
                {OPTIMIZER_OBJECTIVES.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>
              Max Vars:{' '}
              <select
                className="m3-select"
                value={optMaxVars}
                onChange={(e) => setOptMaxVars(Number(e.target.value))}
                data-testid="wb-opt-maxvars"
              >
                {[3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>
                    {n} predictors
                  </option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>
              Max VIF:{' '}
              <select
                className="m3-select"
                value={optVifCap}
                onChange={(e) => setOptVifCap(Number(e.target.value))}
                data-testid="wb-opt-vifcap"
              >
                <option value={5}>VIF ≤ 5</option>
                <option value={10}>VIF ≤ 10</option>
                <option value={20}>VIF ≤ 20</option>
              </select>
            </label>
            <label style={{ fontSize: '0.8rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <input
                type="checkbox"
                checked={optLockBase}
                onChange={(e) => setOptLockBase(e.target.checked)}
                data-testid="wb-opt-lockbase"
              />
              Keep 4-Var Base
            </label>
            <button
              type="button"
              className="btn-editorial"
              onClick={handleRunOptimizer}
              data-testid="wb-opt-run-btn"
            >
              Find Best Combinations
            </button>
          </div>

          {optResults && (
            <div className="wb-optimizer-results" data-testid="wb-opt-results">
              {optResults.map((cand, idx) => (
                <div key={cand.id} className="wb-optimizer-card" data-testid={`wb-opt-cand-${idx}`}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                      <strong style={{ fontSize: '0.88rem' }}>
                        #{idx + 1} · {cand.vars.length} Variables · {cand.overallR2Pct.toFixed(2)}% R²
                      </strong>
                      <span className="m3-badge m3-badge--sage tabular-nums">
                        Max VIF {cand.maxVif.toFixed(2)}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)', marginTop: '0.2rem' }} className="tabular-nums">
                      Unique Sum: <strong>{cand.totalUniquePct.toFixed(1)}%</strong> · Weakest Cohort ({cand.weakestCohortLabel}):{' '}
                      <strong>{cand.minCohortR2Pct.toFixed(1)}%</strong>
                    </div>
                    <div className="wb-var-pills" style={{ marginTop: '0.4rem' }}>
                      {cand.labels.map((lbl, li) => (
                        <span key={cand.vars[li]} className="m3-badge tabular-nums">
                          {lbl}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="wb-preset-btn is-active"
                    onClick={() => onChangeVars(cand.vars)}
                    data-testid={`wb-opt-apply-${idx}`}
                  >
                    Apply to Workbench
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Top KPI Grid + All 5 Age Cohorts Explanatory Power Strip */}
      <div className="wb-kpi-grid" data-testid="wb-kpi-strip">
        <StatCallout
          label="Live Model CoDa R²"
          value={`${regression.overallR2Pct.toFixed(2)}%`}
          detail={`Adj. R² = ${regression.adjR2Pct.toFixed(2)}% · Base 5-Var: ${baseline5Reg.overallR2Pct.toFixed(2)}%`}
          badge={`${regression.overallR2Pct - baseline5Reg.overallR2Pct >= 0 ? '+' : ''}${(regression.overallR2Pct - baseline5Reg.overallR2Pct).toFixed(2)}%`}
          accent="terracotta"
          testId="wb-kpi-r2"
        />

        {/* All 5 Age Cohorts Live R² Card (replaces single 50-64 box) */}
        <div className="wb-cohort-strip-card" data-testid="wb-kpi-all-cohorts">
          <div className="stat-callout-head">
            <span className="stat-callout-label">Explanatory Power Across All 5 Age Cohorts (R²)</span>
            <span className="m3-badge m3-badge--sage tabular-nums">Simplex S⁵</span>
          </div>
          <div className="wb-cohort-mini-grid tabular-nums">
            {COHORT_META.map((c) => {
              const cur = regression.cohortMetrics[c.key].r2Pct;
              const base = baseline5Reg.cohortMetrics[c.key].r2Pct;
              const diff = cur - base;
              return (
                <div key={c.key} className="wb-cohort-mini-cell">
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: c.color }}>
                    {c.shortLabel}
                  </span>
                  <strong style={{ fontSize: '0.98rem', color: 'var(--ink-charcoal)' }}>
                    {cur.toFixed(1)}%
                  </strong>
                  <span style={{ fontSize: '0.68rem', color: diff >= 0 ? 'var(--accent-sage)' : 'var(--accent-terracotta)' }}>
                    {diff >= 0 ? '+' : ''}
                    {diff.toFixed(1)}% vs base
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <StatCallout
          label="Unique vs. Overlap Power"
          value={`${regression.totalUniqueSumPct.toFixed(1)}% / ${Math.max(0, regression.totalOverlapPct).toFixed(1)}%`}
          detail={`Unique sum + Overlap = ${regression.overallR2Pct.toFixed(1)}% explained`}
          badge="Decomposition"
          accent="ochre"
          testId="wb-kpi-overlap"
        />

        <StatCallout
          label="Collinearity & Fit"
          value={`Max VIF ${regression.maxVif > 99 ? '>99' : regression.maxVif.toFixed(2)}`}
          detail={`Mean MAE = ${regression.meanMaePP.toFixed(2)} pp · N = ${regression.n} (df = ${regression.dfError})`}
          badge={regression.maxVif < 10 ? 'VIF < 10' : 'High VIF'}
          accent={regression.maxVif < 10 ? 'slate' : 'terracotta'}
          testId="wb-kpi-vif"
        />
      </div>

      {/* Main Split View: 2/3 Left Interactive Graph Canvas + 1/3 Right Progressive Variable Selector */}
      <div className="wb-hero-split" data-testid="workbench-hero-split">
        <WorkbenchChartCanvas
          data={data}
          regression={regression}
          baseline5Reg={baseline5Reg}
          selectedVars={selectedVars}
          varMetaMap={varMetaMap}
          selectedDistrict={selectedDistrict}
          onSelectDistrict={onSelectDistrict}
        />

        {/* Right 1/3 Panel: Two-Level Progressive Variable & Category Selector */}
        <aside className="wb-selector-panel" data-testid="workbench-selector-panel">
          <div style={{ borderBottom: '1px solid var(--border-warm)', paddingBottom: '0.5rem' }}>
            <h2 style={{ fontSize: '1.05rem' }}>
              Variable &amp; Cohort Selection ({selectedVars.length} active)
            </h2>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
              Toggle any variable family ON to reveal and pick its individual categories or cohorts.
            </p>
          </div>

          <div className="wb-selector-list">
            {data.explorer.groups.map((grp) => {
              const activeInGroup = grp.variables.filter((v) => selectedVars.includes(v.key));
              const isFamilyOn = activeInGroup.length > 0;
              return (
                <div
                  key={grp.id}
                  className={`wb-family-item${isFamilyOn ? ' is-active' : ''}`}
                  data-testid={`var-group-${grp.id}`}
                >
                  <button
                    type="button"
                    className="wb-family-toggle"
                    aria-pressed={isFamilyOn}
                    onClick={() => toggleFamily(grp.id, grp.variables)}
                    data-testid={`family-toggle-${grp.id}`}
                  >
                    <span className="wb-family-left">
                      <span className="wb-family-check" aria-hidden="true">
                        {isFamilyOn ? '✓' : ''}
                      </span>
                      <span className="wb-family-name">{grp.label}</span>
                    </span>
                    <span className="wb-family-meta tabular-nums">
                      {isFamilyOn
                        ? `${activeInGroup.length}/${grp.variables.length} on`
                        : `${grp.variables.length} opts`}
                    </span>
                  </button>

                  {isFamilyOn && grp.variables.length > 1 && (
                    <div className="wb-family-subpills" data-testid={`family-subpills-${grp.id}`}>
                      {grp.variables.map((v) => {
                        const isSel = selectedVars.includes(v.key);
                        return (
                          <button
                            key={v.key}
                            type="button"
                            aria-pressed={isSel}
                            title={v.description}
                            className={`wb-var-pill${isSel ? ' is-selected' : ''}`}
                            onClick={() => toggleVar(v.key)}
                            data-testid={`var-pill-${v.key}`}
                          >
                            {isSel ? '✓ ' : '+ '}
                            {v.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {regression.collinearWarning && (
            <div className="wb-warn-banner" role="alert" data-testid="wb-collinear-warning">
              {regression.collinearWarning}
            </div>
          )}
        </aside>
      </div>

      {/* Table 1: Full Regression Table (Multivariate F, Explanatory Power, VIF & AMEs) or Robustness Comparison */}
      <section className="editorial-card" data-testid="wb-regression-table-section">
        <div className="wb-graph-header">
          <div>
            <h2 style={{ fontSize: '1.1rem' }}>
              Regression Table — Multivariate Significance (MANOVA F) &amp; Marginal Effects
            </h2>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
              Reports partial multivariate <strong>F</strong>-tests (Wilks&apos; Λ), Shapley/unique
              explanatory shares, VIFs, and standardized cohort AMEs (pp per +1 SD) for the{' '}
              {selectedVars.length} active predictors.
            </p>
          </div>
          <SegmentedControl
            label="Select regression table view"
            options={[
              { value: 'regression', label: 'Regression & MANOVA F' },
              { value: 'models', label: 'Model & Robustness Comparison' },
            ]}
            value={regTableMode}
            onChange={setRegTableMode}
            testId="wb-reg-table-toggle"
          />
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          {regTableMode === 'regression' ? (
            <DataTable
              caption={`Live ${estimator} Multivariate Regression (* p<0.05, ** p<0.01, *** p<0.001)`}
              columns={coeffColumns}
              rows={regression.coefficients}
              rowKey={(r) => r.predictorKey}
              testId="wb-clr-ame-table"
            />
          ) : (
            <DataTable
              caption="Cross-Specification & Robustness Comparison (Active Variables Across Estimators + 23-Fold LODO-CV)"
              columns={modelCompColumns}
              rows={regression.modelComparison}
              rowKey={(r) => r.id}
              testId="wb-models-comp-table"
            />
          )}
        </div>
      </section>

      {/* Table 2: Switchable Explanatory Power Tables (Total R² vs Unique ΔR², both in %) */}
      <section className="editorial-card" data-testid="wb-power-table-section">
        <div className="wb-graph-header">
          <div>
            <h2 style={{ fontSize: '1.1rem' }}>
              {powerTableMode === 'total'
                ? 'Total Explanatory Power by Variable & Age Cohort (Standalone R²)'
                : 'Unique Explanatory Power by Variable & Age Cohort (Drop-One ΔR²)'}
            </h2>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
              {powerTableMode === 'total'
                ? `Overall & cohort-specific R² (%) explained by each predictor individually, paired with LMG Shapley share and overlap variance (model total = ${regression.overallR2Pct.toFixed(2)}%).`
                : `Unique R² (%) lost from the full model and from each age cohort when dropping each variable individually (unique sum = ${regression.totalUniqueSumPct.toFixed(2)}%, net overlap = ${Math.max(0, regression.totalOverlapPct).toFixed(2)}%).`}
            </p>
          </div>
          <SegmentedControl
            label="Switch explanatory power table"
            options={[
              { value: 'total', label: 'Total Explanatory Power (R²)' },
              { value: 'unique', label: 'Unique Explanatory Power (ΔR²)' },
            ]}
            value={powerTableMode}
            onChange={setPowerTableMode}
            testId="wb-power-table-toggle"
          />
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          {powerTableMode === 'total' ? (
            <DataTable
              caption="Total Standalone Explanatory Power (%) Across Full Model and Every Age Cohort"
              columns={totalPowerColumns}
              rows={regression.varianceDecomposition}
              rowKey={(r) => `tot-${r.predictorKey}`}
              initialSortKey="marginalR2Pct"
              initialSortDir="desc"
              testId="wb-explanatory-power-table"
            />
          ) : (
            <DataTable
              caption="Unique Incremental Explanatory Power (ΔR² %) Across Full Model and Every Age Cohort"
              columns={uniquePowerColumns}
              rows={regression.varianceDecomposition}
              rowKey={(r) => `uniq-${r.predictorKey}`}
              initialSortKey="uniqueDeltaR2Pct"
              initialSortDir="desc"
              testId="wb-unique-power-table"
            />
          )}
        </div>
      </section>
    </div>
  );
}
