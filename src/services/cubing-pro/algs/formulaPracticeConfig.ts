/**
 * 公式练习器配置
 */

import { ClientMessageError } from '../clientError';

// Reserved namespace for standalone tools excluded from algorithm library backups.
export const LOCAL_PRACTICE_CUBE = 'local-tools';

const LS_KEY_PREFIX = 'algs:formula_practice_config:';

export interface FormulaPracticeConfig {
  /** 去头尾比例 0-50，表示去掉最大和最小各 trimRatio% 的数据 */
  trimRatio: number;
  /** 权重模式下，练习完成后是否提醒标记熟练度 */
  remindProficiency: boolean;
  holdMs: 0 | 300 | 550;
  inspection: boolean;
}

const DEFAULT_CONFIG: FormulaPracticeConfig = {
  trimRatio: 5,
  remindProficiency: true,
  holdMs: 0,
  inspection: false,
};

function getStorageKey(cube: string, classId: string): string {
  return `${LS_KEY_PREFIX}${encodeURIComponent(cube)}-${encodeURIComponent(classId)}`;
}

export function getFormulaPracticeConfig(
  cube: string,
  classId: string,
): FormulaPracticeConfig {
  try {
    const raw = localStorage.getItem(getStorageKey(cube, classId));
    if (!raw) return { ...DEFAULT_CONFIG };
    const data = JSON.parse(raw) as Partial<FormulaPracticeConfig>;
    return {
      holdMs: data.holdMs === 300 || data.holdMs === 550 ? data.holdMs : 0,
      inspection: data.inspection === true,
      trimRatio: typeof data.trimRatio === 'number' && Number.isFinite(data.trimRatio) ? Math.max(0, Math.min(50, data.trimRatio)) : DEFAULT_CONFIG.trimRatio,
      remindProficiency: typeof data.remindProficiency === 'boolean' ? data.remindProficiency : DEFAULT_CONFIG.remindProficiency,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveFormulaPracticeConfig(
  cube: string,
  classId: string,
  config: Partial<FormulaPracticeConfig>,
): void {
  if (!cube || !classId) throw new ClientMessageError('shared.error.practiceConfig');
  const current = getFormulaPracticeConfig(cube, classId);
  const next = { ...current, ...config };
  if (!Number.isFinite(next.trimRatio) || next.trimRatio < 0 || next.trimRatio > 50
    || typeof next.remindProficiency !== 'boolean' || ![0, 300, 550].includes(next.holdMs) || typeof next.inspection !== 'boolean') {
    throw new ClientMessageError('shared.error.practiceConfig');
  }
  localStorage.setItem(getStorageKey(cube, classId), JSON.stringify(next));
}
