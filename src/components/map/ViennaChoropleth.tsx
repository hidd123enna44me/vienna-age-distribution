import {
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import type {
  LisaClusterLabel,
  LisaClusterRow,
  ViennaDistrictsGeoJSON,
  WeightSchemeKey,
} from '../../types/data';
import { formatPValue, formatSignificanceStars } from '../../utils/formatters';
import {
  buildProjectedEdges,
  createViennaProjection,
  type ProjectedDistrict,
} from './GeoProjection';
import { MapLegend } from './MapLegend';

export type SequentialPalette = 'terracotta' | 'sage' | 'ochre' | 'slate';

export interface WeightOverlayConfig {
  scheme: WeightSchemeKey;
  label: string;
  directedLinks: number;
  undirectedPairs: number | null;
  edges: Array<[number, number]>;
  pairs?: Array<[number, number]>;
  undirectedOnly?: boolean;
}

export interface ViennaChoroplethProps {
  geojson: ViennaDistrictsGeoJSON;
  colorMode: 'sequential' | 'diverging' | 'lisa' | 'weights';
  valuesByDistrict?: Record<number, number | null | undefined>;
  lisaByDistrict?: Record<number, LisaClusterRow | undefined>;
  sequentialPalette?: SequentialPalette;
  divergingMaxAbs?: number;
  formatValue?: (val: number) => string;
  metricLabel: string;
  metricContextNote?: string;
  selectedDistrict: number | null;
  onSelectDistrict: (distNum: number) => void;
  weightOverlay?: WeightOverlayConfig | null;
  testId?: string;
}

export const SEQUENTIAL_PALETTES: Record<SequentialPalette, readonly string[]> = {
  terracotta: ['#FAF7F2', '#F0D3C8', '#D98A73', '#B85038', '#7A2E1D'],
  sage: ['#FAF7F2', '#DCE6E0', '#9BB8A8', '#4A725D', '#2D493A'],
  ochre: ['#FAF7F2', '#F7E5CA', '#EBB56D', '#D9822B', '#965312'],
  slate: ['#FAF7F2', '#DCE3EA', '#9BB0C2', '#5C768D', '#354859'],
};

export const LISA_CLUSTER_COLORS: Record<LisaClusterLabel, string> = {
  'High-High': '#B85038',
  'Low-Low': '#5C768D',
  'High-Low': '#D9822B',
  'Low-High': '#4A725D',
  'Not Significant': '#E8E1D5',
};

const LISA_ORDER: readonly LisaClusterLabel[] = [
  'High-High',
  'Low-Low',
  'High-Low',
  'Low-High',
  'Not Significant',
];

const DIVERGING_NEG = '#4A725D';
const DIVERGING_ZERO = '#FAF7F2';
const DIVERGING_POS = '#B85038';
const NEUTRAL_FILL = '#F3EEE5';
const SELECTED_WEIGHT_FILL = '#F6EAE6';
const NEIGHBOR_WEIGHT_FILL = '#FBF1E4';

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function toHex(r: number, g: number, b: number): string {
  const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

function interpolateHex(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  return toHex(r1 + (r2 - r1) * clamped, g1 + (g2 - g1) * clamped, b1 + (b2 - b1) * clamped);
}

function sampleSequentialColor(t: number, stops: readonly string[]): string {
  const clamped = Math.max(0, Math.min(1, t));
  if (stops.length === 0) return NEUTRAL_FILL;
  if (stops.length === 1) return stops[0];
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const localT = scaled - idx;
  return interpolateHex(stops[idx], stops[idx + 1], localT);
}

function pickLabelStyle(fillHex: string): { fill: string; stroke: string } {
  const [r, g, b] = parseHex(fillHex);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  if (luminance < 142) {
    return { fill: '#FAF7F2', stroke: 'rgba(36, 33, 30, 0.55)' };
  }
  return { fill: '#24211E', stroke: 'rgba(250, 247, 242, 0.85)' };
}

function defaultFormatNumber(val: number): string {
  if (!Number.isFinite(val)) return '—';
  const clean = Math.abs(val) < 0.0005 ? 0 : val;
  return clean.toFixed(3);
}

interface TooltipState {
  distNum: number;
  x: number;
  y: number;
}

export function ViennaChoropleth({
  geojson,
  colorMode,
  valuesByDistrict,
  lisaByDistrict,
  sequentialPalette = 'terracotta',
  divergingMaxAbs,
  formatValue = defaultFormatNumber,
  metricLabel,
  metricContextNote,
  selectedDistrict,
  onSelectDistrict,
  weightOverlay = null,
  testId = 'vienna-choropleth',
}: ViennaChoroplethProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const projection = useMemo(() => createViennaProjection(geojson, 800, 24), [geojson]);

  const { seqMin, seqMax, divMaxAbs } = useMemo(() => {
    const vals: number[] = [];
    if (valuesByDistrict) {
      for (const d of projection.districts) {
        const v = valuesByDistrict[d.dist_num];
        if (typeof v === 'number' && Number.isFinite(v)) {
          vals.push(v);
        }
      }
    }
    if (vals.length === 0) {
      return { seqMin: 0, seqMax: 1, divMaxAbs: 1 };
    }
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const maxAbs = divergingMaxAbs ?? Math.max(Math.abs(min), Math.abs(max), 1e-9);
    return {
      seqMin: min,
      seqMax: max,
      divMaxAbs: maxAbs > 0 ? maxAbs : 1e-9,
    };
  }, [projection.districts, valuesByDistrict, divergingMaxAbs]);

  const activeNeighbors = useMemo(() => {
    const neighbors = new Set<number>();
    if (!weightOverlay || selectedDistrict === null) return neighbors;
    for (const [from, to] of weightOverlay.edges) {
      if (from === selectedDistrict) {
        neighbors.add(to);
      }
    }
    return neighbors;
  }, [weightOverlay, selectedDistrict]);

  const projectedEdges = useMemo(() => {
    if (!weightOverlay) return [];
    const sourceEdges = weightOverlay.pairs ?? weightOverlay.edges;
    return buildProjectedEdges(
      sourceEdges,
      projection.byDistNum,
      weightOverlay.undirectedOnly ?? true,
    );
  }, [weightOverlay, projection.byDistNum]);

  const lisaCounts = useMemo(() => {
    const counts: Record<LisaClusterLabel, number> = {
      'High-High': 0,
      'Low-Low': 0,
      'High-Low': 0,
      'Low-High': 0,
      'Not Significant': 0,
    };
    if (colorMode === 'lisa' && lisaByDistrict) {
      for (const d of projection.districts) {
        const row = lisaByDistrict[d.dist_num];
        const label = row?.cluster_p05 ?? 'Not Significant';
        counts[label] += 1;
      }
    }
    return counts;
  }, [colorMode, lisaByDistrict, projection.districts]);

  const seqStops = SEQUENTIAL_PALETTES[sequentialPalette];

  const getDistrictFill = (distNum: number): string => {
    if (colorMode === 'weights') {
      if (selectedDistrict === distNum) return SELECTED_WEIGHT_FILL;
      if (activeNeighbors.has(distNum)) return NEIGHBOR_WEIGHT_FILL;
      return NEUTRAL_FILL;
    }

    if (colorMode === 'lisa') {
      const cluster = lisaByDistrict?.[distNum]?.cluster_p05 ?? 'Not Significant';
      return LISA_CLUSTER_COLORS[cluster];
    }

    const val = valuesByDistrict?.[distNum];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      return NEUTRAL_FILL;
    }

    if (colorMode === 'diverging') {
      const norm = Math.max(-1, Math.min(1, val / divMaxAbs));
      if (norm < 0) {
        return interpolateHex(DIVERGING_ZERO, DIVERGING_NEG, -norm);
      }
      return interpolateHex(DIVERGING_ZERO, DIVERGING_POS, norm);
    }

    const span = seqMax - seqMin;
    const t = span > 1e-12 ? (val - seqMin) / span : 0.5;
    return sampleSequentialColor(t, seqStops);
  };

  const clampTooltipCoords = (clientX: number, clientY: number): { x: number; y: number } => {
    const box = wrapRef.current?.getBoundingClientRect();
    if (!box) return { x: 12, y: 12 };
    const relX = clientX - box.left;
    const relY = clientY - box.top;
    return {
      x: Math.min(Math.max(relX + 12, 8), Math.max(8, box.width - 218)),
      y: Math.min(Math.max(relY - 12, 8), Math.max(8, box.height - 96)),
    };
  };

  const handleMouseMove = (distNum: number, e: MouseEvent<SVGPathElement>) => {
    const pos = clampTooltipCoords(e.clientX, e.clientY);
    setTooltip({ distNum, x: pos.x, y: pos.y });
  };

  const handleFocus = (d: ProjectedDistrict, e: FocusEvent<SVGPathElement>) => {
    const box = wrapRef.current?.getBoundingClientRect();
    const pathBox = e.currentTarget.getBoundingClientRect();
    if (box) {
      const relX = pathBox.left - box.left + pathBox.width / 2;
      const relY = pathBox.top - box.top + pathBox.height / 2;
      setTooltip({
        distNum: d.dist_num,
        x: Math.min(Math.max(relX + 10, 8), Math.max(8, box.width - 218)),
        y: Math.min(Math.max(relY - 10, 8), Math.max(8, box.height - 96)),
      });
    } else {
      setTooltip({ distNum: d.dist_num, x: 12, y: 12 });
    }
  };

  const handleKeyDown = (distNum: number, e: KeyboardEvent<SVGPathElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectDistrict(distNum);
    }
  };

  const describeValueForAria = (distNum: number): string => {
    if (colorMode === 'lisa') {
      const row = lisaByDistrict?.[distNum];
      if (!row) return 'Not Significant';
      return `${row.cluster_p05}, local I ${formatValue(row.local_I)}, p=${formatPValue(row.p_sim)}`;
    }
    if (colorMode === 'weights') {
      const degree = weightOverlay
        ? weightOverlay.edges.filter(([from]) => from === distNum).length
        : 0;
      return `${degree} spatial neighbors`;
    }
    const val = valuesByDistrict?.[distNum];
    return typeof val === 'number' && Number.isFinite(val) ? formatValue(val) : 'No data';
  };

  const selectedProjected =
    selectedDistrict !== null ? projection.byDistNum[selectedDistrict] : undefined;

  const hoveredDistrict =
    tooltip !== null ? projection.byDistNum[tooltip.distNum] : undefined;
  const hoveredLisa =
    tooltip !== null && colorMode === 'lisa' ? lisaByDistrict?.[tooltip.distNum] : undefined;
  const hoveredVal =
    tooltip !== null && (colorMode === 'sequential' || colorMode === 'diverging')
      ? valuesByDistrict?.[tooltip.distNum]
      : undefined;

  return (
    <div className="choropleth-container">
      <div
        className="map-svg-wrap"
        ref={wrapRef}
        onMouseLeave={() => setTooltip(null)}
      >
        <svg
          className="vienna-map-svg"
          viewBox={projection.viewBox}
          role="img"
          aria-label={`Vienna 23 districts choropleth: ${metricLabel}`}
          data-testid={testId}
        >
          {/* Base Choropleth Polygons */}
          <g>
            {projection.districts.map((d) => {
              const fill = getDistrictFill(d.dist_num);
              const isSelected = selectedDistrict === d.dist_num;
              return (
                <path
                  key={d.dist_num}
                  d={d.pathD}
                  fill={fill}
                  fillRule="evenodd"
                  stroke="#FAF7F2"
                  strokeWidth={1.25}
                  className="map-district-path"
                  data-testid={`district-path-${d.dist_num}`}
                  data-district={d.dist_num}
                  data-dist-num={d.dist_num}
                  data-selected={isSelected ? 'true' : 'false'}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${d.district_name}: ${describeValueForAria(d.dist_num)}`}
                  onClick={() => onSelectDistrict(d.dist_num)}
                  onKeyDown={(e) => handleKeyDown(d.dist_num, e)}
                  onMouseEnter={(e) => handleMouseMove(d.dist_num, e)}
                  onMouseMove={(e) => handleMouseMove(d.dist_num, e)}
                  onFocus={(e) => handleFocus(d, e)}
                  onBlur={() => setTooltip(null)}
                />
              );
            })}
          </g>

          {/* Selected District Outline on Top */}
          {selectedProjected && (
            <path
              d={selectedProjected.pathD}
              fill="none"
              fillRule="evenodd"
              stroke="#24211E"
              strokeWidth={2.75}
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}

          {/* Optional Spatial Weight Network Overlay */}
          {weightOverlay && (
            <g pointerEvents="none" data-testid={`${testId}-weight-overlay`}>
              {projectedEdges.map((edge) => {
                const isIncident =
                  selectedDistrict !== null &&
                  (edge.from === selectedDistrict ||
                    (weightOverlay.undirectedOnly !== false && edge.to === selectedDistrict) ||
                    (activeNeighbors.has(edge.to) && edge.from === selectedDistrict));
                return (
                  <line
                    key={`${edge.from}-${edge.to}`}
                    x1={edge.x1}
                    y1={edge.y1}
                    x2={edge.x2}
                    y2={edge.y2}
                    stroke={isIncident ? '#B85038' : '#24211E'}
                    strokeOpacity={isIncident ? 0.85 : 0.28}
                    strokeWidth={isIncident ? 2 : 1.1}
                    strokeDasharray={weightOverlay.scheme === 'knn4' ? '4 2.5' : undefined}
                  />
                );
              })}
              {projection.districts.map((d) => {
                const isCenter = selectedDistrict === d.dist_num;
                const isNeighbor = activeNeighbors.has(d.dist_num);
                return (
                  <circle
                    key={`node-${d.dist_num}`}
                    cx={d.centroidXY[0]}
                    cy={d.centroidXY[1]}
                    r={isCenter ? 4.5 : isNeighbor ? 3.8 : 2.8}
                    fill={isCenter ? '#B85038' : isNeighbor ? '#D9822B' : '#24211E'}
                    fillOpacity={isCenter || isNeighbor ? 0.95 : 0.65}
                    stroke="#FAF7F2"
                    strokeWidth={0.9}
                  />
                );
              })}
            </g>
          )}

          {/* District Numeric Labels (1-23) */}
          <g pointerEvents="none">
            {projection.districts.map((d) => {
              const fill = getDistrictFill(d.dist_num);
              const labelStyle = pickLabelStyle(fill);
              return (
                <text
                  key={`label-${d.dist_num}`}
                  x={d.labelXY[0]}
                  y={d.labelXY[1]}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={d.labelSize === 'sm' ? 9 : 11}
                  fill={labelStyle.fill}
                  stroke={labelStyle.stroke}
                  strokeWidth={2.5}
                  className="map-district-label"
                >
                  {d.dist_num}
                </text>
              );
            })}
          </g>
        </svg>

        {tooltip !== null && hoveredDistrict && (
          <div
            className="map-tooltip"
            role="status"
            style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}
            data-testid={`${testId}-tooltip`}
          >
            <div className="map-tooltip-title">{hoveredDistrict.district_name}</div>
            {colorMode === 'lisa' && hoveredLisa && (
              <div className="map-tooltip-value tabular-nums">
                <div>
                  <strong>{hoveredLisa.cluster_p05}</strong>
                  {hoveredLisa.cluster_p05 === 'Not Significant'
                    ? ` (Quad: ${hoveredLisa.quadrant})`
                    : ''}
                </div>
                <div>
                  Local I = {hoveredLisa.local_I >= 0 ? '+' : ''}
                  {hoveredLisa.local_I.toFixed(3)} · p = {formatPValue(hoveredLisa.p_sim)}
                  {formatSignificanceStars(hoveredLisa.p_sim)}
                </div>
              </div>
            )}
            {colorMode === 'weights' && weightOverlay && (
              <div className="map-tooltip-value tabular-nums">
                Outgoing / connected neighbors:{' '}
                <strong>
                  {weightOverlay.edges.filter(([from]) => from === hoveredDistrict.dist_num).length}
                </strong>
              </div>
            )}
            {(colorMode === 'sequential' || colorMode === 'diverging') && (
              <div className="map-tooltip-value tabular-nums">
                {metricLabel}:{' '}
                <strong>
                  {typeof hoveredVal === 'number' && Number.isFinite(hoveredVal)
                    ? formatValue(hoveredVal)
                    : '—'}
                </strong>
              </div>
            )}
            {metricContextNote && <div className="map-tooltip-note">{metricContextNote}</div>}
          </div>
        )}
      </div>

      {colorMode === 'sequential' && (
        <MapLegend
          mode="sequential"
          title={metricLabel}
          subtitle={metricContextNote}
          min={seqMin}
          max={seqMax}
          stops={seqStops}
          formatValue={formatValue}
          testId={`${testId}-legend`}
        />
      )}

      {colorMode === 'diverging' && (
        <MapLegend
          mode="diverging"
          title={metricLabel}
          subtitle={metricContextNote}
          maxAbs={divMaxAbs}
          negativeColor={DIVERGING_NEG}
          neutralColor={DIVERGING_ZERO}
          positiveColor={DIVERGING_POS}
          formatValue={formatValue}
          testId={`${testId}-legend`}
        />
      )}

      {colorMode === 'lisa' && (
        <MapLegend
          mode="categorical"
          title={metricLabel}
          subtitle={metricContextNote ?? 'Local Moran’s I (Queen W, 999 permutations, p < 0.05)'}
          items={LISA_ORDER.map((label) => ({
            label,
            color: LISA_CLUSTER_COLORS[label],
            count: lisaCounts[label],
          }))}
          testId={`${testId}-legend`}
        />
      )}

      {colorMode === 'weights' && weightOverlay && (
        <MapLegend
          mode="categorical"
          title={weightOverlay.label}
          subtitle={
            weightOverlay.undirectedPairs !== null
              ? `${weightOverlay.undirectedPairs} undirected pairs (${weightOverlay.directedLinks} directed links)`
              : `${weightOverlay.directedLinks} directed links`
          }
          items={[
            { label: 'Selected District', color: SELECTED_WEIGHT_FILL },
            { label: 'Active Neighbors', color: NEIGHBOR_WEIGHT_FILL },
            { label: 'Other Districts', color: NEUTRAL_FILL },
          ]}
          testId={`${testId}-legend`}
        />
      )}
    </div>
  );
}
