/**
 * Dynamic Econometric & Structural Robustness Engine.
 * Evaluates pure econometric/sample robustness checks (FE, Pooled OLS, Pop-WLS,
 * 23-Fold LODO-CV, Drop D1, Drop Top-3 Cook's D, Cross-Section, and Single-Year
 * 2021-2024 slices) for any active predictor set, plus user-pinned custom
 * variable-set comparisons.
 */

import type {
  CohortCsvName,
  ExplorerPanelDataset,
  ExplorerRow,
  ExplorerVariableMeta,
  LodoCohortMaeRow,
  RobustnessSpecRow,
  WorstLodoFoldRow,
} from '../types/data';
import { COHORT_META, PSI_MATRIX, ilrInverse } from './codaMath';

export type CustomSpecEstimator = 'panel_fe' | 'lodo_cv' | 'wls_pop' | 'cross_section';

export interface CustomComparisonEntry {
  id: string;
  label: string;
  estimator: CustomSpecEstimator;
  predictorKeys: string[];
}

export interface DynamicRobustnessRow extends RobustnessSpecRow {
  id: string;
  testType: 'primary' | 'estimator' | 'cv' | 'outlier' | 'temporal' | 'custom';
  isCustom?: boolean;
  predictorKeys?: string[];
  estimatorUsed?: string;
}

export interface DynamicRobustnessSuite {
  rows: DynamicRobustnessRow[];
  lodoCohortMae: LodoCohortMaeRow[];
  worstLodoFolds: WorstLodoFoldRow[];
  primaryR2Pct: number;
  lodoR2Pct: number;
  baselineLodoR2Pct: number;
  wlsR2Pct: number;
  dropD1R2Pct: number;
  yearRangeMinPct: number;
  yearRangeMaxPct: number;
  top3LeverageLabels: string[];
}

export const CUSTOM_ESTIMATOR_LABELS: Record<CustomSpecEstimator, string> = {
  panel_fe: 'Panel FE (N=92)',
  lodo_cv: '23-Fold LODO-CV',
  wls_pop: 'Pop-Weighted WLS',
  cross_section: 'Cross-Section (N=23)',
};

// --- Internal Matrix & CoDa Helpers ---

