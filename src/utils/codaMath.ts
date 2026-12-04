import type {
  CohortCsvName,
  CohortKey,
  IlrCoordKey,
  IlrModelSpec,
  Predictor6Key,
} from '../types/data';

/**
 * Exact 4x5 orthonormal Sequential Binary Partition (SBP) contrast matrix Psi
 * matching `scripts/run_compositional_regression.py` lines 82-87.
 */
export const PSI_MATRIX: readonly [
  readonly [number, number, number, number, number],
  readonly [number, number, number, number, number],
  readonly [number, number, number, number, number],
  readonly [number, number, number, number, number],
] = [
  [
    Math.sqrt(3 / 10),
    Math.sqrt(3 / 10),
    -Math.sqrt(2 / 15),
    -Math.sqrt(2 / 15),
    -Math.sqrt(2 / 15),
  ],
  [Math.SQRT1_2, -Math.SQRT1_2, 0, 0, 0],
  [0, 0, Math.sqrt(1 / 6), Math.sqrt(1 / 6), -Math.sqrt(2 / 3)],
  [0, 0, Math.SQRT1_2, -Math.SQRT1_2, 0],
];

export interface CohortMetaItem {
  key: CohortKey;
  csvName: CohortCsvName;
  label: string;
  shortLabel: string;
  color: string;
}

export const COHORT_META: readonly CohortMetaItem[] = [
  {
    key: 'u15',
    csvName: 'Under 15',
    label: 'Children (<15)',
    shortLabel: '<15',
    color: '#B85038',
  },
  {
    key: '15_29',
    csvName: '15-29',
    label: 'Youth (15–29)',
    shortLabel: '15–29',
    color: '#D9822B',
  },
  {
    key: '30_49',
    csvName: '30-49',
    label: 'Prime Working (30–49)',
    shortLabel: '30–49',
    color: '#4A725D',
  },
  {
    key: '50_64',
    csvName: '50-64',
    label: 'Mature Working (50–64)',
    shortLabel: '50–64',
    color: '#5C768D',
  },
  {
    key: '65p',
    csvName: '65+',
    label: 'Seniors (65+)',
    shortLabel: '65+',
    color: '#4A352F',
  },
] as const;

export interface SimplexValidationResult {
  valid: boolean;
  sum: number;
  min: number;
  error?: string;
}

export function validateSimplex(
  shares: readonly number[],
  tolerance = 1e-6,
): SimplexValidationResult {
  if (shares.length !== 5) {
    return {
      valid: false,
      sum: NaN,
      min: NaN,
      error: `Expected 5 cohort shares, received ${shares.length}`,
    };
  }
  for (let i = 0; i < 5; i += 1) {
    if (!Number.isFinite(shares[i])) {
      return {
        valid: false,
        sum: NaN,
        min: NaN,
        error: `Share at index ${i} is not finite`,
      };
    }
  }
  const sum = shares.reduce((acc, v) => acc + v, 0);
  const min = Math.min(...shares);
  if (min <= 0) {
    return {
      valid: false,
      sum,
      min,
      error: `All simplex shares must be strictly positive (min=${min})`,
    };
  }
  if (Math.abs(sum - 1) > tolerance) {
    return {
      valid: false,
      sum,
      min,
      error: `Simplex sum ${sum} deviates from 1.0 by more than ${tolerance}`,
    };
  }
  return { valid: true, sum, min };
}

export function ilrForward(
  shares: readonly number[],
): [number, number, number, number] {
  if (shares.length !== 5) {
    throw new Error(`ilrForward requires 5 parts, got ${shares.length}`);
  }
  const lnP = shares.map((p, idx) => {
    if (!Number.isFinite(p) || p <= 0) {
      throw new Error(`ilrForward requires strictly positive finite share at index ${idx}`);
    }
    return Math.log(p);
  });

  const z: [number, number, number, number] = [0, 0, 0, 0];
  for (let j = 0; j < 4; j += 1) {
    let acc = 0;
    for (let k = 0; k < 5; k += 1) {
      acc += lnP[k] * PSI_MATRIX[j][k];
    }
    z[j] = acc;
  }
  return z;
}

/**
 * Inverse ILR via numerically stabilized log-sum-exp softmax:
 * Y_hat = C[ exp(z * Psi) ]
 */
