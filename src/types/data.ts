export type CohortKey = 'u15' | '15_29' | '30_49' | '50_64' | '65p';

export type CohortCsvName = 'Under 15' | '15-29' | '30-49' | '50-64' | '65+';

export type IlrCoordKey = 'ilr_1' | 'ilr_2' | 'ilr_3' | 'ilr_4';

export type Predictor5Key =
  | 'share_academic'
  | 'avg_dwelling_size'
  | 'share_migration'
  | 'share_municipal';

export type Predictor6Key = Predictor5Key | 'share_mid_flat';

export type TypologyTag =
  | 'Academic Inner Core'
  | 'Working-Class Family Hubs'
  | 'Affluent Senior Enclaves'
  | 'Transitional Urban Ring';

export type LisaVariableKey =
  | 'p_u15'
  | 'p_15_29'
  | 'p_50_64'
  | 'p_65p'
  | 'share_mid_flat'
  | 'res6_ilr_1';

export type LisaClusterLabel =
  | 'High-High'
  | 'Low-Low'
  | 'High-Low'
  | 'Low-High'
  | 'Not Significant';

export type WeightSchemeKey = 'queen' | 'rook' | 'knn4';

export interface ViennaDistrictProperties {
  dist_num: number;
  bez: string;
  namek: string;
  district_name: string;
  area_km2: number;
  centroid: [number, number];
}

export type ViennaDistrictGeometry =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] };

export interface ViennaDistrictFeature {
  type: 'Feature';
  properties: ViennaDistrictProperties;
  geometry: ViennaDistrictGeometry;
}

export interface ViennaDistrictsGeoJSON {
  type: 'FeatureCollection';
  features: ViennaDistrictFeature[];
}

export interface DistrictSummary {
  dist_num: number;
  district_name: string;
  age_total: number;
  typology_tag: TypologyTag;

  p_u15: number;
  p_15_29: number;
  p_30_49: number;
  p_50_64: number;
  p_65p: number;

  pred5_u15: number;
  pred5_15_29: number;
  pred5_30_49: number;
  pred5_50_64: number;
  pred5_65p: number;

  pred6_u15: number;
  pred6_15_29: number;
  pred6_30_49: number;
  pred6_50_64: number;
  pred6_65p: number;

  share_academic: number;
  avg_dwelling_size: number;
  share_migration: number;
  share_municipal: number;
  share_mid_flat: number;
  share_coop: number;

  ilr_1: number;
  ilr_2: number;
  ilr_3: number;
  ilr_4: number;

  res5_ilr_1: number;
  res5_ilr_2: number;
  res5_ilr_3: number;
  res5_ilr_4: number;

  res6_ilr_1: number;
  res6_ilr_2: number;
  res6_ilr_3: number;
  res6_ilr_4: number;

  clr_u15: number;
  clr_15_29: number;
  clr_30_49: number;
  clr_50_64: number;
  clr_65p: number;

  res5_clr_u15: number;
  res5_clr_15_29: number;
  res5_clr_30_49: number;
  res5_clr_50_64: number;
  res5_clr_65p: number;

  res6_clr_u15: number;
  res6_clr_15_29: number;
  res6_clr_30_49: number;
  res6_clr_50_64: number;
  res6_clr_65p: number;

  cooks_d: number;
  mae5_pp: number;
  mae6_pp: number;
}

export interface PanelRow {
  year: 2021 | 2022 | 2023 | 2024;
  dist_num: number;
  district_name: string;
  age_total: number;

  p_u15: number;
  p_15_29: number;
  p_30_49: number;
  p_50_64: number;
  p_65p: number;

  pred5_u15: number;
  pred5_15_29: number;
  pred5_30_49: number;
  pred5_50_64: number;
  pred5_65p: number;

  pred6_u15: number;
  pred6_15_29: number;
  pred6_30_49: number;
  pred6_50_64: number;
  pred6_65p: number;

  share_academic: number;
  avg_dwelling_size: number;
  share_migration: number;
  share_municipal: number;
  share_mid_flat: number;
  share_coop: number;
}

