# Vienna Age Distribution — Interactive Open-Data Workbench

**Live Web Application:** [https://hidd123enna44me.github.io/vienna-age-distribution/](https://hidd123enna44me.github.io/vienna-age-distribution/)

An interactive browser-based **Compositional Data Analysis (CoDa)**, **Spatial Econometrics**, and **Long-Panel Analysis** web application built to explore demographic age composition across Vienna's 23 municipal districts (*Gemeindebezirke*) across five age cohorts (`<15`, `15–29`, `30–49`, `50–64`, `65+`).

---

## Pages & Features

- **Exploratory Workbench:**
  - Progressive family/category variable selector covering housing, socioeconomic, morphological, construction-era, and tenure indicators with instant in-browser regression updates (`Panel FE`, `Cross-Section`, `Pop-Weighted WLS`, `Drop District 1`, `Naive OLS`).
  - **7 Interactive Visualizations:** Explanatory Power Flowchart (Sankey), 23-District Choropleth Map, Per-Cohort Fit, Standardized AMEs, Observed vs. Predicted, Bivariate Scatter, and Overlap / Correlation Matrix.
  - **Built-in Auto-Optimizer:** Searches predictor and cohort subsets under user-defined VIF and variable-count constraints.
  - **Regression & Variance Decomposition Tables:** Multivariate MANOVA $F$-tests, cohort AMEs, and switchable Total vs. Unique explanatory power decompositions.
- **District Explorer:**
  - Interactive 23-district map paired with individual district demographic profiles, predicted vs. observed breakdowns, and residual diagnostics.
- **Interactive Robustness Suite:**
  - Live variable selector evaluating 11 structural, outlier, estimator, cross-validation (`23-fold LODO-CV`), and single-year (`2021–2024`) sensitivity checks.
  - Ability to pin custom variable sets and remove/restore comparison rows directly on the dumbbell chart and specification matrix.
- **Spatial Econometrics:**
  - Contiguity weight matrices (Queen, Rook, $k$NN4), Global Moran's $I$ sensitivity, LISA cluster maps, Rao's Score diagnostics, and SLX / SAR / SEM spatial model comparisons with direct and indirect spillover impacts.
- **Historical Causal Analysis:**
  - Long-panel (`1991, 2001, 2011–2024`) Two-Way Fixed Effects (District + Year FE) Difference-in-Differences with CR1 district-clustered standard errors, dynamic Event-Study plots, continuous population-shock regressions, and 1991–2024 persistence scatters.
- **Data & Licenses / Figures Archive:**
  - Dataset provenance catalog and filterable open-data static figure gallery with full-resolution lightbox preview.

---

## Open Data Included

All bundled datasets are strictly open-licensed (**CC BY 4.0**) with private/restricted sources excluded:

- **Statistik Austria (STATcube — `data.statistik.gv.at`):**
  - `age.xlsx` (2021–2024 population by 5 age cohorts across Vienna's 23 districts)
  - `age_historic.xlsx` (1991, 2001, and 2011–2021 historical age-cohort time series)
  - `dwelling size.xlsx` (statutory floor-area brackets `<35 m²` to `130+ m²` and mean floor space)
  - `construction_period.xlsx` (building construction periods grouped into 5 historical eras: `Pre-1919` to `2001–Present`)
  - `rechtsverhältnis.xlsx` (occupancy legal tenure: house ownership, condominium, main tenancy, other)
  - `education.xlsx` (educational attainment strata among residents aged 15+)
  - `migration.xlsx` (1st- and 2nd-generation migration background shares)
  - `municipal housing.xlsx` (building ownership structure: municipal *Gemeindebau*, cooperative GBV, private, corporate)
- **City of Vienna OGD (`data.wien.gv.at`):**
  - `BEZIRKSGRENZEOGD` (`vienna_districts.geojson` — official district boundaries, areas, and centroids)

---

## Local Development

```bash
npm install
npm run dev        # local dev server (http://localhost:5173)
npm run build      # TypeScript check + Vite production build into ./dist
npm run preview    # preview built bundle locally
```

---

## Attribution & Licensing

- **Statistical Data:** `Datenquelle: Statistik Austria — data.statistik.gv.at / STATcube` (**CC BY 4.0**)
- **Geographic Boundaries:** `Datenquelle: Stadt Wien — data.wien.gv.at` (**CC BY 4.0**)
- **Source Code:** **CC BY-NC 4.0** (Attribution-NonCommercial 4.0 International — [`LICENSE`](./LICENSE)) — see [`DATA_LICENSES.md`](./DATA_LICENSES.md) for full details.
