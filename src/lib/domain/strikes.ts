export type StrikeAction = 'warn' | 'suspend3' | 'suspend30' | 'ban';

/** Warning, then 3-day suspension, then 30-day suspension, then permanent ban. Mirrors apply_strike. */
export function ladderAction(priorNormalStrikes: number): StrikeAction {
  return (['warn', 'suspend3', 'suspend30'] as const)[priorNormalStrikes] ?? 'ban';
}

export const REPORT_REASONS = [
  { id: 'harassment', label: 'Harassment or abuse', severity: 'normal' },
  { id: 'sexual_content', label: 'Sexual or inappropriate messages', severity: 'normal' },
  { id: 'asking_contact', label: 'Asking for contact details or my identity', severity: 'normal' },
  { id: 'fake_gender', label: 'Seems to be lying about who they are', severity: 'normal' },
  { id: 'threats', label: 'Threats or blackmail', severity: 'high' },
  { id: 'stalking', label: 'Stalking or sharing my identity', severity: 'high' },
  { id: 'other', label: 'Something else', severity: 'normal' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['id'];
export const reasonSeverity = (id: string): 'normal' | 'high' =>
  REPORT_REASONS.find((r) => r.id === id)?.severity ?? 'normal';
