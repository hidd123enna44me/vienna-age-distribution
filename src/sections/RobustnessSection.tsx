import { useMemo, useState } from 'react';
import type { ProjectData } from '../hooks/useProjectData';
import type {
  ExplorerVariableMeta,
  LodoCohortMaeRow,
  WorstLodoFoldRow,
} from '../types/data';
import {
  formatDistrictShort,
  formatInteger,
  formatPP,
  formatPctValue,
} from '../utils/formatters';
import {
  CUSTOM_ESTIMATOR_LABELS,
  computeDynamicRobustnessSuite,
  type CustomComparisonEntry,
  type CustomSpecEstimator,
  type DynamicRobustnessRow,
} from '../utils/liveRobustness';
import {
  RobustnessChart,
  type RobustnessChartView,
} from '../components/charts';
import {
  DataTable,
  EditorialSection,
  InfoNote,
  SegmentedControl,
  StatCallout,
  type DataTableColumn,
} from '../components/common';
import './models.css';

export interface RobustnessSectionProps {
  data: ProjectData;
  selectedVars: string[];
  onChangeVars: (next: string[]) => void;
  selectedDistrict?: number;
  onSelectDistrict?: (distNum: number) => void;
}

const OPEN_BASELINE_VARS = [
  'share_academic',
  'avg_dwelling_size',
  'share_migration',
  'share_municipal',
];