function invertSymMatrix(mat: number[][]): number[][] {
  const n = mat.length;
  const aug: number[][] = mat.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const av = Math.abs(aug[r][col]);
      if (av > maxVal) {
        maxVal = av;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    let diag = aug[col][col];
    if (Math.abs(diag) < 1e-10) {
      diag = diag >= 0 ? 1e-8 : -1e-8;
      aug[col][col] = diag;
    }
    for (let j = col; j < 2 * n; j++) {
      aug[col][j] /= diag;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let j = col; j < 2 * n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map((row) => row.slice(n));
}

function toIlrY(rows: ExplorerRow[]): { Pobs: number[][]; Y: number[][] } {
  const Pobs = rows.map((r) => [r.p_u15, r.p_15_29, r.p_30_49, r.p_50_64, r.p_65p]);
  const Y = Pobs.map((p) => {
    const logs = p.map((v) => Math.log(Math.max(1e-7, v)));
    return PSI_MATRIX.map((psiRow) => psiRow.reduce((s, a, idx) => s + a * logs[idx], 0));
  });
  return { Pobs, Y };
}

function buildDesignX(
  rows: ExplorerRow[],
  predKeys: string[],
  includeYearFe: boolean,
): number[][] {
  return rows.map((r) => {
    const row = [1];
    for (const k of predKeys) row.push(Number(r[k] ?? 0));
    if (includeYearFe) {
      row.push(r.year === 2022 ? 1 : 0);
      row.push(r.year === 2023 ? 1 : 0);
      row.push(r.year === 2024 ? 1 : 0);
    }
    return row;
  });
}

function fitWlsMulti(
  X: number[][],
  Y: number[][],
  weights?: number[],
): {
  B: number[][];
  Yhat: number[][];
  r2Total: number;
  adjR2: number;
  cooksD: number[];
} {
  const n = X.length;
  const p = X[0].length;
  const q = Y[0].length;
  const w = weights ?? Array(n).fill(1);

  const XtWX: number[][] = Array.from({ length: p }, () => Array(p).fill(0));
  const XtWY: number[][] = Array.from({ length: p }, () => Array(q).fill(0));

  for (let i = 0; i < n; i++) {
    const wi = w[i];
    const xi = X[i];
    const yi = Y[i];
    for (let a = 0; a < p; a++) {
      const wxa = wi * xi[a];
      for (let b = a; b < p; b++) {
        XtWX[a][b] += wxa * xi[b];
      }
      for (let c = 0; c < q; c++) {
        XtWY[a][c] += wxa * yi[c];
      }
    }
  }
  for (let a = 0; a < p; a++) {
    XtWX[a][a] += 1e-10; // Gentle ridge guard for near-collinear subsets on small N
    for (let b = 0; b < a; b++) XtWX[a][b] = XtWX[b][a];
  }

  const xtxInv = invertSymMatrix(XtWX);

  const B: number[][] = Array.from({ length: p }, () => Array(q).fill(0));
  for (let a = 0; a < p; a++) {
    for (let c = 0; c < q; c++) {
      let s = 0;
      for (let k = 0; k < p; k++) s += xtxInv[a][k] * XtWY[k][c];
      B[a][c] = s;
    }
  }

  const Yhat: number[][] = Array.from({ length: n }, () => Array(q).fill(0));
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < q; c++) {
      let s = 0;
      for (let a = 0; a < p; a++) s += X[i][a] * B[a][c];
      Yhat[i][c] = s;
    }
  }

  // Weighted R² in ILR space
  const wSum = w.reduce((a, b) => a + b, 0);
  const meanY = Array(q).fill(0);
  for (let c = 0; c < q; c++) {
    for (let i = 0; i < n; i++) meanY[c] += w[i] * Y[i][c];
    meanY[c] /= wSum;
  }
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < q; c++) {
      const e = Y[i][c] - Yhat[i][c];
      const d = Y[i][c] - meanY[c];
      ssRes += w[i] * e * e;
      ssTot += w[i] * d * d;
    }
  }
  const dfErr = Math.max(1, n - p);
  const r2Total = ssTot > 1e-14 ? 1 - ssRes / ssTot : 0;
  const adjR2 = 1 - ((1 - r2Total) * Math.max(1, n - 1)) / dfErr;

  // Approximate multivariate Cook's D per observation
  const rssVec = Array(q).fill(0);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < q; c++) {
      const e = Y[i][c] - Yhat[i][c];
      rssVec[c] += e * e;
    }
  }
  const mseVec = rssVec.map((r) => Math.max(1e-12, r / dfErr));
  const cooksD: number[] = Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let hi = 0;
    for (let a = 0; a < p; a++) {
      let tmp = 0;
      for (let b = 0; b < p; b++) tmp += X[i][b] * xtxInv[b][a];
      hi += tmp * X[i][a] * w[i];
    }
    hi = Math.min(0.99, Math.max(0.001, hi));
    let cd = 0;
    for (let c = 0; c < q; c++) {
      const e = Y[i][c] - Yhat[i][c];
      cd += (e * e) / mseVec[c];
    }
    cooksD[i] = (cd / (p * q)) * (hi / Math.pow(1 - hi, 2));
  }

  return { B, Yhat, r2Total, adjR2, cooksD };
}

function summarizePredictions(
  Pobs: number[][],
  Phat: number[][],
  r2Coda: number,
  adjR2Coda: number,
): Omit<DynamicRobustnessRow, 'id' | 'specification' | 'notes' | 'testType' | 'N'> {
  const n = Pobs.length;
  const cohortR2: number[] = [];
  let mae5064 = 0;

  for (let c = 0; c < 5; c++) {
    let meanY = 0;
    for (let i = 0; i < n; i++) meanY += Pobs[i][c];
    meanY /= n;
    let ssRes = 0;
    let ssTot = 0;
    let absSum = 0;
    for (let i = 0; i < n; i++) {
      const err = Pobs[i][c] - Phat[i][c];
      ssRes += err * err;
      absSum += Math.abs(err);
      const d = Pobs[i][c] - meanY;
      ssTot += d * d;
    }
    const r2 = ssTot > 1e-14 ? 1 - ssRes / ssTot : 0;
    cohortR2.push(Number((r2 * 100).toFixed(1)));
    if (c === 3) mae5064 = Number(((absSum / n) * 100).toFixed(2));
  }

  return {
    R2_CoDa_pct: Number((r2Coda * 100).toFixed(2)),
    Adj_R2_CoDa_pct: Number((adjR2Coda * 100).toFixed(2)),
    R2_U15_pct: cohortR2[0],
    R2_15_29_pct: cohortR2[1],
    R2_30_49_pct: cohortR2[2],
    R2_50_64_pct: cohortR2[3],
    R2_65p_pct: cohortR2[4],
    MAE_50_64_pp: mae5064,
  };
}

