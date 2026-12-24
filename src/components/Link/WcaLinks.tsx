"use client";

import NextLink from "next/link";
import type { ComponentPropsWithRef } from "react";
import { normalizeWcaId } from "@/views/Wca/utils/wcaIds";

export function WcaPlayerLink({ wcaId, ...props }: Omit<ComponentPropsWithRef<"a">, "href"> & { wcaId: string }) {
  const href = `/wca/player/${encodeURIComponent(wcaId)}/`;
  // The static gateway serves the player page through the HTML fallback.
  if (process.env.NEXT_PUBLIC_STATIC_EXPORT === "1") return <a {...props} href={href} />;
  return <NextLink {...props} href={href} />;
}

export function WcaSummaryLink({ wcaId, ...props }: Omit<ComponentPropsWithRef<"a">, "href"> & { wcaId?: string }) {
  const id = normalizeWcaId(wcaId);
  return <NextLink {...props} href={id ? `/wca/summary/?id=${id}` : "/wca/summary/"} />;
}

function extractChinese(text: string): string {
  const matches = text.match(/[\u4e00-\u9fff]/g);
  if (matches) return matches.join("");
  return text;
}

export function WCALink(wcaId: unknown, name: string | null = null) {
  if (wcaId === null || wcaId === undefined) {
    return <>-</>;
  }

  const wca = String(wcaId).toUpperCase();
  let dataName = wca;
  if (name !== null) {
    dataName = name;
  }

  if (wca !== undefined && wca !== "" && wca !== "-") {
    return (
      <strong>
        <WcaPlayerLink wcaId={wca} style={{ color: "var(--accent)" }}>{dataName}</WcaPlayerLink>
      </strong>
    );
  }
  return <>-</>;
}

export function WCALinkWithCnName(wcaId: unknown, name: string | null = null) {
  if (name === null || name === "") {
    return WCALink(wcaId, name);
  }
  return WCALink(wcaId, extractChinese(name));
}