const QUICK_PRESETS: Array<{ id: string; label: string; vars: string[] }> = [
  {
    id: 'ext_5var',
    label: '5-Var (+Mid-Flats)',
    vars: ['share_academic', 'avg_dwelling_size', 'share_migration', 'share_municipal', 'share_mid_flat'],
  },
  {
    id: 'base_4var',
    label: '4-Var Core',
    vars: OPEN_BASELINE_VARS,
  },
  {
    id: 'min_2var',
    label: '2-Var (Pre-1919 + 130+ m²)',
    vars: ['cp_pre1919', 'dw_130p'],
  },
  {
    id: 'postwar',
    label: '+ Post-War (1945–1980)',
    vars: ['share_academic', 'avg_dwelling_size', 'share_migration', 'share_municipal', 'cp_postwar_45_80'],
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

export function RobustnessSection({
  data,
  selectedVars,
  onChangeVars,
  selectedDistrict,
  onSelectDistrict,
}: RobustnessSectionProps) {
  const [chartView, setChartView] = useState<RobustnessChartView>('specs');
  const [hiddenRowIds, setHiddenRowIds] = useState<string[]>([]);
  const [customEntries, setCustomEntries] = useState<CustomComparisonEntry[]>([
    {
      id: 'custom_seed_base_lodo',
      label: '4-Var Core (No Mid-Flats) [LODO-CV]',
      estimator: 'lodo_cv',
      predictorKeys: OPEN_BASELINE_VARS,
    },
  ]);
  const [customLabel, setCustomLabel] = useState<string>('');
  const [customEstimator, setCustomEstimator] = useState<CustomSpecEstimator>('panel_fe');

  const varMetaMap = useMemo(() => {
    const map: Record<string, ExplorerVariableMeta> = {};
    for (const g of data.explorer.groups) {
      for (const v of g.variables) map[v.key] = v;
    }
    return map;
  }, [data.explorer.groups]);

  const suite = useMemo(
    () =>
      computeDynamicRobustnessSuite(
        data.explorer,
        selectedVars,
        OPEN_BASELINE_VARS,
        varMetaMap,
        customEntries,
      ),
    [data.explorer, selectedVars, varMetaMap, customEntries],
  );

  const visibleRows = useMemo(
    () => suite.rows.filter((r) => !hiddenRowIds.includes(r.id)),
    [suite.rows, hiddenRowIds],
  );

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

  const handleAddCustomComparison = () => {
    const cleanName =
      customLabel.trim() ||
      `${selectedVars.length}-Var (${selectedVars
        .slice(0, 2)
        .map((k) => varMetaMap[k]?.shortLabel ?? k)
        .join(' + ')}${selectedVars.length > 2 ? '…' : ''}) [${CUSTOM_ESTIMATOR_LABELS[customEstimator]}]`;
    const newEntry: CustomComparisonEntry = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: cleanName,
      estimator: customEstimator,
      predictorKeys: [...selectedVars],
    };
    setCustomEntries((prev) => [...prev, newEntry]);
    setCustomLabel('');
  };

  const handleDeleteRow = (id: string) => {
    if (visibleRows.length <= 1) return;
    if (customEntries.some((c) => c.id === id)) {
      setCustomEntries((prev) => prev.filter((c) => c.id !== id));
    } else {
      setHiddenRowIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    }
  };

  const handleRestoreDefaults = () => {
    setHiddenRowIds([]);
  };

  const specColumns: DataTableColumn<DynamicRobustnessRow>[] = useMemo(
    () => [
      {
        key: 'specification',
        header: 'Specification',
        sortValue: (r) => r.specification,
        render: (r) => (
          <strong
            style={{
              color:
                r.id === 'primary_fe'
                  ? 'var(--accent-terracotta)'
                  : r.isCustom
                    ? '#8B5A2B'
                    : undefined,
            }}
          >
            {r.specification}
          </strong>
        ),
      },
      {
        key: 'N',
        header: 'N',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.N,
        render: (r) => formatInteger(r.N),
      },
      {
        key: 'R2_CoDa_pct',
        header: 'CoDa R²',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.R2_CoDa_pct,
        render: (r) => <strong>{formatPctValue(r.R2_CoDa_pct, 2)}</strong>,
      },
      {
        key: 'Adj_R2_CoDa_pct',
        header: 'Adj. R²',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.Adj_R2_CoDa_pct,
        render: (r) => formatPctValue(r.Adj_R2_CoDa_pct, 2),
      },
      {
        key: 'R2_U15_pct',
        header: '<15',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.R2_U15_pct,
        render: (r) => formatPctValue(r.R2_U15_pct, 1),
      },
      {
        key: 'R2_15_29_pct',
        header: '15–29',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.R2_15_29_pct,
        render: (r) => (
          <span
            style={{
              color: r.R2_15_29_pct < 0 ? 'var(--accent-terracotta)' : undefined,
              fontWeight: r.R2_15_29_pct < 0 ? 700 : 400,
            }}
          >
            {formatPctValue(r.R2_15_29_pct, 1)}
          </span>
        ),
      },
      {
        key: 'R2_30_49_pct',
        header: '30–49',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.R2_30_49_pct,
        render: (r) => formatPctValue(r.R2_30_49_pct, 1),
      },
      {
        key: 'R2_50_64_pct',
        header: '50–64',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.R2_50_64_pct,
        render: (r) => (
          <strong
            style={{
              color:
                r.R2_50_64_pct < 0
                  ? 'var(--accent-terracotta)'
                  : 'var(--accent-sage)',
            }}
          >
            {formatPctValue(r.R2_50_64_pct, 1)}
          </strong>
        ),
      },
      {
        key: 'R2_65p_pct',
        header: '65+',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.R2_65p_pct,
        render: (r) => (
          <span
            style={{
              color: r.R2_65p_pct < 0 ? 'var(--accent-terracotta)' : undefined,
              fontWeight: r.R2_65p_pct < 0 ? 700 : 400,
            }}
          >
            {formatPctValue(r.R2_65p_pct, 1)}
          </span>
        ),
      },
      {
        key: 'MAE_50_64_pp',
        header: '50–64 MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.MAE_50_64_pp,
        render: (r) => formatPP(r.MAE_50_64_pp, 2),
      },
      {
        key: 'notes',
        header: 'Notes',
        render: (r) => r.notes,
      },
      {
        key: 'id',
        header: '',
        align: 'right',
        render: (r) =>
          visibleRows.length > 1 ? (
            <button
              type="button"
              className="m3-btn-ghost"
              style={{ padding: '0.15rem 0.45rem', fontSize: '0.75rem' }}
              title={`Remove ${r.specification}`}
              onClick={(e) => {
                e.stopPropagation();
                handleDeleteRow(r.id);
              }}
            >
              ×
            </button>
          ) : null,
      },
    ],
    [visibleRows.length, customEntries],
  );

  const lodoCohortColumns: DataTableColumn<LodoCohortMaeRow>[] = useMemo(
    () => [
      {
        key: 'cohort',
        header: 'Cohort',
        sortValue: (r) => r.cohort,
        render: (r) => <strong>{r.cohort}</strong>,
      },
      {
        key: 'mae_5var_pp',
        header: 'Baseline MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.mae_5var_pp,
        render: (r) => formatPP(r.mae_5var_pp, 3),
      },
      {
        key: 'mae_6var_pp',
        header: 'Active MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.mae_6var_pp,
        render: (r) => <strong>{formatPP(r.mae_6var_pp, 3)}</strong>,
      },
      {
        key: 'r2_5var_pct',
        header: 'Base LODO R²',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.r2_5var_pct,
        render: (r) => (
          <span
            style={{
              color: r.r2_5var_pct < 0 ? 'var(--accent-terracotta)' : undefined,
              fontWeight: r.r2_5var_pct < 0 ? 700 : 400,
            }}
          >
            {formatPctValue(r.r2_5var_pct, 1)}
          </span>
        ),
      },
      {
        key: 'r2_6var_pct',
        header: 'Active LODO R²',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.r2_6var_pct,
        render: (r) => (
          <strong
            style={{
              color: r.r2_6var_pct < 0 ? 'var(--accent-terracotta)' : 'var(--accent-sage)',
            }}
          >
            {formatPctValue(r.r2_6var_pct, 1)}
          </strong>
        ),
      },
    ],
    [],
  );

  const worstFoldsColumns: DataTableColumn<WorstLodoFoldRow>[] = useMemo(
    () => [
      {
        key: 'district_name',
        header: 'Held-Out District',
        sortValue: (r) => r.dist_num,
        render: (r) => formatDistrictShort(r.dist_num, r.district_name),
      },
      {
        key: 'mae6_pp',
        header: 'Active MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.mae6_pp,
        render: (r) => <strong>{formatPP(r.mae6_pp, 2)}</strong>,
      },
      {
        key: 'mae5_pp',
        header: 'Baseline MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.mae5_pp,
        render: (r) => formatPP(r.mae5_pp, 2),
      },
      {
        key: 'max_err6_pp',
        header: 'Active Max Err',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.max_err6_pp,
        render: (r) => formatPP(r.max_err6_pp, 2),
      },
      {
        key: 'worst_cohort',
        header: 'Hardest Cohort',
        sortValue: (r) => r.worst_cohort,
        render: (r) => r.worst_cohort,
      },
    ],
    [],
  );

  const lodoDelta = suite.lodoR2Pct - suite.baselineLodoR2Pct;

  return (
    <EditorialSection
      id="robustness"
      eyebrow="Section 03 · Structural Sensitivity, Temporal Stability & Custom Comparisons"
      title="Interactive Robustness Suite & Cross-Validation"
      subtitle="Pure econometric robustness checks (FE vs. Pooled OLS, Pop-WLS, 23-Fold LODO-CV, Drop District 1 & Top-3 Leverage, and 2021–2024 Single-Year Slices) evaluated live on your selected variables, plus pin/delete variable-set comparisons."
    >
      <div className="m3-stack">
        {/* KPI Summary */}
        <div className="grid-kpi">
          <StatCallout
            label="Active Panel FE CoDa R²"
            value={formatPctValue(suite.primaryR2Pct, 2)}
            detail={`${selectedVars.length} active predictors · N = 92 (2021–2024 FE)`}
            badge="Primary FE"
            accent="terracotta"
          />
          <StatCallout
            label="23-Fold LODO-CV CoDa R²"
            value={formatPctValue(suite.lodoR2Pct, 2)}
            detail={`vs. 4-Var Core ${formatPctValue(suite.baselineLodoR2Pct, 2)}`}
            badge={`${lodoDelta >= 0 ? '+' : ''}${lodoDelta.toFixed(2)} pp`}
            accent={lodoDelta >= 0 ? 'sage' : 'terracotta'}
          />
          <StatCallout
            label="Drop District 1 (Innere Stadt)"
            value={formatPctValue(suite.dropD1R2Pct, 2)}
            detail={`Top-3 Cook's D: ${suite.top3LeverageLabels.join(', ')}`}
            badge="N = 88"
            accent="ochre"
          />
          <StatCallout
            label="Single-Year Stability (2021–2024)"
            value={`${suite.yearRangeMinPct.toFixed(1)}–${suite.yearRangeMaxPct.toFixed(1)}%`}
            detail={`Pop-WLS R² = ${formatPctValue(suite.wlsR2Pct, 2)}`}
            badge="4 Annual Slices"
            accent="slate"
          />
        </div>

        {/* Interactive Split: 2/3 Dumbbell Chart + 1/3 Variable & Comparison Builder */}
        <div className="wb-hero-split">
          <div className="m3-chart-card">
            <div className="m3-chart-header">
              <div>
                <h3 className="m3-chart-title">
                  Explanatory Power &amp; Out-of-Sample Generalization Across Tests
                </h3>
                <p className="m3-chart-subtitle">
                  Evaluates the {selectedVars.length} active variables across 11 pure econometric
                  &amp; single-year checks plus {customEntries.length} custom comparison{' '}
                  {customEntries.length === 1 ? 'row' : 'rows'}. Click × on any row to remove it.
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                {hiddenRowIds.length > 0 && (
                  <button
                    type="button"
                    className="wb-preset-btn"
                    onClick={handleRestoreDefaults}
                    data-testid="robustness-restore-btn"
                  >
                    Restore {hiddenRowIds.length} Hidden Test{hiddenRowIds.length > 1 ? 's' : ''}
                  </button>
                )}
                <SegmentedControl<RobustnessChartView>
                  label="Select robustness visualization"
                  options={[
                    { value: 'specs', label: `Dumbbell (${visibleRows.length})` },
                    { value: 'lodo_r2', label: 'LODO Cohort R²' },
                    { value: 'lodo_mae', label: 'LODO Cohort MAE' },
                  ]}
                  value={chartView}
                  onChange={setChartView}
                  testId="robustness-chart-view"
                />
              </div>
            </div>

            <RobustnessChart
              specifications={visibleRows}
              lodoCohortMae={suite.lodoCohortMae}
              view={chartView}
              onDeleteRow={handleDeleteRow}
              activeLabel={`${selectedVars.length}-Var Active`}
              baselineLabel="4-Var Core"
            />
          </div>

          {/* Right 1/3 Panel: Variable Selector + Pin Variable Set to Dumbbell */}
          <aside className="wb-selector-panel" data-testid="robustness-selector-panel">
            <div style={{ borderBottom: '1px solid var(--border-warm)', paddingBottom: '0.5rem' }}>
              <h2 style={{ fontSize: '1.05rem' }}>
                Test Variables ({selectedVars.length} active)
              </h2>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                Select variables to re-run all 11 econometric &amp; single-year robustness checks,
                or pin custom variable sets below to compare side-by-side.
              </p>
            </div>

            <div className="wb-var-pills">
              {QUICK_PRESETS.map((p) => {
                const isActive =
                  selectedVars.length === p.vars.length &&
                  p.vars.every((k) => selectedVars.includes(k));
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`wb-preset-btn${isActive ? ' is-active' : ''}`}
                    onClick={() => onChangeVars(p.vars)}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="wb-selector-list">
              {data.explorer.groups.map((grp) => {
                const activeInGroup = grp.variables.filter((v) => selectedVars.includes(v.key));
                const isFamilyOn = activeInGroup.length > 0;
                return (
                  <div
                    key={grp.id}
                    className={`wb-family-item${isFamilyOn ? ' is-active' : ''}`}
                  >
                    <button
                      type="button"
                      className="wb-family-toggle"
                      aria-pressed={isFamilyOn}
                      onClick={() => toggleFamily(grp.id, grp.variables)}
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
                      <div className="wb-family-subpills">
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

            {/* Pin Custom Variable-Set Comparison Builder */}
            <div
              style={{
                borderTop: '1px solid var(--border-warm)',
                paddingTop: '0.65rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <strong style={{ fontSize: '0.84rem' }}>
                Pin Current Variable Set as Comparison Row
              </strong>
              <input
                type="text"
                placeholder="Label (optional, e.g. Pre-1919 + 130+ m²)"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                style={{
                  padding: '0.35rem 0.55rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-strong)',
                  fontSize: '0.8rem',
                  background: '#FFFFFF',
                }}
                data-testid="robustness-custom-label"
              />
              <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                <select
                  className="m3-select"
                  value={customEstimator}
                  onChange={(e) => setCustomEstimator(e.target.value as CustomSpecEstimator)}
                  style={{ flex: 1, fontSize: '0.78rem' }}
                  aria-label="Estimator for custom comparison row"
                  data-testid="robustness-custom-estimator"
                >
                  <option value="panel_fe">Panel FE (N=92)</option>
                  <option value="lodo_cv">23-Fold LODO-CV</option>
                  <option value="wls_pop">Pop-Weighted WLS</option>
                  <option value="cross_section">Cross-Section (N=23)</option>
                </select>
                <button
                  type="button"
                  className="btn-editorial"
                  onClick={handleAddCustomComparison}
                  style={{ padding: '0.38rem 0.7rem', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
                  data-testid="robustness-add-custom-btn"
                >
                  + Add Row
                </button>
              </div>
            </div>
          </aside>
        </div>

        {/* Full Live Specifications Matrix */}
        <DataTable
          caption={`Complete Robustness Matrix (${visibleRows.length} Specifications: Econometric Tests + Custom Comparisons, R² in %, MAE in pp)`}
          columns={specColumns}
          rows={visibleRows}
          rowKey={(r) => r.id}
          testId="robustness-spec-table"
        />

        {/* LODO Per-Cohort MAE & Worst District Folds */}
        <div className="grid-2" data-testid="robustness-lodo-chart">
          <div className="m3-stack-sm">
            <DataTable
              caption="23-Fold LODO-CV Per-Cohort Error & Signed R² (Baseline vs. Active Selection)"
              columns={lodoCohortColumns}
              rows={suite.lodoCohortMae}
              rowKey={(r) => r.cohort}
              testId="robustness-lodo-cohort-table"
            />
            <InfoNote title="Out-of-Sample Generalization Check" tone="insight">
              Trains exclusively on 22 districts and predicts all 4 years of the held-out district.
              Current selection achieves <strong>{formatPctValue(suite.lodoR2Pct, 2)}</strong>{' '}
              out-of-sample CoDa R² across all 23 folds (compared to{' '}
              <strong>{formatPctValue(suite.baselineLodoR2Pct, 2)}</strong> in the 4-Var Core).
            </InfoNote>
          </div>

          <DataTable
            caption="23-Fold LODO Out-of-Sample Folds by District (Click Row to Inspect)"
            columns={worstFoldsColumns}
            rows={suite.worstLodoFolds}
            rowKey={(r) => r.dist_num}
            initialSortKey="mae6_pp"
            initialSortDir="desc"
            selectedKey={selectedDistrict ?? null}
            onRowClick={onSelectDistrict ? (r) => onSelectDistrict(r.dist_num) : undefined}
            testId="robustness-worst-folds-table"
          />
        </div>
      </div>
    </EditorialSection>
  );
}

export default RobustnessSection;
