# Vienna Age Cohorts — Open Data Exploratory Workbench (GitHub Pages Edition)

Public, **100% CC BY 4.0 open-data edition** of the interactive Compositional Data Analysis (CoDa) and Spatial Econometrics Workbench for Vienna's 23 districts (2021–2024 balanced panel, $N = 92$).

All private-use market-rent datasets from the internal project workspace have been omitted from this folder so the entire repository and hosted web application can be published openly under **CC BY 4.0** (data) and **MIT** (code).

---

## Open-Data Model Highlights (Zero Restricted Data)

- **4-Var Open Baseline CoDa ($R^2 = 74.84\%$):** Academic share, Mean dwelling size, Migration share, Municipal housing share.
- **5-Var Open Extended CoDa ($R^2 = 88.21\%$):** Adds Mid-Sized Flats (`60–110 m²`), matching the full model within `0.13` percentage points while remaining 100% open data.
- **5 Historical Construction Eras (`Pre-1919` to `2001–Present`) & Legal Tenure (`Rechtsverhältnis`):** Included from STATcube Open Data (`CC BY 4.0`), plus built-in **Auto-Optimize Search** and **7 interactive visualizations**.

---

## Local Development & Verification

```bash
npm install
npm run dev        # local dev server (http://localhost:5173)
npm run build      # TypeScript check + Vite production build into ./dist
npm run preview    # preview built bundle locally
```

---

## Publishing to GitHub Pages

Push **only this `webapp-public/` folder** as the root of your public GitHub repository:

```bash
cd webapp-public
git init
git add .
git commit -m "Initial public CC BY 4.0 workbench release"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo-name>.git
git push -u origin main
```

Then in your GitHub repository:
1. Open **Settings → Pages**.
2. Set **Source** to **GitHub Actions**.
3. The included workflow [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) automatically builds and publishes the app to `https://<your-username>.github.io/<your-repo-name>/`.

---

## Data Attribution & Licensing

- **Population, Housing, Education, Migration, Ownership, Vintage & Tenure Tables:** `Datenquelle: Statistik Austria — data.statistik.gv.at / STATcube` (**CC BY 4.0**)
- **District Boundaries & Centroids:** `Datenquelle: Stadt Wien — data.wien.gv.at` (**CC BY 4.0**)
- **Code:** MIT License (`LICENSE`) — see [`DATA_LICENSES.md`](./DATA_LICENSES.md) for full details.
