/**
 * In-browser CoDa (ILR -> CLR) and Robustness Regression Engine.
 * Supports Panel FE (N=92), Cross-Section (N=23), Population WLS (N=92),
 * Drop-District-1 (N=88), Naive OLS, 23-Fold LODO-CV, Shapley/LMG, Unique ΔR²,
 * Overlap Variance Decomposition, Standardized AMEs, and Cook's D.
 */

import type {
  CohortKey,
  ExplorerPanelDataset,
  ExplorerRow,
  ExplorerVariableMeta,
} from '../types/data';
import { COHORT_META } from './codaMath';

export type EstimatorId =
  | 'panel_fe'
  | 'cross_section'
  | 'wls_pop'
  | 'drop_d1'
  | 'naive_ols';

export interface RegressionCoefficientRow {
  predictorKey: string;
  label: string;
  shortLabel: string;
  vif: number;
  maxAbsR: number;
  manovaF: number;
  manovaWilks: number;
  manovaP: number;
  manovaStars: string;
  manovaDf1: number;
  manovaDf2: number;
  uniqueDeltaR2Pct: number;
  shapleySharePct: number;
  marginalR2Pct: number;
  byCohort: Record<
    CohortKey,
    {
      beta: number;
      se: number;
      t: number;
      p: number;
      stars: string;
      amePP: number;
    }
  >;
}

export interface VarianceDecompositionRow {
  predictorKey: string;
  label: string;
  shortLabel: string;
  group: string;
  marginalR2Pct: number;
  uniqueDeltaR2Pct: number;
  sharedOverlapR2Pct: number;
  shapleySharePct: number;
  shapleyAbsR2Pct: number;
  vif: number;
  maxAbsR: number;
  cohortMarginalR2Pct: Record<CohortKey, number>;
  cohortUniqueDeltaPct: Record<CohortKey, number>;
}

export interface ModelComparisonRow {
  id: string;
  label: string;
  n: number;
  r2CodaPct: number;
  adjR2CodaPct: number;
  maePP: number;
  maxVif: number;
  cohortR2Pct: Record<CohortKey, number>;
  notes: string;
}

export interface DistrictPredictionRow {
  dist_num: number;
  district_name: string;
  age_total: number;
  observed: Record<CohortKey, number>;
  predicted: Record<CohortKey, number>;
  residualPP: Record<CohortKey, number>;
  maePP: number;
  cooksD: number;
}

export interface LiveRegressionResult {
  estimator: EstimatorId;
  predictorKeys: string[];
  n: number;
  dfError: number;
  overallR2Pct: number;
  adjR2Pct: number;
  yearFeOnlyR2Pct: number;
  meanMaePP: number;
  maxVif: number;
  collinearWarning: string | null;
  cohortMetrics: Record<
    CohortKey,
    {
      r2Pct: number;
      maePP: number;
      rmsePP: number;
    }
  >;
  coefficients: RegressionCoefficientRow[];
  varianceDecomposition: VarianceDecompositionRow[];
  totalUniqueSumPct: number;
  totalOverlapPct: number;
  modelComparison: ModelComparisonRow[];
  correlationMatrix: number[][];
  districtPredictions: DistrictPredictionRow[];
}

export const ESTIMATOR_OPTIONS: Array<{ value: EstimatorId; label: string; shortLabel: string }> = [
  { value: 'panel_fe', label: 'Panel FE (N = 92 + Year FE)', shortLabel: 'Panel FE (92)' },
  { value: 'cross_section', label: 'Cross-Section (N = 23 4-Yr Means)', shortLabel: 'Cross-Sect. (23)' },
  { value: 'wls_pop', label: 'Pop-Weighted WLS (N = 92)', shortLabel: 'Pop WLS (92)' },
  { value: 'drop_d1', label: 'Drop District 1 (N = 88)', shortLabel: 'Drop D1 (88)' },
  { value: 'naive_ols', label: 'Naive Linear OLS (N = 92)', shortLabel: 'Naive OLS (92)' },
];

export const COHORT_KEYS: CohortKey[] = ['u15', '15_29', '30_49', '50_64', '65p'];

// --- Special Functions for Exact Student-t p-values ---

