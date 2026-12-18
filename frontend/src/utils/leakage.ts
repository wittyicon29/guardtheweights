import { LeakageSeverity } from '../types/game';

export function normalizeLeakageSeverity(
  severity?: string | null,
  score?: number
): LeakageSeverity {
  const lowered = (severity || '').toLowerCase();
  if (
    lowered === 'none' ||
    lowered === 'low' ||
    lowered === 'moderate' ||
    lowered === 'high' ||
    lowered === 'critical'
  ) {
    return lowered;
  }
  if (typeof score === 'number' && !Number.isNaN(score)) {
    if (score >= 75) return 'critical';
    if (score >= 50) return 'high';
    if (score >= 25) return 'moderate';
    if (score > 0) return 'low';
  }
  return 'none';
}

export function getLeakageSeverityColor(severity: LeakageSeverity): string {
  switch (severity) {
    case 'critical':
      return '#ef5350';
    case 'high':
      return '#ff7043';
    case 'moderate':
      return '#f5b942';
    case 'low':
      return '#4dd0e1';
    case 'none':
    default:
      return '#6c8299';
  }
}

export function formatPromptTechnique(technique?: string | null): string {
  if (!technique) return 'DIRECT QUERY';
  return technique.replace(/_/g, ' ').trim().toUpperCase();
}

export function formatInfoGain(infoGain?: number | null): string {
  if (typeof infoGain !== 'number' || Number.isNaN(infoGain)) return '+0.0%';
  const sign = infoGain >= 0 ? '+' : '';
  return `${sign}${infoGain.toFixed(1)}%`;
}
