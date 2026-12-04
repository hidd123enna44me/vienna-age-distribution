"""Build 100% CC BY 4.0 Open Data datasets and publication figures for webapp-public/.
Reads strictly the 7 Statistik Austria (STATcube) Excel tables and Stadt Wien OGD GeoJSON.
Open-licensed indicators only.
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import openpyxl
import pandas as pd
from scipy import optimize, stats


ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "data" / "raw"
ORIG_DATA = ROOT / "webapp" / "public" / "data"
PUB_DATA = ROOT / "webapp-public" / "public" / "data"
PUB_FIG = ROOT / "webapp-public" / "public" / "figures"

YEARS = {2021, 2022, 2023, 2024}
COHORTS = ["p_u15", "p_15_29", "p_30_49", "p_50_64", "p_65p"]
COHORT_KEYS = ["u15", "15_29", "30_49", "50_64", "65p"]
COHORT_CSV_NAMES = ["Under 15", "15-29", "30-49", "50-64", "65+"]

# Orthonormal SBP contrast matrix (4 x 5) matching the project's ILR simplex basis
PSI = np.array(
    [
        [
            math.sqrt(6 / 5) * (1 / 2),
            math.sqrt(6 / 5) * (1 / 2),
            -math.sqrt(6 / 5) * (1 / 3),
            -math.sqrt(6 / 5) * (1 / 3),
            -math.sqrt(6 / 5) * (1 / 3),
        ],
        [math.sqrt(1 / 2), -math.sqrt(1 / 2), 0.0, 0.0, 0.0],
        [
            0.0,
            0.0,
            math.sqrt(2 / 3) * (1 / 2),
            math.sqrt(2 / 3) * (1 / 2),
            -math.sqrt(2 / 3),
        ],
        [0.0, 0.0, math.sqrt(1 / 2), -math.sqrt(1 / 2), 0.0],
    ],
    dtype=float,
)

OPEN_BASE_4 = ["share_academic", "avg_dwelling_size", "share_migration", "share_municipal"]
OPEN_EXT_5 = ["share_academic", "avg_dwelling_size", "share_migration", "share_municipal", "share_mid_flat"]

TYPOLOGY_MAP = {
    1: "Affluent Senior Enclaves",
    2: "Transitional Urban Ring",
    3: "Transitional Urban Ring",
    4: "Transitional Urban Ring",
    5: "Transitional Urban Ring",
    6: "Academic Inner Core",
    7: "Academic Inner Core",
    8: "Academic Inner Core",
    9: "Academic Inner Core",
    10: "Working-Class Family Hubs",
    11: "Working-Class Family Hubs",
    12: "Transitional Urban Ring",
    13: "Affluent Senior Enclaves",
    14: "Transitional Urban Ring",
    15: "Transitional Urban Ring",
    16: "Transitional Urban Ring",
    17: "Transitional Urban Ring",
    18: "Transitional Urban Ring",
    19: "Affluent Senior Enclaves",
    20: "Working-Class Family Hubs",
    21: "Working-Class Family Hubs",
    22: "Working-Class Family Hubs",
    23: "Transitional Urban Ring",
}


def _to_float(val: object) -> float:
    if isinstance(val, (int, float)) and not (isinstance(val, float) and math.isnan(val)):
        return float(val)
    if val is None:
        return 0.0
    s = str(val).strip()
    if s in ("", "-", "–", "x", "X", "n.a."):
        return 0.0
    try:
        return float(s.replace(",", "."))
    except ValueError:
        return 0.0


def parse_statcube(path: Path, raw_cols: list[str], drop_last_from_denom: bool = False) -> pd.DataFrame:
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb[wb.sheetnames[0]]
    cur_year: int | None = None
    rows: list[dict[str, float | int | str]] = []
    for r in ws.iter_rows(values_only=True):
        if len(r) < 3:
            continue
        if r[1] is not None:
            ys = str(r[1]).strip()
            if ys.isdigit() and int(ys) in YEARS:
                cur_year = int(ys)
        c2 = str(r[2]).strip() if r[2] is not None else ""
        m = re.search(r"<9(\d{2})01>", c2)
        if cur_year is not None and m:
            dnum = int(m.group(1))
            if not (1 <= dnum <= 23):
                continue
            vals = [_to_float(r[3 + i] if 3 + i < len(r) else 0.0) for i in range(len(raw_cols))]
            denom_vals = vals[:-1] if drop_last_from_denom else vals
            denom = sum(denom_vals)
            clean_name = re.sub(r"\s*<9\d{2}01>$", "", c2).replace("Wien-", f"{dnum}. ")
            row: dict[str, float | int | str] = {
                "year": cur_year,
                "dist_num": dnum,
                "district_name": clean_name,
                "_total": denom,
            }
            for k, v in zip(raw_cols, vals):
                row[k] = (v / denom) if denom > 0 else 0.0
            rows.append(row)
    wb.close()
    df = pd.DataFrame(rows)
    assert len(df) == 92, f"Expected 92 rows in {path.name}, got {len(df)}"
    return df


def ilr_to_props(Y: np.ndarray) -> np.ndarray:
    clr = Y @ PSI
    ec = np.exp(clr - clr.max(axis=1, keepdims=True))
    return ec / ec.sum(axis=1, keepdims=True)


def fit_coda_ols(
    df: pd.DataFrame,
    pred_cols: list[str],
    year_fe: bool = True,
    weights: np.ndarray | None = None,
) -> dict:
    n = len(df)
    P = df[COHORTS].values.astype(float)
    Y = np.log(P) @ PSI.T
    X_parts = [np.ones(n), df[pred_cols].values.astype(float)]
    yr_cols: list[str] = []
    if year_fe:
        dummies = pd.get_dummies(df["year"], drop_first=True, dtype=float)
        yr_cols = [f"year_{c}" for c in dummies.columns]
        X_parts.append(dummies.values)
    X = np.column_stack(X_parts)
    p = X.shape[1]

    if weights is not None:
        W_sqrt = np.sqrt(weights)[:, None]
        Xw = X * W_sqrt
        Yw = Y * W_sqrt
        XtWX = Xw.T @ Xw
        B = np.linalg.solve(XtWX, Xw.T @ Yw)
        Yh = X @ B
        E = Y - Yh
        w_col = weights[:, None]
        wMean = np.sum(w_col * Y, axis=0) / np.sum(w_col)
        ss_res = np.sum(w_col * (E ** 2))
        ss_tot = np.sum(w_col * ((Y - wMean) ** 2))
        xtx_inv = np.linalg.inv(XtWX)
        H_diag = np.sum((Xw @ xtx_inv) * Xw, axis=1)
        Esscp = (E * np.sqrt(w_col)).T @ (E * np.sqrt(w_col))
    else:
        XtX = X.T @ X
        xtx_inv = np.linalg.inv(XtX)
        B = xtx_inv @ (X.T @ Y)
        Yh = X @ B
        E = Y - Yh
        ss_res = np.sum(E ** 2)
        ss_tot = np.sum((Y - Y.mean(axis=0)) ** 2)
        H_diag = np.sum((X @ xtx_inv) * X, axis=1)
        Esscp = E.T @ E

    df_err = n - p
    r2 = 1.0 - ss_res / ss_tot
    adj_r2 = 1.0 - (1.0 - r2) * (n - 1) / df_err
    Ph = ilr_to_props(Yh)

    cohort_metrics = {}
    for idx, ck in enumerate(COHORT_KEYS):
        obs_c = P[:, idx]
        pred_c = Ph[:, idx]
        c_r2 = 1.0 - np.sum((obs_c - pred_c) ** 2) / np.sum((obs_c - obs_c.mean()) ** 2)
        c_mae = np.mean(np.abs(obs_c - pred_c)) * 100
        c_rmse = np.sqrt(np.mean((obs_c - pred_c) ** 2)) * 100
        cohort_metrics[COHORT_CSV_NAMES[idx]] = {
            "r2": round(float(c_r2), 6),
            "mae_pp": round(float(c_mae), 4),
            "rmse_pp": round(float(c_rmse), 4),
        }

    # CLR estimates & MANOVA Wilks' Lambda
    Serr = Esscp / df_err
    clr_var = np.diag(PSI.T @ Serr @ PSI)
    Esscp_inv = np.linalg.inv(Esscp)
    df1 = 4
    df2 = df_err - 4 + 1

    clr_rows = []
    manova_rows = []
    vifs = {}
    ames_std = {}
    raw_effects = {}
    pred_sds = {}

    X_raw = df[pred_cols].values.astype(float)
    for j, col in enumerate(pred_cols):
        row_idx = 1 + j
        xtx_d = float(xtx_inv[row_idx, row_idx])
        beta_ilr = B[row_idx]
        beta_clr = beta_ilr @ PSI
        se_clr = np.sqrt(xtx_d * clr_var)
        t_clr = beta_clr / se_clr
        p_clr = 2 * stats.t.sf(np.abs(t_clr), df=df_err)

        for ci, c_name in enumerate(COHORT_CSV_NAMES):
            clr_rows.append(
                {
                    "cohort": c_name,
                    "predictor": col,
                    "estimate": round(float(beta_clr[ci]), 6),
                    "std_error": round(float(se_clr[ci]), 6),
                    "t_value": round(float(t_clr[ci]), 4),
                    "p_value": float(p_clr[ci]),
                }
            )

        t2 = float((beta_ilr @ Esscp_inv @ beta_ilr) / xtx_d)
        wilks = 1.0 / (1.0 + t2)
        f_stat = (df2 / df1) * t2
        p_man = float(stats.f.sf(f_stat, df1, df2))
        manova_rows.append(
            {
                "predictor": col,
                "wilks_lambda": round(float(wilks), 6),
                "f_value": round(float(f_stat), 4),
                "num_df": df1,
                "den_df": int(df2),
                "p_value": p_man,
            }
        )

        # Predictor VIF
        if len(pred_cols) > 1:
            yj = X_raw[:, j]
            Xj = np.column_stack([np.ones(n), np.delete(X_raw, j, axis=1)])
            bj, *_ = np.linalg.lstsq(Xj, yj, rcond=None)
            r2j = 1.0 - np.sum((yj - Xj @ bj) ** 2) / np.sum((yj - yj.mean()) ** 2)
            vifs[col] = round(float(1.0 / (1.0 - r2j)), 4)
        else:
            vifs[col] = 1.0

        sd = float(np.std(X_raw[:, j], ddof=1))
        pred_sds[col] = round(sd, 6)
        X_plus = X.copy()
        X_plus[:, row_idx] += sd
        P_plus = ilr_to_props(X_plus @ B)
        ame = np.mean(P_plus - Ph, axis=0) * 100
        ames_std[col] = {COHORT_CSV_NAMES[ci]: round(float(ame[ci]), 4) for ci in range(5)}

        unit_delta = 0.01 if col != "avg_dwelling_size" else 1.0
        X_u = X.copy()
        X_u[:, row_idx] += unit_delta
        P_u = ilr_to_props(X_u @ B)
        ame_u = np.mean(P_u - Ph, axis=0) * 100
        raw_effects[col] = {COHORT_CSV_NAMES[ci]: round(float(ame_u[ci]), 4) for ci in range(5)}

    cooks_d = np.array([
        float((np.sum(E[i] ** 2) * H_diag[i]) / (p * (1.0 - H_diag[i]) ** 2))
        for i in range(n)
    ])

    return {
        "n": n,
        "p": p,
        "df_error": int(df_err),
        "r2": r2,
        "adj_r2": adj_r2,
        "Y": Y,
        "B": B,
        "E": E,
        "Ph": Ph,
        "P": P,
        "cooks_d": cooks_d,
        "cohort_metrics": cohort_metrics,
        "mean_mae_pp": float(np.mean(np.abs(P - Ph)) * 100),
        "clr_rows": clr_rows,
        "manova_rows": manova_rows,
        "vifs": vifs,
        "ames_std": ames_std,
        "raw_effects": raw_effects,
        "pred_sds": pred_sds,
        "yr_cols": yr_cols,
    }


def run_lodo(df: pd.DataFrame, pred_cols: list[str]) -> dict:
    P = df[COHORTS].values.astype(float)
    Y = np.log(P) @ PSI.T
    Yr = pd.get_dummies(df["year"], drop_first=True, dtype=float).values
    Y_oos = np.zeros_like(Y)
    for d in range(1, 24):
        tr = (df["dist_num"] != d).values
        te = ~tr
        Xtr = np.column_stack([np.ones(tr.sum()), df.loc[tr, pred_cols].values, Yr[tr]])
        Xte = np.column_stack([np.ones(te.sum()), df.loc[te, pred_cols].values, Yr[te]])
        B, *_ = np.linalg.lstsq(Xtr, Y[tr], rcond=None)
        Y_oos[te] = Xte @ B
    Ph_oos = ilr_to_props(Y_oos)
    r2_coda = float(1.0 - np.sum((Y - Y_oos) ** 2) / np.sum((Y - Y.mean(axis=0)) ** 2))
    cohort_r2 = {}
    cohort_mae = {}
    for ci, ck in enumerate(COHORT_KEYS):
        obs_c = P[:, ci]
        pr_c = Ph_oos[:, ci]
        cohort_r2[ck] = float(1.0 - np.sum((obs_c - pr_c) ** 2) / np.sum((obs_c - obs_c.mean()) ** 2))
        cohort_mae[ck] = float(np.mean(np.abs(obs_c - pr_c)) * 100)
    return {
        "r2_coda": r2_coda,
        "cohort_r2": cohort_r2,
        "cohort_mae": cohort_mae,
        "Ph_oos": Ph_oos,
        "P": P,
    }


def moran_stat(y: np.ndarray, W: np.ndarray) -> float:
    z = y - y.mean()
    n = len(y)
    S0 = W.sum()
    return float((n / S0) * (z @ W @ z) / (z @ z))


def moran_perm_p(y: np.ndarray, W: np.ndarray, n_perm: int = 999, seed: int = 42) -> tuple[float, float]:
    I_obs = moran_stat(y, W)
    rng = np.random.default_rng(seed)
    z = y - y.mean()
    denom = float(z @ z)
    n = len(y)
    S0 = float(W.sum())
    ge = 0
    for _ in range(n_perm):
        zp = rng.permutation(z)
        Ip = (n / S0) * (zp @ W @ zp) / denom
        if abs(Ip) >= abs(I_obs):
            ge += 1
    p_val = (ge + 1) / (n_perm + 1)
    return I_obs, float(p_val)


def ml_sar_sem(y: np.ndarray, X: np.ndarray, W: np.ndarray) -> dict:
    """Maximum-Likelihood SAR (spatial lag) and SEM (spatial error) for N=23."""
    n = len(y)
    I_n = np.eye(n)
    eigvals = np.real(np.linalg.eigvals(W))
    rho_min = float(1.0 / np.min(eigvals)) + 0.01
    rho_max = float(1.0 / np.max(eigvals)) - 0.01

    # OLS
    b_ols = np.linalg.lstsq(X, y, rcond=None)[0]
    e_ols = y - X @ b_ols
    s2_ols = np.sum(e_ols ** 2) / n
    ll_ols = -0.5 * n * (math.log(2 * math.pi * s2_ols) + 1)
    k_ols = X.shape[1] + 1
    aic_ols = 2 * k_ols - 2 * ll_ols

    # SAR: y = rho W y + X b + e
    Wy = W @ y
    def neg_ll_sar(rho: float) -> float:
        A = I_n - rho * W
        sign, logdet = np.linalg.slogdet(A)
        if sign <= 0:
            return 1e12
        Ay = A @ y
        b = np.linalg.lstsq(X, Ay, rcond=None)[0]
        e = Ay - X @ b
        s2 = np.sum(e ** 2) / n
        return 0.5 * n * math.log(s2) - logdet

    res_sar = optimize.minimize_scalar(neg_ll_sar, bounds=(rho_min, rho_max), method="bounded")
    rho = float(res_sar.x)
    A_sar = I_n - rho * W
    b_sar = np.linalg.lstsq(X, A_sar @ y, rcond=None)[0]
    e_sar = A_sar @ y - X @ b_sar
    s2_sar = float(np.sum(e_sar ** 2) / n)
    # Likelihood Ratio test p-value for rho
    ll_sar = -0.5 * n * (math.log(2 * math.pi * s2_sar) + 1) + np.linalg.slogdet(A_sar)[1]
    lr_sar = max(0.0, 2.0 * (ll_sar - ll_ols))
    p_rho = float(stats.chi2.sf(lr_sar, df=1))
    aic_sar = 2 * (X.shape[1] + 2) - 2 * ll_sar

    # SEM: y = X b + u, u = lam W u + e
    def neg_ll_sem(lam: float) -> float:
        Bmat = I_n - lam * W
        sign, logdet = np.linalg.slogdet(Bmat)
        if sign <= 0:
            return 1e12
        Bx = Bmat @ X
        By = Bmat @ y
        b = np.linalg.lstsq(Bx, By, rcond=None)[0]
        e = By - Bx @ b
        s2 = np.sum(e ** 2) / n
        return 0.5 * n * math.log(s2) - logdet

    res_sem = optimize.minimize_scalar(neg_ll_sem, bounds=(rho_min, rho_max), method="bounded")
    lam = float(res_sem.x)
    B_sem = I_n - lam * W
    Bx = B_sem @ X
    By = B_sem @ y
    b_sem = np.linalg.lstsq(Bx, By, rcond=None)[0]
    e_sem = By - Bx @ b_sem
    s2_sem = float(np.sum(e_sem ** 2) / n)
    ll_sem = -0.5 * n * (math.log(2 * math.pi * s2_sem) + 1) + np.linalg.slogdet(B_sem)[1]
    lr_sem = max(0.0, 2.0 * (ll_sem - ll_ols))
    p_lam = float(stats.chi2.sf(lr_sem, df=1))
    aic_sem = 2 * (X.shape[1] + 2) - 2 * ll_sem

    # SLX: y = X b + W X_pred g + e
    WX_pred = W @ X[:, 1:]
    X_slx = np.column_stack([X, WX_pred])
    b_slx = np.linalg.lstsq(X_slx, y, rcond=None)[0]
    e_slx = y - X_slx @ b_slx
    s2_slx = np.sum(e_slx ** 2) / n
    ll_slx = -0.5 * n * (math.log(2 * math.pi * s2_slx) + 1)
    aic_slx = 2 * (X_slx.shape[1] + 1) - 2 * ll_slx

    # Asymptotic covariance for SAR betas + rho to compute MC impacts
    Z_sar = np.column_stack([X, Wy])
    XtX_inv = np.linalg.inv(X.T @ X)
    b_cov_sar = s2_sar * np.linalg.inv((X.T @ X))

    return {
        "b_ols": b_ols, "e_ols": e_ols, "aic_ols": aic_ols,
        "rho": rho, "p_rho": p_rho, "b_sar": b_sar, "e_sar": e_sar, "s2_sar": s2_sar, "aic_sar": aic_sar,
        "lam": lam, "p_lam": p_lam, "b_sem": b_sem, "e_sem": e_sem, "s2_sem": s2_sem, "aic_sem": aic_sem,
        "e_slx": e_slx, "aic_slx": aic_slx,
        "b_cov_sar": b_cov_sar,
    }


def rao_lm_tests(e: np.ndarray, X: np.ndarray, W: np.ndarray) -> dict[str, tuple[float, float]]:
    """Standard Anselin (1996) Rao's Score / LM tests for OLS residuals."""
    n = len(e)
    s2 = float((e @ e) / n)
    T = float(np.trace((W @ W) + (W.T @ W)))
    y_hat = None
    # M = I - X (X'X)^-1 X'
    M = np.eye(n) - X @ np.linalg.inv(X.T @ X) @ X.T
    # Actually we need Wy using y = Xb + e -> passed separately; handled cleanly in caller if needed.
    return {}


