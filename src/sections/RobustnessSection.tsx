import { useMemo, useState } from 'react';
import type { ProjectData } from '../hooks/useProjectData';
import type {
  CoefStabilityRow,
  LodoCohortMaeRow,
  Predictor6Key,
  RobustnessSpecRow,
  WorstLodoFoldRow,
} from '../types/data';
import {
  formatDistrictShort,
  formatInteger,
  formatPP,
  formatPctValue,
} from '../utils/formatters';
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
  selectedDistrict?: number;
  onSelectDistrict?: (distNum: number) => void;
}

const STABILITY_PREDICTORS: Array<{ value: 'all' | Predictor6Key; label: string }> = [
  { value: 'all', label: 'All 5 Open Predictors (25 rows)' },
  { value: 'share_mid_flat', label: 'Mid-Sized Dwellings (60–110 m²)' },
  { value: 'share_academic', label: 'Academic Attainment Share' },
  { value: 'avg_dwelling_size', label: 'Avg. Dwelling Size (m²)' },
  { value: 'share_migration', label: 'Migration Background Share' },
  { value: 'share_municipal', label: 'Municipal Housing Share' },
];

const PREDICTOR_SHORT: Record<Predictor6Key, string> = {
  share_academic: 'Academic Share',
  avg_dwelling_size: 'Dwelling Size (m²)',
  share_migration: 'Migration Share',
  share_municipal: 'Municipal Housing',
  share_mid_flat: 'Mid-Flats (60–110 m²)',
};

