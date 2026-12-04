import { useMemo, useState } from 'react';
import {
  DataTable,
  EditorialSection,
  InfoNote,
  SegmentedControl,
  StatCallout,
  type DataTableColumn,
  type SegmentedOption,
} from '../components/common';
import { ViennaChoropleth } from '../components/map';
import type { ProjectData } from '../hooks/useProjectData';
import type {
  DistrictSummary,
  IlrCoordKey,
  LisaClusterRow,
  LisaVariableKey,
  LmTestRow,
  MoranSensitivityRow,
  Predictor6Key,
  SarImpactRow,
  SpatialModelRow,
  WeightSchemeKey,
} from '../types/data';
import {
  formatDistrictShort,
  formatPctValue,
  formatPValue,
  formatSignificanceStars,
} from '../utils/formatters';
import './spatial.css';

export interface SpatialEconometricsSectionProps {
  data: ProjectData;
  selectedDistrict?: number;
  onSelectDistrict?: (distNum: number) => void;
}

type MoranGroupFilter = 'ALL' | MoranSensitivityRow['group'];
type MapPanelMode = 'lisa' | 'residuals';
type ResidualCoordKey = 'res6_ilr_1' | 'res6_ilr_2' | 'res6_ilr_3' | 'res6_ilr_4';
type ImpactsFilterMode = 'all' | 'selected';

const WEIGHT_OPTIONS: Array<SegmentedOption<WeightSchemeKey>> = [
  { value: 'queen', label: 'Queen (58 pairs)' },
  { value: 'rook', label: 'Rook (56 pairs)' },
  { value: 'knn4', label: 'kNN(4) (92 links)' },
];

const MORAN_GROUP_OPTIONS: Array<SegmentedOption<MoranGroupFilter>> = [
  { value: 'ALL', label: 'All (19)' },
  { value: 'Cohort', label: 'Cohorts (5)' },
  { value: 'Predictor', label: 'Predictors (5)' },
  { value: 'Residual_6Var', label: 'Open 5-Var Resid (4)' },
  { value: 'Residual_6Var_CLR', label: 'Open 5-Var CLR (5)' },
];

const LISA_MODE_OPTIONS: Array<SegmentedOption<MapPanelMode>> = [
  { value: 'lisa', label: 'LISA Clusters (Queen W, p < 0.05)' },
  { value: 'residuals', label: 'Open 5-Var OLS ILR Residuals' },
];

const LISA_VAR_OPTIONS: Array<SegmentedOption<LisaVariableKey>> = [
  { value: 'p_u15', label: 'Under 15' },
  { value: 'p_15_29', label: '15–29' },
  { value: 'p_50_64', label: '50–64' },
  { value: 'p_65p', label: '65+' },
  { value: 'share_mid_flat', label: 'Mid-Sized (60–110 m²)' },
  { value: 'res6_ilr_1', label: '6-Var Resid z₁' },
];

const LISA_VAR_LABELS: Record<LisaVariableKey, string> = {
  p_u15: 'Children (<15) Share',
  p_15_29: 'Youth (15–29) Share',
  p_50_64: 'Mature Working (50–64) Share',
  p_65p: 'Seniors (65+) Share',
  share_mid_flat: 'Mid-Sized Dwellings (60–110 m²)',
  res6_ilr_1: '6-Var OLS Residual z₁ (Young <30 vs 30+)',
};

const RESIDUAL_OPTIONS: Array<SegmentedOption<ResidualCoordKey>> = [
  { value: 'res6_ilr_1', label: 'z₁ Young/Old' },
  { value: 'res6_ilr_2', label: 'z₂ <15/15–29' },
  { value: 'res6_ilr_3', label: 'z₃ 30–64/65+' },
  { value: 'res6_ilr_4', label: 'z₄ 30–49/50–64' },
];

const RESIDUAL_LABELS: Record<ResidualCoordKey, string> = {
  res6_ilr_1: '6-Var OLS Residual z₁ (Young <30 vs 30+)',
  res6_ilr_2: '6-Var OLS Residual z₂ (Children <15 vs Youth 15–29)',
  res6_ilr_3: '6-Var OLS Residual z₃ (Working 30–64 vs Seniors 65+)',
  res6_ilr_4: '6-Var OLS Residual z₄ (Prime 30–49 vs Mature 50–64)',
};

const ILR_OPTIONS: Array<SegmentedOption<IlrCoordKey>> = [
  { value: 'ilr_1', label: 'ilr₁: Young/30+' },
  { value: 'ilr_2', label: 'ilr₂: <15/15–29' },
  { value: 'ilr_3', label: 'ilr₃: 30–64/65+' },
  { value: 'ilr_4', label: 'ilr₄: 30–49/50–64' },
];

const LM_TEST_NAMES: Record<LmTestRow['test'], string> = {
  RSerr: 'Rao’s Score — Error (RSerr)',
  RSlag: 'Rao’s Score — Lag (RSlag)',
  adjRSerr: 'Robust RS — Error (adjRSerr)',
  adjRSlag: 'Robust RS — Lag (adjRSlag)',
  SARMA: 'Joint Portmanteau (SARMA)',
};