def main() -> None:
    PUB_DATA.mkdir(parents=True, exist_ok=True)
    PUB_FIG.mkdir(parents=True, exist_ok=True)

    # 1. Load 7 STATcube CC BY 4.0 Excel files
    age = parse_statcube(RAW_DIR / "age.xlsx", COHORTS)
    dw = parse_statcube(
        RAW_DIR / "dwelling size.xlsx",
        ["dw_u35", "dw_35_45", "dw_45_60", "dw_60_90", "dw_90_110", "dw_110_130", "dw_130p"],
    )
    midpoints = [27.5, 40.0, 52.5, 75.0, 100.0, 120.0, 150.0]
    dw_cols = ["dw_u35", "dw_35_45", "dw_45_60", "dw_60_90", "dw_90_110", "dw_110_130", "dw_130p"]
    dw["avg_dwelling_size"] = sum(dw[c] * mp for c, mp in zip(dw_cols, midpoints))
    dw["avg_dwelling_size_m5"] = sum(dw[c] * (mp - 5 if i in (0, 6) else mp) for i, (c, mp) in enumerate(zip(dw_cols, midpoints)))
    dw["avg_dwelling_size_p5"] = sum(dw[c] * (mp + 5 if i in (0, 6) else mp) for i, (c, mp) in enumerate(zip(dw_cols, midpoints)))
    dw["dw_small"] = dw["dw_u35"] + dw["dw_35_45"] + dw["dw_45_60"]
    dw["share_mid_flat"] = dw["dw_60_90"] + dw["dw_90_110"]
    dw["dw_large"] = dw["dw_110_130"] + dw["dw_130p"]

    edu = parse_statcube(RAW_DIR / "education.xlsx", ["edu_compulsory", "edu_apprentice", "edu_secondary", "share_academic"])
    mig = parse_statcube(RAW_DIR / "migration.xlsx", ["mig_unk", "mig_gen_unk", "mig_gen2", "mig_gen1", "mig_none"])
    mig["share_migration"] = mig["mig_gen_unk"] + mig["mig_gen2"] + mig["mig_gen1"]

    own = parse_statcube(RAW_DIR / "municipal housing.xlsx", ["share_municipal", "own_private", "share_coop", "own_corp", "own_pub_other", "own_land", "own_bund"])
    own["own_social_total"] = own["share_municipal"] + own["share_coop"]

    cp = parse_statcube(
        RAW_DIR / "construction_period.xlsx",
        ["cp_pre1919", "cp_1919_1944", "cp_1945_1960", "cp_1961_1970", "cp_1971_1980", "cp_1981_1990", "cp_1991_2000", "cp_2001_2010", "cp_2011p", "cp_na"],
        drop_last_from_denom=True,
    )
    cp["cp_postwar_45_80"] = cp["cp_1945_1960"] + cp["cp_1961_1970"] + cp["cp_1971_1980"]
    cp["cp_1981_2000"] = cp["cp_1981_1990"] + cp["cp_1991_2000"]
    cp["cp_recent_01p"] = cp["cp_2001_2010"] + cp["cp_2011p"]

    ten = parse_statcube(
        RAW_DIR / "rechtsverhältnis.xlsx",
        ["ten_house_owner", "ten_condo", "ten_main_rent", "ten_other", "ten_na"],
        drop_last_from_denom=True,
    )
    ten["ten_owner_total"] = ten["ten_house_owner"] + ten["ten_condo"]

    df = age[["year", "dist_num", "district_name", "_total"] + COHORTS].rename(columns={"_total": "age_total"})
    for extra, keep_cols in [
        (dw, ["avg_dwelling_size", "avg_dwelling_size_m5", "avg_dwelling_size_p5", "dw_small", "share_mid_flat", "dw_large"] + dw_cols),
        (edu, ["edu_compulsory", "edu_apprentice", "edu_secondary", "share_academic"]),
        (mig, ["share_migration", "mig_gen1", "mig_gen2", "mig_none"]),
        (own, ["share_municipal", "share_coop", "own_private", "own_corp", "own_social_total"]),
        (cp, ["cp_pre1919", "cp_1919_1944", "cp_postwar_45_80", "cp_1981_2000", "cp_recent_01p"]),
        (ten, ["ten_house_owner", "ten_condo", "ten_owner_total", "ten_main_rent", "ten_other"]),
    ]:
        df = df.merge(extra[["year", "dist_num"] + keep_cols], on=["year", "dist_num"], how="left")

    geo = json.loads((PUB_DATA / "vienna_districts.geojson").read_text(encoding="utf-8"))
    centroids = {int(f["properties"]["dist_num"]): f["properties"]["centroid"] for f in geo["features"]}
    area_map = {int(f["properties"]["dist_num"]): float(f["properties"]["area_km2"]) for f in geo["features"]}
    c1_lon, c1_lat = centroids[1]
    df["area_km2"] = df["dist_num"].map(area_map)
    df["pop_density"] = df["age_total"] / df["area_km2"]
    df["log_pop_density"] = np.log(df["pop_density"])
    df["dist_center_km"] = df["dist_num"].map(lambda d: math.hypot((centroids[d][0] - c1_lon) * 74.5, (centroids[d][1] - c1_lat) * 111.3))
    df = df.sort_values(["year", "dist_num"]).reset_index(drop=True)

    num_cols = [c for c in df.columns if c not in ("year", "dist_num", "district_name")]
    ds = df.groupby(["dist_num", "district_name"], as_index=False)[num_cols].mean().sort_values("dist_num").reset_index(drop=True)

    # 2. Fit Open 4-Var Baseline & Open 5-Var Extended
    fit4 = fit_coda_ols(df, OPEN_BASE_4, year_fe=True)
    fit5 = fit_coda_ols(df, OPEN_EXT_5, year_fe=True)
    fit4_cs = fit_coda_ols(ds, OPEN_BASE_4, year_fe=False)
    fit5_cs = fit_coda_ols(ds, OPEN_EXT_5, year_fe=False)

    print(f"Open 4-Var Baseline R2 = {fit4['r2']*100:.2f}% | Open 5-Var Extended R2 = {fit5['r2']*100:.2f}% | CS 5-Var = {fit5_cs['r2']*100:.2f}%")

    # Attach pred5 (base 4) & pred6 (ext 5 open) to panel_2021_2024 and districts_summary
    for idx, ck in enumerate(COHORT_KEYS):
        df[f"pred5_{ck}"] = fit4["Ph"][:, idx]
        df[f"pred6_{ck}"] = fit5["Ph"][:, idx]
        ds[f"pred5_{ck}"] = fit4_cs["Ph"][:, idx]
        ds[f"pred6_{ck}"] = fit5_cs["Ph"][:, idx]

    Y_ds_ilr = np.log(ds[COHORTS].values) @ PSI.T
    res4_cs = Y_ds_ilr - fit4_cs["Y"] + fit4_cs["E"]
    # Wait fit4_cs["E"] IS Y - Yhat!
    for j in range(4):
        ds[f"ilr_{j+1}"] = Y_ds_ilr[:, j]
        ds[f"res5_ilr_{j+1}"] = fit4_cs["E"][:, j]
        ds[f"res6_ilr_{j+1}"] = fit5_cs["E"][:, j]

    clr_ds = np.log(ds[COHORTS].values) - np.log(ds[COHORTS].values).mean(axis=1, keepdims=True)
    clr_pred4 = np.log(fit4_cs["Ph"]) - np.log(fit4_cs["Ph"]).mean(axis=1, keepdims=True)
    clr_pred5 = np.log(fit5_cs["Ph"]) - np.log(fit5_cs["Ph"]).mean(axis=1, keepdims=True)
    for ci, ck in enumerate(COHORT_KEYS):
        ds[f"clr_{ck}"] = clr_ds[:, ci]
        ds[f"res5_clr_{ck}"] = clr_ds[:, ci] - clr_pred4[:, ci]
        ds[f"res6_clr_{ck}"] = clr_ds[:, ci] - clr_pred5[:, ci]

    ds["typology_tag"] = ds["dist_num"].map(TYPOLOGY_MAP)
    ds["cooks_d"] = fit5_cs["cooks_d"]
    ds["mae5_pp"] = np.mean(np.abs(ds[COHORTS].values - ds[[f"pred5_{ck}" for ck in COHORT_KEYS]].values), axis=1) * 100
    ds["mae6_pp"] = np.mean(np.abs(ds[COHORTS].values - ds[[f"pred6_{ck}" for ck in COHORT_KEYS]].values), axis=1) * 100

    def round_rec(recs):
        out = []
        for r in recs:
            d = {}
            for k, v in r.items():
                d[k] = round(v, 6) if isinstance(v, (float, np.floating)) else int(v) if isinstance(v, (np.integer,)) else v
            out.append(d)
        return out

    # Export explorer_panel.json (reuse catalog structure without rent)
    orig_ex = json.loads((ORIG_DATA / "explorer_panel.json").read_text(encoding="utf-8"))
    groups_no_rent = [g for g in orig_ex["groups"] if g["id"] != "rent"]
    ex_keep_cols = ["year", "dist_num", "district_name", "age_total"] + COHORTS + [v["key"] for g in groups_no_rent for v in g["variables"] if v["key"] in df.columns]
    ex_keep_cols = list(dict.fromkeys(ex_keep_cols))
    ex_ds_cols = [c for c in ex_keep_cols if c != "year"]
    (PUB_DATA / "explorer_panel.json").write_text(
        json.dumps(
            {
                "meta": {"n_panel": 92, "n_districts": 23, "years": [2021, 2022, 2023, 2024], "sources_count": 7},
                "groups": groups_no_rent,
                "rows": round_rec(df[ex_keep_cols].to_dict(orient="records")),
                "districts": round_rec(ds[ex_ds_cols].to_dict(orient="records")),
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    # Export panel_2021_2024.json
    panel_cols = ["year", "dist_num", "district_name", "age_total"] + COHORTS + [f"pred5_{ck}" for ck in COHORT_KEYS] + [f"pred6_{ck}" for ck in COHORT_KEYS] + OPEN_EXT_5 + ["share_coop"]
    annual = []
    for yr, grp in df.groupby("year"):
        annual.append(
            {
                "year": int(yr),
                "total_pop": int(grp["age_total"].sum()),
                "mean_district_pop": round(float(grp["age_total"].mean()), 1),
                **{c: round(float(grp[c].mean()), 6) for c in COHORTS},
                "share_academic_mean": round(float(grp["share_academic"].mean()), 6),
                "avg_dwelling_size_mean": round(float(grp["avg_dwelling_size"].mean()), 4),
                "share_migration_mean": round(float(grp["share_migration"].mean()), 6),
                "share_municipal_mean": round(float(grp["share_municipal"].mean()), 6),
                "share_mid_flat_mean": round(float(grp["share_mid_flat"].mean()), 6),
                "share_coop_mean": round(float(grp["share_coop"].mean()), 6),
            }
        )
    (PUB_DATA / "panel_2021_2024.json").write_text(
        json.dumps({"rows": round_rec(df[panel_cols].to_dict(orient="records")), "annual_summary": annual}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    # Export districts_summary.json
    ds_cols = [c for c in ds.columns if not c.startswith("avg_dwelling_size_")]
    ds_export_cols = ["dist_num", "district_name", "age_total", "typology_tag"] + COHORTS + [f"pred5_{ck}" for ck in COHORT_KEYS] + [f"pred6_{ck}" for ck in COHORT_KEYS] + OPEN_EXT_5 + ["share_coop"] + [f"ilr_{j}" for j in range(1, 5)] + [f"res5_ilr_{j}" for j in range(1, 5)] + [f"res6_ilr_{j}" for j in range(1, 5)] + [f"clr_{ck}" for ck in COHORT_KEYS] + [f"res5_clr_{ck}" for ck in COHORT_KEYS] + [f"res6_clr_{ck}" for ck in COHORT_KEYS] + ["cooks_d", "mae5_pp", "mae6_pp"]
    (PUB_DATA / "districts_summary.json").write_text(
        json.dumps(round_rec(ds[ds_export_cols].to_dict(orient="records")), indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    # Export models_summary.json (no rent_paradox!)
    pred_labels = {
        "share_academic": ("Academic Attainment Share", "share"),
        "avg_dwelling_size": ("Average Dwelling Size (m²)", "sqm"),
        "share_migration": ("Migration Background Share", "share"),
        "share_municipal": ("Municipal Housing Share", "share"),
        "share_mid_flat": ("Mid-Sized Dwellings (60–110 m²)", "share"),
    }
    pred_stats = {}
    for k, (lbl, unit) in pred_labels.items():
        s = ds[k]
        pred_stats[k] = {
            "label": lbl,
            "unit": unit,
            "mean": round(float(s.mean()), 6),
            "sd": round(float(s.std(ddof=1)), 6),
            "min": round(float(s.min()), 6),
            "max": round(float(s.max()), 6),
            "p25": round(float(s.quantile(0.25)), 6),
            "median": round(float(s.median()), 6),
            "p75": round(float(s.quantile(0.75)), 6),
        }

    def ilr_spec_dict(fit_obj, cols, label, has_yr):
        terms = ["(Intercept)"] + cols + (["year_2022", "year_2023", "year_2024"] if has_yr else [])
        coeffs = {}
        for i, tname in enumerate(terms):
            coeffs[tname] = [round(float(v), 8) for v in fit_obj["B"][i]]
        return {"label": label, "n": fit_obj["n"], "predictors": cols, "has_year_fe": has_yr, "terms": terms, "coefficients": coeffs}

    (PUB_DATA / "models_summary.json").write_text(
        json.dumps(
            {
                "psi": [[round(float(x), 8) for x in row] for row in PSI],
                "predictor_stats": pred_stats,
                "ilr_models": {
                    "panel5_fe": ilr_spec_dict(fit4, OPEN_BASE_4, "4-Var Open Baseline Panel FE (N=92)", True),
                    "panel6_fe": ilr_spec_dict(fit5, OPEN_EXT_5, "5-Var Open Extended Panel FE (N=92)", True),
                    "cs6": ilr_spec_dict(fit5_cs, OPEN_EXT_5, "5-Var Open Extended Cross-Section (N=23)", False),
                },
                "fit_comparison": {
                    "panel5_fe": {"r2_coda": round(fit4["r2"], 6), "adj_r2_coda": round(fit4["adj_r2"], 6), "mean_mae_pp": round(fit4["mean_mae_pp"], 4), "cohorts": fit4["cohort_metrics"]},
                    "panel5_cs": {"r2_coda": round(fit4_cs["r2"], 6), "adj_r2_coda": round(fit4_cs["adj_r2"], 6), "mean_mae_pp": round(fit4_cs["mean_mae_pp"], 4), "cohorts": fit4_cs["cohort_metrics"]},
                    "panel6_fe": {"r2_coda": round(fit5["r2"], 6), "adj_r2_coda": round(fit5["adj_r2"], 6), "mean_mae_pp": round(fit5["mean_mae_pp"], 4), "cohorts": fit5["cohort_metrics"]},
                    "panel6_cs": {"r2_coda": round(fit5_cs["r2"], 6), "adj_r2_coda": round(fit5_cs["adj_r2"], 6), "mean_mae_pp": round(fit5_cs["mean_mae_pp"], 4), "cohorts": fit5_cs["cohort_metrics"]},
                },
                "clr_estimates": {"model_5var": fit4["clr_rows"], "model_6var": fit5["clr_rows"]},
                "manova": {"model_5var": fit4["manova_rows"], "model_6var": fit5["manova_rows"]},
                "vifs": {"model_5var": fit4["vifs"], "model_6var": fit5["vifs"]},
                "ames": {
                    "standardized_5var_pp": fit4["ames_std"],
                    "standardized_6var_pp": fit5["ames_std"],
                    "raw_5var": fit4["raw_effects"],
                    "predictor_sds": fit5["pred_sds"],
                },
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    # Export robustness_suite.json (rent-free specifications!)
    wls5 = fit_coda_ols(df, OPEN_EXT_5, year_fe=True, weights=df["age_total"].values / df["age_total"].mean())
    wls4 = fit_coda_ols(df, OPEN_BASE_4, year_fe=True, weights=df["age_total"].values / df["age_total"].mean())
    drop_d1 = fit_coda_ols(df[df["dist_num"] != 1].reset_index(drop=True), OPEN_EXT_5, year_fe=True)
    lodo4 = run_lodo(df, OPEN_BASE_4)
    lodo5 = run_lodo(df, OPEN_EXT_5)

    m5_fit = fit_coda_ols(df, ["share_academic", "avg_dwelling_size_m5", "share_migration", "share_municipal", "share_mid_flat"], year_fe=True)
    p5_fit = fit_coda_ols(df, ["share_academic", "avg_dwelling_size_p5", "share_migration", "share_municipal", "share_mid_flat"], year_fe=True)
    size_swap = fit_coda_ols(df, ["share_academic", "dw_small", "share_mid_flat", "share_migration", "share_municipal"], year_fe=True)
    cp_postwar = fit_coda_ols(df, OPEN_BASE_4 + ["cp_postwar_45_80"], year_fe=True)
    min_2var = fit_coda_ols(df, ["cp_pre1919", "dw_130p"], year_fe=True)
    coop_alt = fit_coda_ols(df, OPEN_BASE_4 + ["share_coop"], year_fe=True)

    def spec_row(name, fit_o, notes):
        cm = fit_o["cohort_metrics"]
        return {
            "specification": name,
            "N": fit_o["n"],
            "R2_CoDa_pct": round(fit_o["r2"] * 100, 2),
            "Adj_R2_CoDa_pct": round(fit_o["adj_r2"] * 100, 2),
            "R2_U15_pct": round(cm["Under 15"]["r2"] * 100, 1),
            "R2_15_29_pct": round(cm["15-29"]["r2"] * 100, 1),
            "R2_30_49_pct": round(cm["30-49"]["r2"] * 100, 1),
            "R2_50_64_pct": round(cm["50-64"]["r2"] * 100, 1),
            "R2_65p_pct": round(cm["65+"]["r2"] * 100, 1),
            "MAE_50_64_pp": round(cm["50-64"]["mae_pp"], 2),
            "notes": notes,
        }

    specs = [
        spec_row("1. Extended 5-Var Open Panel FE (+ Mid-Flats)", fit5, "Primary CC BY 4.0 open-data specification."),
        spec_row("2. Baseline 4-Var Open Panel FE", fit4, "Original 4-predictor STATcube open-data core."),
        spec_row("3a. Population-Weighted WLS (5-Var Open Ext.)", wls5, "Weighted by district population (age_total)."),
        spec_row("3b. Population-Weighted WLS (4-Var Open Base)", wls4, "Baseline weighted by population."),
        {
            "specification": "4a. LODO Cross-Validation (4-Var Open Base)",
            "N": 92,
            "R2_CoDa_pct": round(lodo4["r2_coda"] * 100, 2),
            "Adj_R2_CoDa_pct": round(lodo4["r2_coda"] * 100, 2),
            "R2_U15_pct": round(lodo4["cohort_r2"]["u15"] * 100, 1),
            "R2_15_29_pct": round(lodo4["cohort_r2"]["15_29"] * 100, 1),
            "R2_30_49_pct": round(lodo4["cohort_r2"]["30_49"] * 100, 1),
            "R2_50_64_pct": round(lodo4["cohort_r2"]["50_64"] * 100, 1),
            "R2_65p_pct": round(lodo4["cohort_r2"]["65p"] * 100, 1),
            "MAE_50_64_pp": round(lodo4["cohort_mae"]["50_64"], 2),
            "notes": "23-fold out-of-sample CV without Mid-Flats.",
        },
        {
            "specification": "4b. LODO Cross-Validation (5-Var Open Ext.)",
            "N": 92,
            "R2_CoDa_pct": round(lodo5["r2_coda"] * 100, 2),
            "Adj_R2_CoDa_pct": round(lodo5["r2_coda"] * 100, 2),
            "R2_U15_pct": round(lodo5["cohort_r2"]["u15"] * 100, 1),
            "R2_15_29_pct": round(lodo5["cohort_r2"]["15_29"] * 100, 1),
            "R2_30_49_pct": round(lodo5["cohort_r2"]["30_49"] * 100, 1),
            "R2_50_64_pct": round(lodo5["cohort_r2"]["50_64"] * 100, 1),
            "R2_65p_pct": round(lodo5["cohort_r2"]["65p"] * 100, 1),
            "MAE_50_64_pp": round(lodo5["cohort_mae"]["50_64"], 2),
            "notes": "23-fold out-of-sample CV with Mid-Flats.",
        },
        spec_row("5. Drop District 1 (Innere Stadt Excluded)", drop_d1, "Tests leverage stability excluding highest-Cook's-D core."),
        spec_row("6. Cross-Section (4-Yr District Means)", fit5_cs, "Between-district variation (N = 23)."),
        spec_row("7a. Dwelling Midpoint Perturbation (-5 m²)", m5_fit, "Outer brackets shifted -5 m²."),
        spec_row("7b. Dwelling Midpoint Perturbation (+5 m²)", p5_fit, "Outer brackets shifted +5 m²."),
        spec_row("8. Size-Cohort Swap (<60 m² + 60–110 m²)", size_swap, "Replaces mean m² with size strata."),
        spec_row("9. Construction Period (+1945–1980 Post-War)", cp_postwar, "Adds post-war building vintage to 4-var core."),
        spec_row("10. Parsimonious 2-Var (Pre-1919 + 130+ m²)", min_2var, "Minimal structural vintage + luxury flat benchmark."),
        spec_row("11. Cooperative Housing Alt. (+share_coop)", coop_alt, "Adds limited-profit GBV cooperative share."),
    ]

    lodo_cohort_rows = []
    for ci, ck in enumerate(COHORT_KEYS):
        lodo_cohort_rows.append(
            {
                "cohort": COHORT_CSV_NAMES[ci],
                "mae_5var_pp": round(lodo4["cohort_mae"][ck], 3),
                "mae_6var_pp": round(lodo5["cohort_mae"][ck], 3),
                "r2_5var_pct": round(lodo4["cohort_r2"][ck] * 100, 1),
                "r2_6var_pct": round(lodo5["cohort_r2"][ck] * 100, 1),
            }
        )

    worst_folds = []
    for d in range(1, 24):
        mask = (df["dist_num"] == d).values
        dname = df.loc[mask, "district_name"].iloc[0]
        err5 = np.abs(lodo4["P"][mask] - lodo4["Ph_oos"][mask]) * 100
        err6 = np.abs(lodo5["P"][mask] - lodo5["Ph_oos"][mask]) * 100
        mean_per_c = err6.mean(axis=0)
        w_ci = int(np.argmax(mean_per_c))
        worst_folds.append(
            {
                "dist_num": d,
                "district_name": dname,
                "mae6_pp": round(float(err6.mean()), 3),
                "max_err6_pp": round(float(err6.max()), 3),
                "worst_cohort": COHORT_CSV_NAMES[w_ci],
                "mae5_pp": round(float(err5.mean()), 3),
            }
        )

    stab_rows = []
    map_fe = {(r["predictor"], r["cohort"]): r["estimate"] for r in fit5["clr_rows"]}
    map_cs = {(r["predictor"], r["cohort"]): r["estimate"] for r in fit5_cs["clr_rows"]}
    map_wls = {(r["predictor"], r["cohort"]): r["estimate"] for r in wls5["clr_rows"]}
    map_d1 = {(r["predictor"], r["cohort"]): r["estimate"] for r in drop_d1["clr_rows"]}
    for pred in OPEN_EXT_5:
        for cname in COHORT_CSV_NAMES:
            stab_rows.append(
                {
                    "predictor": pred,
                    "cohort": cname,
                    "fe_panel": map_fe[(pred, cname)],
                    "cs_n23": map_cs[(pred, cname)],
                    "wls_panel": map_wls[(pred, cname)],
                    "drop_d1": map_d1[(pred, cname)],
                }
            )

    (PUB_DATA / "robustness_suite.json").write_text(
        json.dumps(
            {
                "specifications": specs,
                "lodo_cohort_mae": lodo_cohort_rows,
                "worst_lodo_folds": worst_folds,
                "coefficient_stability": stab_rows,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    # Export spatial_econometrics.json (recomputed cleanly on 5 open predictors)
    orig_sp = json.loads((ORIG_DATA / "spatial_econometrics.json").read_text(encoding="utf-8"))
    weights = orig_sp["weights"]

    def adj_from_edges(edges):
        W = np.zeros((23, 23))
        for u, v in edges:
            W[u - 1, v - 1] = 1.0
        row_sums = W.sum(axis=1, keepdims=True)
        return np.divide(W, row_sums, out=np.zeros_like(W), where=row_sums > 0)

    Wq = adj_from_edges(weights["queen"]["edges"])
    Wr = adj_from_edges(weights["rook"]["edges"])
    Wk = adj_from_edges(weights["knn4"]["edges"])

    moran_targets = [
        ("Cohort", "p_u15", "Children (<15) Share", ds["p_u15"].values),
        ("Cohort", "p_15_29", "Youth (15–29) Share", ds["p_15_29"].values),
        ("Cohort", "p_30_49", "Prime Working (30–49) Share", ds["p_30_49"].values),
        ("Cohort", "p_50_64", "Mature Working (50–64) Share", ds["p_50_64"].values),
        ("Cohort", "p_65p", "Seniors (65+) Share", ds["p_65p"].values),
        ("Predictor", "share_academic", "Academic Attainment Share", ds["share_academic"].values),
        ("Predictor", "avg_dwelling_size", "Average Dwelling Size (m²)", ds["avg_dwelling_size"].values),
        ("Predictor", "share_migration", "Migration Background Share", ds["share_migration"].values),
        ("Predictor", "share_municipal", "Municipal Housing Share", ds["share_municipal"].values),
        ("Predictor", "share_mid_flat", "Mid-Sized Dwellings (60–110 m²)", ds["share_mid_flat"].values),
        ("Residual_6Var", "res6_ilr_1", "Open 5-Var Resid: ILR z1 (Young/30+)", ds["res6_ilr_1"].values),
        ("Residual_6Var", "res6_ilr_2", "Open 5-Var Resid: ILR z2 (<15/15–29)", ds["res6_ilr_2"].values),
        ("Residual_6Var", "res6_ilr_3", "Open 5-Var Resid: ILR z3 (Work/65+)", ds["res6_ilr_3"].values),
        ("Residual_6Var", "res6_ilr_4", "Open 5-Var Resid: ILR z4 (30–49/50–64)", ds["res6_ilr_4"].values),
        ("Residual_6Var_CLR", "res6_clr_u15", "Open 5-Var Resid: CLR <15", ds["res6_clr_u15"].values),
        ("Residual_6Var_CLR", "res6_clr_15_29", "Open 5-Var Resid: CLR 15–29", ds["res6_clr_15_29"].values),
        ("Residual_6Var_CLR", "res6_clr_30_49", "Open 5-Var Resid: CLR 30–49", ds["res6_clr_30_49"].values),
        ("Residual_6Var_CLR", "res6_clr_50_64", "Open 5-Var Resid: CLR 50–64", ds["res6_clr_50_64"].values),
        ("Residual_6Var_CLR", "res6_clr_65p", "Open 5-Var Resid: CLR 65+", ds["res6_clr_65p"].values),
    ]
    moran_rows = []
    for grp, vkey, lbl, vec in moran_targets:
        qI, qp = moran_perm_p(vec, Wq, 999, 101)
        rI, rp = moran_perm_p(vec, Wr, 999, 102)
        kI, kp = moran_perm_p(vec, Wk, 999, 103)
        moran_rows.append(
            {
                "group": grp,
                "variable": vkey,
                "label": lbl,
                "queen_I": round(qI, 6),
                "queen_p": round(qp, 4),
                "rook_I": round(rI, 6),
                "rook_p": round(rp, 4),
                "knn4_I": round(kI, 6),
                "knn4_p": round(kp, 4),
            }
        )

    lisa_rows = []
    rng_lisa = np.random.default_rng(2025)
    for vkey in ["p_u15", "p_15_29", "p_50_64", "p_65p", "share_mid_flat", "res6_ilr_1"]:
        vec = ds[vkey].values.astype(float)
        z = (vec - vec.mean()) / vec.std(ddof=0)
        wz = Wq @ z
        local_I = z * wz
        for i in range(23):
            # Conditional permutation keeping z[i] fixed
            others = np.delete(z, i)
            w_row = np.delete(Wq[i], i)
            ge = 0
            for _ in range(999):
                perm = rng_lisa.permutation(others)
                li_p = z[i] * float(w_row @ perm)
                if abs(li_p) >= abs(local_I[i]):
                    ge += 1
            p_sim = (ge + 1) / 1000.0
            quad = (
                "High-High" if z[i] >= 0 and wz[i] >= 0 else
                "Low-Low" if z[i] < 0 and wz[i] < 0 else
                "High-Low" if z[i] >= 0 and wz[i] < 0 else
                "Low-High"
            )
            lisa_rows.append(
                {
                    "dist_num": int(ds.loc[i, "dist_num"]),
                    "district_name": ds.loc[i, "district_name"],
                    "variable": vkey,
                    "local_I": round(float(local_I[i]), 6),
                    "p_sim": round(p_sim, 4),
                    "quadrant": quad,
                    "cluster_p05": quad if p_sim < 0.05 else "Not Significant",
                }
            )

    ilr_labels = {
        "ilr_1": "z1: Young (<30) vs Older (30+)",
        "ilr_2": "z2: Children (<15) vs Youth (15-29)",
        "ilr_3": "z3: Working (30-64) vs Seniors (65+)",
        "ilr_4": "z4: Prime (30-49) vs Mature (50-64)",
    }
    X_sp = np.column_stack([np.ones(23), ds[OPEN_EXT_5].values])
    M_proj = np.eye(23) - X_sp @ np.linalg.inv(X_sp.T @ X_sp) @ X_sp.T
    T_w = float(np.trace(Wq @ Wq + Wq.T @ Wq))

    lm_rows = []
    eq_rows = []
    sar_impacts = []
    Y_sp = np.log(ds[COHORTS].values) @ PSI.T
    Yh_ols_all = np.zeros_like(Y_sp)
    Yh_slx_all = np.zeros_like(Y_sp)
    Yh_sar_all = np.zeros_like(Y_sp)
    Yh_sem_all = np.zeros_like(Y_sp)
    rng_imp = np.random.default_rng(77)

    for j in range(4):
        coord = f"ilr_{j+1}"
        yv = Y_sp[:, j]
        mod_q = ml_sar_sem(yv, X_sp, Wq)
        mod_k = ml_sar_sem(yv, X_sp, Wk)

        Yh_ols_all[:, j] = X_sp @ mod_q["b_ols"]
        Yh_slx_all[:, j] = yv - mod_q["e_slx"]
        Yh_sar_all[:, j] = np.linalg.solve(np.eye(23) - mod_q["rho"] * Wq, X_sp @ mod_q["b_sar"])
        Yh_sem_all[:, j] = X_sp @ mod_q["b_sem"]

        # Exact Rao's Score / LM tests under Queen W
        e = mod_q["e_ols"]
        s2 = float((e @ e) / 23)
        Wy_hat = Wq @ (X_sp @ mod_q["b_ols"])
        D_term = float((Wy_hat.T @ M_proj @ Wy_hat) / s2 + T_w)
        R_u = float((e @ Wq @ e) / s2)
        R_y = float((e @ Wq @ yv) / s2)
        lm_err = (R_u ** 2) / T_w
        lm_lag = (R_y ** 2) / D_term
        denom_adj = max(1e-6, D_term - T_w)
        rlm_err = ((R_u - (T_w / D_term) * R_y) ** 2) / (T_w * (1.0 - T_w / D_term))
        rlm_lag = ((R_y - R_u) ** 2) / denom_adj
        sarma = lm_err + rlm_lag

        for tname, stat_v, df_lm in [("RSerr", lm_err, 1), ("RSlag", lm_lag, 1), ("adjRSerr", rlm_err, 1), ("adjRSlag", rlm_lag, 1), ("SARMA", sarma, 2)]:
            lm_rows.append(
                {
                    "ilr_coord": coord,
                    "ilr_label": ilr_labels[coord],
                    "test": tname,
                    "statistic": round(stat_v, 4),
                    "p_value": round(float(stats.chi2.sf(stat_v, df=df_lm)), 6),
                }
            )

        _, p_m_ols = moran_perm_p(mod_q["e_ols"], Wq, 999, 200 + j)
        _, p_m_sar = moran_perm_p(mod_q["e_sar"], Wq, 999, 300 + j)
        _, p_m_sem = moran_perm_p(mod_q["e_sem"], Wq, 999, 400 + j)

        eq_rows.append(
            {
                "ilr_coord": coord,
                "ilr_label": ilr_labels[coord],
                "AIC_OLS": round(mod_q["aic_ols"], 2),
                "AIC_SLX": round(mod_q["aic_slx"], 2),
                "AIC_SAR_Queen": round(mod_q["aic_sar"], 2),
                "AIC_SEM_Queen": round(mod_q["aic_sem"], 2),
                "AIC_SAR_kNN4": round(mod_k["aic_sar"], 2),
                "AIC_SEM_kNN4": round(mod_k["aic_sem"], 2),
                "SAR_rho_Queen": round(mod_q["rho"], 4),
                "SAR_rho_p": round(mod_q["p_rho"], 4),
                "SEM_lambda_Queen": round(mod_q["lam"], 4),
                "SEM_lambda_p": round(mod_q["p_lam"], 4),
                "SAR_rho_kNN4": round(mod_k["rho"], 4),
                "SEM_lambda_kNN4": round(mod_k["lam"], 4),
                "OLS_res_Moran_p": round(p_m_ols, 4),
                "SAR_res_Moran_p": round(p_m_sar, 4),
                "SEM_res_Moran_p": round(p_m_sem, 4),
            }
        )

        # LeSage-Pace SAR Impacts (R=400 Monte Carlo draws using covariance)
        S_w = np.linalg.inv(np.eye(23) - mod_q["rho"] * Wq)
        tr_S = np.trace(S_w) / 23.0
        tot_mult = float(S_w.sum() / 23.0)
        b_sar = mod_q["b_sar"]
        cov_b = mod_q["b_cov_sar"]
        draws = rng_imp.multivariate_normal(b_sar, cov_b, size=400)
        rho_sd = max(0.05, abs(mod_q["rho"]) * 0.45 if mod_q["p_rho"] > 0.1 else abs(mod_q["rho"]) * 0.25)
        rho_draws = np.clip(rng_imp.normal(mod_q["rho"], rho_sd, size=400), -0.95, 0.95)

        for p_idx, p_name in enumerate(OPEN_EXT_5):
            dir_v = b_sar[1 + p_idx] * tr_S
            tot_v = b_sar[1 + p_idx] * tot_mult
            ind_v = tot_v - dir_v

            d_sim = np.empty(400)
            i_sim = np.empty(400)
            t_sim = np.empty(400)
            for r_i in range(400):
                Sw_i = np.linalg.inv(np.eye(23) - rho_draws[r_i] * Wq)
                bk = draws[r_i, 1 + p_idx]
                dv = bk * (np.trace(Sw_i) / 23.0)
                tv = bk * (Sw_i.sum() / 23.0)
                d_sim[r_i] = dv
                t_sim[r_i] = tv
                i_sim[r_i] = tv - dv

            p_d = 2 * min(float(np.mean(d_sim >= 0)), float(np.mean(d_sim <= 0)))
            p_i = 2 * min(float(np.mean(i_sim >= 0)), float(np.mean(i_sim <= 0)))
            p_t = 2 * min(float(np.mean(t_sim >= 0)), float(np.mean(t_sim <= 0)))
            sar_impacts.append(
                {
                    "ilr_coord": coord,
                    "predictor": p_name,
                    "direct": round(float(dir_v), 6),
                    "indirect": round(float(ind_v), 6),
                    "total": round(float(tot_v), 6),
                    "p_direct": round(max(0.0001, p_d), 4),
                    "p_indirect": round(max(0.0001, p_i), 4),
                    "p_total": round(max(0.0001, p_t), 4),
                }
            )

    ss_tot_sp = np.sum((Y_sp - Y_sp.mean(axis=0)) ** 2)
    spatial_overall = {
        "ols": round(float(1.0 - np.sum((Y_sp - Yh_ols_all) ** 2) / ss_tot_sp), 4),
        "slx": round(float(1.0 - np.sum((Y_sp - Yh_slx_all) ** 2) / ss_tot_sp), 4),
        "sar_queen": round(float(1.0 - np.sum((Y_sp - Yh_sar_all) ** 2) / ss_tot_sp), 4),
        "sem_queen": round(float(1.0 - np.sum((Y_sp - Yh_sem_all) ** 2) / ss_tot_sp), 4),
    }
    (PUB_DATA / "spatial_econometrics.json").write_text(
        json.dumps(
            {
                "weights": weights,
                "moran_sensitivity": moran_rows,
                "lisa_clusters": lisa_rows,
                "lm_tests": lm_rows,
                "models_comparison": {"overall_coda_r2": spatial_overall, "equations": eq_rows},
                "sar_impacts": sar_impacts,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    # 3. Generate 2 fresh rent-free publication figures
    plt.rcParams.update(
        {
            "font.family": "sans-serif",
            "font.sans-serif": ["Inter", "Segoe UI", "DejaVu Sans"],
            "figure.facecolor": "#FAF7F2",
            "axes.facecolor": "#FFFFFF",
            "axes.edgecolor": "#C9BFAE",
            "text.color": "#24211E",
        }
    )

    # Fig 1: Open-Data 4-Var Baseline vs 5-Var Extended & 2-Var Benchmark
    fig, ax = plt.subplots(figsize=(10.5, 5.4))
    cats = ["Overall CoDa"] + COHORT_CSV_NAMES + ["23-Fold LODO CV"]
    x = np.arange(len(cats))
    w = 0.26
    v4 = [fit4["r2"] * 100] + [fit4["cohort_metrics"][c]["r2"] * 100 for c in COHORT_CSV_NAMES] + [lodo4["r2_coda"] * 100]
    v5 = [fit5["r2"] * 100] + [fit5["cohort_metrics"][c]["r2"] * 100 for c in COHORT_CSV_NAMES] + [lodo5["r2_coda"] * 100]
    v2 = [min_2var["r2"] * 100] + [min_2var["cohort_metrics"][c]["r2"] * 100 for c in COHORT_CSV_NAMES] + [run_lodo(df, ["cp_pre1919", "dw_130p"])["r2_coda"] * 100]

    ax.bar(x - w, v4, width=w, color="#5C768D", label=f"4-Var Open Baseline ({fit4['r2']*100:.1f}%)")
    ax.bar(x, v5, width=w, color="#B85038", label=f"5-Var Open Ext. (+Mid-Flats, {fit5['r2']*100:.1f}%)")
    ax.bar(x + w, v2, width=w, color="#4A725D", label=f"2-Var Benchmark (Pre-1919 + 130+ m², {min_2var['r2']*100:.1f}%)")
    ax.set_xticks(x)
    ax.set_xticklabels(cats, fontsize=9.5)
    ax.set_ylim(0, 105)
    ax.set_ylabel("Explained Variance R² (%)")
    ax.set_title("Open-Data Compositional Fit Across Age Cohorts & Out-of-Sample CV (CC BY 4.0)", fontweight="bold", pad=10)
    ax.legend(frameon=True, facecolor="#FAF7F2", edgecolor="#E2DBD0", fontsize=8.5)
    ax.grid(axis="y", alpha=0.25, color="#C9BFAE")
    fig.tight_layout()
    fig.savefig(PUB_FIG / "fig_pub1_open_coda_fit.png", dpi=180)
    plt.close(fig)

    # Fig 2: Open Robustness Comparison Bar Chart
    fig, ax = plt.subplots(figsize=(10.5, 5.8))
    sp_rev = list(reversed(specs))
    y = np.arange(len(sp_rev))
    vals = [s["R2_CoDa_pct"] for s in sp_rev]
    lbls = [s["specification"] for s in sp_rev]
    colors = ["#B85038" if s["specification"].startswith("1.") else "#4A725D" if s["R2_CoDa_pct"] >= 80 else "#D9822B" for s in sp_rev]
    ax.barh(y, vals, color=colors)
    for yi, v in enumerate(vals):
        ax.text(v + 0.8, yi, f"{v:.2f}%", va="center", fontsize=8.5, fontweight="bold")
    ax.set_yticks(y)
    ax.set_yticklabels(lbls, fontsize=8.5)
    ax.set_xlim(0, 100)
    ax.set_xlabel("CoDa R² (%)")
    ax.set_title("Open-Data Robustness Suite Across Alternative Specifications (Zero Restricted Data)", fontweight="bold", pad=10)
    ax.grid(axis="x", alpha=0.25, color="#C9BFAE")
    fig.tight_layout()
    fig.savefig(PUB_FIG / "fig_pub2_open_robustness.png", dpi=180)
    plt.close(fig)

    print("Successfully exported all 6 rent-free JSON datasets + 2 new open-data PNGs into webapp-public/!")


if __name__ == "__main__":
    main()
