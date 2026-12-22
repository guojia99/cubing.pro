import { useI18n } from "@/contexts/I18nProvider";
import { cspSlices } from "@/services/cubing-pro/algs/cspCatalog";

export default function CspSolutionLabel({ moves, z2 }: { moves: string; z2?: boolean }) {
  const { tf } = useI18n();
  const label = tf("csp.practice.slices", { count: cspSlices(moves) });
  return z2 ? `z2 · ${label}` : label;
}
