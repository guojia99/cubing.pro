import type { AlgItem } from "@/services/cubing-pro/algs/algs";

export type FormulaPracticeMode =
  | "sequential"
  | "random"
  | "nonRepeatRandom"
  | "weightedRandom";

export interface FormulaItem {
  alg: AlgItem;
  setName: string;
  groupName: string;
  /** Original catalog rows folded into this case, used for legacy preferences. */
  variants?: FormulaItem[];
}
