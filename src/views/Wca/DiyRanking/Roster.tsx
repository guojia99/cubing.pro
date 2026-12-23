"use client";

import { GlobalOutlined, RadarChartOutlined, SearchOutlined, TeamOutlined } from "@ant-design/icons";
import { Empty, Input, Modal, Pagination, Segmented, Spin } from "antd";
import { memo, useCallback, useMemo, useRef, useState } from "react";

import { WCALink } from "@/components/Link/WcaLinks";
import { useI18n } from "@/contexts/I18nProvider";
import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { PlayerRatingCard, RatingViewSwitch, type RatingView } from "../PlayerComponents/PlayerRating";
import { rateRecords, type RatingReport } from "../PlayerComponents/ratingScores";
import { getLocalizedCountryLabel } from "../utils/countryLabel";
import { formatWcaPersonName } from "../utils/personName";
import { rankByPoints } from "./boardRanks";
import { RankingLoadError, useRankingData, useRankingPagination, type RankingControls } from "./rankingControls";
import { loadRoster } from "./rosterRatings";
import "./Roster.css";

type Scope = "board" | "world";
type Player = {
  member: StaticAPI.DiyRankingMember;
  report: RatingReport;
  missing: boolean;
  rank: number | null;
};

const RosterCard = memo(function RosterCard({ player, view, onOpen }: {
  player: Player;
  view: RatingView;
  onOpen: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const { member, report, rank } = player;
  const id = member.wca_id;
  const country = getLocalizedCountryLabel(member.iso2 || member.country_id, undefined, locale);

  return (
    <PlayerRatingCard variant="compact" view={view} title={member.name || id} ratings={report} onClick={() => onOpen(id)}>
      <span className="diy-roster-name">
        {rank && <span className="diy-roster-rank">#{rank}</span>}
        {formatWcaPersonName(member.name || "") || t("wca.diyRanking.nameMissing")}
      </span>
      <span className="diy-roster-meta">{id}{country && <> · {country}</>}</span>
    </PlayerRatingCard>
  );
});

export function Roster({ controls }: { controls: RankingControls }) {
  const { t, tf, locale } = useI18n();
  const roster = useRef<HTMLElement>(null);
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<Scope>("board");
  const [view, setView] = useState<RatingView>("overview");
  const [selection, setSelection] = useState<string>();
  const { page, setPage, tablePagination } = useRankingPagination(controls);
  const { board, pageSize } = controls;
  const loadPlayers = useCallback((signal: AbortSignal) => loadRoster(board, signal), [board]);
  const { data, loading, failed, retry } = useRankingData(loadPlayers);
  const onBoard = scope === "board";
  const scoreKey = view === "allEvents" ? "eventOverall" : "overall";
  const reports = useMemo(() => data?.players.map(({ member, missing, records, history }) => ({
    member, missing, report: rateRecords(records, history, onBoard ? data.ranksFor(member.wca_id) : undefined),
  })) ?? [], [data, onBoard]);
  const standings = useMemo(() => rankByPoints(reports.map(player => ({
    ...player, points: player.report[scoreKey].points,
  }))), [reports, scoreKey]);
  const changeView = (value: RatingView) => {
    if ((value === "allEvents") !== (view === "allEvents")) setPage(1);
    setView(value);
  };
  if (loading) return (
    <div className="diy-roster-progress" role="status">
      <Spin size="small" />{t("wca.diyRanking.scoring")}
    </div>
  );
  if (failed) return <RankingLoadError retry={retry} />;
  if (!standings.length) return <Empty />;

  const query = search.trim().toLowerCase();
  const players = standings.filter(({ member }) => member.wca_id.toLowerCase().includes(query) || member.name?.toLowerCase().includes(query));
  const start = (page - 1) * pageSize;
  const selected = selection ? standings.find(({ member }) => member.wca_id === selection) : undefined;
  const player = selected?.member;
  const comparison = (
    <Segmented<Scope> aria-label={t("wca.diyRanking.compare")} value={scope} onChange={value => { setScope(value); setPage(1); }} options={[
      { value: "board", icon: <TeamOutlined />, label: t("wca.diyRanking.thisBoard") },
      { value: "world", icon: <GlobalOutlined />, label: t("wca.diyRanking.worldwide") },
    ]} />
  );

  return (
    <section ref={roster} className="diy-roster" aria-label={t("wca.diyRanking.roster")}>
      <header className="diy-roster-toolbar">
        <h3><RadarChartOutlined /> {t("wca.diyRanking.radar")}</h3>
        {comparison}
        <RatingViewSwitch view={view} onChange={changeView} />
        <Input aria-label={t("wca.diyRanking.playerLookup")} placeholder={t("wca.diyRanking.playerLookup")}
          prefix={<SearchOutlined />} value={search} allowClear
          onChange={e => { setSearch(e.target.value); setPage(1); }} />
        <span>{tf("wca.diyRanking.rosterCount", { n: players.length })}</span>
      </header>
      <div className="diy-roster-subbar">
        <p>{t("wca.diyRanking.compareRule")}</p>
        {players.length > 0 && <Pagination {...tablePagination(players.length)} size="small" showLessItems responsive />}
      </div>
      {players.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} /> : (
        <div className="diy-roster-cards">
          {players.slice(start, start + pageSize).map(row => (
            <RosterCard key={row.member.wca_id} player={row} view={view} onOpen={setSelection} />
          ))}
        </div>
      )}
      {players.length > pageSize && (
        <Pagination current={page} pageSize={pageSize} total={players.length} simple={{ readOnly: true }} showSizeChanger={false}
          onChange={next => { setPage(next); roster.current?.scrollIntoView(); }} />
      )}
      <Modal className="diy-roster-dialog" zIndex={1500} open={!!selection} onCancel={() => setSelection(undefined)}
        title={<div className="diy-roster-toolbar"><h3>{t("wca.diyRanking.radar")}</h3>{comparison}</div>}
        footer={null} width={820} centered destroyOnHidden>
        {selected && player && (
          <div className="wca-page diy-roster-report">
            <PlayerRatingCard view={view} onViewChange={changeView} onBoard={onBoard} ratings={selected.report}>
              <div className="diy-roster-identity">
                <h4>
                  {selected.rank && <span className="diy-roster-rank">#{selected.rank}</span>}
                  {formatWcaPersonName(player.name || "") || t("wca.diyRanking.nameMissing")}
                </h4>
                {selected.missing ? player.wca_id : WCALink(player.wca_id)} <span>{getLocalizedCountryLabel(player.iso2 || player.country_id, undefined, locale)}</span>
              </div>
            </PlayerRatingCard>
          </div>
        )}
      </Modal>
    </section>
  );
}
