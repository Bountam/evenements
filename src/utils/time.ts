export const PENALTY_STEP_MS = 10_000;
export const MIN_VALID_TIME_MS = 10;

// Saisie manuelle d'un temps : « MM:SS.cc », « MM:SS » ou un nombre de secondes
export function parseTimeInputToMs(input: string): number | null {
  const clean = input.trim();
  if (!clean) return null;

  // Format MM:SS.cc ou MM:SS
  if (clean.includes(':')) {
    const [minPart, secPart] = clean.split(':');
    const minutes = parseInt(minPart, 10);
    const secondsFloat = parseFloat(secPart.replace(',', '.'));
    if (isNaN(minutes) || isNaN(secondsFloat) || minutes < 0 || secondsFloat < 0) return null;
    return Math.round((minutes * 60 + secondsFloat) * 1000);
  }

  // Format secondes (ex: "45.5" ou "82")
  const secondsOnly = parseFloat(clean.replace(',', '.'));
  if (!isNaN(secondsOnly) && secondsOnly > 0) {
    return Math.round(secondsOnly * 1000);
  }

  return null;
}

export function clampValidTimeMs(ms: number): number {
  return Math.max(MIN_VALID_TIME_MS, Math.round(ms));
}

export function getParticipantPenaltyMs(p: { extraData?: Record<string, any> }): number {
  return typeof p.extraData?.penaltyMs === 'number' ? p.extraData.penaltyMs : 0;
}

export function formatPenaltyLabel(penaltyMs: number): string {
  if (!penaltyMs) return '';
  const sec = Math.round(penaltyMs / 1000);
  if (sec === 0) return '';
  return sec > 0 ? `+${sec} s` : `${sec} s`;
}
