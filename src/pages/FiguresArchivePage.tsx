import { useEffect, useMemo, useRef, useState } from 'react';
import { SegmentedControl } from '../components/common';

type FigureCategory =
  | 'All'
  | 'Open CoDa Models'
  | 'New Variables'
  | 'Spatial Econometrics'
  | 'CoDa Methodology'
  | 'Baseline Mechanisms';

interface CuratedFigure {
  filename: string;
  category: Exclude<FigureCategory, 'All'>;
  title: string;
  caption: string;
}

const CURATED_FIGURES: CuratedFigure[] = [
  {
    filename: 'fig_pub1_open_coda_fit.png',
    category: 'Open CoDa Models',
    title: 'Open-Data Compositional Fit Across Cohorts & 23-Fold LODO-CV',
    caption:
      'Compares the 4-Var Open Baseline (74.8%), 5-Var Open Extended (+Mid-Flats, 88.2%), and 2-Var Benchmark (Pre-1919 + 130+ m², 85.2%) across all 5 age cohorts.',
  },
  {
    filename: 'fig_pub2_open_robustness.png',
    category: 'Open CoDa Models',
    title: 'Open-Data Robustness Suite Across Alternative Specifications',
    caption:
      'Compares CoDa R² across Population-Weighted WLS, Drop District 1, Cross-Section (N=23), Midpoint Perturbations, Size-Cohort Swap, Construction Period, and LODO-CV.',
  },
  {
    filename: 'fig_ext3_construction_period.png',
    category: 'New Variables',
    title: 'Construction Period Eras Across Vienna’s 23 Districts & Cohort Correlations',
    caption:
      'Stacks Pre-1919 Gründerzeit, Interwar, 1945–1980 Post-War, 1981–2000, and 2001+ housing shares alongside Pearson correlations with all 5 age cohorts.',
  },
  {
    filename: 'fig_ext4_tenure_rechtsverhaeltnis.png',
    category: 'New Variables',
    title: 'Rechtsverhältnis (Tenure Title): House Owners, Condos & Main Tenancy',
    caption:
      'Compares owner-occupied shares (Eigenbenützung + Wohnungseigentum) against Hauptmiete across Vienna’s 23 districts and links ownership to 50+ shares.',
  },
  {
    filename: 'fig_spatial1_lisa_clusters.png',
    category: 'Spatial Econometrics',
    title: 'Local Indicators of Spatial Association (LISA, Queen W, p < 0.05)',
    caption:
      'Queen-contiguity LISA cluster maps across <15, 15–29, 50–64, and 65+ across Vienna’s 23 districts.',
  },
  {
    filename: 'fig_spatial3_mid_flat_map.png',
    category: 'Spatial Econometrics',
    title: 'Spatial Pattern: Mid-Sized Dwelling Share (60–110 m²)',
    caption:
      'Choropleth and LISA map showing concentration of 60–110 m² flats in outer/post-war belts vs. inner core.',
  },
  {
    filename: 'figure_deck_spatial_network.png',
    category: 'Spatial Econometrics',
    title: 'Spatial Contiguity Network & Baseline Autocorrelation Diagnostics',
    caption: 'Queen contiguity centroid network paired with baseline Moran’s I diagnostics (EPSG:31256).',
  },
  {
    filename: 'figure3_key_mechanisms_scatters.png',
    category: 'Baseline Mechanisms',
    title: 'Key Socio-Spatial Mechanisms Driving Age Segregation',
    caption: 'Four-panel scatter plots highlighting academic attainment, dwelling size, municipal housing, and migration.',
  },
  {
    filename: 'figure5_demographic_typology_ternary.png',
    category: 'Baseline Mechanisms',
    title: 'Demographic Typology & Compositional Simplex (CLR Biplot & S³ Ternary)',
    caption: 'CLR compositional biplot paired with an S³ ternary diagram.',
  },
  {
    filename: 'ols_unfit_example.png',
    category: 'CoDa Methodology',
    title: 'Why Standard OLS Fails on Demographic Shares (“Forbidden Zone”)',
    caption: 'Demonstrates unconstrained linear OLS plunging below 0% into impossible negative share predictions.',
  },
  {
    filename: 'figure_deck_simplex.png',
    category: 'CoDa Methodology',
    title: 'Standard OLS Boundary Breach vs. ILR Space',
    caption: 'Contrasts unconstrained OLS boundary breaches against ILR coordinates.',
  },
];

