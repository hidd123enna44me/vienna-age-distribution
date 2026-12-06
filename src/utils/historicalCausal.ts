/**
 * In-Browser Historical Causal Inference & Long-Panel Engine (1991, 2001, 2011–2024).
 *
 * Implements:
 * 1. Two-Way Fixed Effects (District FE + Year FE) Difference-in-Differences (DiD)
 *    with CR1 district-clustered standard errors on the 2011–2024 annual panel (N = 322).
 * 2. Dynamic Event-Study regressions (year-by-year leads & lags relative to t0 - 1)
 *    with CR1 clustered 95% confidence intervals & parallel pre-trends test.
 * 3. Continuous-Treatment Supply-Shock TWFE (cohort share ~ log(population) + District/Year FE).
 * 4. 33-Year Demographic Persistence (1991 -> 2024 & 2001 -> 2024 R^2 across 23 districts).
 */

import type { CohortKey, HistoricalAgeDataset, HistoricalAgeRow } from '../types/data';
import { COHORT_META } from './codaMath';
import { studentTTwoSidedP } from './liveRegression';

export interface CausalPreset {
  id: string;
  label: string;
  description: string;
  treatedDistricts: number[];
  cutoffYear: number;
}

export const CAUSAL_PRESETS: readonly CausalPreset[] = [
  {
    id: 'expansion_3',
    label: 'Urban Expansion Hubs (D2, D10, D22)',
    description:
      'Tests Nordbahnviertel (D2), Sonnwendviertel (D10), and Seestadt Aspern (D22) post-2015 vs. remaining 20 districts.',
    treatedDistricts: [2, 10, 22],
    cutoffYear: 2015,
  },
  {
    id: 'outer_boom_4',
    label: 'High-Growth Outer Belt (D10, D11, D21, D22)',
    description:
      'Top population-growth districts (+22.6% to +40.5% during 2011–2024) post-2015 vs. rest of Vienna.',
    treatedDistricts: [10, 11, 21, 22],
    cutoffYear: 2015,
  },
  {
    id: 'seestadt',
    label: 'Seestadt Aspern Focus (D22 Alone)',
    description:
      'Isolates 22. Donaustadt (+40.5% population boom) post-2015 against the 22 other districts.',
    treatedDistricts: [22],
    cutoffYear: 2015,
  },
  {
    id: 'inner_stagnation',
    label: 'Low-Growth Inner Core (D1, D5, D7, D8)',
    description:
      'Contrasts static inner districts (-0.7% to +4.5% growth, strict preservation) against growing districts.',
    treatedDistricts: [1, 5, 7, 8],
    cutoffYear: 2015,
  },
];

export interface CohortDidResult {
  cohortKey: CohortKey;
  cohortLabel: string;
  shortLabel: string;
  color: string;
  attPP: number;
  seCR1: number;
  tStat: number;
  pValue: number;
  stars: string;
  ciLow: number;
  ciHigh: number;
  preTrendFailCount: number;
  parallelTrendsPass: boolean;
  cont10PctPP: number;
  contSeCR1: number;
  contTStat: number;
  contPValue: number;
  contStars: string;
  r2Persistence91to24: number;
  rPersistence91to24: number;
  r2Persistence01to24: number;
}

export interface EventStudyPoint {
  year: number;
  relYear: number;
  betaPP: number;
  seCR1: number;
  ciLow: number;
  ciHigh: number;
  pValue: number;
  isReference: boolean;
  isPre: boolean;
}

export interface TrajectoryPoint {
  year: number;
  treatedMeanPct: number;
  controlMeanPct: number;
  diffPct: number;
}

export interface PersistencePoint {
  dist_num: number;
  district_name: string;
  y1991Pct: number;
  y2024Pct: number;
  isTreated: boolean;
}

