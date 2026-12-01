/** Severity scale, most severe first. */
export const SEVERITIES = Object.freeze(['critical', 'high', 'medium', 'low', 'info']);

export const SEVERITY_LABELS = Object.freeze({
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Informational'
});

/** 0 is the most severe. Unknown values sort after every known one. */
export function severityRank(severity) {
  const index = SEVERITIES.indexOf(severity);
  return index === -1 ? SEVERITIES.length : index;
}

export function compareSeverity(a, b) {
  return severityRank(a) - severityRank(b);
}

export function severityLabel(severity) {
  return SEVERITY_LABELS[severity] ?? 'Unknown';
}
