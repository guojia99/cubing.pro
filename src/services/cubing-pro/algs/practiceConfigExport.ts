import { exportHistory, importHistory, normalizeHistory } from './formulaPracticeHistoryDb';
import { ClientMessageError, clientErrorMessage } from '../clientError';
import { readStoredLocale } from '@/i18n';
import { translateShared } from '@/i18n/messages/shared';
import { REMOVE_INITIAL_AUF_KEY } from '@/views/Algs/utils/storage';
import {
  DEFAULT_PUZZLE_PREFERENCES,
  PUZZLE_PREFERENCES_KEY,
  normalizePuzzlePreferences,
  notifyPuzzlePreferencesChanged,
  type PuzzlePreferences,
} from '@/components/puzzles/preferences';

const PREFIX_PROFICIENCY = 'algs:formula_practice_proficiency:';
const PREFIX_CONFIG = 'algs:formula_practice_config:';
const PREFIX_SELECTION = 'algs:formula_practice_selection:';
const PREFIX_RANDOM_PICK = 'algs:formula_random_pick:';
const PREFIX_CUSTOM = 'algs_custom_';
const KEY_DAILY_PICK = 'algs:daily_random_pick';
const KEY_CUSTOM_FORMULAS = 'algs_custom_formulas';

export interface PracticeConfigExport {
  version: 1 | 2;
  exportedAt: string;
  proficiency: Record<string, unknown>;
  config: Record<string, unknown>;
  selection: Record<string, unknown>;
  formulaRandomPick: Record<string, Array<{ setName: string; groupName: string; algName: string }>>;
  formulaPracticeHistory: Record<string, unknown>;
  dailyRandomPick?: unknown;
  /** Compatibility with the old single-key backup. */
  customFormulas?: Record<string, string[]>;
  /** Values keyed by the suffix of the actual algs_custom_ localStorage keys. */
  customAlgs?: Record<string, unknown>;
  /** Optional in version 2; older backups leave current preferences untouched. */
  puzzlePreferences?: PuzzlePreferences;
  removeInitialAuf?: boolean;
}

function parseValue(raw: string): unknown {
  try { return JSON.parse(raw); } catch { return raw; }
}

function collectByPrefix(prefix: string): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null);
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(prefix)) {
      const raw = localStorage.getItem(key);
      if (raw !== null) result[key.slice(prefix.length)] = parseValue(raw);
    }
  }
  return result;
}

/** Rejects if either storage backend cannot be read; never emits an incomplete backup. */
export async function exportPracticeConfig(): Promise<PracticeConfigExport> {
  const formulaPracticeHistory = await exportHistory();
  const daily = localStorage.getItem(KEY_DAILY_PICK);
  const custom = localStorage.getItem(KEY_CUSTOM_FORMULAS);
  // Read storage directly: the UI reader intentionally tolerates read errors,
  // whereas a backup must reject rather than silently export defaults.
  const preferences = localStorage.getItem(PUZZLE_PREFERENCES_KEY);
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    proficiency: collectByPrefix(PREFIX_PROFICIENCY),
    config: collectByPrefix(PREFIX_CONFIG),
    selection: collectByPrefix(PREFIX_SELECTION),
    formulaRandomPick: collectByPrefix(PREFIX_RANDOM_PICK) as PracticeConfigExport['formulaRandomPick'],
    formulaPracticeHistory,
    dailyRandomPick: daily === null ? undefined : parseValue(daily),
    customFormulas: custom === null ? undefined : parseValue(custom) as Record<string, string[]>,
    customAlgs: collectByPrefix(PREFIX_CUSTOM),
    puzzlePreferences: preferences === null
      ? DEFAULT_PUZZLE_PREFERENCES
      : normalizePuzzlePreferences(parseValue(preferences)),
    removeInitialAuf: localStorage.getItem(REMOVE_INITIAL_AUF_KEY) !== '0',
  };
}

function entries(value: unknown): [string, unknown][] {
  if (value === undefined) return [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ClientMessageError('shared.error.backupFormat');
  return Object.entries(value);
}

export async function importPracticeConfig(jsonStr: string, locale: string = readStoredLocale()): Promise<{ success: boolean; message?: string }> {
  const previous = new Map<string, string | null>();
  try {
    let data: Partial<PracticeConfigExport>;
    try { data = JSON.parse(jsonStr); }
    catch { throw new ClientMessageError('shared.error.backupFormat'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ClientMessageError('shared.error.backupFormat');
    if (data.version !== 1 && data.version !== 2) throw new ClientMessageError('shared.error.backupFormat');

    const writes = new Map<string, string>();
    for (const [prefix, section] of [
      [PREFIX_PROFICIENCY, data.proficiency], [PREFIX_CONFIG, data.config],
      [PREFIX_SELECTION, data.selection], [PREFIX_RANDOM_PICK, data.formulaRandomPick],
      [PREFIX_CUSTOM, data.customAlgs],
    ] as const) {
      for (const [suffix, value] of entries(section)) {
        writes.set(`${prefix}${suffix}`, JSON.stringify(value));
      }
    }
    if (data.dailyRandomPick !== undefined) writes.set(KEY_DAILY_PICK, JSON.stringify(data.dailyRandomPick));
    if (data.version === 2 && data.puzzlePreferences !== undefined) {
      writes.set(PUZZLE_PREFERENCES_KEY, JSON.stringify(normalizePuzzlePreferences(data.puzzlePreferences)));
    }
    if (data.version === 2 && typeof data.removeInitialAuf === 'boolean') {
      writes.set(REMOVE_INITIAL_AUF_KEY, data.removeInitialAuf ? '1' : '0');
    }
    if (data.customFormulas !== undefined) {
      entries(data.customFormulas);
      if (!writes.has(KEY_CUSTOM_FORMULAS)) writes.set(KEY_CUSTOM_FORMULAS, JSON.stringify(data.customFormulas));
      // Version 1 used a single formula map; restore entries to the keys customAlgs.ts reads.
      if (data.version === 1) {
        for (const [key, formulas] of entries(data.customFormulas)) {
          if (!Array.isArray(formulas) || formulas.some((formula) => typeof formula !== 'string')) {
            throw new ClientMessageError('shared.error.backupFormat');
          }
          writes.set(`${PREFIX_CUSTOM}${key}`, JSON.stringify(formulas));
        }
      }
    }

    const histories = Object.fromEntries(entries(data.formulaPracticeHistory));
    // Validate every history before touching either backend.
    for (const value of Object.values(histories)) normalizeHistory(value);
    for (const [key, value] of writes) {
      previous.set(key, localStorage.getItem(key));
      localStorage.setItem(key, value);
      if (localStorage.getItem(key) !== value) throw new ClientMessageError('shared.error.storageVerification');
    }
    // importHistory resolves at DB commit; legacy-key cleanup is best-effort after that boundary.
    if (Object.keys(histories).length) await importHistory(histories);
    if (writes.has(PUZZLE_PREFERENCES_KEY)) notifyPuzzlePreferencesChanged();
    return { success: true };
  } catch (error) {
    // localStorage and IndexedDB cannot share a transaction. Restore settings if the DB fails.
    let rollbackFailed = false;
    for (const [key, value] of previous) {
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch { rollbackFailed = true; }
    }
    return {
      success: false,
      message: `${clientErrorMessage(error, locale, 'shared.error.import')}${rollbackFailed ? `; ${translateShared(locale, 'shared.error.rollback')}` : ''}`,
    };
  }
}