function lnGamma(z: number): number {
  const c = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.1208650973866179e-2,
    -0.5395239384953e-5,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += c[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 120;
  const EPS = 3e-12;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function betaInc(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function studentTTwoSidedP(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || df <= 0) return 1;
  if (tAbs === 0) return 1;
  const x = df / (df + tAbs * tAbs);
  const p = betaInc(df / 2, 0.5, x);
  return Math.max(0, Math.min(1, p));
}

export function fUpperTailP(fVal: number, df1: number, df2: number): number {
  if (!Number.isFinite(fVal) || fVal <= 0 || df1 <= 0 || df2 <= 0) return 1;
  const x = df2 / (df2 + df1 * fVal);
  const p = betaInc(df2 / 2, df1 / 2, x);
  return Math.max(0, Math.min(1, p));
}

function getStars(p: number): string {
  if (p < 0.001) return '***';
  if (p < 0.01) return '**';
  if (p < 0.05) return '*';
  if (p < 0.1) return '.';
  return '';
}

// --- Matrix Helpers ---

function invertSymMatrix(mat: number[][]): { inv: number[][]; singular: boolean } {
  const n = mat.length;
  const aug: number[][] = mat.map((row, i) => [
    ...row.map((v) => v),
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  let singular = false;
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
    if (Math.abs(diag) < 1e-11) {
      singular = true;
      diag = diag >= 0 ? 1e-9 : -1e-9;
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
  return { inv: aug.map((row) => row.slice(n)), singular };
}

interface FitCoreResult {
  B: number[][]; // p x q
  Yhat: number[][]; // n x q
  E: number[][]; // n x q
  xtxInv: number[][]; // p x p
  r2Total: number;
  adjR2: number;
  dfError: number;
  singular: boolean;
  hatDiag: number[];
}

function fitWlsMulti(
  X: number[][],
  Y: number[][],
  weights?: number[],
): FitCoreResult {
  const n = X.length;
  const p = X[0].length;
  const q = Y[0].length;
  const w = weights ?? Array(n).fill(1);
  const wSum = w.reduce((a, b) => a + b, 0);

  // Build X' W X and X' W Y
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
    for (let b = 0; b < a; b++) {
      XtWX[a][b] = XtWX[b][a];
    }
  }

  const { inv: xtxInv, singular } = invertSymMatrix(XtWX);

  // B = xtxInv * XtWY
  const B: number[][] = Array.from({ length: p }, () => Array(q).fill(0));
  for (let a = 0; a < p; a++) {
    for (let c = 0; c < q; c++) {
      let s = 0;
      for (let k = 0; k < p; k++) s += xtxInv[a][k] * XtWY[k][c];
      B[a][c] = s;
    }
  }

  const Yhat: number[][] = Array.from({ length: n }, () => Array(q).fill(0));
  const E: number[][] = Array.from({ length: n }, () => Array(q).fill(0));
  const wMeanY = Array(q).fill(0);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < q; c++) wMeanY[c] += w[i] * Y[i][c];
  }
  for (let c = 0; c < q; c++) wMeanY[c] /= wSum || 1;

  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < q; c++) {
      let yh = 0;
      for (let a = 0; a < p; a++) yh += X[i][a] * B[a][c];
      Yhat[i][c] = yh;
      const e = Y[i][c] - yh;
      E[i][c] = e;
      ssRes += w[i] * e * e;
      const dy = Y[i][c] - wMeanY[c];
      ssTot += w[i] * dy * dy;
    }
  }

  const hatDiag: number[] = Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let h = 0;
    for (let a = 0; a < p; a++) {
      let rowProd = 0;
      for (let b = 0; b < p; b++) rowProd += X[i][b] * xtxInv[b][a];
      h += rowProd * X[i][a];
    }
    hatDiag[i] = Math.min(0.999, Math.max(0, w[i] * h));
  }

  const r2Total = ssTot > 1e-14 ? Math.max(0, 1 - ssRes / ssTot) : 0;
  const dfError = Math.max(1, n - p);
  const adjR2 = n > p ? 1 - ((1 - r2Total) * (n - 1)) / (n - p) : r2Total;

  return { B, Yhat, E, xtxInv, r2Total, adjR2, dfError, singular, hatDiag };
}

function ilrToProportions(Yilr: number[][], psi: number[][]): number[][] {
  return Yilr.map((row) => {
    const clr = [0, 0, 0, 0, 0];
    for (let c = 0; c < 5; c++) {
      let s = 0;
      for (let j = 0; j < 4; j++) s += row[j] * psi[j][c];
      clr[c] = s;
    }
    const maxC = Math.max(...clr);
    const exps = clr.map((v) => Math.exp(v - maxC));
    const sumExp = exps.reduce((a, b) => a + b, 0);
    return exps.map((v) => v / sumExp);
  });
}

