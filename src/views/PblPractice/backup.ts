import { isAxiosError } from "axios";
import { algClassCacheKey } from "@/services/cubing-pro/algs/algs";
import { playCspMoves } from "@/services/cubing-pro/algs/csp";
import {
  exportHistory, historyTransaction, migrateHistoryScope, normalizeHistory, putHistory,
} from "@/services/cubing-pro/algs/formulaPracticeHistoryDb";
import type { PracticeConfigExport } from "@/services/cubing-pro/algs/practiceConfigExport";
import { ClientMessageError } from "@/services/cubing-pro/clientError";
import { getUserKv, USER_KV_KEYS } from "@/services/cubing-pro/user/user_kv";
import { parseSettings, PBL_KEY, pblName, SETTINGS_KEY, type PblItem, type PblSettings } from "./practice";

export function savePblSettings(settings: PblSettings) {
  const value = JSON.stringify(settings);
  try {
    localStorage.setItem(SETTINGS_KEY, value);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "QuotaExceededError")) throw error;
    // The PBL catalog can be fetched again. Leave all user data intact.
    localStorage.removeItem(algClassCacheKey("sq1", "PBL"));
    localStorage.setItem(SETTINGS_KEY, value);
  }
}

function readBackup(raw: string): Partial<PracticeConfigExport> {
  try {
    const data = JSON.parse(raw);
    if (data?.version !== 1 && data?.version !== 2) throw new Error();
    for (const field of [data.config, data.formulaPracticeHistory]) {
      if (field !== undefined && (!field || typeof field !== "object" || Array.isArray(field))) throw new Error();
    }
    return data;
  } catch {
    throw new ClientMessageError("shared.error.backupFormat");
  }
}

// The account has one algorithm backup. Update just the PBL namespace so that
// uploading from a second device preserves the other libraries on the server.
export async function uploadPayload(settings: PblSettings) {
  let backup: Partial<PracticeConfigExport> = { version: 2 };
  try {
    backup = readBackup((await getUserKv(USER_KV_KEYS.algorithm_config)).value);
  } catch (error) {
    if (!isAxiosError(error) || error.response?.status !== 404) throw error;
  }
  const history = (await exportHistory(PBL_KEY))[PBL_KEY] ?? { version: 2, sessions: [] };
  history.sessions = history.sessions.filter(session => session.records.length);
  return JSON.stringify({
    ...backup, exportedAt: new Date().toISOString(),
    config: { ...backup.config, [PBL_KEY]: settings },
    formulaPracticeHistory: { ...backup.formulaPracticeHistory, [PBL_KEY]: history },
  });
}

export async function restoreBackup(raw: string, items: PblItem[]) {
  const backup = readBackup(raw);
  const settings = parseSettings(backup.config?.[PBL_KEY], items);
  const history = normalizeHistory(backup.formulaPracticeHistory?.[PBL_KEY]);
  const ids = new Set(items.map(item => item.id));
  for (const session of history.sessions) for (const record of session.records) {
    const state = playCspMoves(record.scramble);
    if (!state || !ids.has(record.formulaKey) || pblName(state) !== record.formulaKey || record.timeMs < 0 ||
      record.createdAt < 0 || !Number.isFinite(new Date(record.createdAt).getTime())) {
      throw new ClientMessageError("shared.error.invalidHistory");
    }
  }
  const db = await migrateHistoryScope(PBL_KEY);
  const previous = localStorage.getItem(SETTINGS_KEY);
  savePblSettings(settings);
  try {
    // Merge by record ID. Repeated downloads must retain newer local attempts.
    await historyTransaction<void>(db, "readwrite", (tx, done) => {
      putHistory(tx, PBL_KEY, history, true);
      done();
    });
  } catch (error) {
    if (previous === null) localStorage.removeItem(SETTINGS_KEY);
    else localStorage.setItem(SETTINGS_KEY, previous);
    throw error;
  }
  return settings;
}