export function FiguresArchivePage() {
  const [categoryFilter, setCategoryFilter] = useState<FigureCategory>('All');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const rawBase = import.meta.env.BASE_URL || './';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  const visibleFigures = useMemo(() => {
    if (categoryFilter === 'All') return CURATED_FIGURES;
    return CURATED_FIGURES.filter((f) => f.category === categoryFilter);
  }, [categoryFilter]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    closeBtnRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLightboxIdx(null);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % visibleFigures.length));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setLightboxIdx((prev) =>
          prev === null ? null : (prev - 1 + visibleFigures.length) % visibleFigures.length,
        );
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxIdx, visibleFigures.length]);

  const activeFigure = lightboxIdx !== null ? visibleFigures[lightboxIdx] ?? null : null;

  return (
    <div className="wb-main" data-testid="figures-archive-page">
      <section className="editorial-card" data-testid="methodology-figures-gallery">
        <div className="wb-graph-header">
          <div>
            <h1 style={{ fontSize: '1.25rem' }}>
              Open-Data Research Figure Archive ({CURATED_FIGURES.length} CC BY 4.0 Figures)
            </h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Static publication figures generated strictly from Statistik Austria &amp; Stadt Wien CC BY 4.0 datasets.
              Click any figure to inspect full resolution.
            </p>
          </div>
          <SegmentedControl<FigureCategory>
            label="Filter figures by category"
            options={[
              { value: 'All', label: `All (${CURATED_FIGURES.length})` },
              { value: 'Open CoDa Models', label: 'Open Models' },
              { value: 'New Variables', label: 'New Eras/Tenure' },
              { value: 'Spatial Econometrics', label: 'Spatial' },
              { value: 'Baseline Mechanisms', label: 'Mechanisms' },
              { value: 'CoDa Methodology', label: 'Methodology' },
            ]}
            value={categoryFilter}
            onChange={(val) => {
              setCategoryFilter(val);
              setLightboxIdx(null);
            }}
            testId="methodology-figure-filter"
          />
        </div>

        <div className="m3-figures-grid" style={{ marginTop: '0.9rem' }}>
          {visibleFigures.map((fig, idx) => (
            <button
              key={fig.filename}
              type="button"
              className="m3-figure-card"
              data-testid={`figure-card-${idx}`}
              onClick={(e) => {
                triggerRef.current = e.currentTarget;
                setLightboxIdx(idx);
              }}
            >
              <div className="m3-figure-thumb-wrap">
                <img src={`${base}figures/${fig.filename}`} alt={fig.title} className="m3-figure-thumb" />
              </div>
              <div className="m3-figure-body">
                <span className="m3-figure-cat">{fig.category}</span>
                <h4 className="m3-figure-title">{fig.title}</h4>
                <p className="m3-figure-caption">{fig.caption}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {activeFigure && lightboxIdx !== null && (
        <div
          className="m3-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="m3-lightbox-title"
          data-testid="figure-lightbox"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setLightboxIdx(null);
              triggerRef.current?.focus();
            }
          }}
        >
          <div className="m3-lightbox-dialog">
            <div className="m3-lightbox-head">
              <div>
                <span className="m3-figure-cat">{activeFigure.category}</span>
                <h3 id="m3-lightbox-title" style={{ marginTop: '0.2rem', fontSize: '1.1rem' }}>
                  {activeFigure.title}
                </h3>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                className="m3-btn-ghost"
                onClick={() => {
                  setLightboxIdx(null);
                  triggerRef.current?.focus();
                }}
                data-testid="figure-lightbox-close"
              >
                Close ✕
              </button>
            </div>
            <div className="m3-lightbox-body">
              <img
                src={`${base}figures/${activeFigure.filename}`}
                alt={activeFigure.title}
                className="m3-lightbox-img"
              />
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                {activeFigure.caption}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