export interface DistrictGrowthRow {
  dist_num: number;
  district_name: string;
  pop1991: number;
  pop2011: number;
  pop2024: number;
  growth11to24Pct: number;
  growth91to24Pct: number;
  deltaU15_11to24_pp: number;
  delta65p_11to24_pp: number;
  isTreated: boolean;
}

export interface HistoricalCausalResult {
  treatedDistricts: number[];
  cutoffYear: number;
  activeCohort: CohortKey;
  cohortResults: CohortDidResult[];
  activeDid: CohortDidResult;
  eventStudy: EventStudyPoint[];
  trajectories: TrajectoryPoint[];
  persistenceScatter: PersistencePoint[];
  persistenceSlope: number;
  persistenceIntercept: number;
  districtGrowth: DistrictGrowthRow[];
}

const COHORT_PROP_FIELD: Record<CohortKey, keyof HistoricalAgeRow> = {
  u15: 'p_u15',
  '15_29': 'p_15_29',
  '30_49': 'p_30_49',
  '50_64': 'p_50_64',
  '65p': 'p_65p',
};

const T_CRIT_22 = 2.073873; // Two-sided 95% quantile for Student-t(df = 22 clusters)

function getStars(p: number): string {
  if (p < 0.001) return '***';
  if (p < 0.01) return '**';
  if (p < 0.05) return '*';
  if (p < 0.1) return '.';
  return '';
}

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
    if (Math.abs(diag) < 1e-11) {
      diag = diag >= 0 ? 1e-9 : -1e-9;
      aug[col][col] = diag;
    }
    for (let j = col; j < 2 * n; j++) aug[col][j] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let j = col; j < 2 * n; j++) aug[r][j] -= factor * aug[col][j];
    }
  }
  return aug.map((row) => row.slice(n));
}

/**
 * Exact balanced two-way within transformation:
 * x_tilde[d][t] = x[d][t] - mean_d(x) - mean_t(x) + grand_mean(x)
 */
function doubleDemean(
  rows: HistoricalAgeRow[],
  distIds: number[],
  years: number[],
  getter: (r: HistoricalAgeRow) => number,
): number[] {
  const distMean: Record<number, number> = {};
  const yearMean: Record<number, number> = {};
  let grandSum = 0;

  for (const d of distIds) distMean[d] = 0;
  for (const y of years) yearMean[y] = 0;

  for (const r of rows) {
    const v = getter(r);
    distMean[r.dist_num] += v;
    yearMean[r.year] += v;
    grandSum += v;
  }
  for (const d of distIds) distMean[d] /= years.length;
  for (const y of years) yearMean[y] /= distIds.length;
  const grandMean = grandSum / rows.length;

  return rows.map((r) => getter(r) - distMean[r.dist_num] - yearMean[r.year] + grandMean);
}

function fitSingleTwfeClustered(
  rows: HistoricalAgeRow[],
  distIds: number[],
  xTilde: number[],
  yTilde: number[],
  absorbedK: number,
): { beta: number; seCR1: number; tStat: number; pValue: number; stars: string } {
  const N = rows.length;
  const G = distIds.length;

  let xx = 0;
  let xy = 0;
  for (let i = 0; i < N; i++) {
    xx += xTilde[i] * xTilde[i];
    xy += xTilde[i] * yTilde[i];
  }
  const beta = xx > 1e-14 ? xy / xx : 0;

  const clusterScore: Record<number, number> = {};
  for (const d of distIds) clusterScore[d] = 0;
  for (let i = 0; i < N; i++) {
    const e = yTilde[i] - beta * xTilde[i];
    clusterScore[rows[i].dist_num] += xTilde[i] * e;
  }

  let meat = 0;
  for (const d of distIds) {
    meat += clusterScore[d] * clusterScore[d];
  }

  const cr1Scale = (G / Math.max(1, G - 1)) * ((N - 1) / Math.max(1, N - absorbedK));
  const variance = xx > 1e-14 ? (cr1Scale * meat) / (xx * xx) : 0;
  const seCR1 = Math.sqrt(Math.max(1e-16, variance));
  const tStat = beta / seCR1;
  const pValue = studentTTwoSidedP(Math.abs(tStat), Math.max(1, G - 1));

  return { beta, seCR1, tStat, pValue, stars: getStars(pValue) };
}