export interface AnnualSummaryRow {
  year: 2021 | 2022 | 2023 | 2024;
  total_pop: number;
  mean_district_pop: number;
  p_u15: number;
  p_15_29: number;
  p_30_49: number;
  p_50_64: number;
  p_65p: number;
  share_academic_mean: number;
  avg_dwelling_size_mean: number;
  share_migration_mean: number;
  share_municipal_mean: number;
  share_mid_flat_mean: number;
  share_coop_mean: number;
}

export interface PanelDataset {
  rows: PanelRow[];
  annual_summary: AnnualSummaryRow[];
}

export interface PredictorStat {
  label: string;
  unit: 'pct' | 'sqm' | 'eur_sqm';
  mean: number;
  sd: number;
  min: number;
  max: number;
  step: number;
}

export interface IlrBalanceSpec {
  intercept: number;
  mean_intercept: number;
  coefs: Partial<Record<Predictor6Key, number>>;
  year_fe?: Record<'2022' | '2023' | '2024', number> | null;
}

export interface IlrModelSpec {
  id: 'panel5_fe' | 'panel6_fe' | 'cs6';
  label: string;
  n_obs: number;
  predictors: Predictor6Key[];
  balances: Record<IlrCoordKey, IlrBalanceSpec>;
}

export interface CohortFitMetric {
  r2: number;
  mae_pp: number;
  rmse_pp: number;
}

export interface FitComparisonBlock {
  r2_coda: number;
  adj_r2_coda: number;
  mean_mae_pp: number;
  cohorts: Record<CohortCsvName, CohortFitMetric>;
}

export interface ClrEstimateRow {
  cohort: CohortCsvName;
  predictor: 'const' | Predictor6Key;
  coef: number;
  se: number;
  tval: number;
  pval: number;
  r2: number;
}

export interface ManovaRow {
  predictor: Predictor6Key;
  wilks_lambda: number;
  f_value: number;
  num_df: number;
  den_df: number;
  p_value: number;
}

export interface StandardizedAmeRow {
  predictor: Predictor6Key;
  label: string;
  'Under 15': number;
  '15-29': number;
  '30-49': number;
  '50-64': number;
  '65+': number;
}

export interface ModelsSummary {
  psi: number[][];
  predictor_stats: Record<Predictor6Key, PredictorStat>;
  ilr_models: Record<'panel5_fe' | 'panel6_fe' | 'cs6', IlrModelSpec>;
  fit_comparison: Record<
    'panel5_fe' | 'panel5_cs' | 'panel6_fe' | 'panel6_cs',
    FitComparisonBlock
  >;
  clr_estimates: {
    model_5var: ClrEstimateRow[];
    model_6var: ClrEstimateRow[];
  };
  manova: {
    model_5var: ManovaRow[];
    model_6var: ManovaRow[];
  };
  vifs: {
    model_5var: Record<Predictor5Key, number>;
    model_6var: Record<Predictor6Key, number>;
  };
  ames: {
    standardized_5var_pp: StandardizedAmeRow[];
    standardized_6var_pp: StandardizedAmeRow[];
    raw_5var: StandardizedAmeRow[];
    predictor_sds: Record<Predictor6Key, number>;
  };
}

export interface RobustnessSpecRow {
  specification: string;
  N: number;
  R2_CoDa_pct: number;
  Adj_R2_CoDa_pct: number;
  R2_U15_pct: number;
  R2_15_29_pct: number;
  R2_30_49_pct: number;
  R2_50_64_pct: number;
  R2_65p_pct: number;
  MAE_50_64_pp: number;
  notes: string;
}

export interface LodoCohortMaeRow {
  cohort: CohortCsvName;
  mae_5var_pp: number;
  mae_6var_pp: number;
  r2_5var_pct: number;
  r2_6var_pct: number;
}

export interface WorstLodoFoldRow {
  dist_num: number;
  district_name: string;
  mae6_pp: number;
  max_err6_pp: number;
  worst_cohort: CohortCsvName;
  mae5_pp: number;
}

export interface CoefStabilityRow {
  predictor: Predictor6Key;
  cohort: CohortCsvName;
  fe_panel: number;
  cs_n23: number;
  wls_panel: number;
  drop_d1: number;
}

