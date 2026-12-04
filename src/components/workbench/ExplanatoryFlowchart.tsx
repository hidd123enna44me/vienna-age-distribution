import { useState } from 'react';
import { COHORT_META } from '../../utils/codaMath';
import type { LiveRegressionResult } from '../../utils/liveRegression';

const PALETTE_CYCLE = [
  '#B85038',
  '#4A725D',
  '#D9822B',
  '#5C768D',
  '#7A543E',
  '#6E8A58',
  '#C26D4A',
  '#46637A',
];

export interface ExplanatoryFlowchartProps {
  regression: LiveRegressionResult;
}

export function ExplanatoryFlowchart({ regression }: ExplanatoryFlowchartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const vd = regression.varianceDecomposition;
  const W = 1120;
  const H = 460;
  const xLeft = 230;
  const nodeW = 20;
  const xMid = 550;
  const xRight = 870;

  // Guard empty selection
  if (vd.length === 0) {
    return (
      <div className="wb-warn-banner">
        Select at least one variable above to display the explanatory power Sankey flowchart.
      </div>
    );
  }

  const topPad = 36;
  const botPad = 32;
  const usableH = H - topPad - botPad;

  // Left nodes: predictors sized by Shapley share (min thickness so labels don't collide)
  const totalShap = Math.max(
    1e-6,
    vd.reduce((s, r) => s + Math.max(2, r.shapleySharePct), 0),
  );
  const gapL = 8;
  const availL = usableH - gapL * (vd.length - 1);
  let curYL = topPad;
  const leftNodes = vd.map((r, idx) => {
    const h = Math.max(18, (Math.max(2, r.shapleySharePct) / totalShap) * availL);
    const node = {
      key: r.predictorKey,
      label: r.shortLabel,
      shapPct: r.shapleySharePct,
      uniquePct: r.uniqueDeltaR2Pct,
      overlapPct: Math.max(0, r.sharedOverlapR2Pct),
      color: PALETTE_CYCLE[idx % PALETTE_CYCLE.length],
      y: curYL,
      h,
      cy: curYL + h / 2,
      row: r,
    };
    curYL += h + gapL;
    return node;
  });

  // Middle pillar: Explained Unique + Shared/Overlap + YearFE/Unexplained
  const uniqueSum = Math.max(0, regression.totalUniqueSumPct);
  const overlapSum = Math.max(0, regression.overallR2Pct - uniqueSum);
  const residualSum = Math.max(0, 100 - regression.overallR2Pct);

  const midDefs = [
    {
      key: 'mid-unique',
      title: `Unique Direct R²`,
      pct: uniqueSum,
      color: '#4A725D',
    },
    {
      key: 'mid-overlap',
      title: `Shared / Overlap`,
      pct: overlapSum,
      color: '#D9822B',
    },
    {
      key: 'mid-resid',
      title: `Unexplained`,
      pct: residualSum,
      color: '#C9BFAE',
    },
  ];
  const gapM = 14;
  const availM = usableH - gapM * 2;
  const sumM = Math.max(1, midDefs.reduce((s, m) => s + Math.max(4, m.pct), 0));
  let curYM = topPad;
  const midNodes = midDefs.map((m) => {
    const h = Math.max(28, (Math.max(4, m.pct) / sumM) * availM);
    const node = { ...m, y: curYM, h, cy: curYM + h / 2 };
    curYM += h + gapM;
    return node;
  });

  // Right nodes: 5 Age Cohorts sized by equal visual weight + indicator of cohort R²
  const gapR = 12;
  const availR = usableH - gapR * 4;
  const totalCohortR2 = Math.max(
    1,
    COHORT_META.reduce((s, c) => s + Math.max(10, regression.cohortMetrics[c.key].r2Pct), 0),
  );
  let curYR = topPad;
  const rightNodes = COHORT_META.map((c) => {
    const r2Val = regression.cohortMetrics[c.key].r2Pct;
    const h = Math.max(38, (Math.max(10, r2Val) / totalCohortR2) * availR);
    const node = {
      key: c.key,
      label: c.label,
      r2Pct: r2Val,
      maePP: regression.cohortMetrics[c.key].maePP,
      color: c.color,
      y: curYR,
      h,
      cy: curYR + h / 2,
    };
    curYR += h + gapR;
    return node;
  });

  // Bezier ribbon helper
  const curvePath = (x1: number, y1a: number, y1b: number, x2: number, y2a: number, y2b: number) => {
    const cx = (x1 + x2) / 2;
    return `M ${x1} ${y1a} C ${cx} ${y1a}, ${cx} ${y2a}, ${x2} ${y2a} L ${x2} ${y2b} C ${cx} ${y2b}, ${cx} ${y1b}, ${x1} ${y1b} Z`;
  };

  // Compute Left -> Mid stacked slots
  const midUnique = midNodes[0];
  const midOverlap = midNodes[1];
  let uCursor = midUnique.y;
  let oCursor = midOverlap.y;
  const sumLeftUnique = Math.max(0.01, leftNodes.reduce((s, n) => s + Math.max(0.5, n.uniquePct), 0));
  const sumLeftOverlap = Math.max(0.01, leftNodes.reduce((s, n) => s + Math.max(0.5, n.overlapPct), 0));

  const leftToMidRibbons = leftNodes.flatMap((ln) => {
    const uShareH = (Math.max(0.5, ln.uniquePct) / sumLeftUnique) * midUnique.h;
    const oShareH = (Math.max(0.5, ln.overlapPct) / sumLeftOverlap) * midOverlap.h;
    const splitProp = ln.uniquePct / Math.max(0.01, ln.uniquePct + ln.overlapPct);
    const lnSplitY = ln.y + ln.h * splitProp;

    const rUnique = {
      id: `lm-u-${ln.key}`,
      predKey: ln.key,
      d: curvePath(xLeft + nodeW, ln.y, lnSplitY, xMid, uCursor, uCursor + uShareH),
      color: ln.color,
      title: `${ln.label} → Unique ΔR²: ${ln.uniquePct.toFixed(1)}%`,
    };
    uCursor += uShareH;

    const rOverlap = {
      id: `lm-o-${ln.key}`,
      predKey: ln.key,
      d: curvePath(xLeft + nodeW, lnSplitY, ln.y + ln.h, xMid, oCursor, oCursor + oShareH),
      color: ln.color,
      title: `${ln.label} → Shared Overlap: ${ln.overlapPct.toFixed(1)}%`,
    };
    oCursor += oShareH;
    return [rUnique, rOverlap];
  });

  // Compute Mid Explained (Unique + Overlap combined) -> Right Age Cohorts
  const explainedStartY = midUnique.y;
  const explainedEndY = midOverlap.y + midOverlap.h;
  const explainedH = explainedEndY - explainedStartY;
  let expCursor = explainedStartY;

  const midToRightRibbons = rightNodes.map((rn) => {
    const slotH = (Math.max(10, rn.r2Pct) / totalCohortR2) * explainedH;
    const ribbon = {
      id: `mr-${rn.key}`,
      cohortKey: rn.key,
      d: curvePath(xMid + nodeW, expCursor, expCursor + slotH, xRight, rn.y, rn.y + rn.h),
      color: rn.color,
      title: `Explained Flow → ${rn.label}: Cohort R² = ${rn.r2Pct.toFixed(1)}% (MAE ${rn.maePP.toFixed(2)} pp)`,
    };
    expCursor += slotH;
    return ribbon;
  });

  return (
    <div className="wb-svg-stage" data-testid="workbench-sankey-flowchart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Live Sankey flowchart of explanatory power from selected variables through unique and shared variance into the 5 demographic age cohorts"
      >
        {/* Column Headers */}
        <text x={xLeft + nodeW / 2} y={18} textAnchor="end" fontSize={12} fontWeight={700} fill="#433D37">
          Selected Predictors (Shapley / LMG %)
        </text>
        <text x={xMid + nodeW / 2} y={18} textAnchor="middle" fontSize={12} fontWeight={700} fill="#433D37">
          Explanatory Variance Partition (100%)
        </text>
        <text x={xRight} y={18} textAnchor="start" fontSize={12} fontWeight={700} fill="#433D37">
          Age Cohort Targets (Live R²)
        </text>

        {/* Ribbons Left -> Mid */}
        {leftToMidRibbons.map((r) => {
          const isDim = hoveredKey !== null && hoveredKey !== r.predKey;
          return (
            <path
              key={r.id}
              d={r.d}
              fill={r.color}
              fillOpacity={isDim ? 0.12 : 0.36}
              stroke="none"
              style={{ transition: 'fill-opacity 0.15s ease' }}
              onMouseEnter={() => setHoveredKey(r.predKey)}
              onMouseLeave={() => setHoveredKey(null)}
            >
              <title>{r.title}</title>
            </path>
          );
        })}

        {/* Ribbons Mid -> Right */}
        {midToRightRibbons.map((r) => (
          <path
            key={r.id}
            d={r.d}
            fill={r.color}
            fillOpacity={hoveredKey !== null ? 0.18 : 0.32}
            stroke="none"
          >
            <title>{r.title}</title>
          </path>
        ))}

        {/* Left Nodes */}
        {leftNodes.map((ln) => (
          <g
            key={ln.key}
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => setHoveredKey(ln.key)}
            onMouseLeave={() => setHoveredKey(null)}
          >
            <rect x={xLeft} y={ln.y} width={nodeW} height={ln.h} rx={3} fill={ln.color} />
            <text
              x={xLeft - 10}
              y={ln.cy - 2}
              textAnchor="end"
              className="wb-sankey-node-label"
            >
              {ln.label}
            </text>
            <text
              x={xLeft - 10}
              y={ln.cy + 12}
              textAnchor="end"
              fontSize={10.5}
              fill="#6E665D"
              className="tabular-nums"
            >
              {ln.shapPct.toFixed(1)}% LMG · {ln.uniquePct.toFixed(1)} pp uniq.
            </text>
          </g>
        ))}

        {/* Middle Partition Nodes */}
        {midNodes.map((mn) => (
          <g key={mn.key}>
            <rect x={xMid} y={mn.y} width={nodeW} height={mn.h} rx={3} fill={mn.color} />
            <text
              x={xMid + nodeW / 2}
              y={mn.cy - 2}
              textAnchor="middle"
              fontSize={11.5}
              fontWeight={700}
              fill="#24211E"
            >
              {mn.title}
            </text>
            <text
              x={xMid + nodeW / 2}
              y={mn.cy + 13}
              textAnchor="middle"
              fontSize={11}
              fontWeight={700}
              fill="#433D37"
              className="tabular-nums"
            >
              {mn.pct.toFixed(2)}%
            </text>
          </g>
        ))}

        {/* Right Cohort Nodes */}
        {rightNodes.map((rn) => (
          <g key={rn.key}>
            <rect x={xRight} y={rn.y} width={nodeW} height={rn.h} rx={3} fill={rn.color} />
            <text
              x={xRight + nodeW + 10}
              y={rn.cy - 2}
              textAnchor="start"
              className="wb-sankey-node-label"
            >
              {rn.label}
            </text>
            <text
              x={xRight + nodeW + 10}
              y={rn.cy + 13}
              textAnchor="start"
              fontSize={11}
              fill="#6E665D"
              className="tabular-nums"
            >
              R² = {rn.r2Pct.toFixed(1)}% · MAE {rn.maePP.toFixed(2)} pp
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