function evalInSampleSubset(
  rows: ExplorerRow[],
  predKeys: string[],
  includeYearFe: boolean,
  weightedByPop: boolean,
): Omit<DynamicRobustnessRow, 'id' | 'specification' | 'notes' | 'testType'> & {
  cooksD: number[];
} {
  const { Pobs, Y } = toIlrY(rows);
  const X = buildDesignX(rows, predKeys, includeYearFe);
  let weights: number[] | undefined;
  if (weightedByPop) {
    const meanPop = rows.reduce((s, r) => s + r.age_total, 0) / Math.max(1, rows.length);
    weights = rows.map((r) => r.age_total / meanPop);
  }
  const fit = fitWlsMulti(X, Y, weights);
  const Phat = fit.Yhat.map((z) => [...ilrInverse([z[0], z[1], z[2], z[3]])]);
  const summary = summarizePredictions(Pobs, Phat, fit.r2Total, fit.adjR2);
  return {
    N: rows.length,
    ...summary,
    cooksD: fit.cooksD,
  };
}

interface LodoDetailedResult {
  summary: Omit<DynamicRobustnessRow, 'id' | 'specification' | 'notes' | 'testType'>;
  cohortR2Pct: number[];
  cohortMaePP: number[];
  perDistrict: Record<
    number,
    {
      dist_num: number;
      district_name: string;
      maePP: number;
      maxErrPP: number;
      worstCohort: CohortCsvName;
    }
  >;
}

function evalLodoDetailed(rows: ExplorerRow[], predKeys: string[]): LodoDetailedResult {
  const n = rows.length;
  const { Pobs, Y } = toIlrY(rows);
  const X = buildDesignX(rows, predKeys, true);
  const Y_oos: number[][] = Array.from({ length: n }, () => Array(4).fill(0));
  const P_oos: number[][] = Array.from({ length: n }, () => Array(5).fill(0));

  for (let d = 1; d <= 23; d++) {
    const trIdx: number[] = [];
    const teIdx: number[] = [];
    for (let i = 0; i < n; i++) {
      if (rows[i].dist_num === d) teIdx.push(i);
      else trIdx.push(i);
    }
    if (trIdx.length === 0 || teIdx.length === 0) continue;

    const Xtr = trIdx.map((i) => X[i]);
    const Ytr = trIdx.map((i) => Y[i]);
    const fit = fitWlsMulti(Xtr, Ytr);

    for (const ti of teIdx) {
      const zHat = [0, 0, 0, 0];
      for (let c = 0; c < 4; c++) {
        let s = 0;
        for (let a = 0; a < X[ti].length; a++) s += X[ti][a] * fit.B[a][c];
        zHat[c] = s;
      }
      Y_oos[ti] = zHat;
      P_oos[ti] = [...ilrInverse([zHat[0], zHat[1], zHat[2], zHat[3]])];
    }
  }

  const meanY = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < n; i++) meanY[c] += Y[i][c];
    meanY[c] /= n;
  }
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 4; c++) {
      const e = Y[i][c] - Y_oos[i][c];
      const dd = Y[i][c] - meanY[c];
      ssRes += e * e;
      ssTot += dd * dd;
    }
  }
  const r2Oos = ssTot > 1e-14 ? 1 - ssRes / ssTot : 0;
  const summary = {
    N: n,
    ...summarizePredictions(Pobs, P_oos, r2Oos, r2Oos),
  };

  const cohortR2Pct: number[] = [];
  const cohortMaePP: number[] = [];
  for (let c = 0; c < 5; c++) {
    let m = 0;
    for (let i = 0; i < n; i++) m += Pobs[i][c];
    m /= n;
    let sr = 0;
    let st = 0;
    let ab = 0;
    for (let i = 0; i < n; i++) {
      const e = Pobs[i][c] - P_oos[i][c];
      sr += e * e;
      ab += Math.abs(e);
      const dd = Pobs[i][c] - m;
      st += dd * dd;
    }
    cohortR2Pct.push(Number(((st > 1e-14 ? 1 - sr / st : 0) * 100).toFixed(1)));
    cohortMaePP.push(Number(((ab / n) * 100).toFixed(3)));
  }

  const perDistrict: LodoDetailedResult['perDistrict'] = {};
  for (let d = 1; d <= 23; d++) {
    const idxs = rows.map((r, i) => (r.dist_num === d ? i : -1)).filter((i) => i >= 0);
    if (idxs.length === 0) continue;
    let absTotal = 0;
    let maxErr = 0;
    let worstC = 0;
    for (const i of idxs) {
      for (let c = 0; c < 5; c++) {
        const e = Math.abs(Pobs[i][c] - P_oos[i][c]) * 100;
        absTotal += e;
        if (e > maxErr) {
          maxErr = e;
          worstC = c;
        }
      }
    }
    perDistrict[d] = {
      dist_num: d,
      district_name: rows[idxs[0]].district_name,
      maePP: Number((absTotal / (idxs.length * 5)).toFixed(2)),
      maxErrPP: Number(maxErr.toFixed(2)),
      worstCohort: COHORT_META[worstC].csvName,
    };
  }

  return { summary, cohortR2Pct, cohortMaePP, perDistrict };
}

