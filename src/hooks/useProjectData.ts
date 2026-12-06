import { useCallback, useEffect, useState } from 'react';
import type {
  DistrictSummary,
  ExplorerPanelDataset,
  HistoricalAgeDataset,
  ModelsSummary,
  PanelDataset,
  RobustnessSuite,
  SpatialEconometrics,
  ViennaDistrictsGeoJSON,
} from '../types/data';

export interface ProjectData {
  geojson: ViennaDistrictsGeoJSON;
  districts: DistrictSummary[];
  panel: PanelDataset;
  models: ModelsSummary;
  robustness: RobustnessSuite;
  spatial: SpatialEconometrics;
  explorer: ExplorerPanelDataset;
  historical: HistoricalAgeDataset;
}

let cachedDataPromise: Promise<ProjectData> | null = null;

async function fetchJsonAsset<T>(base: string, filename: string): Promise<T> {
  const url = `${base}data/${filename}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load ${filename}: HTTP ${res.status} (${res.statusText})`);
  }
  try {
    return (await res.json()) as T;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse JSON for ${filename}: ${msg}`);
  }
}

function loadAllProjectData(forceReload = false): Promise<ProjectData> {
  if (!cachedDataPromise || forceReload) {
    const rawBase = import.meta.env.BASE_URL || './';
    const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
    cachedDataPromise = Promise.all([
      fetchJsonAsset<ViennaDistrictsGeoJSON>(base, 'vienna_districts.geojson'),
      fetchJsonAsset<DistrictSummary[]>(base, 'districts_summary.json'),
      fetchJsonAsset<PanelDataset>(base, 'panel_2021_2024.json'),
      fetchJsonAsset<ModelsSummary>(base, 'models_summary.json'),
      fetchJsonAsset<RobustnessSuite>(base, 'robustness_suite.json'),
      fetchJsonAsset<SpatialEconometrics>(base, 'spatial_econometrics.json'),
      fetchJsonAsset<ExplorerPanelDataset>(base, 'explorer_panel.json'),
      fetchJsonAsset<HistoricalAgeDataset>(base, 'historical_age_1991_2024.json'),
    ]).then(([geojson, districts, panel, models, robustness, spatial, explorer, historical]) => ({
      geojson,
      districts,
      panel,
      models,
      robustness,
      spatial,
      explorer,
      historical,
    }));
  }
  return cachedDataPromise;
}

export function useProjectData(): {
  data: ProjectData | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
} {
  const [data, setData] = useState<ProjectData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const reload = useCallback(() => {
    cachedDataPromise = null;
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    loadAllProjectData(reloadTick > 0)
      .then((loaded) => {
        if (active) {
          setData(loaded);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          cachedDataPromise = null;
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [reloadTick]);

  return { data, loading, error, reload };
}