function fitEventStudyCohort(
  rows: HistoricalAgeRow[],
  distIds: number[],
  annualYears: number[],
  treatedSet: Set<number>,
  cutoffYear: number,
  propField: keyof HistoricalAgeRow,
): EventStudyPoint[] {
  const N = rows.length;
  const G = distIds.length;
  const refYear = Math.max(annualYears[0], cutoffYear - 1);
  const eventYears = annualYears.filter((y) => y !== refYear);
  const P = eventYears.length;

  const XtildeCols = eventYears.map((ey) =>
    doubleDemean(rows, distIds, annualYears, (r) =>
      treatedSet.has(r.dist_num) && r.year === ey ? 1 : 0,
    ),
  );
  const yTilde = doubleDemean(rows, distIds, annualYears, (r) => Number(r[propField]) * 100);

  // Build X'X and X'y
  const XtX: number[][] = Array.from({ length: P }, () => Array(P).fill(0));
  const Xty: number[] = Array(P).fill(0);
  for (let i = 0; i < N; i++) {
    for (let a = 0; a < P; a++) {
      const xa = XtildeCols[a][i];
      Xty[a] += xa * yTilde[i];
      for (let b = a; b < P; b++) {
        XtX[a][b] += xa * XtildeCols[b][i];
      }
    }
  }
  for (let a = 0; a < P; a++) {
    XtX[a][a] += 1e-11;
    for (let b = 0; b < a; b++) XtX[a][b] = XtX[b][a];
  }

  const invXtX = invertSymMatrix(XtX);
  const betas = Array.from({ length: P }, (_, a) => {
    let s = 0;
    for (let b = 0; b < P; b++) s += invXtX[a][b] * Xty[b];
    return s;
  });

  // Cluster scores s_g (P-vector per district)
  const scores: Record<number, number[]> = {};
  for (const d of distIds) scores[d] = Array(P).fill(0);

  for (let i = 0; i < N; i++) {
    let yhat = 0;
    for (let a = 0; a < P; a++) yhat += XtildeCols[a][i] * betas[a];
    const e = yTilde[i] - yhat;
    const sc = scores[rows[i].dist_num];
    for (let a = 0; a < P; a++) sc[a] += XtildeCols[a][i] * e;
  }

  const meat: number[][] = Array.from({ length: P }, () => Array(P).fill(0));
  for (const d of distIds) {
    const sc = scores[d];
    for (let a = 0; a < P; a++) {
      for (let b = a; b < P; b++) {
        meat[a][b] += sc[a] * sc[b];
      }
    }
  }
  for (let a = 0; a < P; a++) {
    for (let b = 0; b < a; b++) meat[a][b] = meat[b][a];
  }

  const absorbedK = (distIds.length - 1) + (annualYears.length - 1) + P;
  const cr1Scale = (G / Math.max(1, G - 1)) * ((N - 1) / Math.max(1, N - absorbedK));

  // Sandwich diagonal: diag( invXtX * meat * invXtX ) * cr1Scale
  const tempMat: number[][] = Array.from({ length: P }, () => Array(P).fill(0));
  for (let i = 0; i < P; i++) {
    for (let j = 0; j < P; j++) {
      let s = 0;
      for (let k = 0; k < P; k++) s += invXtX[i][k] * meat[k][j];
      tempMat[i][j] = s;
    }
  }

  const esMap: Record<number, EventStudyPoint> = {
    [refYear]: {
      year: refYear,
      relYear: refYear - cutoffYear,
      betaPP: 0,
      seCR1: 0,
      ciLow: 0,
      ciHigh: 0,
      pValue: 1,
      isReference: true,
      isPre: true,
    },
  };

  eventYears.forEach((yr, idx) => {
    let diagVar = 0;
    for (let k = 0; k < P; k++) diagVar += tempMat[idx][k] * invXtX[k][idx];
    const se = Math.sqrt(Math.max(1e-16, cr1Scale * diagVar));
    const b = betas[idx];
    const p = studentTTwoSidedP(Math.abs(b / se), Math.max(1, G - 1));
    esMap[yr] = {
      year: yr,
      relYear: yr - cutoffYear,
      betaPP: b,
      seCR1: se,
      ciLow: b - T_CRIT_22 * se,
      ciHigh: b + T_CRIT_22 * se,
      pValue: p,
      isReference: false,
      isPre: yr < cutoffYear,
    };
  });

  return annualYears.map((yr) => esMap[yr]);
}