export function ilrInverse(
  z: readonly [number, number, number, number],
): [number, number, number, number, number] {
  if (z.length !== 4 || z.some((v) => !Number.isFinite(v))) {
    throw new Error('ilrInverse requires 4 finite ILR coordinates');
  }

  const logP: number[] = new Array(5);
  for (let k = 0; k < 5; k += 1) {
    let acc = 0;
    for (let j = 0; j < 4; j += 1) {
      acc += z[j] * PSI_MATRIX[j][k];
    }
    logP[k] = acc;
  }

  const maxLog = Math.max(...logP);
  const expP = logP.map((lp) => Math.exp(lp - maxLog));
  const total = expP.reduce((acc, v) => acc + v, 0);

  return [
    expP[0] / total,
    expP[1] / total,
    expP[2] / total,
    expP[3] / total,
    expP[4] / total,
  ];
}

export function clrTransform(
  shares: readonly number[],
): [number, number, number, number, number] {
  if (shares.length !== 5) {
    throw new Error(`clrTransform requires 5 parts, got ${shares.length}`);
  }
  const lnP = shares.map((p, idx) => {
    if (!Number.isFinite(p) || p <= 0) {
      throw new Error(`clrTransform requires strictly positive finite share at index ${idx}`);
    }
    return Math.log(p);
  });
  const meanLn = lnP.reduce((acc, v) => acc + v, 0) / 5;
  return [
    lnP[0] - meanLn,
    lnP[1] - meanLn,
    lnP[2] - meanLn,
    lnP[3] - meanLn,
    lnP[4] - meanLn,
  ];
}

export type PredictionYearMode = 'mean' | 'panel_4yr_avg' | 2021 | 2022 | 2023 | 2024;

const ILR_KEYS: readonly IlrCoordKey[] = ['ilr_1', 'ilr_2', 'ilr_3', 'ilr_4'];

function evalIlrVector(
  model: IlrModelSpec,
  inputs: Partial<Record<Predictor6Key, number>>,
  interceptMode: 'mean' | 2021 | 2022 | 2023 | 2024,
): [number, number, number, number] {
  const z: [number, number, number, number] = [0, 0, 0, 0];
  for (let j = 0; j < 4; j += 1) {
    const key = ILR_KEYS[j];
    const bal = model.balances[key];
    let val =
      interceptMode === 'mean'
        ? bal.mean_intercept
        : bal.intercept +
          (interceptMode === 2021
            ? 0
            : (bal.year_fe?.[String(interceptMode) as '2022' | '2023' | '2024'] ?? 0));

    for (const pred of model.predictors) {
      const weight = bal.coefs[pred] ?? 0;
      const xVal = inputs[pred];
      if (xVal === undefined || !Number.isFinite(xVal)) {
        throw new Error(`Missing or non-finite predictor input: ${pred}`);
      }
      val += weight * xVal;
    }
    z[j] = val;
  }
  return z;
}

export function predictComposition(
  model: IlrModelSpec,
  inputs: Partial<Record<Predictor6Key, number>>,
  yearMode: PredictionYearMode = 'mean',
): {
  ilr: [number, number, number, number];
  shares: [number, number, number, number, number];
  byCohort: Record<CohortKey, number>;
} {
  let ilr: [number, number, number, number];
  let shares: [number, number, number, number, number];

  if (yearMode === 'panel_4yr_avg' && model.balances.ilr_1.year_fe) {
    const years: Array<2021 | 2022 | 2023 | 2024> = [2021, 2022, 2023, 2024];
    const ilrSum: [number, number, number, number] = [0, 0, 0, 0];
    const shareSum: [number, number, number, number, number] = [0, 0, 0, 0, 0];

    for (const yr of years) {
      const zYr = evalIlrVector(model, inputs, yr);
      const pYr = ilrInverse(zYr);
      for (let j = 0; j < 4; j += 1) ilrSum[j] += zYr[j] / 4;
      for (let k = 0; k < 5; k += 1) shareSum[k] += pYr[k] / 4;
    }
    ilr = ilrSum;
    shares = shareSum;
  } else {
    const mode = yearMode === 'panel_4yr_avg' ? 'mean' : yearMode;
    ilr = evalIlrVector(model, inputs, mode);
    shares = ilrInverse(ilr);
  }

  return {
    ilr,
    shares,
    byCohort: {
      u15: shares[0],
      '15_29': shares[1],
      '30_49': shares[2],
      '50_64': shares[3],
      '65p': shares[4],
    },
  };
}
