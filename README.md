# Socio-Spatial Determinants of Age Cohorts Across Vienna's 23 Districts

**Live Web Application:** [https://hidd123enna44me.github.io/vienna-age-distribution/](https://hidd123enna44me.github.io/vienna-age-distribution/)

An interactive **Compositional Data Analysis (CoDa)** and **Spatial Econometrics** exploratory workbench examining how housing structure, socioeconomic status, and urban form shape the demographic age composition across Vienna's 23 municipal districts (*Gemeindebezirke*) over a balanced 2021–2024 panel ($N = 92$ district-year observations).

> **Research Question:**  
> *To what extent do educational attainment, dwelling size structure, municipal housing shares, migration background, building construction eras, and legal tenure explain the spatial distribution of age cohorts across Vienna's 23 districts?*

---

## Key Empirical Findings (100% Open Data)

All models use **Centered Log-Ratio (CLR)** compositional regression across the 5 age cohorts (`<15`, `15–29`, `30–49`, `50–64`, `65+`):

| Model Specification | Predictors | CoDa $R^2$ | Highlights |
|---|---|---:|---|
| **4-Var Open Baseline** | Academic share, Mean dwelling size, Migration share, Municipal housing share | **74.84%** | Core socio-spatial baseline across all 23 districts |
| **5-Var Open Extended** | Baseline + Mid-Sized Flats (`60–110 m²`) | **88.21%** | Captures family-sized housing sorting (+13.37 pp) |
| **2-Var Parsimonious** | `Pre-1919` construction era + `130+ m²` dwellings | **85.16%** | High explanatory power with minimal collinearity (Max VIF `1.21`) |

### Urban Spatial Patterns
- **Inner Knowledge Core (Districts 1, 6–9):** High academic attainment and young adults (`15–29`), low shares of children (`<15`).
- **Outer Family & Municipal Belts (Districts 10, 11, 21, 22):** High municipal housing (*Gemeindebau*) shares and younger family cohorts (`<15`).
- **Western Cottage & Villa Enclaves (Districts 13, 19):** Larger dwellings, `Pre-1919` / low-density stock, and higher senior (`65+`) concentration.

---

## Interactive Workbench Features

- **Exploratory Workbench:** Toggle individual predictors, dwelling-size cohorts, 5 historical construction eras (`Pre-1919` to `2001–Present`), and legal tenure (*Rechtsverhältnis*) with live updates.
- **7 Interactive Visualizations:** Explanatory Power Flowchart (Sankey), 23-District Choropleth Map, Cohort $R^2$ & Fit, Standardized AMEs, Observed vs. Predicted, Scatter ($X$ vs. Cohort), and Overlap / Correlation Matrix.
- **Built-in Auto-Optimizer:** Automatically searches predictor combinations for highest total $R^2$, highest unique explanatory power, or parsimonious models under a VIF cap.
- **Multivariate Regression & Explanatory Power Tables:** Full CLR-based Average Marginal Effects (AMEs), multivariate MANOVA $F$-tests, and switchable Total vs. Unique `%` explanatory power decompositions.
- **Spatial Econometrics & Robustness:** Queen-contiguity Moran's $I$, 999-permutation LISA clusters, Rao's Score diagnostics, ML SAR/SEM models, and 14 robustness specifications.

---

## Local Development

```bash
npm install
npm run dev        # local dev server (http://localhost:5173)
npm run build      # TypeScript check + Vite production build into ./dist
npm run preview    # preview built bundle locally
```

---

## Data Attribution & Licensing

This public edition uses **100% open data** under **CC BY 4.0** (private-use market-rent datasets are excluded):

- **Population, Housing, Education, Migration, Ownership, Construction Period & Tenure:**  
  `Datenquelle: Statistik Austria — data.statistik.gv.at / STATcube` (**CC BY 4.0**)
- **District Boundaries & Centroids:**  
  `Datenquelle: Stadt Wien — data.wien.gv.at` (**CC BY 4.0**)
- **Source Code:** CC BY-NC 4.0 (Non-Commercial — [`LICENSE`](./LICENSE)) — see [`DATA_LICENSES.md`](./DATA_LICENSES.md) for full attribution details.

---

**Course:** Transforming Cities and Regions (Course IV) — WU Vienna  
**Supervision:** Sonja Fessler & Linda Li (Department of Socioeconomics)  
**Team:** Group A (Lilli, Jasmin, Ilia, Christoph)
