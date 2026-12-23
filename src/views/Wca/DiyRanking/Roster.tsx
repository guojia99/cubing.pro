"use client";

import { GlobalOutlined, RadarChartOutlined, ReloadOutlined, SearchOutlined, TeamOutlined } from "@ant-design/icons";
import { Alert, Button, Empty, Input, Modal, Pagination, Segmented, Spin } from "antd";
import { memo, useCallback, useMemo, useRef, useState } from "react";

import { WCALink } from "@/components/Link/WcaLinks";
import { useI18n } from "@/contexts/I18nProvider";
import { apiDiyRanking } from "@/services/cubing-pro/statistics/diy_ranking";
import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { PlayerRatingCard, RatingViewSwitch, type RatingView } from "../PlayerComponents/PlayerRating";
import { rateRecords, type RatingReport } from "../PlayerComponents/ratingScores";
import { getLocalizedCountryLabel } from "../utils/countryLabel";
import { formatWcaPersonName } from "../utils/personName";
import { indexBoardRanks, rankByPoints } from "./boardRanks";
import { RankingLoadError, useRankingData, useRankingPagination, type RankingControls } from "./rankingControls";
import { createRosterLoader } from "./rosterRatings";
import "./Roster.css";

type Scope = "board" | "world";
type Player = {
  member: StaticAPI.DiyRankingMember;
  report?: RatingReport;
  missing?: boolean;
  rank: number | null;
};

const RosterCard = memo(function RosterCard({ player, view, onOpen, retry }: {
  player: Player;
  view: RatingView;
  onOpen: (id: string) => void;
  retry: () => void;
}) {
  const { t, locale } = useI18n();
  const { member, report, rank } = player;
  const id = member.wca_id;
  const country = getLocalizedCountryLabel(member.iso2 || member.country_id, undefined, locale);

  const action = report ? { ratings: report, onClick: () => onOpen(id) } : {
    onClick: retry,
    fallback: <span className="diy-roster-retry">{t("wca.diyRanking.loadError")} <ReloadOutlined /> {t("wca.diyRanking.retry")}</span>,
  };
  return (
    <PlayerRatingCard variant="compact" view={view} title={member.name || id} {...action}>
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
  const [loadRoster] = useState(createRosterLoader);
  const [progress, setProgress] = useState(0);
  const { page, setPage, tablePagination } = useRankingPagination(controls);
  const { board, members, pageSize } = controls;
  const loadBoard = useCallback(async (signal: AbortSignal) => {
    const response = await apiDiyRanking(board, { signal });
    return response.data ?? {};
  }, [board]);
  const rankings = useRankingData(loadBoard);
  const loadPlayers = useCallback((signal: AbortSignal) => loadRoster(board, members.data ?? [], signal, setProgress),
    [board, members.data, loadRoster]);
  const ratings = useRankingData(loadPlayers);
  const onBoard = scope === "board";
  const ranksFor = useMemo(() => onBoard && rankings.data && ratings.data
    ? indexBoardRanks(rankings.data, ratings.data) : undefined, [onBoard, rankings.data, ratings.data]);
  const scoreKey = view === "allEvents" ? "eventOverall" : "overall";
  const reports = useMemo(() => {
    const dataById = ratings.data;
    if (!members.data || !dataById || (onBoard && !ranksFor)) return [];
    return members.data.map(member => {
      const data = dataById.get(member.wca_id);
      const report = data && rateRecords(data.records, data.history, ranksFor?.(member.wca_id));
      return { member, report, missing: data?.missing };
    });
  }, [members.data, ratings.data, onBoard, ranksFor]);
  const standings = useMemo(() => rankByPoints(reports.map(player => ({
    ...player, points: player.report?.[scoreKey].points ?? 0,
  }))), [reports, scoreKey]);
  const changeView = (value: RatingView) => {
    if ((value === "allEvents") !== (view === "allEvents")) setPage(1);
    setView(value);
  };
  if (members.loading) return <Spin />;
  if (members.failed) return <RankingLoadError retry={members.retry} />;
  if (!members.data?.length) return <Empty />;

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
  const boardStatus = onBoard && (rankings.loading ? <Spin /> : rankings.failed ? <RankingLoadError retry={rankings.retry} /> : null);
  const status = boardStatus || (ratings.loading ? (
    <div className="diy-roster-progress" role="status">
      <Spin size="small" />{tf("wca.diyRanking.scoring", { done: progress, total: members.data.length })}
    </div>
  ) : ratings.failed ? <RankingLoadError retry={ratings.retry} /> : null);

  return (
    <section ref={roster} className="diy-roster" aria-label={t("wca.diyRanking.roster")}>
      <header className="diy-roster-toolbar">
        <h3><RadarChartOutlined /> {t("wca.diyRanking.radar")}</h3>
        {comparison}
        <RatingViewSwitch view={view} onChange={changeView} />
        <Input aria-label={t("wca.diyRanking.playerLookup")} placeholder={t("wca.diyRanking.playerLookup")}
          prefix={<SearchOutlined />} value={search} allowClear
          onChange={e => { setSearch(e.target.value); setPage(1); }} />
        <span>{tf("wca.diyRanking.rosterCount", { n: status ? members.data.length : players.length })}</span>
      </header>
      <div className="diy-roster-subbar">
        <p>{t("wca.diyRanking.compareRule")}</p>
        {!status && players.length > 0 && <Pagination {...tablePagination(players.length)} size="small" showLessItems responsive />}
      </div>
      {!status && standings.some(row => !row.report) && <Alert type="warning" title={t("wca.diyRanking.partialRatings")}
        action={<Button size="small" onClick={ratings.retry}>{t("wca.diyRanking.retry")}</Button>} />}
      {status || (players.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} /> : (
        <div className="diy-roster-cards">
          {players.slice(start, start + pageSize).map(row => (
            <RosterCard key={row.member.wca_id} player={row} view={view} onOpen={setSelection} retry={ratings.retry} />
          ))}
        </div>
      ))}
      {!status && players.length > pageSize && (
        <Pagination current={page} pageSize={pageSize} total={players.length} simple={{ readOnly: true }} showSizeChanger={false}
          onChange={next => { setPage(next); roster.current?.scrollIntoView(); }} />
      )}
      <Modal className="diy-roster-dialog" zIndex={1500} open={!!selection} onCancel={() => setSelection(undefined)}
        title={<div className="diy-roster-toolbar"><h3>{t("wca.diyRanking.radar")}</h3>{comparison}</div>}
        footer={null} width={820} centered destroyOnHidden>
        {boardStatus || (selected?.report && player && (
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
        ))}
      </Modal>
    </section>
  );
}
