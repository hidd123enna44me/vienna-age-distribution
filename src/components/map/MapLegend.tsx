export type MapLegendProps =
  | {
      mode: 'sequential';
      title: string;
      subtitle?: string;
      min: number;
      max: number;
      stops: readonly string[];
      formatValue: (v: number) => string;
      testId?: string;
    }
  | {
      mode: 'diverging';
      title: string;
      subtitle?: string;
      maxAbs: number;
      negativeColor: string;
      neutralColor: string;
      positiveColor: string;
      formatValue: (v: number) => string;
      testId?: string;
    }
  | {
      mode: 'categorical';
      title: string;
      subtitle?: string;
      items: Array<{
        label: string;
        color: string;
        count?: number;
      }>;
      testId?: string;
    };

export function MapLegend(props: MapLegendProps) {
  const testId = props.testId ?? 'map-legend';

  return (
    <div className="map-legend" data-testid={testId}>
      <div className="map-legend-header">
        <span className="map-legend-title">{props.title}</span>
        {props.subtitle && <span className="map-legend-subtitle">{props.subtitle}</span>}
      </div>

      {props.mode === 'sequential' && (
        <div>
          <div
            className="map-legend-bar"
            style={{
              background: `linear-gradient(to right, ${props.stops.join(', ')})`,
            }}
            aria-hidden="true"
          />
          <div className="map-legend-ticks tabular-nums">
            <span>{props.formatValue(props.min)}</span>
            <span>{props.formatValue((props.min + props.max) / 2)}</span>
            <span>{props.formatValue(props.max)}</span>
          </div>
        </div>
      )}

      {props.mode === 'diverging' && (
        <div>
          <div
            className="map-legend-bar"
            style={{
              background: `linear-gradient(to right, ${props.negativeColor}, ${props.neutralColor} 50%, ${props.positiveColor})`,
            }}
            aria-hidden="true"
          />
          <div className="map-legend-ticks tabular-nums">
            <span>{props.formatValue(-props.maxAbs)}</span>
            <span>{props.formatValue(0)}</span>
            <span>{props.formatValue(props.maxAbs)}</span>
          </div>
        </div>
      )}

      {props.mode === 'categorical' && (
        <ul className="map-legend-swatches" aria-label={`${props.title} categories`}>
          {props.items.map((item) => (
            <li key={item.label} className="map-legend-swatch-item">
              <span
                className="map-legend-swatch-box"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span className="map-legend-swatch-label">{item.label}</span>
              {item.count !== undefined && (
                <span className="map-legend-swatch-count tabular-nums">({item.count})</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
