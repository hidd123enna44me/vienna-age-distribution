/**
 * Fast in-browser Feature & Cohort Subset Optimizer for Vienna CoDa regressions.
 * Searches across all available variables & cohorts via Beam Search + local refinement
 * while strictly respecting collinearity (max VIF) constraints.
 */

import type { CohortKey, ExplorerPanelDataset } from '../types/data';
import { COHORT_KEYS, runLiveRegression, type EstimatorId } from './liveRegression';

export type OptimizerObjective =
  | 'min_vars_80'
  | 'min_vars_85'
  | 'max_total_r2'
  | 'max_unique_r2'
  | 'max_min_cohort_r2';

export interface OptimizerOptions {
  objective: OptimizerObjective;
  maxVars: number;
  maxVifCap: number;
  lockBaseline5: boolean;
}

export interface OptimizerCandidateResult {
  id: string;
  vars: string[];
  labels: string[];
  overallR2Pct: number;
  adjR2Pct: number;
  minCohortR2Pct: number;
  weakestCohortLabel: string;
  totalUniquePct: number;
  overlapPct: number;
  maxVif: number;
  cohortR2Pct: Record<CohortKey, number>;
}

const COHORT_SHORT: Record<CohortKey, string> = {
  u15: 'Children <15',
  '15_29': 'Youth 15–29',
  '30_49': 'Prime 30–49',
  '50_64': 'Mature 50–64',
  '65p': 'Seniors 65+',
};

const BASELINE_5 = [
  'share_academic',
  'avg_dwelling_size',
  'share_migration',
  'share_municipal',
];

