import type { WcaProfilePerson } from "@/services/cubing-pro/wca/types";
import { ClientMessageError } from "../clientError";

const WCA_PERSONS_URL = "https://www.worldcubeassociation.org/api/v0/persons";
const PERSONS_PAGE_SIZE = 25;

async function fetchWithRetry<T>(
  url: string,
  retries = 3,
  delayMs = 500,
): Promise<T> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url);

      if (response.status === 404) {
        throw new Error("404");
      }

      if (!response.ok) {
        throw new ClientMessageError("shared.error.http", { status: response.status });
      }

      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof Error && error.message === "404") {
        throw error;
      }

      if (attempt < retries) {
        await new Promise((res) => {
          setTimeout(res, delayMs);
        });
      } else {
        throw error;
      }
    }
  }
  throw new ClientMessageError("shared.error.unknown");
}

export async function apiGetWCAPersonProfile(
  wcaID: string,
): Promise<WcaProfilePerson> {
  if (wcaID.length !== 10) throw new ClientMessageError("shared.error.wcaId");
  return fetchWithRetry<WcaProfilePerson>(`${WCA_PERSONS_URL}/${wcaID}`);
}

export interface WcaProfilesLookup {
  profiles: WcaProfilePerson[];
  missingIds: string[];
  failedIds: string[];
}

export async function apiGetWCAPersonProfiles(
  wcaIds: readonly string[],
  signal: AbortSignal,
  onProgress?: (completed: number) => void,
): Promise<WcaProfilesLookup> {
  const result: WcaProfilesLookup = { profiles: [], missingIds: [], failedIds: [] };

  for (let offset = 0; offset < wcaIds.length; offset += PERSONS_PAGE_SIZE) {
    signal.throwIfAborted();
    const batch = wcaIds.slice(offset, offset + PERSONS_PAGE_SIZE);
    const requested = new Set(batch);
    const query = new URLSearchParams({ wca_ids: batch.join(","), per_page: String(batch.length) });

    try {
      const response = await fetch(`${WCA_PERSONS_URL}?${query}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      if (response.status === 429) {
        result.failedIds = result.failedIds.concat(wcaIds.slice(offset));
        break;
      }
      if (!response.ok) throw new ClientMessageError("shared.error.http", { status: response.status });

      const profiles: WcaProfilePerson[] = await response.json();
      if (!Array.isArray(profiles) || profiles.some((profile) =>
        !profile?.person ||
        !requested.has(profile.person.wca_id) ||
        typeof profile.person.name !== "string" ||
        (profile.person.country_iso2 != null && typeof profile.person.country_iso2 !== "string") ||
        !profile.personal_records ||
        typeof profile.personal_records !== "object" ||
        Array.isArray(profile.personal_records)
      )) {
        throw new TypeError("Invalid WCA profile response");
      }

      const byId = new Map(profiles.map((profile) => [profile.person.wca_id, profile]));
      for (const id of batch) {
        const profile = byId.get(id);
        if (profile) result.profiles.push(profile);
        else result.missingIds.push(id);
      }
    } catch (error) {
      if (signal.aborted) throw error;
      result.failedIds.push(...batch);
    }

    signal.throwIfAborted();
    onProgress?.(offset + batch.length);
  }

  return result;
}
