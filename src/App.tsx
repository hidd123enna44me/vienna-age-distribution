import { Component, type ErrorInfo, type ReactNode, useMemo, useState } from 'react';
import { useProjectData } from './hooks/useProjectData';
import { WorkbenchPage } from './pages/WorkbenchPage';
import { DistrictExplorerPage } from './pages/DistrictExplorerPage';
import { DataSourcesPage } from './pages/DataSourcesPage';
import { FiguresArchivePage } from './pages/FiguresArchivePage';
import { HistoricalCausalPage } from './pages/HistoricalCausalPage';
import { RobustnessSection } from './sections/RobustnessSection';
import { SpatialEconometricsSection } from './sections/SpatialEconometricsSection';
import { runLiveRegression, type EstimatorId } from './utils/liveRegression';
import './workbench.css';

type PageTabId =
  | 'workbench'
  | 'explorer'
  | 'robustness'
  | 'spatial'
  | 'historical'
  | 'sources'
  | 'figures';

const NAV_TABS: ReadonlyArray<{ id: PageTabId; label: string }> = [
  { id: 'workbench', label: 'Workbench' },
  { id: 'explorer', label: 'District Explorer' },
  { id: 'robustness', label: 'Robustness Suite' },
  { id: 'spatial', label: 'Spatial Econometrics' },
  { id: 'historical', label: 'Historical Causal' },
  { id: 'sources', label: 'Data & Licenses' },
  { id: 'figures', label: 'Figures Archive' },
];

const DEFAULT_VARS = [
  'share_academic',
  'avg_dwelling_size',
  'share_migration',
  'share_municipal',
  'share_mid_flat',
];

const BASELINE_5_VARS = [
  'share_academic',
  'avg_dwelling_size',
  'share_migration',
  'share_municipal',
];

class SectionErrorBoundary extends Component<
  { sectionName: string; children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.sectionName}] render error:`, error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="wb-main">
          <div className="editorial-card">
            <h3>Section Render Issue ({this.props.sectionName})</h3>
            <p style={{ color: 'var(--accent-terracotta)' }}>{this.state.error.message}</p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const { data, loading, error, reload } = useProjectData();
  const [activeTab, setActiveTab] = useState<PageTabId>('workbench');
  const [selectedVars, setSelectedVars] = useState<string[]>(DEFAULT_VARS);
  const [estimator, setEstimator] = useState<EstimatorId>('panel_fe');
  const [selectedDistrict, setSelectedDistrict] = useState<number>(1);

  const liveRegression = useMemo(() => {
    if (!data) return null;
    return runLiveRegression(data.explorer, selectedVars, estimator, data.models.psi);
  }, [data, selectedVars, estimator]);

  const baseline5Regression = useMemo(() => {
    if (!data) return null;
    return runLiveRegression(data.explorer, BASELINE_5_VARS, estimator, data.models.psi);
  }, [data, estimator]);

  if (loading) {
    return (
      <div className="loading-state" role="status" aria-live="polite">
        Loading Vienna 23-District Exploratory Workbench…
      </div>
    );
  }

  if (error || !data || !liveRegression || !baseline5Regression) {
    return (
      <div className="error-state" role="alert">
        <h1>Unable to load exploratory data</h1>
        <p>{error ?? 'Unknown data error'}</p>
        <button type="button" className="btn-editorial" onClick={reload}>
          Retry
        </button>
      </div>
    );
  }

  return (
    <div id="top">
      <header className="wb-topbar">
        <div className="wb-topbar-inner">
          <div className="wb-brand">
            <span className="wb-brand-title">Vienna Age Cohorts · Open Data Workbench</span>
            <span className="wb-brand-tag">CC BY 4.0 Open Data · 2021–2024</span>
          </div>

          <nav className="wb-nav-tabs" aria-label="Workbench Pages">
            {NAV_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`wb-nav-tab${activeTab === t.id ? ' is-active' : ''}`}
                onClick={() => setActiveTab(t.id)}
                aria-current={activeTab === t.id ? 'page' : undefined}
                data-testid={`nav-tab-${t.id}`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main>
        {activeTab === 'workbench' && (
          <SectionErrorBoundary sectionName="Workbench">
            <WorkbenchPage
              data={data}
              selectedVars={selectedVars}
              onChangeVars={setSelectedVars}
              estimator={estimator}
              onChangeEstimator={setEstimator}
              regression={liveRegression}
              baseline5Reg={baseline5Regression}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={setSelectedDistrict}
            />
          </SectionErrorBoundary>
        )}

        {activeTab === 'explorer' && (
          <SectionErrorBoundary sectionName="District Explorer">
            <DistrictExplorerPage
              data={data}
              regression={liveRegression}
              baseline5Reg={baseline5Regression}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={setSelectedDistrict}
            />
          </SectionErrorBoundary>
        )}

        {activeTab === 'robustness' && (
          <SectionErrorBoundary sectionName="Robustness Suite">
            <div className="wb-main">
              <RobustnessSection
                data={data}
                selectedVars={selectedVars}
                onChangeVars={setSelectedVars}
                selectedDistrict={selectedDistrict}
                onSelectDistrict={setSelectedDistrict}
              />
            </div>
          </SectionErrorBoundary>
        )}

        {activeTab === 'spatial' && (
          <SectionErrorBoundary sectionName="Spatial Econometrics">
            <div className="wb-main">
              <SpatialEconometricsSection
                data={data}
                selectedDistrict={selectedDistrict}
                onSelectDistrict={setSelectedDistrict}
              />
            </div>
          </SectionErrorBoundary>
        )}

        {activeTab === 'historical' && (
          <SectionErrorBoundary sectionName="Historical Causal Analysis">
            <HistoricalCausalPage
              data={data}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={setSelectedDistrict}
            />
          </SectionErrorBoundary>
        )}

        {activeTab === 'sources' && (
          <SectionErrorBoundary sectionName="Data Sources">
            <DataSourcesPage />
          </SectionErrorBoundary>
        )}

        {activeTab === 'figures' && (
          <SectionErrorBoundary sectionName="Figures Archive">
            <FiguresArchivePage />
          </SectionErrorBoundary>
        )}
      </main>

      <footer
        data-testid="open-license-footer"
        style={{
          borderTop: '1px solid var(--border-warm)',
          backgroundColor: 'var(--surface-cream)',
          padding: '0.85rem clamp(0.75rem, 1.5vw, 1.5rem)',
          fontSize: '0.78rem',
          color: 'var(--ink-secondary)',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: '0.5rem 1.25rem',
        }}
      >
        <span>
          <strong>Open Data Attribution (CC BY 4.0):</strong> Datenquelle: Statistik Austria —{' '}
          <a href="https://data.statistik.gv.at" target="_blank" rel="noreferrer">
            data.statistik.gv.at
          </a>{' '}
          / STATcube · Datenquelle: Stadt Wien —{' '}
          <a href="https://data.wien.gv.at" target="_blank" rel="noreferrer">
            data.wien.gv.at
          </a>{' '}
          (BEZIRKSGRENZEOGD).
        </span>
        <span>
          License:{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>{' '}
          (Data) · CC BY-NC 4.0 (Code, Non-Commercial)
        </span>
      </footer>
    </div>
  );
}

export default App;