function formatSignedDecimal(val: number, decimals = 4): string {
  if (!Number.isFinite(val)) return '—';
  const threshold = 0.5 * Math.pow(10, -decimals);
  const clean = Math.abs(val) < threshold ? 0 : val;
  const prefix = clean > 0 ? '+' : '';
  return `${prefix}${clean.toFixed(decimals)}`;
}

function formatAic(val: number): string {
  if (!Number.isFinite(val)) return '—';
  const clean = Math.abs(val) < 0.005 ? 0 : val;
  return clean.toFixed(2);
}

function renderSigBadge(p: number) {
  const stars = formatSignificanceStars(p);
  const cls = p < 0.05 ? 'spatial-badge spatial-badge--sig' : 'spatial-badge';
  return (
    <span className={cls}>
      {formatPValue(p)}
      {stars ? ` ${stars}` : ''}
    </span>
  );
}

function renderClusterBadge(label: LisaClusterRow['cluster_p05']) {
  if (label === 'High-High') {
    return <span className="spatial-badge spatial-badge--sig">{label}</span>;
  }
  if (label === 'Low-Low') {
    return <span className="spatial-badge spatial-badge--slate">{label}</span>;
  }
  if (label === 'High-Low') {
    return <span className="spatial-badge spatial-badge--ochre">{label}</span>;
  }
  if (label === 'Low-High') {
    return <span className="spatial-badge spatial-badge--sage">{label}</span>;
  }
  return <span className="spatial-badge">{label}</span>;
}

