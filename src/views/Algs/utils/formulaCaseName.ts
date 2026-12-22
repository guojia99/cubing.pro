const ALG_VARIANT_SUFFIX = /\s*\(\s*alg(?:orithm)?\s*\d+\s*\)\s*$/i;

/** Removes the catalog's per-algorithm suffix to get the shared case label. */
export function getFormulaCaseName(name: string): string {
  return name.replace(ALG_VARIANT_SUFFIX, "").trim() || name.trim();
}
