import type { ViennaDistrictGeometry, ViennaDistrictsGeoJSON } from '../../types/data';

export interface ProjectedBounds {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  cosLat: number;
  scale: number;
  padding: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export interface ProjectedDistrict {
  dist_num: number;
  district_name: string;
  namek: string;
  bez: string;
  area_km2: number;
  pathD: string;
  centroidXY: [number, number];
  labelXY: [number, number];
  labelSize: 'sm' | 'md';
}

export interface ProjectedEdge {
  from: number;
  to: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ViennaProjectionResult {
  bounds: ProjectedBounds;
  viewBox: string;
  districts: ProjectedDistrict[];
  byDistNum: Record<number, ProjectedDistrict>;
}

const DEFAULT_WIDTH = 800;
const DEFAULT_HEIGHT = 632;
const DEFAULT_PADDING = 24;

/**
 * Calibrated SVG-unit label offsets in the 800x632 coordinate frame
 * so compact inner-city districts (1, 4-9) remain inside their polygon
 * boundaries without colliding on desktop or 375px mobile viewports.
 */
const INNER_LABEL_OFFSETS: Partial<Record<number, readonly [number, number]>> = {
  1: [2, -1],
  4: [3, 2],
  5: [-2, 2],
  6: [-2, 0],
  7: [2, 0],
  8: [-1, -2],
  9: [1, -2],
};

function visitRings(
  geometry: ViennaDistrictGeometry,
  visitor: (ring: number[][]) => void,
): void {
  if (geometry.type === 'Polygon') {
    for (const ring of geometry.coordinates) {
      visitor(ring);
    }
  } else {
    for (const polygon of geometry.coordinates) {
      for (const ring of polygon) {
        visitor(ring);
      }
    }
  }
}

function ringToSvgPath(
  ring: number[][],
  projectPoint: (lon: number, lat: number) => [number, number],
): string {
  if (ring.length === 0) return '';
  const commands: string[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const coord = ring[i];
    if (coord.length < 2) continue;
    const [x, y] = projectPoint(coord[0], coord[1]);
    const cmd = i === 0 ? 'M' : 'L';
    commands.push(`${cmd}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  if (commands.length === 0) return '';
  commands.push('Z');
  return commands.join(' ');
}

export function geometryToSvgPath(
  geometry: ViennaDistrictGeometry,
  projectPoint: (lon: number, lat: number) => [number, number],
): string {
  const parts: string[] = [];
  visitRings(geometry, (ring) => {
    const d = ringToSvgPath(ring, projectPoint);
    if (d) parts.push(d);
  });
  return parts.join(' ');
}

export function createViennaProjection(
  geojson: ViennaDistrictsGeoJSON,
  width = DEFAULT_WIDTH,
  padding = DEFAULT_PADDING,
): ViennaProjectionResult {
  if (!geojson.features.length) {
    return {
      bounds: {
        minLon: 0,
        maxLon: 0,
        minLat: 0,
        maxLat: 0,
        cosLat: 1,
        scale: 1,
        padding,
        offsetX: padding,
        offsetY: padding,
        width,
        height: DEFAULT_HEIGHT,
      },
      viewBox: `0 0 ${width} ${DEFAULT_HEIGHT}`,
      districts: [],
      byDistNum: {},
    };
  }

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const feature of geojson.features) {
    visitRings(feature.geometry, (ring) => {
      for (const coord of ring) {
        if (coord.length < 2) continue;
        const [lon, lat] = coord;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    });
  }

  const refLatDeg = (minLat + maxLat) / 2;
  const cosLat = Math.cos((refLatDeg * Math.PI) / 180);
  const geoW = Math.max(1e-9, (maxLon - minLon) * cosLat);
  const geoH = Math.max(1e-9, maxLat - minLat);

  const innerW = Math.max(1, width - 2 * padding);
  const scale = innerW / geoW;
  const height = Math.round(geoH * scale + 2 * padding);
  const offsetX = (width - geoW * scale) / 2;
  const offsetY = (height - geoH * scale) / 2;
  const widthScale = width / DEFAULT_WIDTH;

  const projectPoint = (lon: number, lat: number): [number, number] => [
    offsetX + (lon - minLon) * cosLat * scale,
    offsetY + (maxLat - lat) * scale,
  ];

  const districts: ProjectedDistrict[] = [];
  const byDistNum: Record<number, ProjectedDistrict> = {};

  for (const feature of geojson.features) {
    const props = feature.properties;
    const [cx, cy] = projectPoint(props.centroid[0], props.centroid[1]);
    const nudge = INNER_LABEL_OFFSETS[props.dist_num];
    const labelXY: [number, number] = nudge
      ? [cx + nudge[0] * widthScale, cy + nudge[1] * widthScale]
      : [cx, cy];

    const projected: ProjectedDistrict = {
      dist_num: props.dist_num,
      district_name: props.district_name,
      namek: props.namek,
      bez: props.bez,
      area_km2: props.area_km2,
      pathD: geometryToSvgPath(feature.geometry, projectPoint),
      centroidXY: [cx, cy],
      labelXY,
      labelSize: props.area_km2 < 4.5 ? 'sm' : 'md',
    };

    districts.push(projected);
    byDistNum[props.dist_num] = projected;
  }

  return {
    bounds: {
      minLon,
      maxLon,
      minLat,
      maxLat,
      cosLat,
      scale,
      padding,
      offsetX,
      offsetY,
      width,
      height,
    },
    viewBox: `0 0 ${width} ${height}`,
    districts,
    byDistNum,
  };
}

export function buildProjectedEdges(
  edges: Array<[number, number]>,
  byDistNum: Record<number, ProjectedDistrict>,
  undirectedOnly = true,
): ProjectedEdge[] {
  const result: ProjectedEdge[] = [];
  const seen = new Set<string>();

  for (const [from, to] of edges) {
    const src = byDistNum[from];
    const dst = byDistNum[to];
    if (!src || !dst) continue;

    if (undirectedOnly) {
      const lo = Math.min(from, to);
      const hi = Math.max(from, to);
      const key = `${lo}-${hi}`;
      if (seen.has(key)) continue;
      seen.add(key);
    }

    result.push({
      from,
      to,
      x1: src.centroidXY[0],
      y1: src.centroidXY[1],
      x2: dst.centroidXY[0],
      y2: dst.centroidXY[1],
    });
  }

  return result;
}
