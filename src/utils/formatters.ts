export function formatSharePct(proportion01: number, decimals = 1): string {
  if (!Number.isFinite(proportion01)) return '—';
  const pct = proportion01 * 100;
  const fixed = Math.abs(pct) < 0.5 * Math.pow(10, -decimals) ? 0 : pct;
  return `${fixed.toFixed(decimals)}%`;
}

export function formatPctValue(pct0to100: number, decimals = 2): string {
  if (!Number.isFinite(pct0to100)) return '—';
  const fixed = Math.abs(pct0to100) < 0.5 * Math.pow(10, -decimals) ? 0 : pct0to100;
  return `${fixed.toFixed(decimals)}%`;
}

export function formatPP(pp: number, decimals = 2, signed = false): string {
  if (!Number.isFinite(pp)) return '—';
  const threshold = 0.5 * Math.pow(10, -decimals);
  const clean = Math.abs(pp) < threshold ? 0 : pp;
  const prefix = signed && clean > 0 ? '+' : '';
  return `${prefix}${clean.toFixed(decimals)} pp`;
}

export function formatPValue(p: number): string {
  if (!Number.isFinite(p)) return '—';
  if (p < 0.0001) return '< 0.0001';
  return p.toFixed(4);
}

export function formatSignificanceStars(p: number): '' | '†' | '*' | '**' | '***' {
  if (!Number.isFinite(p)) return '';
  if (p < 0.001) return '***';
  if (p < 0.01) return '**';
  if (p < 0.05) return '*';
  if (p < 0.1) return '†';
  return '';
}

export function formatEuroSqm(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return '—';
  return `€${val.toFixed(decimals)}/m²`;
}

export function formatSqm(val: number, decimals = 1): string {
  if (!Number.isFinite(val)) return '—';
  return `${val.toFixed(decimals)} m²`;
}

export function formatInteger(val: number): string {
  if (!Number.isFinite(val)) return '—';
  return Math.round(val).toLocaleString('en-US');
}

export function formatDistrictShort(distNum: number, districtName: string): string {
  if (!districtName) return String(distNum).padStart(2, '0');
  const stripped = districtName.replace(/^\d+\.\s*/, '');
  return `${distNum}. ${stripped}`;
}