function quickScore(
  explorer: ExplorerPanelDataset,
  vars: string[],
  estimator: EstimatorId,
  psi: number[][],
  includeUnique: boolean,
): {
  overallR2Pct: number;
  adjR2Pct: number;
  minCohortR2Pct: number;
  maxVif: number;
  totalUniquePct: number;
} {
  // Use lightweight core matrix solve via runLiveRegression when small, or direct OLS
  const rows =
    estimator === 'cross_section'
      ? explorer.districts
      : estimator === 'drop_d1'
        ? explorer.rows.filter((r) => r.dist_num !== 1)
        : explorer.rows;

  const n = rows.length;
  const k = vars.length;
  const includeYearFe = estimator !== 'cross_section';
  const weights =
    estimator === 'wls_pop'
      ? rows.map(
          (r) =>
            r.age_total /
            (rows.reduce((s, x) => s + x.age_total, 0) / Math.max(1, n)),
        )
      : undefined;

  const isCoda = estimator !== 'naive_ols';
  const Pobs = rows.map((r) => [r.p_u15, r.p_15_29, r.p_30_49, r.p_50_64, r.p_65p]);
  const Y = isCoda
    ? Pobs.map((p) => {
        const logs = p.map((v) => Math.log(Math.max(1e-7, v)));
        return psi.map((row) => row.reduce((s, a, idx) => s + a * logs[idx], 0));
      })
    : Pobs;

  const buildX = (cols: string[]) =>
    rows.map((r) => {
      const arr = [1];
      for (const c of cols) arr.push(Number(r[c] ?? 0));
      if (includeYearFe) {
        const yr = r.year ?? 2021;
        arr.push(yr === 2022 ? 1 : 0, yr === 2023 ? 1 : 0, yr === 2024 ? 1 : 0);
      }
      return arr;
    });

  const solveR2 = (cols: string[], computeCohorts: boolean) => {
    const X = buildX(cols);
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
        for (let b = a; b < p; b++) XtWX[a][b] += wxa * xi[b];
        for (let c = 0; c < q; c++) XtWY[a][c] += wxa * yi[c];
      }
    }
    for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) XtWX[a][b] = XtWX[b][a];

    // Gauss-Jordan
    const aug = XtWX.map((row, i) => [
      ...row,
      ...Array.from({ length: p }, (_, j) => (i === j ? 1 : 0)),
    ]);
    for (let col = 0; col < p; col++) {
      let piv = col;
      for (let r = col + 1; r < p; r++) {
        if (Math.abs(aug[r][col]) > Math.abs(aug[piv][col])) piv = r;
      }
      [aug[col], aug[piv]] = [aug[piv], aug[col]];
      let d = aug[col][col];
      if (Math.abs(d) < 1e-11) d = 1e-9;
      for (let j = col; j < 2 * p; j++) aug[col][j] /= d;
      for (let r = 0; r < p; r++) {
        if (r === col) continue;
        const f = aug[r][col];
        for (let j = col; j < 2 * p; j++) aug[r][j] -= f * aug[col][j];
      }
    }
    const inv = aug.map((row) => row.slice(p));
    const B: number[][] = Array.from({ length: p }, () => Array(q).fill(0));
    for (let a = 0; a < p; a++)
      for (let c = 0; c < q; c++) {
        let s = 0;
        for (let m = 0; m < p; m++) s += inv[a][m] * XtWY[m][c];
        B[a][c] = s;
      }

    const wSum = w.reduce((a, b) => a + b, 0);
    const meanY = Array(q).fill(0);
    for (let i = 0; i < n; i++) for (let c = 0; c < q; c++) meanY[c] += (w[i] * Y[i][c]) / wSum;

    let ssRes = 0;
    let ssTot = 0;
    const Yhat: number[][] = Array.from({ length: n }, () => Array(q).fill(0));
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < q; c++) {
        let yh = 0;
        for (let a = 0; a < p; a++) yh += X[i][a] * B[a][c];
        Yhat[i][c] = yh;
        ssRes += w[i] * (Y[i][c] - yh) ** 2;
        ssTot += w[i] * (Y[i][c] - meanY[c]) ** 2;
      }
    }
    const r2 = ssTot > 1e-14 ? Math.max(0, 1 - ssRes / ssTot) : 0;
    const adj = n > p ? 1 - ((1 - r2) * (n - 1)) / (n - p) : r2;

    let minCoh = 100;
    if (computeCohorts) {
      const Phat = isCoda
        ? Yhat.map((row) => {
            const clr = [0, 0, 0, 0, 0];
            for (let c = 0; c < 5; c++)
              for (let j = 0; j < 4; j++) clr[c] += row[j] * psi[j][c];
            const mx = Math.max(...clr);
            const exps = clr.map((v) => Math.exp(v - mx));
            const s = exps.reduce((a, b) => a + b, 0);
            return exps.map((v) => v / s);
          })
        : Yhat;
      for (let c = 0; c < 5; c++) {
        const mc = Pobs.reduce((s, r) => s + r[c], 0) / n;
        let sr = 0;
        let st = 0;
        for (let i = 0; i < n; i++) {
          sr += (Pobs[i][c] - Phat[i][c]) ** 2;
          st += (Pobs[i][c] - mc) ** 2;
        }
        const cr2 = st > 1e-14 ? (1 - sr / st) * 100 : 0;
        if (cr2 < minCoh) minCoh = cr2;
      }
    }
    return { r2: r2 * 100, adj: adj * 100, minCoh };
  };

  // Max VIF among vars only
  let maxVif = 1;
  if (k > 1) {
    for (let j = 0; j < k; j++) {
      const yVec = rows.map((r) => Number(r[vars[j]] ?? 0));
      const meanY = yVec.reduce((a, b) => a + b, 0) / n;
      const Xj = rows.map((r) => [
        1,
        ...vars.filter((_, idx) => idx !== j).map((vk) => Number(r[vk] ?? 0)),
      ]);
      const p = Xj[0].length;
      const XtX: number[][] = Array.from({ length: p }, () => Array(p).fill(0));
      const XtY: number[] = Array(p).fill(0);
      for (let i = 0; i < n; i++) {
        for (let a = 0; a < p; a++) {
          for (let b = a; b < p; b++) XtX[a][b] += Xj[i][a] * Xj[i][b];
          XtY[a] += Xj[i][a] * yVec[i];
        }
      }
      for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) XtX[a][b] = XtX[b][a];
      const aug = XtX.map((row, i) => [
        ...row,
        ...Array.from({ length: p }, (_, m) => (i === m ? 1 : 0)),
      ]);
      for (let col = 0; col < p; col++) {
        let piv = col;
        for (let r = col + 1; r < p; r++) {
          if (Math.abs(aug[r][col]) > Math.abs(aug[piv][col])) piv = r;
        }
        [aug[col], aug[piv]] = [aug[piv], aug[col]];
        let d = aug[col][col];
        if (Math.abs(d) < 1e-11) d = 1e-9;
        for (let c = col; c < 2 * p; c++) aug[col][c] /= d;
        for (let r = 0; r < p; r++) {
          if (r === col) continue;
          const f = aug[r][col];
          for (let c = col; c < 2 * p; c++) aug[r][c] -= f * aug[col][c];
        }
      }
      const inv = aug.map((row) => row.slice(p));
      const b = inv.map((row) => row.reduce((s, v, idx) => s + v * XtY[idx], 0));
      let ssRes = 0;
      let ssTot = 0;
      for (let i = 0; i < n; i++) {
        const yh = Xj[i].reduce((s, v, idx) => s + v * b[idx], 0);
        ssRes += (yVec[i] - yh) ** 2;
        ssTot += (yVec[i] - meanY) ** 2;
      }
      const r2j = ssTot > 1e-14 ? 1 - ssRes / ssTot : 0;
      const vif = r2j >= 0.9999 ? 999 : 1 / (1 - r2j);
      if (vif > maxVif) maxVif = vif;
    }
  }

  const full = solveR2(vars, true);
  let totalUniquePct = 0;
  if (includeUnique && k > 0) {
    for (let j = 0; j < k; j++) {
      const sub = vars.filter((_, idx) => idx !== j);
      const dropR2 = solveR2(sub, false).r2;
      totalUniquePct += Math.max(0, full.r2 - dropR2);
    }
  }

  return {
    overallR2Pct: full.r2,
    adjR2Pct: full.adj,
    minCohortR2Pct: full.minCoh,
    maxVif,
    totalUniquePct,
  };
}