export interface RobustnessSuite {
  specifications: RobustnessSpecRow[];
  lodo_cohort_mae: LodoCohortMaeRow[];
  worst_lodo_folds: WorstLodoFoldRow[];
  coefficient_stability: CoefStabilityRow[];
}

export interface SpatialWeightMatrix {
  label: string;
  directed_links: number;
  undirected_pairs: number | null;
  edges: Array<[number, number]>;
  pairs?: Array<[number, number]>;
}

export interface MoranSensitivityRow {
  group: 'Outcome' | 'Cohort' | 'Predictor' | 'Residual_5Var' | 'Residual_6Var' | 'Residual_6Var_CLR';
  variable: string;
  label: string;
  queen_I: number;
  queen_p: number;
  rook_I: number;
  rook_p: number;
  knn4_I: number;
  knn4_p: number;
}

export interface LisaClusterRow {
  dist_num: number;
  district_name: string;
  variable: LisaVariableKey;
  local_I: number;
  p_sim: number;
  quadrant: Exclude<LisaClusterLabel, 'Not Significant'>;
  cluster_p05: LisaClusterLabel;
}

export interface LmTestRow {
  ilr_coord: IlrCoordKey;
  ilr_label: string;
  test: 'RSerr' | 'RSlag' | 'adjRSerr' | 'adjRSlag' | 'SARMA';
  statistic: number;
  p_value: number;
}

export interface SpatialModelRow {
  ilr_coord: IlrCoordKey;
  ilr_label: string;
  AIC_OLS: number;
  AIC_SLX: number;
  AIC_SAR_Queen: number;
  AIC_SEM_Queen: number;
  AIC_SAR_kNN4: number;
  AIC_SEM_kNN4: number;
  SAR_rho_Queen: number;
  SAR_rho_p: number;
  SEM_lambda_Queen: number;
  SEM_lambda_p: number;
  SAR_rho_kNN4: number;
  SEM_lambda_kNN4: number;
  OLS_res_Moran_p: number;
  SAR_res_Moran_p: number;
  SEM_res_Moran_p: number;
}

export interface SarImpactRow {
  ilr_coord: IlrCoordKey;
  predictor: Predictor6Key;
  direct: number;
  indirect: number;
  total: number;
  p_direct: number;
  p_indirect: number;
  p_total: number;
}

export interface SpatialEconometrics {
  weights: Record<WeightSchemeKey, SpatialWeightMatrix>;
  moran_sensitivity: MoranSensitivityRow[];
  lisa_clusters: LisaClusterRow[];
  lm_tests: LmTestRow[];
  models_comparison: {
    overall_coda_r2: {
      ols: number;
      slx: number;
      sar_queen: number;
      sem_queen: number;
    };
    equations: SpatialModelRow[];
  };
  sar_impacts: SarImpactRow[];
}

export type VariableUnit = 'share' | 'sqm' | 'eur_sqm' | 'density' | 'km' | 'index';

export interface ExplorerVariableMeta {
  key: string;
  label: string;
  shortLabel: string;
  unit: VariableUnit;
  group: string;
  description: string;
  isComposite: boolean;
}

export interface ExplorerVariableGroup {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  variables: ExplorerVariableMeta[];
}

export interface ExplorerRow {
  year?: number;
  dist_num: number;
  district_name: string;
  age_total: number;
  p_u15: number;
  p_15_29: number;
  p_30_49: number;
  p_50_64: number;
  p_65p: number;
  [key: string]: string | number | undefined;
}

export interface ExplorerPanelDataset {
  meta: {
    n_panel: number;
    n_districts: number;
    years: number[];
    sources_count: number;
  };
  groups: ExplorerVariableGroup[];
  rows: ExplorerRow[];
  districts: ExplorerRow[];
}

export interface HistoricalAgeRow {
  year: number;
  dist_num: number;
  district_name: string;
  age_total: number;
  p_u15: number;
  p_15_29: number;
  p_30_49: number;
  p_50_64: number;
  p_65p: number;
}

export interface HistoricalAgeDataset {
  meta: {
    source: string;
    license: string;
    years: number[];
    annual_panel_years: number[];
    n_total: number;
    n_annual_panel: number;
  };
  rows: HistoricalAgeRow[];
}