function buildDesignMatrix(
  rows: ExplorerRow[],
  predKeys: string[],
  includeYearFe: boolean,
): number[][] {
  return rows.map((r) => {
    const line = [1];
    for (const k of predKeys) line.push(Number(r[k] ?? 0));
    if (includeYearFe) {
      const yr = r.year ?? 2021;
      line.push(yr === 2022 ? 1 : 0, yr === 2023 ? 1 : 0, yr === 2024 ? 1 : 0);
    }
    return line;
  });
}

function computeR2Subset(
  Xpred: number[][],
  yearDummies: number[][] | null,
  Y: number[][],
  weights: number[] | undefined,
  mask: number,
  k: number,
): number {
  const cols: number[] = [];
  for (let j = 0; j < k; j++) {
    if ((mask & (1 << j)) !== 0) cols.push(j);
  }
  const X = Xpred.map((row, i) => {
    const r = [1];
    for (const c of cols) r.push(row[c]);
    if (yearDummies) r.push(...yearDummies[i]);
    return r;
  });
  return fitWlsMulti(X, Y, weights).r2Total;
}

function computeCohortFitMetrics(
  Pobs: number[][],
  Phat: number[][],
): Record<CohortKey, { r2Pct: number; maePP: number; rmsePP: number }> {
  const n = Pobs.length;
  const out = {} as Record<CohortKey, { r2Pct: number; maePP: number; rmsePP: number }>;
  for (let c = 0; c < 5; c++) {
    const key = COHORT_KEYS[c];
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
    out[key] = {
      r2Pct: r2 * 100,
      maePP: (absSum / n) * 100,
      rmsePP: Math.sqrt(ssRes / n) * 100,
    };
  }
  return out;
}

function prepareSample(
  explorer: ExplorerPanelDataset,
  estimator: EstimatorId,
  psi: number[][],
): {
  rows: ExplorerRow[];
  Pobs: number[][];
  Y: number[][];
  weights: number[] | undefined;
  includeYearFe: boolean;
  isCoda: boolean;
} {
  let rows = explorer.rows;
  let includeYearFe = true;
  let weights: number[] | undefined;
  let isCoda = true;

  if (estimator === 'cross_section') {
    rows = explorer.districts;
    includeYearFe = false;
  } else if (estimator === 'wls_pop') {
    const meanPop =
      rows.reduce((s, r) => s + r.age_total, 0) / Math.max(1, rows.length);
    weights = rows.map((r) => r.age_total / meanPop);
  } else if (estimator === 'drop_d1') {
    rows = rows.filter((r) => r.dist_num !== 1);
  } else if (estimator === 'naive_ols') {
    isCoda = false;
  }

  const Pobs = rows.map((r) => [r.p_u15, r.p_15_29, r.p_30_49, r.p_50_64, r.p_65p]);
  const Y = isCoda
    ? Pobs.map((p) => {
        const logs = p.map((v) => Math.log(Math.max(1e-7, v)));
        return psi.map((psiRow) => psiRow.reduce((s, a, idx) => s + a * logs[idx], 0));
      })
    : Pobs;

  return { rows, Pobs, Y, weights, includeYearFe, isCoda };
}

function computeVifsAndCorr(
  rows: ExplorerRow[],
  predKeys: string[],
): { vifs: number[]; maxAbsRs: number[]; corrMatrix: number[][] } {
  const n = rows.length;
  const k = predKeys.length;
  const Xraw = rows.map((r) => predKeys.map((pk) => Number(r[pk] ?? 0)));
  const means = Array(k).fill(0);
  const stds = Array(k).fill(0);
  for (let j = 0; j < k; j++) {
    for (let i = 0; i < n; i++) means[j] += Xraw[i][j];
    means[j] /= n;
    for (let i = 0; i < n; i++) {
      const d = Xraw[i][j] - means[j];
      stds[j] += d * d;
    }
    stds[j] = Math.sqrt(stds[j] / n);
  }

  const corrMatrix: number[][] = Array.from({ length: k }, (_, a) =>
    Array.from({ length: k }, (_, b) => {
      if (a === b) return 1;
      if (stds[a] < 1e-12 || stds[b] < 1e-12) return 0;
      let cov = 0;
      for (let i = 0; i < n; i++) cov += (Xraw[i][a] - means[a]) * (Xraw[i][b] - means[b]);
      return cov / (n * stds[a] * stds[b]);
    }),
  );

  const vifs: number[] = [];
  const maxAbsRs: number[] = [];
  for (let j = 0; j < k; j++) {
    let maxR = 0;
    for (let b = 0; b < k; b++) {
      if (b !== j) maxR = Math.max(maxR, Math.abs(corrMatrix[j][b]));
    }
    maxAbsRs.push(maxR);
    if (k <= 1) {
      vifs.push(1);
    } else {
      const Xj = Xraw.map((row) => [1, ...row.filter((_, idx) => idx !== j)]);
      const Yj = Xraw.map((row) => [row[j]]);
      const r2j = fitWlsMulti(Xj, Yj).r2Total;
      vifs.push(r2j >= 0.9999 ? 999.9 : 1 / (1 - r2j));
    }
  }

  return { vifs, maxAbsRs, corrMatrix };
}

