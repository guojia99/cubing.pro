import { buildFormulaKey } from '@/services/cubing-pro/algs/formulaPracticeSelection';
import type { AlgClassDetail } from '@/services/cubing-pro/algs/algs';
import type { FormulaItem } from '../types';
import { groupFormulaItemsByCase } from './formulaPracticeCases';

function collectFormulaItems(
  data: AlgClassDetail,
  selectedSets?: string[],
  selectedGroups?: string[],
): FormulaItem[] {
  const items: FormulaItem[] = [];
  (data.sets ?? []).forEach((set) => {
    if (selectedSets && !selectedSets.includes(set.name)) return;
    const gKeys = set.groups_keys ?? set.groups?.map((g) => g.name) ?? [];
    const groups = set.groups ?? [];
    gKeys.forEach((gName, gi) => {
      if (selectedGroups && !selectedGroups.includes(`${set.name}:${gName}`)) return;
      (groups[gi]?.algs ?? []).forEach((alg) => {
        items.push({ alg, setName: set.name, groupName: gName });
      });
    });
  });
  return items;
}

/** Canonical case keys used by the library's one-toggle-per-case filter. */
export function collectAllFormulaKeys(data: AlgClassDetail): string[] {
  return groupFormulaItemsByCase(collectFormulaItems(data)).map(({ alg, setName, groupName }) =>
    buildFormulaKey(setName, groupName, alg.name),
  );
}

/** Original keys behind a merged case, used to clear old per-alg hidden preferences. */
export function collectFormulaVariantKeys(data: AlgClassDetail, formulaKey: string): string[] {
  const item = groupFormulaItemsByCase(collectFormulaItems(data)).find(
    ({ alg, setName, groupName }) => buildFormulaKey(setName, groupName, alg.name) === formulaKey,
  );
  return (item?.variants ?? (item ? [item] : [])).map(({ alg, setName, groupName }) =>
    buildFormulaKey(setName, groupName, alg.name),
  );
}

/** Original catalog keys, retained for clearing pre-grouping hidden preferences. */
export function collectVisibleRawFormulaKeys(
  data: AlgClassDetail,
  selectedSets: string[],
  selectedGroups: string[],
): string[] {
  return collectFormulaItems(data, selectedSets, selectedGroups).map(({ alg, setName, groupName }) =>
    buildFormulaKey(setName, groupName, alg.name),
  );
}

export function collectVisibleFormulaKeys(
  data: AlgClassDetail,
  selectedSets: string[],
  selectedGroups: string[],
): string[] {
  return groupFormulaItemsByCase(collectFormulaItems(data, selectedSets, selectedGroups)).map(
    ({ alg, setName, groupName }) => buildFormulaKey(setName, groupName, alg.name),
  );
}
