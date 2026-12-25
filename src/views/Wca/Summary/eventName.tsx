import { CubesCn } from "@/components/CubeIcon/cube";
import { CubeIcon } from "@/components/CubeIcon/cube_icon";
import type { Locale } from "@/i18n/locales";

export function EventName({ id, locale }: { id: string; locale: Locale }) {
  return <span className="recap-event-name">
    {CubesCn(id, locale)}<span aria-hidden>{CubeIcon(id, id, { fontSize: 16 }, locale)}</span>
  </span>;
}
