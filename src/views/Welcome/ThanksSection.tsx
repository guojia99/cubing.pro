"use client";

import { Avatar, Button } from "@chakra-ui/react";
import { useEffect, useId, useMemo, useState } from "react";
import { LuChevronDown, LuSparkles, LuStar, LuUsers } from "react-icons/lu";

import { WcaPlayerLink } from "@/components/Link/WcaLinks";
import { Surface } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import { getAcknowledgments } from "@/services/cubing-pro/public/orgs";
import type { Thank } from "@/services/cubing-pro/public/types";
import { apiGetWCAPersonProfiles } from "@/services/cubing-pro/wca/wca_api";
import { normalizeWcaId } from "@/views/Wca/utils/wcaIds";
import { ThanksArtwork } from "./ThanksArtwork";
import "./thanks.css";

const COLLAPSED_COUNT = 6;

function useSponsorAvatars(featured: Thank[], others: Thank[]) {
  const [avatars, setAvatars] = useState<Record<string, string>>({});

  useEffect(() => {
    const ids = new Set<string>();
    for (const { avatar, wcaID } of [...featured, ...others]) {
      if (!avatar && wcaID && !(wcaID in avatars)) ids.add(wcaID);
    }
    if (!ids.size) return;

    const controller = new AbortController();
    void apiGetWCAPersonProfiles([...ids], controller.signal).then(({ profiles }) => {
      if (controller.signal.aborted) return;
      // Remember empty results too, so toggling the list doesn't re-request missing avatars.
      const urls = Object.fromEntries([...ids].map((id) => [id, ""]));
      for (const { person } of profiles) urls[person.wca_id] = person.avatar?.thumb_url || "";
      setAvatars((previous) => ({ ...previous, ...urls }));
    }).catch(() => {});
    return () => controller.abort();
  }, [featured, others, avatars]);

  return avatars;
}

function Sponsor({ person, avatar }: { person: Thank; avatar?: string }) {
  const { nickname, wcaID, amount, pinned } = person;
  return (
    <li className="thanks-person">
      {pinned && <LuSparkles className="thanks-sparkle" size={16} aria-hidden="true" />}
      <Avatar.Root className="thanks-avatar" aria-hidden="true">
        {avatar && <Avatar.Image src={avatar} alt="" />}
        <Avatar.Fallback name={nickname} />
      </Avatar.Root>
      {wcaID ? (
        <>
          <WcaPlayerLink className="thanks-name" wcaId={wcaID} title={nickname}>{nickname}</WcaPlayerLink>
          <WcaPlayerLink className="thanks-id" wcaId={wcaID}>{wcaID}</WcaPlayerLink>
        </>
      ) : (
        <span className="thanks-name" title={nickname}>{nickname}</span>
      )}
      {amount > 0 && <span className="thanks-amount"><span>¥</span>{amount}</span>}
    </li>
  );
}

export function ThanksSection({ data }: { data?: Thank[] }) {
  const { t, tf } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [remoteData, setRemoteData] = useState<Thank[]>([]);
  const listId = useId();

  useEffect(() => {
    if (data) return;
    let active = true;
    void getAcknowledgments().then((list) => {
      if (active && Array.isArray(list)) setRemoteData(list);
    }).catch(() => {});
    return () => { active = false; };
  }, [data]);

  const sponsors = data ?? remoteData;
  const { featured, others, remaining } = useMemo(() => {
    const normalized = sponsors.map((person) => ({ ...person, wcaID: normalizeWcaId(person.wcaID) }));
    const regular = normalized.filter((person) => !person.pinned);
    return {
      featured: normalized.filter((person) => person.pinned),
      others: expanded ? regular : regular.slice(0, COLLAPSED_COUNT),
      remaining: regular.length - COLLAPSED_COUNT,
    };
  }, [sponsors, expanded]);
  const avatars = useSponsorAvatars(featured, others);

  if (!sponsors.length) return null;

  const renderSponsor = (person: Thank, index: number) => (
    <Sponsor
      key={person.contentId || `${person.wcaID}-${person.nickname}-${index}`}
      person={person}
      avatar={person.avatar || avatars[person.wcaID]}
    />
  );

  return (
    <Surface as="section" className="thanks-wall" p="0" overflow="hidden" aria-labelledby={`${listId}-title`}>
      <header className="thanks-header">
        <h2 id={`${listId}-title`}>
          {t("home.thanks.title")}
          <span className="thanks-count"><LuUsers aria-hidden="true" />{tf("home.thanks.count", { count: sponsors.length })}</span>
        </h2>
        <p>{t("home.thanks.sponsorNote")}</p>
        <ThanksArtwork />
      </header>
      <div className="thanks-body">
        {featured.length > 0 && (
          <>
            <h3 id={`${listId}-featured`}><LuStar aria-hidden="true" size={16} fill="currentColor" />{t("home.thanks.pinned")}</h3>
            <ul className="thanks-featured" aria-labelledby={`${listId}-featured`}>{featured.map(renderSponsor)}</ul>
          </>
        )}
        {others.length > 0 && <ul id={listId} className="thanks-others">{others.map(renderSponsor)}</ul>}
        {remaining > 0 && (
          <Button
            className="thanks-toggle"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? t("home.thanks.collapse") : tf("home.thanks.expand", { count: remaining })}
            <LuChevronDown aria-hidden="true" />
          </Button>
        )}
      </div>
    </Surface>
  );
}
