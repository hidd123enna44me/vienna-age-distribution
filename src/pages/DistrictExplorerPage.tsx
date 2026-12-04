import { useMemo, useState } from 'react';
import type { ProjectData } from '../hooks/useProjectData';
import type { CohortKey } from '../types/data';
import { COHORT_META } from '../utils/codaMath';
import {
  formatDistrictShort,
  formatInteger,
  formatPP,
  formatSharePct,
  formatSqm,
} from '../utils/formatters';
import type { LiveRegressionResult } from '../utils/liveRegression';
import { DataTable, StatCallout, type DataTableColumn } from '../components/common';
import { ViennaChoropleth } from '../components/map';

export interface DistrictExplorerPageProps {
  data: ProjectData;
  regression: LiveRegressionResult;
  baseline5Reg: LiveRegressionResult;
  selectedDistrict: number;
  onSelectDistrict: (distNum: number) => void;
}

export function DistrictExplorerPage({
  data,
  regression,
  baseline5Reg,
  selectedDistrict,
  onSelectDistrict,
}: DistrictExplorerPageProps) {
  const [mapMetric, setMapMetric] = useState<string>('mae');

  const activePredRow = useMemo(
    () =>
      regression.districtPredictions.find((r) => r.dist_num === selectedDistrict) ??
      regression.districtPredictions[0],
    [regression.districtPredictions, selectedDistrict],
  );

  const activeBase5Row = useMemo(
    () =>
      baseline5Reg.districtPredictions.find((r) => r.dist_num === selectedDistrict) ??
      baseline5Reg.districtPredictions[0],
    [baseline5Reg.districtPredictions, selectedDistrict],
  );

  const activeExplorerDist = useMemo(
    () =>
      data.explorer.districts.find((d) => d.dist_num === selectedDistrict) ??
      data.explorer.districts[0],
    [data.explorer.districts, selectedDistrict],
  );

  const maeRank = useMemo(() => {
    const sorted = [...regression.districtPredictions].sort((a, b) => a.maePP - b.maePP);
    return sorted.findIndex((r) => r.dist_num === selectedDistrict) + 1;
  }, [regression.districtPredictions, selectedDistrict]);

  const mapValues = useMemo(() => {
    const out: Record<number, number> = {};
    for (const r of regression.districtPredictions) {
      const distRow = data.explorer.districts.find((d) => d.dist_num === r.dist_num);
      if (mapMetric === 'mae') {
        out[r.dist_num] = r.maePP;
      } else if (mapMetric === 'cooks_d') {
        out[r.dist_num] = r.cooksD;
      } else if (mapMetric.startsWith('res:')) {
        const ck = mapMetric.slice(4) as CohortKey;
        out[r.dist_num] = r.residualPP[ck];
      } else if (mapMetric.startsWith('obs:')) {
        const ck = mapMetric.slice(4) as CohortKey;
        out[r.dist_num] = r.observed[ck] * 100;
      } else if (distRow) {
        const raw = Number(distRow[mapMetric] ?? 0);
        out[r.dist_num] = mapMetric === 'avg_dwelling_size' ? raw : raw * 100;
      }
    }
    return out;
  }, [data.explorer.districts, mapMetric, regression.districtPredictions]);

  const isDiverging = mapMetric.startsWith('res:');

  const tableRows = useMemo(() => {
    return regression.districtPredictions.map((r) => {
      const b5 = baseline5Reg.districtPredictions.find((b) => b.dist_num === r.dist_num);
      const ex = data.explorer.districts.find((d) => d.dist_num === r.dist_num);
      return {
        ...r,
        base5Mae: b5?.maePP ?? 0,
        maeLift: (b5?.maePP ?? 0) - r.maePP,
        pre1919: Number(ex?.cp_pre1919 ?? 0),
        postwar4560: Number(ex?.cp_1945_1960 ?? 0),
        ownerTotal: Number(ex?.ten_owner_total ?? 0),
      };
    });
  }, [baseline5Reg.districtPredictions, data.explorer.districts, regression.districtPredictions]);

  const columns: DataTableColumn<(typeof tableRows)[number]>[] = useMemo(
    () => [
      {
        key: 'district_name',
        header: 'District',
        sortValue: (r) => r.dist_num,
        render: (r) => <strong>{r.district_name}</strong>,
      },
      {
        key: 'maePP',
        header: 'Live Model MAE',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.maePP,
        render: (r) => <strong>{formatPP(r.maePP, 2)}</strong>,
      },
      {
        key: 'maeLift',
        header: 'Error Reduction vs. 5-Var',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.maeLift,
        render: (r) => (
          <strong style={{ color: r.maeLift >= 0 ? 'var(--accent-sage)' : 'var(--accent-terracotta)' }}>
            {r.maeLift >= 0 ? `−${r.maeLift.toFixed(2)} pp` : `+${Math.abs(r.maeLift).toFixed(2)} pp`}
          </strong>
        ),
      },
      {
        key: 'cooksD',
        header: "Cook's D",
        align: 'right',
        numeric: true,
        sortValue: (r) => r.cooksD,
        render: (r) => r.cooksD.toFixed(3),
      },
      ...COHORT_META.map((c): DataTableColumn<(typeof tableRows)[number]> => ({
        key: `res_${c.key}`,
        header: `Resid. ${c.shortLabel}`,
        align: 'right',
        numeric: true,
        sortValue: (r) => Math.abs(r.residualPP[c.key]),
        render: (r) => {
          const val = r.residualPP[c.key];
          return (
            <span style={{ color: Math.abs(val) > 1.5 ? 'var(--accent-terracotta)' : undefined }}>
              {val >= 0 ? '+' : ''}
              {val.toFixed(2)} pp
            </span>
          );
        },
      })),
      {
        key: 'postwar4560',
        header: '1945–60 Stock',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.postwar4560,
        render: (r) => formatSharePct(r.postwar4560, 1),
      },
      {
        key: 'ownerTotal',
        header: 'Owner Tenure',
        align: 'right',
        numeric: true,
        sortValue: (r) => r.ownerTotal,
        render: (r) => formatSharePct(r.ownerTotal, 1),
      },
    ],
    [],
  );

  return (
    <div className="wb-main" data-testid="district-explorer-page">
      <div className="wb-graph-card">
        <div className="wb-graph-header">
          <div>
            <h1 style={{ fontSize: '1.25rem' }}>
              23-District Explorer — Live Model Explanatory Fit &amp; Residuals
            </h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
              Inspect how well the active Workbench specification ({regression.predictorKeys.length}{' '}
              predictors, R² = {regression.overallR2Pct.toFixed(2)}%) explains each Vienna district.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <label htmlFor="exp-dist-select" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              District:
            </label>
            <select
              id="exp-dist-select"
              className="m3-select"
              value={selectedDistrict}
              onChange={(e) => onSelectDistrict(Number(e.target.value))}
            >
              {data.explorer.districts.map((d) => (
                <option key={d.dist_num} value={d.dist_num}>
                  {d.district_name}
                </option>
              ))}
            </select>
            <label htmlFor="exp-map-metric" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              Map Layer:
            </label>
            <select
              id="exp-map-metric"
              className="m3-select"
              value={mapMetric}
              onChange={(e) => setMapMetric(e.target.value)}
            >
              <optgroup label="Model Explanatory Accuracy">
                <option value="mae">Live District MAE (pp)</option>
                <option value="cooks_d">Cook&apos;s D Leverage</option>
                {COHORT_META.map((c) => (
                  <option key={`res:${c.key}`} value={`res:${c.key}`}>
                    Residual: {c.label} (pp)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Observed Age Cohorts & Key Predictors">
                {COHORT_META.map((c) => (
                  <option key={`obs:${c.key}`} value={`obs:${c.key}`}>
                    Observed {c.label} (%)
                  </option>
                ))}
                <option value="cp_1945_1960">Construction Era: 1945–1960 (%)</option>
                <option value="cp_pre1919">Construction Era: Pre-1919 (%)</option>
                <option value="ten_owner_total">Tenure: Owner-Occupied Total (%)</option>
                <option value="share_mid_flat">Mid-Sized Flats 60–110 m² (%)</option>
              </optgroup>
            </select>
          </div>
        </div>

        <div className="grid-explorer">
          <div>
            <ViennaChoropleth
              geojson={data.geojson}
              colorMode={isDiverging ? 'diverging' : 'sequential'}
              sequentialPalette="terracotta"
              valuesByDistrict={mapValues}
              formatValue={(v) =>
                mapMetric === 'cooks_d'
                  ? v.toFixed(3)
                  : isDiverging
                    ? `${v >= 0 ? '+' : ''}${v.toFixed(2)} pp`
                    : mapMetric === 'mae'
                      ? `${v.toFixed(2)} pp`
                      : `${v.toFixed(1)}%`
              }
              metricLabel={mapMetric}
              selectedDistrict={selectedDistrict}
              onSelectDistrict={onSelectDistrict}
              testId="district-explorer-map"
            />
          </div>

          {/* Right Panel: Explanatory Power Inspector */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="grid-kpi">
              <StatCallout
                label={formatDistrictShort(activePredRow.dist_num, activePredRow.district_name)}
                value={`${formatPP(activePredRow.maePP, 2)} MAE`}
                detail={`Rank #${maeRank}/23 best explained · 5-Var MAE: ${formatPP(activeBase5Row.maePP, 2)}`}
                badge={activePredRow.maePP <= activeBase5Row.maePP ? 'Improved Fit' : 'Higher Resid.'}
                accent="sage"
              />
              <StatCallout
                label="Cook's D Leverage"
                value={activePredRow.cooksD.toFixed(3)}
                detail={`Pop: ${formatInteger(activePredRow.age_total)} · Mean Size ${formatSqm(Number(activeExplorerDist.avg_dwelling_size ?? 0), 1)}`}
                badge={activePredRow.cooksD > 4 / 23 ? 'High Leverage' : 'Within 4/23'}
                accent={activePredRow.cooksD > 4 / 23 ? 'terracotta' : 'slate'}
              />
            </div>

            <div className="editorial-card">
              <h3 style={{ fontSize: '0.98rem', marginBottom: '0.6rem' }}>
                Observed vs. Live Predicted Cohorts &amp; Residuals
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {COHORT_META.map((c) => {
                  const obs = activePredRow.observed[c.key] * 100;
                  const pred = activePredRow.predicted[c.key] * 100;
                  const res = activePredRow.residualPP[c.key];
                  return (
                    <div
                      key={c.key}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '125px 1fr 165px',
                        alignItems: 'center',
                        gap: '0.6rem',
                        fontSize: '0.82rem',
                      }}
                    >
                      <strong>{c.shortLabel}</strong>
                      <div
                        style={{
                          position: 'relative',
                          height: '12px',
                          backgroundColor: 'var(--surface-cream)',
                          borderRadius: '4px',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${Math.min(100, obs * 2.1)}%`,
                            height: '100%',
                            backgroundColor: c.color,
                            opacity: 0.85,
                          }}
                        />
                        <div
                          style={{
                            position: 'absolute',
                            top: 0,
                            bottom: 0,
                            left: `${Math.min(99, pred * 2.1)}%`,
                            width: '2.5px',
                            backgroundColor: '#24211E',
                          }}
                          title={`Predicted: ${pred.toFixed(2)}%`}
                        />
                      </div>
                      <span className="tabular-nums" style={{ textAlign: 'right' }}>
                        {obs.toFixed(1)}% vs {pred.toFixed(1)}% ({res >= 0 ? '+' : ''}
                        {res.toFixed(2)})
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="editorial-card">
              <h3 style={{ fontSize: '0.98rem', marginBottom: '0.55rem' }}>
                Socio-Spatial &amp; New Building Profile (4-Yr Mean)
              </h3>
              <div
                className="tabular-nums"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '0.45rem',
                  fontSize: '0.8rem',
                }}
              >
                <div>Academic: <strong>{formatSharePct(Number(activeExplorerDist.share_academic ?? 0), 2)}</strong></div>
                <div>Mean Size: <strong>{formatSqm(Number(activeExplorerDist.avg_dwelling_size ?? 0), 2)}</strong></div>
                <div>Mid 60–110m²: <strong>{formatSharePct(Number(activeExplorerDist.share_mid_flat ?? 0), 2)}</strong></div>
                <div>Pre-1919 Build: <strong>{formatSharePct(Number(activeExplorerDist.cp_pre1919 ?? 0), 2)}</strong></div>
                <div>1945–60 Build: <strong>{formatSharePct(Number(activeExplorerDist.cp_1945_1960 ?? 0), 2)}</strong></div>
                <div>2001+ Build: <strong>{formatSharePct(Number(activeExplorerDist.cp_recent_01p ?? 0), 2)}</strong></div>
                <div>Owner Total: <strong>{formatSharePct(Number(activeExplorerDist.ten_owner_total ?? 0), 2)}</strong></div>
                <div>Main Tenancy: <strong>{formatSharePct(Number(activeExplorerDist.ten_main_rent ?? 0), 2)}</strong></div>
                <div>Municipal: <strong>{formatSharePct(Number(activeExplorerDist.share_municipal ?? 0), 2)}</strong></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <section className="editorial-card">
        <DataTable
          caption="All 23 Districts: Live Explanatory Accuracy (MAE), Error Reduction vs. 5-Var Baseline, Residuals & New Housing Indicators"
          columns={columns}
          rows={tableRows}
          rowKey={(r) => r.dist_num}
          selectedKey={selectedDistrict}
          onRowClick={(r) => onSelectDistrict(r.dist_num)}
          initialSortKey="maePP"
          initialSortDir="asc"
          testId="district-explanatory-table"
        />
      </section>
    </div>
  );
}