export function RobustnessSection({
  data,
  selectedDistrict,
  onSelectDistrict,
}: RobustnessSectionProps) {
  const [chartView, setChartView] = useState<RobustnessChartView>('specs');
  const [stabilityPredictor, setStabilityPredictor] = useState<'all' | Predictor6Key>(
    'all',
  );

  const lodo5 = data.robustness.specifications.find((s) =>
    s.specification.startsWith('4a.'),
  );
  const lodo6 = data.robustness.specifications.find((s) =>
    s.specification.startsWith('4b.'),
  );
  const wlsPanel = data.robustness.specifications.find((s) =>
    s.specification.startsWith('3a.'),
  );
  const dropD1 = data.robustness.specifications.find((s) =>
    s.specification.startsWith('5.'),
  );
  const midpointPerturb = data.robustness.specifications.find((s) =>
    s.specification.startsWith('7a.'),
  );

  const specColumns: DataTableColumn<RobustnessSpecRow>[] = useMemo(
    () => [
      {
        key: 'specification',
        header: 'Specification',
        sortValue: (r) => r.specification,
        render: (r) => (
          <strong
            style={{
              color: r.specification.startsWith('1. Extended')
                ? 'var(--accent-terracotta)'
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
    ],
    [],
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
        header: '5-Var MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.mae_5var_pp,
        render: (r) => formatPP(r.mae_5var_pp, 3),
      },
      {
        key: 'mae_6var_pp',
        header: '6-Var MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.mae_6var_pp,
        render: (r) => <strong>{formatPP(r.mae_6var_pp, 3)}</strong>,
      },
      {
        key: 'r2_5var_pct',
        header: '5-Var LODO R²',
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
        header: '6-Var LODO R²',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.r2_6var_pct,
        render: (r) => (
          <strong style={{ color: 'var(--accent-sage)' }}>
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
        header: '6-Var MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.mae6_pp,
        render: (r) => <strong>{formatPP(r.mae6_pp, 2)}</strong>,
      },
      {
        key: 'mae5_pp',
        header: '5-Var MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.mae5_pp,
        render: (r) => formatPP(r.mae5_pp, 2),
      },
      {
        key: 'max_err6_pp',
        header: '6-Var Max Err',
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

  const filteredStabilityRows = useMemo<CoefStabilityRow[]>(() => {
    if (stabilityPredictor === 'all') {
      return data.robustness.coefficient_stability;
    }
    return data.robustness.coefficient_stability.filter(
      (r) => r.predictor === stabilityPredictor,
    );
  }, [data.robustness.coefficient_stability, stabilityPredictor]);

  const stabilityColumns: DataTableColumn<CoefStabilityRow>[] = useMemo(
    () => [
      {
        key: 'predictor',
        header: 'Predictor',
        sortValue: (r) => r.predictor,
        render: (r) => PREDICTOR_SHORT[r.predictor] ?? r.predictor,
      },
      {
        key: 'cohort',
        header: 'CLR Cohort',
        sortValue: (r) => r.cohort,
        render: (r) => <strong>{r.cohort}</strong>,
      },
      {
        key: 'fe_panel',
        header: 'Panel FE (N=92)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.fe_panel,
        render: (r) => (r.fe_panel >= 0 ? `+${r.fe_panel.toFixed(4)}` : r.fe_panel.toFixed(4)),
      },
      {
        key: 'cs_n23',
        header: 'Cross-Sec (N=23)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.cs_n23,
        render: (r) => (r.cs_n23 >= 0 ? `+${r.cs_n23.toFixed(4)}` : r.cs_n23.toFixed(4)),
      },
      {
        key: 'wls_panel',
        header: 'Pop WLS (N=92)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.wls_panel,
        render: (r) =>
          r.wls_panel >= 0 ? `+${r.wls_panel.toFixed(4)}` : r.wls_panel.toFixed(4),
      },
      {
        key: 'drop_d1',
        header: 'Drop D1 (N=88)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.drop_d1,
        render: (r) => (r.drop_d1 >= 0 ? `+${r.drop_d1.toFixed(4)}` : r.drop_d1.toFixed(4)),
      },
    ],
    [],
  );

  return (
    <EditorialSection
      id="robustness"
      eyebrow="Section 03 · 5-Part Sensitivity & Out-of-Sample Validation"
      title="Robustness Suite & Parameter Stability"
      subtitle="14 econometric checks spanning population-weighted WLS, 23-fold Leave-One-District-Out CV, outlier exclusion (District 1), single-year cross-sections, cooperative housing, and ±5 m² bracket perturbations."
    >
      <div className="m3-stack">
        {/* KPI Summary */}
        <div className="grid-kpi">
          <StatCallout
            label="23-Fold LODO-CV CoDa R²"
            value={formatPctValue(lodo6?.R2_CoDa_pct ?? 74.31, 2)}
            detail={`Up from ${formatPctValue(lodo5?.R2_CoDa_pct ?? 20.81, 2)} in 5-Var baseline`}
            badge="+53.50 pp"
            accent="sage"
          />
          <StatCallout
            label="Pop-Weighted WLS (FE)"
            value={formatPctValue(wlsPanel?.R2_CoDa_pct ?? 85.9, 2)}
            detail={`50–64 R² ${formatPctValue(wlsPanel?.R2_50_64_pct ?? 79.3, 1)} · MAE ${formatPP(wlsPanel?.MAE_50_64_pp ?? 0.31, 2)}`}
            badge="N = 92"
            accent="terracotta"
          />
          <StatCallout
            label="Drop District 1 (Innere Stadt)"
            value={formatPctValue(dropD1?.R2_CoDa_pct ?? 85.81, 2)}
            detail={`N = 88 · Cook's D = 1.0909 sensitivity check`}
            badge="Outlier Check"
            accent="ochre"
          />
          <StatCallout
            label="Midpoint Perturbation (±5 m²)"
            value={formatPctValue(midpointPerturb?.R2_CoDa_pct ?? 88.35, 2)}
            detail={`vs. Primary 88.34% (+0.01 pp invariant)`}
            badge="Measurement"
            accent="slate"
          />
        </div>

        {/* Interactive Chart */}
        <div className="m3-chart-card">
          <div className="m3-chart-header">
            <div>
              <h3 className="m3-chart-title">
                Explanatory Power &amp; Out-of-Sample Generalization Across Specifications
              </h3>
              <p className="m3-chart-subtitle">
                Negative 5-Var LODO-CV R² values (−2.0%, −44.0%, −21.5%) are plotted on a signed
                axis without clipping to zero, proving how essential mid-sized flats are for
                out-of-sample prediction.
              </p>
            </div>
            <SegmentedControl<RobustnessChartView>
              label="Select robustness visualization"
              options={[
                { value: 'specs', label: 'All 14 Specifications' },
                { value: 'lodo_r2', label: 'LODO Cohort R² (Signed)' },
                { value: 'lodo_mae', label: 'LODO Cohort MAE (pp)' },
              ]}
              value={chartView}
              onChange={setChartView}
              testId="robustness-chart-view"
            />
          </div>

          <RobustnessChart
            specifications={data.robustness.specifications}
            lodoCohortMae={data.robustness.lodo_cohort_mae}
            view={chartView}
          />
        </div>

        {/* Full 14-row Specifications Table */}
        <DataTable
          caption="Complete 14-Specification Robustness Matrix (R² in %, MAE in pp)"
          columns={specColumns}
          rows={data.robustness.specifications}
          rowKey={(r) => r.specification}
          testId="robustness-spec-table"
        />

        {/* LODO Per-Cohort MAE & Worst District Folds */}
        <div className="grid-2" data-testid="robustness-lodo-chart">
          <div className="m3-stack-sm">
            <DataTable
              caption="23-Fold LODO-CV Per-Cohort Error & Signed R² (5-Var vs. 6-Var)"
              columns={lodoCohortColumns}
              rows={data.robustness.lodo_cohort_mae}
              rowKey={(r) => r.cohort}
              testId="robustness-lodo-cohort-table"
            />
            <InfoNote title="Out-of-Sample Rescue of Older Cohorts" tone="insight">
              Adding <code>share_mid_flat</code> cuts out-of-sample Seniors (65+) MAE by more than
              half (from <strong>2.116 pp</strong> to <strong>0.881 pp</strong>) and lifts 50–64
              out-of-sample R² from <strong>−44.0%</strong> to <strong>+36.2%</strong>.
            </InfoNote>
          </div>

          <DataTable
            caption="23-Fold LODO Out-of-Sample Folds by District (Click Row to Inspect)"
            columns={worstFoldsColumns}
            rows={data.robustness.worst_lodo_folds}
            rowKey={(r) => r.dist_num}
            initialSortKey="mae6_pp"
            initialSortDir="desc"
            selectedKey={selectedDistrict ?? null}
            onRowClick={onSelectDistrict ? (r) => onSelectDistrict(r.dist_num) : undefined}
            testId="robustness-worst-folds-table"
          />
        </div>

        {/* 6-Var Coefficient Stability */}
        <div className="editorial-card">
          <div className="m3-chart-header">
            <div>
              <h3 className="m3-chart-title">
                6-Variable CLR Coefficient Stability Across Estimators
              </h3>
              <p className="m3-chart-subtitle">
                Compare Panel FE (N=92), Cross-Section (N=23), Population-Weighted WLS (N=92), and
                Drop District 1 (N=88) across all 30 predictor × cohort parameters.
              </p>
            </div>
            <div className="m3-field-group">
              <label htmlFor="stability-pred-select" className="m3-field-label">
                Predictor
              </label>
              <select
                id="stability-pred-select"
                className="m3-select"
                value={stabilityPredictor}
                onChange={(e) =>
                  setStabilityPredictor(e.target.value as 'all' | Predictor6Key)
                }
                data-testid="robustness-stability-predictor-filter"
              >
                {STABILITY_PREDICTORS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DataTable
            caption="6-Var CLR Coefficient Stability Across FE, Cross-Section, WLS & Drop-D1"
            columns={stabilityColumns}
            rows={filteredStabilityRows}
            rowKey={(r) => `${r.predictor}-${r.cohort}`}
            testId="robustness-stability-table"
          />
        </div>
      </div>
    </EditorialSection>
  );
}

export default RobustnessSection;