export function computeDynamicRobustnessSuite(
  explorer: ExplorerPanelDataset,
  activeVars: string[],
  baselineVars: string[],
  varMetaMap: Record<string, ExplorerVariableMeta>,
  customEntries: CustomComparisonEntry[],
): DynamicRobustnessSuite {
  const predKeys = activeVars.length > 0 ? activeVars : baselineVars;
  const panelRows = explorer.rows;
  const districtRows = explorer.districts;

  // 1. Primary Panel FE
  const feRes = evalInSampleSubset(panelRows, predKeys, true, false);

  // Identify top-3 highest-leverage districts dynamically by mean Cook's D
  const districtCooks: Record<number, { sum: number; cnt: number; name: string }> = {};
  panelRows.forEach((r, idx) => {
    if (!districtCooks[r.dist_num]) {
      districtCooks[r.dist_num] = { sum: 0, cnt: 0, name: r.district_name };
    }
    districtCooks[r.dist_num].sum += feRes.cooksD[idx];
    districtCooks[r.dist_num].cnt += 1;
  });
  const top3Leverage = Object.entries(districtCooks)
    .map(([d, v]) => ({ dist_num: Number(d), meanD: v.sum / v.cnt, name: v.name }))
    .sort((a, b) => b.meanD - a.meanD)
    .slice(0, 3);
  const top3Set = new Set(top3Leverage.map((t) => t.dist_num));
  const top3Labels = top3Leverage.map((t) => `D${t.dist_num}`);

  // 2. Pooled OLS (No Year FE)
  const pooledRes = evalInSampleSubset(panelRows, predKeys, false, false);

  // 3. Pop-Weighted WLS (Panel FE)
  const wlsRes = evalInSampleSubset(panelRows, predKeys, true, true);

  // 4. 23-Fold LODO-CV
  const lodoActive = evalLodoDetailed(panelRows, predKeys);
  const lodoBase = evalLodoDetailed(panelRows, baselineVars);

  // 5. Drop District 1 (Innere Stadt)
  const dropD1Res = evalInSampleSubset(
    panelRows.filter((r) => r.dist_num !== 1),
    predKeys,
    true,
    false,
  );

  // 6. Drop Top-3 Leverage Districts
  const dropTop3Res = evalInSampleSubset(
    panelRows.filter((r) => !top3Set.has(r.dist_num)),
    predKeys,
    true,
    false,
  );

  // 7. Cross-Section (4-Year Means)
  const csRes = evalInSampleSubset(districtRows, predKeys, false, false);

  // 8a-8d. Individual Single-Year Cross-Sections (2021, 2022, 2023, 2024)
  const years = [2021, 2022, 2023, 2024];
  const yearResults = years.map((yr, idx) => {
    const yrRows = panelRows.filter((r) => r.year === yr);
    const res = evalInSampleSubset(yrRows, predKeys, false, false);
    const letter = String.fromCharCode(97 + idx); // a, b, c, d
    return {
      id: `year_${yr}`,
      specification: `8${letter}. Single-Year Cross-Section (${yr})`,
      testType: 'temporal' as const,
      notes: `Pure ${yr} spatial cross-section (N = ${yrRows.length} districts).`,
      ...res,
    };
  });

  const rows: DynamicRobustnessRow[] = [
    {
      id: 'primary_fe',
      specification: '1. Primary Panel FE (2021–2024 + Year FE)',
      testType: 'primary',
      notes: `Active ${predKeys.length}-predictor specification with 2021–2024 year fixed effects.`,
      ...feRes,
    },
    {
      id: 'pooled_no_fe',
      specification: '2. Pooled Panel OLS (No Year FE)',
      testType: 'estimator',
      notes: 'Drops 2022–2024 year dummies to check sensitivity to macro period shifts.',
      ...pooledRes,
    },
    {
      id: 'wls_pop',
      specification: '3. Population-Weighted WLS (Panel FE)',
      testType: 'estimator',
      notes: 'Weights each district-year by total residents (age_total).',
      ...wlsRes,
    },
    {
      id: 'lodo_cv',
      specification: '4. 23-Fold LODO Cross-Validation (Out-of-Sample)',
      testType: 'cv',
      notes: 'Trains on 22 districts and predicts held-out district out-of-sample.',
      ...lodoActive.summary,
    },
    {
      id: 'drop_d1',
      specification: '5. Drop District 1 (Innere Stadt Excluded)',
      testType: 'outlier',
      notes: 'Excludes District 1 (4 observations dropped) to check core leverage.',
      ...dropD1Res,
    },
    {
      id: 'drop_top3',
      specification: `6. Drop Top-3 Leverage Districts (${top3Labels.join(', ')})`,
      testType: 'outlier',
      notes: `Excludes highest-Cook's-D districts (${top3Labels.join(', ')}, N = 80).`,
      ...dropTop3Res,
    },
    {
      id: 'cross_section',
      specification: '7. Cross-Section (4-Yr District Means)',
      testType: 'estimator',
      notes: 'Pure between-district spatial variation across 2021–2024 averages.',
      ...csRes,
    },
    ...yearResults,
  ];

  // Append user-pinned custom variable-set comparison rows
  customEntries.forEach((entry, idx) => {
    const pKeys = entry.predictorKeys.length > 0 ? entry.predictorKeys : predKeys;
    let metrics: Omit<DynamicRobustnessRow, 'id' | 'specification' | 'notes' | 'testType'>;
    if (entry.estimator === 'lodo_cv') {
      metrics = evalLodoDetailed(panelRows, pKeys).summary;
    } else if (entry.estimator === 'wls_pop') {
      metrics = evalInSampleSubset(panelRows, pKeys, true, true);
    } else if (entry.estimator === 'cross_section') {
      metrics = evalInSampleSubset(districtRows, pKeys, false, false);
    } else {
      metrics = evalInSampleSubset(panelRows, pKeys, true, false);
    }
    const shortNames = pKeys.map((k) => varMetaMap[k]?.shortLabel ?? k).join(', ');
    rows.push({
      id: entry.id,
      specification: `C${idx + 1}. ${entry.label}`,
      testType: 'custom',
      isCustom: true,
      predictorKeys: pKeys,
      estimatorUsed: CUSTOM_ESTIMATOR_LABELS[entry.estimator],
      notes: `[${CUSTOM_ESTIMATOR_LABELS[entry.estimator]}] ${pKeys.length} vars: ${shortNames}`,
      ...metrics,
    });
  });

  const lodoCohortMae: LodoCohortMaeRow[] = COHORT_META.map((c, idx) => ({
    cohort: c.csvName,
    mae_5var_pp: lodoBase.cohortMaePP[idx],
    mae_6var_pp: lodoActive.cohortMaePP[idx],
    r2_5var_pct: lodoBase.cohortR2Pct[idx],
    r2_6var_pct: lodoActive.cohortR2Pct[idx],
  }));

  const worstLodoFolds: WorstLodoFoldRow[] = [];
  for (let d = 1; d <= 23; d++) {
    const a = lodoActive.perDistrict[d];
    const b = lodoBase.perDistrict[d];
    if (!a || !b) continue;
    worstLodoFolds.push({
      dist_num: d,
      district_name: a.district_name,
      mae5_pp: b.maePP,
      mae6_pp: a.maePP,
      max_err6_pp: a.maxErrPP,
      worst_cohort: a.worstCohort,
    });
  }

  const yrR2s = yearResults.map((y) => y.R2_CoDa_pct);

  return {
    rows,
    lodoCohortMae,
    worstLodoFolds,
    primaryR2Pct: feRes.R2_CoDa_pct,
    lodoR2Pct: lodoActive.summary.R2_CoDa_pct,
    baselineLodoR2Pct: lodoBase.summary.R2_CoDa_pct,
    wlsR2Pct: wlsRes.R2_CoDa_pct,
    dropD1R2Pct: dropD1Res.R2_CoDa_pct,
    yearRangeMinPct: Math.min(...yrR2s),
    yearRangeMaxPct: Math.max(...yrR2s),
    top3LeverageLabels: top3Labels,
  };
}