export function runModelOptimizer(
  explorer: ExplorerPanelDataset,
  estimator: EstimatorId,
  psi: number[][],
  options: OptimizerOptions,
): OptimizerCandidateResult[] {
  const labelMap: Record<string, string> = {};
  const candidateKeys: string[] = [];
  for (const g of explorer.groups) {
    for (const v of g.variables) {
      labelMap[v.key] = v.shortLabel;
      candidateKeys.push(v.key);
    }
  }

  const maxVars = Math.min(7, Math.max(2, options.maxVars));
  const seed = options.lockBaseline5 ? [...BASELINE_5] : [];
  const BEAM_WIDTH = 10;
  const needUnique = options.objective === 'max_unique_r2';

  let frontier: Array<{ vars: string[]; score: number; r2: number }> = [];
  const collected = new Map<string, string[]>();

  if (seed.length > 0) {
    const s = quickScore(explorer, seed, estimator, psi, needUnique);
    frontier = [{ vars: seed, score: s.overallR2Pct, r2: s.overallR2Pct }];
    collected.set([...seed].sort().join('|'), seed);
  } else {
    // 1-var starting seeds
    for (const vk of candidateKeys) {
      const s = quickScore(explorer, [vk], estimator, psi, false);
      const sc =
        options.objective === 'max_min_cohort_r2'
          ? s.minCohortR2Pct
          : s.overallR2Pct;
      frontier.push({ vars: [vk], score: sc, r2: s.overallR2Pct });
    }
    frontier.sort((a, b) => b.score - a.score);
    frontier = frontier.slice(0, BEAM_WIDTH);
    for (const item of frontier) collected.set(item.vars.join('|'), item.vars);
  }

  const startSize = seed.length > 0 ? seed.length : 1;
  for (let step = startSize + 1; step <= maxVars; step++) {
    const nextMap = new Map<string, { vars: string[]; score: number; r2: number }>();

    for (const node of frontier) {
      for (const vk of candidateKeys) {
        if (node.vars.includes(vk)) continue;
        const cand = [...node.vars, vk];
        const sig = [...cand].sort().join('|');
        if (nextMap.has(sig)) continue;

        const ev = quickScore(explorer, cand, estimator, psi, needUnique);
        if (ev.maxVif > options.maxVifCap) continue;

        let sc = ev.overallR2Pct;
        if (options.objective === 'max_unique_r2') {
          sc = ev.totalUniquePct;
        } else if (options.objective === 'max_min_cohort_r2') {
          sc = ev.minCohortR2Pct * 1.2 + ev.overallR2Pct * 0.25;
        } else if (options.objective === 'min_vars_80') {
          sc = ev.overallR2Pct >= 80 ? 1000 - cand.length * 50 + ev.overallR2Pct : ev.overallR2Pct;
        } else if (options.objective === 'min_vars_85') {
          sc = ev.overallR2Pct >= 85 ? 1000 - cand.length * 50 + ev.overallR2Pct : ev.overallR2Pct;
        }

        nextMap.set(sig, { vars: cand, score: sc, r2: ev.overallR2Pct });
        collected.set(sig, cand);
      }
    }

    const sortedNext = Array.from(nextMap.values()).sort((a, b) => b.score - a.score);
    frontier = sortedNext.slice(0, BEAM_WIDTH);
    if (frontier.length === 0) break;
  }

  // Evaluate candidate pool accurately via quickScore first, then run full runLiveRegression on top candidates
  const rankedRaw: Array<{ vars: string[]; ev: ReturnType<typeof quickScore>; rankVal: number }> = [];
  for (const vars of collected.values()) {
    const ev = quickScore(explorer, vars, estimator, psi, true);
    if (ev.maxVif > options.maxVifCap) continue;
    if (options.objective === 'min_vars_80' && ev.overallR2Pct < 80) continue;
    if (options.objective === 'min_vars_85' && ev.overallR2Pct < 85) continue;

    let rankVal = ev.overallR2Pct;
    if (options.objective === 'min_vars_80' || options.objective === 'min_vars_85') {
      rankVal = -vars.length * 100 + ev.overallR2Pct;
    } else if (options.objective === 'max_unique_r2') {
      rankVal = ev.totalUniquePct;
    } else if (options.objective === 'max_min_cohort_r2') {
      rankVal = ev.minCohortR2Pct;
    }
    rankedRaw.push({ vars, ev, rankVal });
  }

  // If strict >=80% or >=85% threshold found fewer than 1 match, fall back to highest R² <= maxVars
  if (rankedRaw.length === 0) {
    for (const vars of collected.values()) {
      const ev = quickScore(explorer, vars, estimator, psi, true);
      if (ev.maxVif <= options.maxVifCap) {
        rankedRaw.push({ vars, ev, rankVal: ev.overallR2Pct });
      }
    }
  }

  rankedRaw.sort((a, b) => b.rankVal - a.rankVal);

  // Deduplicate by prefix/length variety and take Top 3, computing exact runLiveRegression
  const finalResults: OptimizerCandidateResult[] = [];
  for (const item of rankedRaw.slice(0, 3)) {
    const full = runLiveRegression(explorer, item.vars, estimator, psi);
    let minCoh = 100;
    let weakKey: CohortKey = '50_64';
    const cohortR2Pct = {} as Record<CohortKey, number>;
    for (const ck of COHORT_KEYS) {
      const val = full.cohortMetrics[ck].r2Pct;
      cohortR2Pct[ck] = val;
      if (val < minCoh) {
        minCoh = val;
        weakKey = ck;
      }
    }
    finalResults.push({
      id: item.vars.join('+'),
      vars: item.vars,
      labels: item.vars.map((k) => labelMap[k] ?? k),
      overallR2Pct: full.overallR2Pct,
      adjR2Pct: full.adjR2Pct,
      minCohortR2Pct: minCoh,
      weakestCohortLabel: COHORT_SHORT[weakKey],
      totalUniquePct: full.totalUniqueSumPct,
      overlapPct: Math.max(0, full.totalOverlapPct),
      maxVif: full.maxVif,
      cohortR2Pct,
    });
  }

  return finalResults;
}