export function SpatialEconometricsSection({
  data,
  selectedDistrict,
  onSelectDistrict,
}: SpatialEconometricsSectionProps) {
  const [internalDist, setInternalDist] = useState<number>(1);
  const [weightScheme, setWeightScheme] = useState<WeightSchemeKey>('queen');
  const [moranGroup, setMoranGroup] = useState<MoranGroupFilter>('ALL');
  const [mapMode, setMapMode] = useState<MapPanelMode>('lisa');
  const [lisaVar, setLisaVar] = useState<LisaVariableKey>('p_u15');
  const [residualVar, setResidualVar] = useState<ResidualCoordKey>('res6_ilr_1');
  const [activeIlr, setActiveIlr] = useState<IlrCoordKey>('ilr_1');
  const [impactsFilter, setImpactsFilter] = useState<ImpactsFilterMode>('selected');

  const activeDist = selectedDistrict ?? internalDist;

  const handleSelectDistrict = (distNum: number) => {
    if (selectedDistrict === undefined) {
      setInternalDist(distNum);
    }
    onSelectDistrict?.(distNum);
  };

  const districtNamesByNum = useMemo(() => {
    const map: Record<number, string> = {};
    for (const d of data.districts) {
      map[d.dist_num] = d.district_name;
    }
    return map;
  }, [data.districts]);

  const activeWeightMatrix = data.spatial.weights[weightScheme];

  const activeNeighborNames = useMemo(() => {
    const ids = new Set<number>();
    for (const [from, to] of activeWeightMatrix.edges) {
      if (from === activeDist) ids.add(to);
    }
    return [...ids]
      .sort((a, b) => a - b)
      .map((id) => formatDistrictShort(id, districtNamesByNum[id] ?? String(id)));
  }, [activeWeightMatrix.edges, activeDist, districtNamesByNum]);

  const filteredMoranRows = useMemo(() => {
    if (moranGroup === 'ALL') return data.spatial.moran_sensitivity;
    return data.spatial.moran_sensitivity.filter((r) => r.group === moranGroup);
  }, [data.spatial.moran_sensitivity, moranGroup]);

  const moranColumns: DataTableColumn<MoranSensitivityRow>[] = useMemo(
    () => [
      {
        key: 'label',
        header: 'Variable / Residual',
        sortValue: (r) => r.label,
        render: (r) => (
          <div>
            <strong>{r.label}</strong>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              <code>{r.variable}</code> · {r.group}
            </div>
          </div>
        ),
      },
      {
        key: 'queen_I',
        header: `Queen I${weightScheme === 'queen' ? ' ★' : ''}`,
        align: 'right',
        numeric: true,
        sortValue: (r) => r.queen_I,
        render: (r) => (
          <div className={weightScheme === 'queen' ? 'spatial-active-col' : undefined}>
            <div>{formatSignedDecimal(r.queen_I, 4)}</div>
            <div>{renderSigBadge(r.queen_p)}</div>
          </div>
        ),
      },
      {
        key: 'rook_I',
        header: `Rook I${weightScheme === 'rook' ? ' ★' : ''}`,
        align: 'right',
        numeric: true,
        sortValue: (r) => r.rook_I,
        render: (r) => (
          <div className={weightScheme === 'rook' ? 'spatial-active-col' : undefined}>
            <div>{formatSignedDecimal(r.rook_I, 4)}</div>
            <div>{renderSigBadge(r.rook_p)}</div>
          </div>
        ),
      },
      {
        key: 'knn4_I',
        header: `kNN(4) I${weightScheme === 'knn4' ? ' ★' : ''}`,
        align: 'right',
        numeric: true,
        sortValue: (r) => r.knn4_I,
        render: (r) => (
          <div className={weightScheme === 'knn4' ? 'spatial-active-col' : undefined}>
            <div>{formatSignedDecimal(r.knn4_I, 4)}</div>
            <div>{renderSigBadge(r.knn4_p)}</div>
          </div>
        ),
      },
    ],
    [weightScheme],
  );

  // Panel B: LISA & Residual state
  const activeLisaRows = useMemo(
    () => data.spatial.lisa_clusters.filter((r) => r.variable === lisaVar),
    [data.spatial.lisa_clusters, lisaVar],
  );

  const lisaByDistrict = useMemo(() => {
    const out: Record<number, LisaClusterRow> = {};
    for (const row of activeLisaRows) {
      out[row.dist_num] = row;
    }
    return out;
  }, [activeLisaRows]);

  const sigLisaRows = useMemo(
    () => activeLisaRows.filter((r) => r.cluster_p05 !== 'Not Significant'),
    [activeLisaRows],
  );

  const borderlineLisaRows = useMemo(
    () =>
      [...activeLisaRows]
        .filter((r) => r.p_sim >= 0.05 && r.p_sim <= 0.08)
        .sort((a, b) => a.p_sim - b.p_sim),
    [activeLisaRows],
  );

  const residualValuesByDistrict = useMemo(() => {
    const out: Record<number, number> = {};
    for (const d of data.districts) {
      out[d.dist_num] = d[residualVar];
    }
    return out;
  }, [data.districts, residualVar]);

  const activeResidualMoran = useMemo(
    () => data.spatial.moran_sensitivity.find((m) => m.variable === residualVar),
    [data.spatial.moran_sensitivity, residualVar],
  );

  const lisaColumns: DataTableColumn<LisaClusterRow>[] = useMemo(
    () => [
      {
        key: 'district_name',
        header: 'District',
        sortValue: (r) => r.dist_num,
        render: (r) => formatDistrictShort(r.dist_num, r.district_name),
      },
      {
        key: 'cluster_p05',
        header: 'Cluster (p < 0.05)',
        sortValue: (r) => r.cluster_p05,
        render: (r) => renderClusterBadge(r.cluster_p05),
      },
      {
        key: 'quadrant',
        header: 'Moran Quad.',
        sortValue: (r) => r.quadrant,
        render: (r) => r.quadrant,
      },
      {
        key: 'local_I',
        header: 'Local I',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.local_I,
        render: (r) => formatSignedDecimal(r.local_I, 3),
      },
      {
        key: 'p_sim',
        header: 'p (999 perm)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.p_sim,
        render: (r) => renderSigBadge(r.p_sim),
      },
    ],
    [],
  );

  const residualColumns: DataTableColumn<DistrictSummary>[] = useMemo(
    () => [
      {
        key: 'district_name',
        header: 'District',
        sortValue: (r) => r.dist_num,
        render: (r) => formatDistrictShort(r.dist_num, r.district_name),
      },
      {
        key: 'res6_ilr_1',
        header: 'z₁ Young/Old',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.res6_ilr_1,
        render: (r) => (
          <strong className={residualVar === 'res6_ilr_1' ? 'spatial-best-aic' : undefined}>
            {formatSignedDecimal(r.res6_ilr_1, 4)}
          </strong>
        ),
      },
      {
        key: 'res6_ilr_2',
        header: 'z₂ <15/15–29',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.res6_ilr_2,
        render: (r) => (
          <strong className={residualVar === 'res6_ilr_2' ? 'spatial-best-aic' : undefined}>
            {formatSignedDecimal(r.res6_ilr_2, 4)}
          </strong>
        ),
      },
      {
        key: 'res6_ilr_3',
        header: 'z₃ 30–64/65+',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.res6_ilr_3,
        render: (r) => (
          <strong className={residualVar === 'res6_ilr_3' ? 'spatial-best-aic' : undefined}>
            {formatSignedDecimal(r.res6_ilr_3, 4)}
          </strong>
        ),
      },
      {
        key: 'res6_ilr_4',
        header: 'z₄ 30–49/50–64',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.res6_ilr_4,
        render: (r) => (
          <strong className={residualVar === 'res6_ilr_4' ? 'spatial-best-aic' : undefined}>
            {formatSignedDecimal(r.res6_ilr_4, 4)}
          </strong>
        ),
      },
    ],
    [residualVar],
  );

  // Panel C: Rao's Score & Model Comparison
  const activeLmRows = useMemo(
    () => data.spatial.lm_tests.filter((r) => r.ilr_coord === activeIlr),
    [data.spatial.lm_tests, activeIlr],
  );

  const lmColumns: DataTableColumn<LmTestRow>[] = useMemo(
    () => [
      {
        key: 'test',
        header: 'Diagnostic Test (Queen W)',
        render: (r) => LM_TEST_NAMES[r.test],
      },
      {
        key: 'statistic',
        header: 'Statistic',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.statistic,
        render: (r) => r.statistic.toFixed(3),
      },
      {
        key: 'p_value',
        header: 'p-Value',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.p_value,
        render: (r) => renderSigBadge(r.p_value),
      },
    ],
    [],
  );

  const modelCompColumns: DataTableColumn<SpatialModelRow>[] = useMemo(
    () => [
      {
        key: 'ilr_label',
        header: 'ILR Equation',
        sortValue: (r) => r.ilr_coord,
        render: (r) => (
          <div>
            <strong>{r.ilr_label}</strong>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              kNN4 AIC: SAR {formatAic(r.AIC_SAR_kNN4)} / SEM {formatAic(r.AIC_SEM_kNN4)}
            </div>
          </div>
        ),
      },
      {
        key: 'AIC_OLS',
        header: 'AIC OLS',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.AIC_OLS,
        render: (r) => {
          const minAic = Math.min(r.AIC_OLS, r.AIC_SLX, r.AIC_SAR_Queen, r.AIC_SEM_Queen);
          return (
            <span className={r.AIC_OLS === minAic ? 'spatial-best-aic' : undefined}>
              {formatAic(r.AIC_OLS)}
            </span>
          );
        },
      },
      {
        key: 'AIC_SLX',
        header: 'AIC SLX',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.AIC_SLX,
        render: (r) => {
          const minAic = Math.min(r.AIC_OLS, r.AIC_SLX, r.AIC_SAR_Queen, r.AIC_SEM_Queen);
          return (
            <span className={r.AIC_SLX === minAic ? 'spatial-best-aic' : undefined}>
              {formatAic(r.AIC_SLX)}
            </span>
          );
        },
      },
      {
        key: 'AIC_SAR_Queen',
        header: 'AIC SAR(Q)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.AIC_SAR_Queen,
        render: (r) => {
          const minAic = Math.min(r.AIC_OLS, r.AIC_SLX, r.AIC_SAR_Queen, r.AIC_SEM_Queen);
          return (
            <span className={r.AIC_SAR_Queen === minAic ? 'spatial-best-aic' : undefined}>
              {formatAic(r.AIC_SAR_Queen)}
            </span>
          );
        },
      },
      {
        key: 'AIC_SEM_Queen',
        header: 'AIC SEM(Q)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.AIC_SEM_Queen,
        render: (r) => {
          const minAic = Math.min(r.AIC_OLS, r.AIC_SLX, r.AIC_SAR_Queen, r.AIC_SEM_Queen);
          return (
            <span className={r.AIC_SEM_Queen === minAic ? 'spatial-best-aic' : undefined}>
              {formatAic(r.AIC_SEM_Queen)}
            </span>
          );
        },
      },
      {
        key: 'SAR_rho_Queen',
        header: 'SAR ρ (p)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.SAR_rho_Queen,
        render: (r) => (
          <div>
            <div>{formatSignedDecimal(r.SAR_rho_Queen, 3)}</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              p={formatPValue(r.SAR_rho_p)}
              {formatSignificanceStars(r.SAR_rho_p)}
            </div>
          </div>
        ),
      },
      {
        key: 'SEM_lambda_Queen',
        header: 'SEM λ (p)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.SEM_lambda_Queen,
        render: (r) => (
          <div>
            <div>{formatSignedDecimal(r.SEM_lambda_Queen, 3)}</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              p={formatPValue(r.SEM_lambda_p)}
              {formatSignificanceStars(r.SEM_lambda_p)}
            </div>
          </div>
        ),
      },
      {
        key: 'SEM_res_Moran_p',
        header: 'Resid. Moran p (OLS → SAR → SEM)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.SEM_res_Moran_p,
        render: (r) => (
          <span>
            {formatPValue(r.OLS_res_Moran_p)} → {formatPValue(r.SAR_res_Moran_p)} →{' '}
            <strong>{formatPValue(r.SEM_res_Moran_p)}</strong>
          </span>
        ),
      },
    ],
    [],
  );

  // Panel D: LeSage-Pace SAR Impacts
  const filteredImpacts = useMemo(() => {
    if (impactsFilter === 'all') return data.spatial.sar_impacts;
    return data.spatial.sar_impacts.filter((r) => r.ilr_coord === activeIlr);
  }, [data.spatial.sar_impacts, impactsFilter, activeIlr]);

  const minIndirectSummary = useMemo(() => {
    let minRow: SarImpactRow | null = null;
    for (const row of data.spatial.sar_impacts) {
      if (!minRow || row.p_indirect < minRow.p_indirect) {
        minRow = row;
      }
    }
    return minRow;
  }, [data.spatial.sar_impacts]);

  const impactColumns: DataTableColumn<SarImpactRow>[] = useMemo(
    () => [
      {
        key: 'ilr_coord',
        header: 'Balance',
        sortValue: (r) => r.ilr_coord,
        render: (r) => <code>{r.ilr_coord}</code>,
      },
      {
        key: 'predictor',
        header: 'Predictor',
        sortValue: (r) => r.predictor,
        render: (r) => data.models.predictor_stats[r.predictor as Predictor6Key]?.label ?? r.predictor,
      },
      {
        key: 'direct',
        header: 'Direct (p)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.p_direct,
        render: (r) => (
          <div>
            <div>{formatSignedDecimal(r.direct, 4)}</div>
            <div>{renderSigBadge(r.p_direct)}</div>
          </div>
        ),
      },
      {
        key: 'indirect',
        header: 'Indirect Spillover (p)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.p_indirect,
        render: (r) => (
          <div>
            <div>{formatSignedDecimal(r.indirect, 4)}</div>
            <div>{renderSigBadge(r.p_indirect)}</div>
          </div>
        ),
      },
      {
        key: 'total',
        header: 'Total Impact (p)',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.p_total,
        render: (r) => (
          <div>
            <div>{formatSignedDecimal(r.total, 4)}</div>
            <div>{renderSigBadge(r.p_total)}</div>
          </div>
        ),
      },
    ],
    [data.models.predictor_stats],
  );

  const overallR2 = data.spatial.models_comparison.overall_coda_r2;

  return (
    <EditorialSection
      id="spatial"
      eyebrow="Section 05 · Lectures 6–7 Spatial Econometrics"
      title="Spatial Econometrics: Weights, LISA & Spatial Models"
      subtitle="Assessing spatial dependence across Vienna's 23 districts (4-year Cross-Section, N = 23): contiguity & kNN(4) sensitivity, Local Moran's I clusters, Rao's Score tests, SLX/SAR/SEM regressions, and LeSage–Pace impacts."
    >
      {/* Top KPI Strip */}
      <div className="grid-kpi" data-testid="spatial-kpi-strip">
        <StatCallout
          label="OLS Cross-Section (N=23)"
          value={formatPctValue(overallR2.ols * 100, 2)}
          detail="6-var baseline (ilr₁ residual Moran p = 0.0012)"
          badge="Baseline"
          accent="neutral"
          testId="spatial-kpi-ols"
        />
        <StatCallout
          label="SAR Spatial Lag (Queen W)"
          value={formatPctValue(overallR2.sar_queen * 100, 2)}
          detail={`${data.spatial.weights.queen.directed_links} links / ${data.spatial.weights.queen.undirected_pairs} pairs`}
          badge="Spatial Lag"
          accent="ochre"
          testId="spatial-kpi-sar"
        />
        <StatCallout
          label="SEM Spatial Error (Queen W)"
          value={formatPctValue(overallR2.sem_queen * 100, 2)}
          detail="Eliminates ilr₁ residual autocorrelation (p = 0.2271)"
          badge="Best AIC (ilr₁, ilr₄)"
          accent="sage"
          testId="spatial-kpi-sem"
        />
        <StatCallout
          label="SLX Spatial Lag of X"
          value={formatPctValue(overallR2.slx * 100, 2)}
          detail="df = 10 caution on N = 23 (23 − 13 params)"
          badge="df = 10"
          accent="terracotta"
          testId="spatial-kpi-slx"
        />
      </div>

      {/* Panel A: Spatial Weights & Global Moran's I */}
      <div className="spatial-panel-block" data-testid="spatial-panel-weights">
        <div className="spatial-panel-head">
          <div>
            <div className="spatial-panel-eyebrow">Panel A · Spatial Weight Sensitivity</div>
            <h3 className="spatial-panel-title">
              Contiguity &amp; kNN(4) Networks + Global Moran&apos;s I (24 Variables)
            </h3>
            <p className="spatial-panel-subtitle">
              Toggle between Queen, Rook, and kNN(4) weights to inspect Vienna&apos;s spatial
              graph and compare Global Moran&apos;s <em>I</em> across cohorts, predictors, and
              model residuals.
            </p>
          </div>
          <SegmentedControl
            label="Select spatial weight matrix"
            options={WEIGHT_OPTIONS}
            value={weightScheme}
            onChange={setWeightScheme}
            testId="spatial-weight-selector"
          />
        </div>

        <div className="grid-explorer">
          <div className="spatial-stack">
            <div className="editorial-card">
              <div className="map-card-head">
                <h4 className="map-card-title">{activeWeightMatrix.label}</h4>
                <span className="map-card-meta">
                  {activeWeightMatrix.undirected_pairs !== null
                    ? `${activeWeightMatrix.undirected_pairs} pairs · ${activeWeightMatrix.directed_links} links`
                    : `${activeWeightMatrix.directed_links} directed links`}
                </span>
              </div>
              <ViennaChoropleth
                geojson={data.geojson}
                colorMode="weights"
                metricLabel={activeWeightMatrix.label}
                selectedDistrict={activeDist}
                onSelectDistrict={handleSelectDistrict}
                weightOverlay={{
                  scheme: weightScheme,
                  label: activeWeightMatrix.label,
                  directedLinks: activeWeightMatrix.directed_links,
                  undirectedPairs: activeWeightMatrix.undirected_pairs,
                  edges: activeWeightMatrix.edges,
                  pairs: activeWeightMatrix.pairs,
                  undirectedOnly: true,
                }}
                testId="spatial-weights-map"
              />
              <div className="spatial-neighbor-summary" data-testid="spatial-neighbor-list">
                <strong>
                  {districtNamesByNum[activeDist]} ({activeNeighborNames.length} neighbors):
                </strong>{' '}
                {activeNeighborNames.join(', ')}
              </div>
            </div>

            <InfoNote
              title="Contiguity Reconciliation: sfdep::st_contiguity vs. sf::st_touches"
              tone="insight"
              testId="spatial-weights-reconciliation"
            >
              Authoritative Lectures 6–7 models use <code>sfdep::st_contiguity</code> on{' '}
              <code>EPSG:31256</code>, yielding <strong>116 directed links (58 pairs)</strong>{' '}
              under Queen and <strong>112 directed links (56 pairs)</strong> under Rook (the 2
              vertex-only Danube corner touches are <code>2–21</code> and <code>20–22</code>).
              Earlier Phase 2 <code>sf::st_touches()</code> yielded 108 links (54 pairs), omitting 4
              sub-meter boundary-gap pairs: <code>(1,4)</code>, <code>(4,10)</code>,{' '}
              <code>(8,17)</code>, and <code>(12,15)</code>.
            </InfoNote>
          </div>

          <div className="spatial-stack">
            <SegmentedControl
              label="Filter Global Moran's I table by variable group"
              options={MORAN_GROUP_OPTIONS}
              value={moranGroup}
              onChange={setMoranGroup}
              testId="moran-group-filter"
            />
            <DataTable
              caption={`Global Moran's I Sensitivity (${filteredMoranRows.length} rows · ★ = Active Weight)`}
              columns={moranColumns}
              rows={filteredMoranRows}
              rowKey={(r) => `${r.group}-${r.variable}`}
              initialSortKey="queen_I"
              initialSortDir="desc"
              testId="moran-sensitivity-table"
            />
          </div>
        </div>
      </div>

      {/* Panel B: LISA Clusters & OLS ILR Residuals */}
      <div className="spatial-panel-block" data-testid="spatial-panel-lisa">
        <div className="spatial-panel-head">
          <div>
            <div className="spatial-panel-eyebrow">Panel B · Local Clustering &amp; Residuals</div>
            <h3 className="spatial-panel-title">
              LISA Local Clusters (p &lt; 0.05) &amp; 6-Var OLS ILR Residuals
            </h3>
            <p className="spatial-panel-subtitle">
              Switch between Queen-<em>W</em> Local Moran&apos;s <em>I</em> clusters (999
              simulations) and the 4 orthonormal ILR cross-section OLS residual maps.
            </p>
          </div>
          <SegmentedControl
            label="Select local spatial map mode"
            options={LISA_MODE_OPTIONS}
            value={mapMode}
            onChange={setMapMode}
            testId="spatial-lisa-mode"
          />
        </div>

        <div className="explorer-note-spacer">
          {mapMode === 'lisa' ? (
            <SegmentedControl
              label="Select LISA target variable"
              options={LISA_VAR_OPTIONS}
              value={lisaVar}
              onChange={setLisaVar}
              testId="spatial-lisa-var-selector"
            />
          ) : (
            <SegmentedControl
              label="Select 6-Var OLS ILR residual coordinate"
              options={RESIDUAL_OPTIONS}
              value={residualVar}
              onChange={setResidualVar}
              testId="spatial-residual-var-selector"
            />
          )}
        </div>

        <div className="grid-explorer">
          <div className="editorial-card">
            <div className="map-card-head">
              <h4 className="map-card-title">
                {mapMode === 'lisa' ? LISA_VAR_LABELS[lisaVar] : RESIDUAL_LABELS[residualVar]}
              </h4>
              <span className="map-card-meta">
                {mapMode === 'lisa'
                  ? `${sigLisaRows.length} significant at p < 0.05`
                  : activeResidualMoran
                    ? `Queen I = ${formatSignedDecimal(activeResidualMoran.queen_I, 4)} (p = ${formatPValue(activeResidualMoran.queen_p)})`
                    : '4-Yr Cross-Section (N = 23)'}
              </span>
            </div>

            {mapMode === 'lisa' ? (
              <ViennaChoropleth
                geojson={data.geojson}
                colorMode="lisa"
                lisaByDistrict={lisaByDistrict}
                metricLabel={`LISA: ${LISA_VAR_LABELS[lisaVar]}`}
                metricContextNote="Queen W · 999 permutations · p < 0.05"
                selectedDistrict={activeDist}
                onSelectDistrict={handleSelectDistrict}
                testId="spatial-lisa-map"
              />
            ) : (
              <ViennaChoropleth
                geojson={data.geojson}
                colorMode="diverging"
                valuesByDistrict={residualValuesByDistrict}
                formatValue={(v) => formatSignedDecimal(v, 4)}
                metricLabel={RESIDUAL_LABELS[residualVar]}
                metricContextNote="6-Var CS OLS Residual (N = 23)"
                selectedDistrict={activeDist}
                onSelectDistrict={handleSelectDistrict}
                testId="spatial-lisa-map"
              />
            )}
          </div>

          <div className="spatial-stack">
            {mapMode === 'lisa' && sigLisaRows.length === 0 && (
              <InfoNote
                title="Zero Significant LISA Clusters at p < 0.05"
                tone="caution"
                testId="lisa-zero-clusters-note"
              >
                No Vienna district reaches strict <em>p</em> &lt; 0.05 for{' '}
                <strong>{LISA_VAR_LABELS[lisaVar]}</strong> (all 23 polygons render in neutral
                gray). Borderline observations (<em>p</em> = 0.050–0.080):{' '}
                {borderlineLisaRows.length > 0
                  ? borderlineLisaRows
                      .map(
                        (r) =>
                          `${r.district_name} (${r.quadrant}, I=${formatSignedDecimal(r.local_I, 3)}, p=${r.p_sim.toFixed(3)})`,
                      )
                      .join('; ')
                  : 'none within 0.080'}
                .
              </InfoNote>
            )}

            {mapMode === 'lisa' && sigLisaRows.length > 0 && (
              <InfoNote
                title={`${sigLisaRows.length} Significant LISA Cluster${sigLisaRows.length > 1 ? 's' : ''} (p < 0.05)`}
                tone="insight"
                testId="lisa-sig-clusters-note"
              >
                {sigLisaRows
                  .map(
                    (r) =>
                      `${r.district_name}: ${r.cluster_p05} (I=${formatSignedDecimal(r.local_I, 3)}, p=${r.p_sim.toFixed(3)})`,
                  )
                  .join(' · ')}
              </InfoNote>
            )}

            {mapMode === 'residuals' && (
              <InfoNote
                title="Residual Autocorrelation Concentrates in z₁ (Young vs. 30+)"
                tone={residualVar === 'res6_ilr_1' ? 'caution' : 'insight'}
                testId="residuals-diagnostic-note"
              >
                Only <code>res6_ilr_1</code> retains significant Queen spatial autocorrelation (
                <em>I</em> = +0.2959, <em>p</em> = 0.0012), driven by high-young outer-ring vs.
                low-young inner-core clustering. Balances <code>z₂</code>, <code>z₃</code>, and{' '}
                <code>z₄</code> exhibit zero positive spatial autocorrelation (Queen{' '}
                <em>p</em> &ge; 0.647).
              </InfoNote>
            )}

            {mapMode === 'lisa' ? (
              <DataTable
                caption={`Local Moran's I — ${LISA_VAR_LABELS[lisaVar]} (Sorted by p_sim)`}
                columns={lisaColumns}
                rows={activeLisaRows}
                rowKey={(r) => `${r.variable}-${r.dist_num}`}
                initialSortKey="p_sim"
                initialSortDir="asc"
                selectedKey={`${lisaVar}-${activeDist}`}
                onRowClick={(r) => handleSelectDistrict(r.dist_num)}
                testId="lisa-clusters-table"
              />
            ) : (
              <DataTable
                caption="6-Var Cross-Section OLS ILR Residuals (N = 23)"
                columns={residualColumns}
                rows={data.districts}
                rowKey={(r) => r.dist_num}
                initialSortKey={residualVar}
                initialSortDir="desc"
                selectedKey={activeDist}
                onRowClick={(r) => handleSelectDistrict(r.dist_num)}
                testId="residuals-table"
              />
            )}
          </div>
        </div>
      </div>

      {/* Panel C: Rao's Score (lm.RStests) & SLX / SAR / SEM Comparison */}
      <div className="spatial-panel-block" data-testid="spatial-panel-models">
        <div className="spatial-panel-head">
          <div>
            <div className="spatial-panel-eyebrow">Panel C · Diagnostics &amp; Spatial Models</div>
            <h3 className="spatial-panel-title">
              Rao&apos;s Score (lm.RStests) &amp; OLS / SLX / SAR / SEM Comparison
            </h3>
            <p className="spatial-panel-subtitle">
              Select an ILR balance coordinate to inspect Lagrange Multiplier diagnostics and compare
              model AIC, spatial parameters (<em>ρ</em>, <em>λ</em>), and residual Moran{' '}
              <em>p</em>-values.
            </p>
          </div>
          <SegmentedControl
            label="Select ILR coordinate for diagnostics"
            options={ILR_OPTIONS}
            value={activeIlr}
            onChange={setActiveIlr}
            testId="spatial-ilr-selector"
          />
        </div>

        <div className="spatial-stack">
          <DataTable
            caption={`Rao's Score Diagnostics (lm.RStests, Queen W) — ${
              activeLmRows[0]?.ilr_label ?? activeIlr
            }`}
            columns={lmColumns}
            rows={activeLmRows}
            rowKey={(r) => `${r.ilr_coord}-${r.test}`}
            testId="spatial-lm-tests-table"
          />

          <DataTable
            caption="Spatial Regression Model Comparison (Bold = Lowest Queen-W AIC per Equation)"
            columns={modelCompColumns}
            rows={data.spatial.models_comparison.equations}
            rowKey={(r) => r.ilr_coord}
            selectedKey={activeIlr}
            onRowClick={(r) => setActiveIlr(r.ilr_coord)}
            testId="spatial-models-table"
          />

          <InfoNote
            title="Small-Sample Caution on SLX (N = 23, df = 10)"
            tone="caution"
            testId="spatial-slx-caution"
          >
            SLX adds 6 spatially lagged predictors (13 total parameters, leaving only{' '}
            <strong>df = 23 − 13 = 10</strong>). While SLX raises overall CoDa <em>R²</em> to{' '}
            {formatPctValue(overallR2.slx * 100, 2)}, its AIC worsens relative to OLS on{' '}
            <code>ilr₂</code> (-36.09 vs. -43.94) and <code>ilr₄</code> (-88.06 vs. -96.12). On{' '}
            <code>ilr₁</code>, <strong>SEM</strong> achieves the lowest AIC (-66.20,{' '}
            <em>λ</em> = +0.727, <em>p</em> &lt; 0.0001) and eliminates residual autocorrelation
            (Moran <em>p</em>: 0.0012 → 0.2271). Across Queen-<em>W</em> Rao&apos;s Score
            tests, <code>ilr₁</code> shows significant error dependence (<code>RSerr</code> = 4.94,{' '}
            <em>p</em> = 0.0262) while <code>ilr₃</code> flags robust lag/error sensitivity (
            <code>adjRSlag</code> = 6.42, <em>p</em> = 0.0113).
          </InfoNote>
        </div>
      </div>

      {/* Panel D: LeSage-Pace SAR Impacts */}
      <div className="spatial-panel-block" data-testid="spatial-panel-impacts">
        <div className="spatial-panel-head">
          <div>
            <div className="spatial-panel-eyebrow">Panel D · LeSage–Pace (2009) Spillovers</div>
            <h3 className="spatial-panel-title">
              SAR Direct, Indirect &amp; Total Impact Decomposition (Queen W, R = 500)
            </h3>
            <p className="spatial-panel-subtitle">
              Decomposes SAR coefficients into within-district Direct impacts and cross-border
              Indirect spillover effects across all {data.spatial.sar_impacts.length} coordinate–predictor pairs.
            </p>
          </div>
          <SegmentedControl
            label="Filter SAR impact rows"
            options={[
              { value: 'selected', label: `Active (${activeIlr}: 5 rows)` },
              { value: 'all', label: `All ${data.spatial.sar_impacts.length} Rows` },
            ]}
            value={impactsFilter}
            onChange={setImpactsFilter}
            testId="spatial-impacts-filter"
          />
        </div>

        <div className="spatial-stack">
          <DataTable
            caption={`LeSage–Pace SAR Impacts (${filteredImpacts.length} rows)`}
            columns={impactColumns}
            rows={filteredImpacts}
            rowKey={(r) => `${r.ilr_coord}-${r.predictor}`}
            initialSortKey="p_direct"
            initialSortDir="asc"
            testId="sar-impacts-table"
          />

          <InfoNote
            title="Zero Significant Indirect Spillovers Across All 24 Pairs (p < 0.05)"
            tone="insight"
            testId="spatial-impacts-note"
          >
            Across all {data.spatial.sar_impacts.length} ILR coordinate–predictor combinations,{' '}
            <strong>0 indirect spillover effects are statistically significant at p &lt; 0.05</strong>{' '}
            (minimum{' '}
            <em>
              p<sub>indirect</sub>
            </em>{' '}
            ={' '}
            {minIndirectSummary ? (
              <>
                <strong>{formatPValue(minIndirectSummary.p_indirect)}</strong> for{' '}
                <code>{minIndirectSummary.predictor}</code> on{' '}
                <code>{minIndirectSummary.ilr_coord}</code>
              </>
            ) : (
              '0.1445'
            )}
            ). Age-cohort sorting across Vienna&apos;s 23 districts operates predominantly through
            within-district housing and socioeconomic composition plus localized spatial error (
            <code>ilr₁</code> SEM <em>λ</em> = +0.727), rather than cross-border lag diffusion.
          </InfoNote>
        </div>
      </div>
    </EditorialSection>
  );
}

export default SpatialEconometricsSection;