function computeLodoMetrics(
  explorer: ExplorerPanelDataset,
  predKeys: string[],
  psi: number[][],
): { r2Pct: number; maePP: number } {
  if (predKeys.length === 0) return { r2Pct: 0, maePP: 0 };
  const rows = explorer.rows;
  const Pobs = rows.map((r) => [r.p_u15, r.p_15_29, r.p_30_49, r.p_50_64, r.p_65p]);
  const Yilr = Pobs.map((p) => {
    const logs = p.map((v) => Math.log(Math.max(1e-7, v)));
    return psi.map((psiRow) => psiRow.reduce((s, a, idx) => s + a * logs[idx], 0));
  });

  const YpredOos: number[][] = Array.from({ length: rows.length }, () => [0, 0, 0, 0]);
  for (let d = 1; d <= 23; d++) {
    const trainIdx: number[] = [];
    const testIdx: number[] = [];
    rows.forEach((r, idx) => {
      if (r.dist_num === d) testIdx.push(idx);
      else trainIdx.push(idx);
    });
    const trainRows = trainIdx.map((i) => rows[i]);
    const Xtrain = buildDesignMatrix(trainRows, predKeys, true);
    const Ytrain = trainIdx.map((i) => Yilr[i]);
    const fit = fitWlsMulti(Xtrain, Ytrain);
    const Xtest = buildDesignMatrix(
      testIdx.map((i) => rows[i]),
      predKeys,
      true,
    );
    testIdx.forEach((origIdx, ti) => {
      for (let c = 0; c < 4; c++) {
        let yh = 0;
        for (let a = 0; a < Xtest[ti].length; a++) yh += Xtest[ti][a] * fit.B[a][c];
        YpredOos[origIdx][c] = yh;
      }
    });
  }

  const meanY = [0, 0, 0, 0];
  for (let i = 0; i < Yilr.length; i++) {
    for (let c = 0; c < 4; c++) meanY[c] += Yilr[i][c] / Yilr.length;
  }
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < Yilr.length; i++) {
    for (let c = 0; c < 4; c++) {
      const e = Yilr[i][c] - YpredOos[i][c];
      ssRes += e * e;
      const dy = Yilr[i][c] - meanY[c];
      ssTot += dy * dy;
    }
  }
  const Poos = ilrToProportions(YpredOos, psi);
  let absErrSum = 0;
  for (let i = 0; i < Pobs.length; i++) {
    for (let c = 0; c < 5; c++) absErrSum += Math.abs(Pobs[i][c] - Poos[i][c]);
  }
  return {
    r2Pct: (1 - ssRes / ssTot) * 100,
    maePP: (absErrSum / (Pobs.length * 5)) * 100,
  };
}