function olsSimpleR2(x: number[], y: number[]): { r2: number; r: number; slope: number; intercept: number } {
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const slope = sxx > 1e-14 ? sxy / sxx : 0;
  const intercept = my - slope * mx;
  const r = sxx > 1e-14 && syy > 1e-14 ? sxy / Math.sqrt(sxx * syy) : 0;
  return { r2: r * r, r, slope, intercept };
}

export function computeHistoricalCausalAnalysis(
  dataset: HistoricalAgeDataset,
  treatedDistricts: number[],
  cutoffYear: number,
  activeCohort: CohortKey,
): HistoricalCausalResult {
  const treatedSet = new Set(treatedDistricts);
  const annualRows = dataset.rows.filter((r) => r.year >= 2011);
  const distIds = Array.from({ length: 23 }, (_, i) => i + 1);
  const annualYears = [...dataset.meta.annual_panel_years].sort((a, b) => a - b);
  const absorbedK = (distIds.length - 1) + (annualYears.length - 1) + 1;

  // Regressors on 2011-2024 panel
  const didTilde = doubleDemean(annualRows, distIds, annualYears, (r) =>
    treatedSet.has(r.dist_num) && r.year >= cutoffYear ? 1 : 0,
  );
  const logPopTilde = doubleDemean(annualRows, distIds, annualYears, (r) =>
    Math.log(Math.max(1, r.age_total)),
  );

  // Lookup by (year, dist_num)
  const byYrDist: Record<string, HistoricalAgeRow> = {};
  for (const r of dataset.rows) byYrDist[`${r.year}_${r.dist_num}`] = r;

  const cohortResults: CohortDidResult[] = [];
  let activeEs: EventStudyPoint[] = [];

  for (const cMeta of COHORT_META) {
    const field = COHORT_PROP_FIELD[cMeta.key];
    const yTilde = doubleDemean(annualRows, distIds, annualYears, (r) => Number(r[field]) * 100);

    const didFit = fitSingleTwfeClustered(annualRows, distIds, didTilde, yTilde, absorbedK);
    const contFit = fitSingleTwfeClustered(annualRows, distIds, logPopTilde, yTilde, absorbedK);
    const scale10 = Math.log(1.1);
    const cont10PctPP = contFit.beta * scale10;
    const contSe10 = contFit.seCR1 * scale10;

    const es = fitEventStudyCohort(
      annualRows,
      distIds,
      annualYears,
      treatedSet,
      cutoffYear,
      field,
    );
    if (cMeta.key === activeCohort) activeEs = es;

    const preFails = es.filter((pt) => pt.isPre && !pt.isReference && pt.pValue < 0.05).length;

    // 1991 -> 2024 & 2001 -> 2024 persistence across 23 districts
    const x91 = distIds.map((d) => Number(byYrDist[`1991_${d}`][field]) * 100);
    const x01 = distIds.map((d) => Number(byYrDist[`2001_${d}`][field]) * 100);
    const y24 = distIds.map((d) => Number(byYrDist[`2024_${d}`][field]) * 100);
    const p91 = olsSimpleR2(x91, y24);
    const p01 = olsSimpleR2(x01, y24);

    cohortResults.push({
      cohortKey: cMeta.key,
      cohortLabel: cMeta.label,
      shortLabel: cMeta.shortLabel,
      color: cMeta.color,
      attPP: didFit.beta,
      seCR1: didFit.seCR1,
      tStat: didFit.tStat,
      pValue: didFit.pValue,
      stars: didFit.stars,
      ciLow: didFit.beta - T_CRIT_22 * didFit.seCR1,
      ciHigh: didFit.beta + T_CRIT_22 * didFit.seCR1,
      preTrendFailCount: preFails,
      parallelTrendsPass: preFails === 0,
      cont10PctPP,
      contSeCR1: contSe10,
      contTStat: contFit.tStat,
      contPValue: contFit.pValue,
      contStars: contFit.stars,
      r2Persistence91to24: p91.r2 * 100,
      rPersistence91to24: p91.r,
      r2Persistence01to24: p01.r2 * 100,
    });
  }

  const activeField = COHORT_PROP_FIELD[activeCohort];
  const allYears = [...dataset.meta.years].sort((a, b) => a - b);
  const trajectories: TrajectoryPoint[] = allYears.map((yr) => {
    const rowsYr = dataset.rows.filter((r) => r.year === yr);
    const tr = rowsYr.filter((r) => treatedSet.has(r.dist_num));
    const ct = rowsYr.filter((r) => !treatedSet.has(r.dist_num));
    const tMean =
      tr.reduce((s, r) => s + Number(r[activeField]) * 100, 0) / Math.max(1, tr.length);
    const cMean =
      ct.reduce((s, r) => s + Number(r[activeField]) * 100, 0) / Math.max(1, ct.length);
    return {
      year: yr,
      treatedMeanPct: tMean,
      controlMeanPct: cMean,
      diffPct: tMean - cMean,
    };
  });

  const x91Active = distIds.map((d) => Number(byYrDist[`1991_${d}`][activeField]) * 100);
  const y24Active = distIds.map((d) => Number(byYrDist[`2024_${d}`][activeField]) * 100);
  const persFit = olsSimpleR2(x91Active, y24Active);

  const persistenceScatter: PersistencePoint[] = distIds.map((d, idx) => ({
    dist_num: d,
    district_name: byYrDist[`2024_${d}`].district_name,
    y1991Pct: x91Active[idx],
    y2024Pct: y24Active[idx],
    isTreated: treatedSet.has(d),
  }));

  const districtGrowth: DistrictGrowthRow[] = distIds.map((d) => {
    const r91 = byYrDist[`1991_${d}`];
    const r11 = byYrDist[`2011_${d}`];
    const r24 = byYrDist[`2024_${d}`];
    return {
      dist_num: d,
      district_name: r24.district_name,
      pop1991: r91.age_total,
      pop2011: r11.age_total,
      pop2024: r24.age_total,
      growth11to24Pct: ((r24.age_total - r11.age_total) / r11.age_total) * 100,
      growth91to24Pct: ((r24.age_total - r91.age_total) / r91.age_total) * 100,
      deltaU15_11to24_pp: (r24.p_u15 - r11.p_u15) * 100,
      delta65p_11to24_pp: (r24.p_65p - r11.p_65p) * 100,
      isTreated: treatedSet.has(d),
    };
  });

  const activeDid =
    cohortResults.find((c) => c.cohortKey === activeCohort) ?? cohortResults[0];

  return {
    treatedDistricts,
    cutoffYear,
    activeCohort,
    cohortResults,
    activeDid,
    eventStudy: activeEs,
    trajectories,
    persistenceScatter,
    persistenceSlope: persFit.slope,
    persistenceIntercept: persFit.intercept,
    districtGrowth,
  };
}
