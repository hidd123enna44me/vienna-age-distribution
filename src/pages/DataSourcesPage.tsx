import { useMemo } from 'react';
import { DataTable, InfoNote, type DataTableColumn } from '../components/common';

interface SourceProvenanceRow {
  dataset: string;
  variable: string;
  source: string;
  license: string;
  definition: string;
}

const PROVENANCE_ROWS: SourceProvenanceRow[] = [
  {
    dataset: 'age.xlsx',
    variable: 'p_u15, p_15_29, p_30_49, p_50_64, p_65p',
    source: 'Statistik Austria — data.statistik.gv.at / STATcube (Abgestimmte Erwerbsstatistik, 2021–2024)',
    license: 'CC BY 4.0',
    definition: '5-part closed demographic simplex across all 23 Viennese districts (Σ p_k = 1.000).',
  },
  {
    dataset: 'age_historic.xlsx',
    variable: 'p_u15..p_65p, age_total (1991, 2001, 2011–2021)',
    source: 'Statistik Austria — data.statistik.gv.at / STATcube (Zensus & Abgestimmte Erwerbsstatistik Zeitreihe)',
    license: 'CC BY 4.0',
    definition: 'Historical district age-cohort time series stitched onto age.xlsx (2021–2024) for long-panel TWFE DiD, event study, and 33-year persistence analysis.',
  },
  {
    dataset: 'dwelling size.xlsx',
    variable: 'avg_dwelling_size, dw_small, share_mid_flat, dw_large, dw_u35..dw_130p',
    source: 'Statistik Austria — data.statistik.gv.at / STATcube (Gebäude- und Wohnungszählung, 2021–2024)',
    license: 'CC BY 4.0',
    definition:
      '7 statutory floor-area brackets (<35 to 130+ m²) providing both weighted mean floor space and disaggregated dwelling size cohorts.',
  },
  {
    dataset: 'construction_period.xlsx',
    variable: 'cp_pre1919, cp_1919_1944, cp_postwar_45_80, cp_1981_2000, cp_recent_01p',
    source: 'Statistik Austria — data.statistik.gv.at / STATcube (Bauperiode des Gebäudes, 2021–2024)',
    license: 'CC BY 4.0',
    definition:
      'Population share across 5 historical construction eras (Pre-1919 Gründerzeit, 1919–1944, 1945–1980 Post-War, 1981–2000, and 2001–Present).',
  },
  {
    dataset: 'rechtsverhältnis.xlsx',
    variable: 'ten_house_owner, ten_condo, ten_owner_total, ten_main_rent, ten_other',
    source: 'Statistik Austria — data.statistik.gv.at / STATcube (Rechtsverhältnis Hauptwohnsitz, 2021–2024)',
    license: 'CC BY 4.0',
    definition:
      'Occupancy legal title separating self-owned buildings (Eigenbenützung), condominiums (Wohnungseigentum), and primary rental contracts (Hauptmiete).',
  },
  {
    dataset: 'education.xlsx',
    variable: 'share_academic, edu_secondary, edu_apprentice, edu_compulsory',
    source: 'Statistik Austria — data.statistik.gv.at / STATcube (Höchste abgeschlossene Bildung, 2021–2024)',
    license: 'CC BY 4.0',
    definition:
      'Educational attainment shares among residents aged 15+ (Academic/Tertiary, Matura/BMS, Dual Apprenticeship, Compulsory).',
  },
  {
    dataset: 'migration.xlsx',
    variable: 'share_migration, mig_gen1, mig_gen2, mig_none',
    source: 'Statistik Austria — data.statistik.gv.at / STATcube (Migrationshintergrund, 2021–2024)',
    license: 'CC BY 4.0',
    definition:
      'Generational migration background shares (born abroad = 1st Gen; Austrian-born with both parents abroad = 2nd Gen).',
  },
  {
    dataset: 'municipal housing.xlsx',
    variable: 'share_municipal, share_coop, own_private, own_corp, own_social_total',
    source: 'Statistik Austria — data.statistik.gv.at / STATcube (Eigentumsverhältnis des Gebäudes, 2021–2024)',
    license: 'CC BY 4.0',
    definition:
      'Building owner shares separating municipal (Gemeindebau), limited-profit cooperatives (GBV), private individuals, and corporate owners.',
  },
  {
    dataset: 'BEZIRKSGRENZEOGDPolygon.shp',
    variable: '23 Municipal Boundaries, pop_density, dist_center_km',
    source: 'Stadt Wien OGD — data.wien.gv.at (BEZIRKSGRENZEOGD)',
    license: 'CC BY 4.0',
    definition: 'Official district polygons (EPSG:31256 → WGS84) used for spatial weights, population density, and core-distance metrics.',
  },
];

export function DataSourcesPage() {
  const columns: DataTableColumn<SourceProvenanceRow>[] = useMemo(
    () => [
      {
        key: 'dataset',
        header: 'Dataset / Source File',
        sortValue: (r) => r.dataset,
        render: (r) => <code>{r.dataset}</code>,
      },
      {
        key: 'variable',
        header: 'Variables & Cohorts',
        sortValue: (r) => r.variable,
        render: (r) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>{r.variable}</span>,
      },
      {
        key: 'source',
        header: 'Attribution / Publisher',
        sortValue: (r) => r.source,
        render: (r) => r.source,
      },
      {
        key: 'license',
        header: 'License',
        sortValue: (r) => r.license,
        render: (r) => <span className="m3-badge m3-badge--sage">{r.license}</span>,
      },
      {
        key: 'definition',
        header: 'Operationalization',
        render: (r) => r.definition,
      },
    ],
    [],
  );

  return (
    <div className="wb-main" data-testid="data-sources-page">
      <section className="editorial-card">
        <div className="wb-graph-header">
          <div>
            <h1 style={{ fontSize: '1.25rem' }}>Open Data Sources &amp; CC BY 4.0 Licenses (2021–2024)</h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Public GitHub Pages edition built exclusively from open-licensed Statistik Austria and Stadt Wien OGD
              datasets. All non-open commercial indicators are omitted from this publication bundle.
            </p>
          </div>
          <span className="m3-badge m3-badge--sage">100% CC BY 4.0 Verified</span>
        </div>

        <div style={{ marginTop: '0.75rem' }}>
          <InfoNote title="Required Open-Data Attribution (Creative Commons Attribution 4.0)" tone="insight">
            All datasets hosted in this application are published under{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>
            . Required citations: <strong>Datenquelle: Statistik Austria — data.statistik.gv.at / STATcube</strong> and{' '}
            <strong>Datenquelle: Stadt Wien — data.wien.gv.at</strong>. Application source code is
            licensed under CC BY-NC 4.0 (non-commercial use only).
          </InfoNote>
        </div>

        <div style={{ marginTop: '0.85rem' }}>
          <DataTable
            caption="Statistik Austria (STATcube) & Stadt Wien OGD Registry (All CC BY 4.0)"
            columns={columns}
            rows={PROVENANCE_ROWS}
            rowKey={(r) => r.dataset}
            testId="methodology-sources-table"
          />
        </div>
      </section>
    </div>
  );
}
