import { EMPTY_PROGRESS, parseProgress, type Progress } from '../core/progression/progress';

/**
 * Progress in localStorage, one entry per region. Storage can be missing or
 * throw (private windows, blocked site data), so every access is guarded and
 * the game plays on without saving.
 */

const key = (regionId: string): string => `passlane.progress.v1.${regionId}`;

export function loadProgress(regionId: string): Progress {
  try {
    const text = globalThis.localStorage?.getItem(key(regionId));
    return text ? parseProgress(JSON.parse(text)) : EMPTY_PROGRESS;
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function saveProgress(regionId: string, progress: Progress): void {
  try {
    globalThis.localStorage?.setItem(key(regionId), JSON.stringify(progress));
  } catch {
    // Not saved; the run still counts for this session.
  }
}
