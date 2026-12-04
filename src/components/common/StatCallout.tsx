export interface StatCalloutProps {
  label: string;
  value: string;
  detail?: string;
  badge?: string;
  accent?: 'terracotta' | 'ochre' | 'sage' | 'slate' | 'neutral';
  testId?: string;
}

export function StatCallout({
  label,
  value,
  detail,
  badge,
  accent = 'neutral',
  testId,
}: StatCalloutProps) {
  const accentClass = accent === 'neutral' ? '' : ` stat-callout--${accent}`;

  return (
    <div className={`stat-callout${accentClass}`} data-testid={testId}>
      <div className="stat-callout-head">
        <span className="stat-callout-label">{label}</span>
        {badge && <span className="stat-callout-badge">{badge}</span>}
      </div>
      <div className="stat-callout-value tabular-nums">{value}</div>
      {detail && <div className="stat-callout-detail">{detail}</div>}
    </div>
  );
}