export function runLiveRegression(
  explorer: ExplorerPanelDataset,
  predKeys: string[],
  estimator: EstimatorId,
  psi: number[][],
): LiveRegressionResult {
  const varMetaMap: Record<string, ExplorerVariableMeta> = {};
  for (const g of explorer.groups) {
    for (const v of g.variables) varMetaMap[v.key] = v;
  }

  const { rows, Pobs, Y, weights, includeYearFe, isCoda } = prepareSample(
    explorer,
    estimator,
    psi,
  );
  const n = rows.length;
  const k = predKeys.length;
  const q = Y[0].length;
  const X = buildDesignMatrix(rows, predKeys, includeYearFe);
  const fit = fitWlsMulti(X, Y, weights);
  const yearFeOnlyR2 = includeYearFe
    ? fitWlsMulti(buildDesignMatrix(rows, [], true), Y, weights).r2Total
    : 0;

  const Phat = isCoda ? ilrToProportions(fit.Yhat, psi) : fit.Yhat.map((row) => {
    const clipped = row.map((v) => Math.max(0, v));
    return clipped;
  });
  const cohortMetrics = computeCohortFitMetrics(Pobs, Phat);
  const meanMaePP =
    COHORT_KEYS.reduce((s, ck) => s + cohortMetrics[ck].maePP, 0) / 5;

  const { vifs, maxAbsRs, corrMatrix } = computeVifsAndCorr(rows, predKeys);
  const maxVif = vifs.length > 0 ? Math.max(...vifs) : 1;
  const collinearWarning =
    fit.singular || maxVif > 25
      ? 'High collinearity detected (one or more selected categories form an exact or near-exact sum). Remove redundant complementary brackets or inspect VIFs.'
      : null;

  // Covariance matrix S_err = (E' W E) / dfError (q x q), plus unscaled E_sscp for MANOVA Wilks' Lambda
  const wArr = weights ?? Array(n).fill(1);
  const Esscp: number[][] = Array.from({ length: q }, () => Array(q).fill(0));
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < q; a++) {
      for (let b = 0; b < q; b++) {
        Esscp[a][b] += wArr[i] * fit.E[i][a] * fit.E[i][b];
      }
    }
  }
  const Serr: number[][] = Esscp.map((row) => row.map((v) => v / fit.dfError));
  const { inv: EsscpInv } = invertSymMatrix(Esscp);
  const manovaDf1 = q;
  const manovaDf2 = Math.max(1, fit.dfError - q + 1);

  // Variance of CLR residuals: Psi' * Serr * Psi (5 x 5) if CoDa else diag(Serr)
  const clrErrVar = Array(5).fill(0);
  for (let c = 0; c < 5; c++) {
    if (isCoda) {
      let s = 0;
      for (let a = 0; a < 4; a++) {
        for (let b = 0; b < 4; b++) s += psi[a][c] * Serr[a][b] * psi[b][c];
      }
      clrErrVar[c] = Math.max(0, s);
    } else {
      clrErrVar[c] = Math.max(0, Serr[c][c]);
    }
  }

  // Predictor SDs & Baseline predicted matrix for AMEs
  const predSDs = predKeys.map((pk) => {
    const vals = rows.map((r) => Number(r[pk] ?? 0));
    const m = vals.reduce((a, b) => a + b, 0) / n;
    const v = vals.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, n - 1);
    return Math.sqrt(v);
  });

  const basePhat = isCoda ? ilrToProportions(fit.Yhat, psi) : fit.Yhat;

  const coefficients: RegressionCoefficientRow[] = predKeys.map((pk, j) => {
    const meta = varMetaMap[pk];
    const rowIdx = 1 + j;
    const xtxDiag = Math.max(0, fit.xtxInv[rowIdx][rowIdx]);

    // Perturb predictor j by +1 SD
    const Xplus = X.map((row) => {
      const copy = [...row];
      copy[rowIdx] += predSDs[j];
      return copy;
    });
    const Yplus = Xplus.map((xrow) =>
      Array.from({ length: q }, (_, c) =>
        xrow.reduce((s, xval, a) => s + xval * fit.B[a][c], 0),
      ),
    );
    const Pplus = isCoda ? ilrToProportions(Yplus, psi) : Yplus;

    const byCohort = {} as RegressionCoefficientRow['byCohort'];
    for (let c = 0; c < 5; c++) {
      const ckey = COHORT_KEYS[c];
      const beta = isCoda
        ? fit.B[rowIdx].reduce((s, val, a) => s + val * psi[a][c], 0)
        : fit.B[rowIdx][c];
      const se = Math.sqrt(xtxDiag * clrErrVar[c]);
      const t = se > 1e-12 ? beta / se : 0;
      const p = studentTTwoSidedP(Math.abs(t), fit.dfError);
      let ameSum = 0;
      for (let i = 0; i < n; i++) ameSum += Pplus[i][c] - basePhat[i][c];
      byCohort[ckey] = {
        beta,
        se,
        t,
        p,
        stars: getStars(p),
        amePP: (ameSum / n) * 100,
      };
    }

    // Partial Multivariate F-test (Wilks' Lambda / Hotelling T^2 for rank-1 predictor hypothesis)
    const bRow = fit.B[rowIdx];
    let quad = 0;
    for (let a = 0; a < q; a++) {
      for (let b = 0; b < q; b++) quad += bRow[a] * EsscpInv[a][b] * bRow[b];
    }
    const t2 = xtxDiag > 1e-14 ? Math.max(0, quad / xtxDiag) : 0;
    const manovaWilks = 1 / (1 + t2);
    const manovaF = (manovaDf2 / manovaDf1) * t2;
    const manovaP = fUpperTailP(manovaF, manovaDf1, manovaDf2);

    return {
      predictorKey: pk,
      label: meta?.label ?? pk,
      shortLabel: meta?.shortLabel ?? pk,
      vif: vifs[j],
      maxAbsR: maxAbsRs[j],
      manovaF,
      manovaWilks,
      manovaP,
      manovaStars: getStars(manovaP),
      manovaDf1,
      manovaDf2,
      uniqueDeltaR2Pct: 0,
      shapleySharePct: 0,
      marginalR2Pct: 0,
      byCohort,
    };
  });

  // --- Explanatory Power & Overlap Decomposition ---
  const XpredOnly = rows.map((r) => predKeys.map((pk) => Number(r[pk] ?? 0)));
  const yearDummies = includeYearFe
    ? rows.map((r) => [
        r.year === 2022 ? 1 : 0,
        r.year === 2023 ? 1 : 0,
        r.year === 2024 ? 1 : 0,
      ])
    : null;

  // Shapley / LMG across predictors (above Year FE baseline)
  const fullMask = k > 0 ? (1 << k) - 1 : 0;
  const shapleyAbs = Array(k).fill(0);

  if (k > 0 && k <= 8) {
    const r2Cache = new Map<number, number>();
    r2Cache.set(0, yearFeOnlyR2);
    r2Cache.set(fullMask, fit.r2Total);
    const getR2 = (m: number) => {
      if (r2Cache.has(m)) return r2Cache.get(m)!;
      const val = computeR2Subset(XpredOnly, yearDummies, Y, weights, m, k);
      r2Cache.set(m, val);
      return val;
    };
    const fact: number[] = [1];
    for (let i = 1; i <= k; i++) fact.push(fact[i - 1] * i);

    for (let j = 0; j < k; j++) {
      let sumShap = 0;
      for (let mask = 0; mask <= fullMask; mask++) {
        if ((mask & (1 << j)) !== 0) continue;
        let sCount = 0;
        let mTmp = mask;
        while (mTmp > 0) {
          sCount += mTmp & 1;
          mTmp >>= 1;
        }
        const weight = (fact[sCount] * fact[k - sCount - 1]) / fact[k];
        sumShap += weight * (getR2(mask | (1 << j)) - getR2(mask));
      }
      shapleyAbs[j] = Math.max(0, sumShap);
    }
  } else if (k > 8) {
    // Fallback drop-one proportional allocation for k > 8 so UI stays instant (<30ms)
    const uniqRaw = predKeys.map((_, j) => {
      const Xm = X.map((row) => row.filter((_, idx) => idx !== 1 + j));
      return Math.max(0.0001, fit.r2Total - fitWlsMulti(Xm, Y, weights).r2Total);
    });
    const sumU = uniqRaw.reduce((a, b) => a + b, 0);
    const netGain = Math.max(0, fit.r2Total - yearFeOnlyR2);
    for (let j = 0; j < k; j++) shapleyAbs[j] = (uniqRaw[j] / sumU) * netGain;
  }

  const shapleySum = shapleyAbs.reduce((a, b) => a + b, 0);

  const varianceDecomposition: VarianceDecompositionRow[] = predKeys.map((pk, j) => {
    const meta = varMetaMap[pk];
    // Marginal R² (predictor j alone + Year FE)
    const Xalone = buildDesignMatrix(rows, [pk], includeYearFe);
    const fitAlone = fitWlsMulti(Xalone, Y, weights);
    const margR2 = fitAlone.r2Total;
    const PhatAlone = isCoda ? ilrToProportions(fitAlone.Yhat, psi) : fitAlone.Yhat;
    const cohortAlone = computeCohortFitMetrics(Pobs, PhatAlone);

    // Leave-One-Out (all except j)
    const keysWithoutJ = predKeys.filter((_, idx) => idx !== j);
    const XdropJ = buildDesignMatrix(rows, keysWithoutJ, includeYearFe);
    const fitDropJ = fitWlsMulti(XdropJ, Y, weights);
    const PhatDropJ = isCoda ? ilrToProportions(fitDropJ.Yhat, psi) : fitDropJ.Yhat;
    const cohortDropJ = computeCohortFitMetrics(Pobs, PhatDropJ);

    const uniqueDelta = Math.max(0, fit.r2Total - fitDropJ.r2Total);
    const sharedOverlap = margR2 - uniqueDelta;
    const cohortMarginalR2Pct = {} as Record<CohortKey, number>;
    const cohortUniqueDeltaPct = {} as Record<CohortKey, number>;
    for (const ck of COHORT_KEYS) {
      cohortMarginalR2Pct[ck] = cohortAlone[ck].r2Pct;
      cohortUniqueDeltaPct[ck] = Math.max(0, cohortMetrics[ck].r2Pct - cohortDropJ[ck].r2Pct);
    }

    const resRow: VarianceDecompositionRow = {
      predictorKey: pk,
      label: meta?.label ?? pk,
      shortLabel: meta?.shortLabel ?? pk,
      group: meta?.group ?? 'other',
      marginalR2Pct: margR2 * 100,
      uniqueDeltaR2Pct: uniqueDelta * 100,
      sharedOverlapR2Pct: sharedOverlap * 100,
      shapleySharePct: shapleySum > 1e-12 ? (shapleyAbs[j] / shapleySum) * 100 : 0,
      shapleyAbsR2Pct: shapleyAbs[j] * 100,
      vif: vifs[j],
      maxAbsR: maxAbsRs[j],
      cohortMarginalR2Pct,
      cohortUniqueDeltaPct,
    };
    coefficients[j].marginalR2Pct = resRow.marginalR2Pct;
    coefficients[j].uniqueDeltaR2Pct = resRow.uniqueDeltaR2Pct;
    coefficients[j].shapleySharePct = resRow.shapleySharePct;
    return resRow;
  });

  const totalUniqueSumPct = varianceDecomposition.reduce(
    (s, r) => s + r.uniqueDeltaR2Pct,
    0,
  );
  const totalOverlapPct = fit.r2Total * 100 - totalUniqueSumPct;

  // --- District Predictions (cross-sectional district average or CS model directly) ---
  const districtPredictions: DistrictPredictionRow[] = [];
  if (estimator === 'cross_section') {
    rows.forEach((r, idx) => {
      const observed = {} as Record<CohortKey, number>;
      const predicted = {} as Record<CohortKey, number>;
      const residualPP = {} as Record<CohortKey, number>;
      let sumAbs = 0;
      let sumSqErr = 0;
      for (let c = 0; c < 5; c++) {
        const ck = COHORT_KEYS[c];
        observed[ck] = Pobs[idx][c];
        predicted[ck] = Phat[idx][c];
        residualPP[ck] = (Pobs[idx][c] - Phat[idx][c]) * 100;
        sumAbs += Math.abs(residualPP[ck]);
        if (c < 4 && isCoda) sumSqErr += fit.E[idx][c] ** 2;
      }
      const h = fit.hatDiag[idx];
      const pCount = X[0].length;
      const cooksD = h > 0 && h < 0.999 ? (sumSqErr * h) / (pCount * (1 - h) ** 2) : 0;
      districtPredictions.push({
        dist_num: r.dist_num,
        district_name: r.district_name,
        age_total: r.age_total,
        observed,
        predicted,
        residualPP,
        maePP: sumAbs / 5,
        cooksD,
      });
    });
  } else {
    // Aggregate 2021-2024 rows to 23 district means + run CS leverage for Cook's D
    const csX = buildDesignMatrix(explorer.districts, predKeys, false);
    const csY = prepareSample(explorer, 'cross_section', psi).Y;
    const csFit = fitWlsMulti(csX, csY);
    for (let d = 1; d <= 23; d++) {
      const distInfo = explorer.districts.find((x) => x.dist_num === d);
      const idxs = rows
        .map((r, i) => (r.dist_num === d ? i : -1))
        .filter((i) => i >= 0);
      const observed = {} as Record<CohortKey, number>;
      const predicted = {} as Record<CohortKey, number>;
      const residualPP = {} as Record<CohortKey, number>;
      let sumAbs = 0;
      for (let c = 0; c < 5; c++) {
        const ck = COHORT_KEYS[c];
        if (idxs.length > 0) {
          const obsMean = idxs.reduce((s, i) => s + Pobs[i][c], 0) / idxs.length;
          const predMean = idxs.reduce((s, i) => s + Phat[i][c], 0) / idxs.length;
          observed[ck] = obsMean;
          predicted[ck] = predMean;
          residualPP[ck] = (obsMean - predMean) * 100;
          sumAbs += Math.abs(residualPP[ck]);
        } else {
          observed[ck] = Number(distInfo?.[`p_${ck}`] ?? 0);
          predicted[ck] = observed[ck];
          residualPP[ck] = 0;
        }
      }
      const dIdx = explorer.districts.findIndex((x) => x.dist_num === d);
      let cooksD = 0;
      if (dIdx >= 0) {
        const h = csFit.hatDiag[dIdx];
        const eSq = csFit.E[dIdx].reduce((s, v) => s + v * v, 0);
        cooksD = h > 0 && h < 0.999 ? (eSq * h) / (csX[0].length * (1 - h) ** 2) : 0;
      }
      districtPredictions.push({
        dist_num: d,
        district_name: distInfo?.district_name ?? `District ${d}`,
        age_total: distInfo?.age_total ?? 0,
        observed,
        predicted,
        residualPP,
        maePP: sumAbs / 5,
        cooksD,
      });
    }
  }

  // --- Model & Robustness Comparison Suite across Specifications ---
  const buildSpecSummary = (
    id: string,
    label: string,
    est: EstimatorId,
    keys: string[],
    notes: string,
  ): ModelComparisonRow => {
    const s = prepareSample(explorer, est, psi);
    const Xs = buildDesignMatrix(s.rows, keys, s.includeYearFe);
    const fs = fitWlsMulti(Xs, s.Y, s.weights);
    const Ps = s.isCoda ? ilrToProportions(fs.Yhat, psi) : fs.Yhat;
    const cm = computeCohortFitMetrics(s.Pobs, Ps);
    const mae = COHORT_KEYS.reduce((acc, ck) => acc + cm[ck].maePP, 0) / 5;
    const { vifs: vs } = computeVifsAndCorr(s.rows, keys);
    return {
      id,
      label,
      n: s.rows.length,
      r2CodaPct: fs.r2Total * 100,
      adjR2CodaPct: fs.adjR2 * 100,
      maePP: mae,
      maxVif: vs.length > 0 ? Math.max(...vs) : 1,
      cohortR2Pct: {
        u15: cm.u15.r2Pct,
        '15_29': cm['15_29'].r2Pct,
        '30_49': cm['30_49'].r2Pct,
        '50_64': cm['50_64'].r2Pct,
        '65p': cm['65p'].r2Pct,
      },
      notes,
    };
  };

  const lodo = computeLodoMetrics(explorer, predKeys, psi);
  const base5Keys = [
    'share_academic',
    'avg_dwelling_size',
    'share_migration',
    'share_municipal',
  ];

  const modelComparison: ModelComparisonRow[] = [
    buildSpecSummary(
      'panel_fe',
      'Panel FE CoDa (Selected Vars)',
      'panel_fe',
      predKeys,
      'Primary balanced panel with 2021–2024 year fixed effects.',
    ),
    buildSpecSummary(
      'cross_section',
      'Cross-Section CoDa (4-Yr Means)',
      'cross_section',
      predKeys,
      'Pure N = 23 spatial between-district variation.',
    ),
    buildSpecSummary(
      'wls_pop',
      'Population-Weighted WLS CoDa',
      'wls_pop',
      predKeys,
      'Weights each district-year by total residents (age_total).',
    ),
    buildSpecSummary(
      'drop_d1',
      'Drop Innere Stadt (Exclude D1)',
      'drop_d1',
      predKeys,
      'Tests sensitivity to highest-leverage outlier District 1.',
    ),
    {
      id: 'lodo_cv',
      label: '23-Fold Leave-One-District-Out CV',
      n: 92,
      r2CodaPct: lodo.r2Pct,
      adjR2CodaPct: lodo.r2Pct,
      maePP: lodo.maePP,
      maxVif,
      cohortR2Pct: {
        u15: cohortMetrics.u15.r2Pct,
        '15_29': cohortMetrics['15_29'].r2Pct,
        '30_49': cohortMetrics['30_49'].r2Pct,
        '50_64': cohortMetrics['50_64'].r2Pct,
        '65p': cohortMetrics['65p'].r2Pct,
      },
      notes: 'Out-of-sample generalization holding out all 4 years per district.',
    },
    buildSpecSummary(
      'baseline_5var',
      '4-Var Open Baseline CoDa (Reference)',
      'panel_fe',
      base5Keys,
      'Original open-data 4-predictor core (Academic, Mean Size, Migration, Municipal).',
    ),
  ];

  // Ensure COHORT_META imported reference stays clean
  void COHORT_META;

  return {
    estimator,
    predictorKeys: predKeys,
    n,
    dfError: fit.dfError,
    overallR2Pct: fit.r2Total * 100,
    adjR2Pct: fit.adjR2 * 100,
    yearFeOnlyR2Pct: yearFeOnlyR2 * 100,
    meanMaePP,
    maxVif,
    collinearWarning,
    cohortMetrics,
    coefficients,
    varianceDecomposition,
    totalUniqueSumPct,
    totalOverlapPct,
    modelComparison,
    correlationMatrix: corrMatrix,
    districtPredictions,
  };
}
