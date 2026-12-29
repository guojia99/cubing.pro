import { playerCardCatalogs, type PlayerCardMessageKey } from "./messages/player-card";
import { cspPracticeCatalogs, type CspPracticeMessageKey } from "./messages/csp-practice";
import enUS from "@/i18n/messages/en-US";
import { twoSolverScoreCatalog, type TwoSolverScoreMessageKey } from "./messages/two-solver-score";
import { oneLookCatalog, type OneLookMessageKey } from "./messages/two-one-look";
import zhCN, { type MessageKey as LegacyMessageKey } from "@/i18n/messages/zh-CN";
import ja from "@/i18n/messages/ja";
import yue from "@/i18n/messages/yue-Hant-HK";
import ko from "@/i18n/messages/ko";
import fr from "@/i18n/messages/fr";
import es from "@/i18n/messages/es";
import { isLocale, type Locale } from "./locales";
import * as team from "./messages/team-match";
import * as competition from "./messages/competition-admin";
import * as puzzle from "./messages/puzzle-extra";
import * as site from "./messages/site-content";
import * as shared from "./messages/shared";
import * as adminExtra from "./messages/admin-extra";
import * as tutorial from "./messages/tutorial-extra";
import * as shell from "./messages/shell";
import * as competitionExtra from "./messages/competition-extra";
import * as competitionPublic from "./messages/competition-public";
import * as domain from "./messages/domain";
import * as wcaPuzzle from "./messages/wca-puzzle-extra";
import * as management from "./messages/admin-management";
import * as finishing from "./messages/finishing";
import { formatMessage } from "./formatMessage";
import { siteAnnouncementCatalog, type SiteAnnouncementMessageKey } from "./messages/site-announcement";
import { serverMonitorCatalog, type ServerMonitorMessageKey } from "./messages/server-monitor";
import { videoReviewCatalog, type VideoReviewMessageKey } from "./messages/video-review";
import { forumCatalog, type ForumMessageKey } from "./messages/formula-forum";
import { notificationCatalog, type NotificationMessageKey } from "./messages/notifications";
import { wcaPlayerRatingCatalogs } from "./messages/wca-player-rating";
import { wcaCustomRankingCatalogs } from "./messages/wca-custom-ranking";
import { wcaDiyRankingCatalog, type WcaDiyRankingMessageKey } from "./messages/wca-diy-ranking";
import * as advertisements from "./messages/advertisements";
export { SUPPORTED_LOCALES, LOCALE_STORAGE_KEY, isLocale, getIntlLocale, readStoredLocale, writeStoredLocale } from "./locales";
export type { Locale } from "./locales";

const languageNames = { "lang.ja": "日本語", "lang.yue": "廣東話", "lang.ko": "한국어", "lang.fr": "Français", "lang.es": "Español" };
const additions = {
  "zh-CN": { ...adminExtra.adminExtraZhCN, ...tutorial.tutorialExtraZhCN, ...shell.shellZhCN, ...competitionExtra.competitionExtraZhCN, ...competitionPublic.competitionPublicZhCN, ...domain.domainZhCN, ...wcaPuzzle.wcaPuzzleExtraZhCN, ...management.adminManagementZhCN, ...cspPracticeCatalogs["zh-CN"], ...wcaCustomRankingCatalogs["zh-CN"], ...wcaPlayerRatingCatalogs["zh-CN"] },
  "en-US": { ...adminExtra.adminExtraEnUS, ...tutorial.tutorialExtraEnUS, ...shell.shellEnUS, ...competitionExtra.competitionExtraEnUS, ...competitionPublic.competitionPublicEnUS, ...domain.domainEnUS, ...wcaPuzzle.wcaPuzzleExtraEnUS, ...management.adminManagementEnUS, ...cspPracticeCatalogs["en-US"], ...wcaCustomRankingCatalogs["en-US"], ...wcaPlayerRatingCatalogs["en-US"] },
  ja: { ...adminExtra.adminExtraJa, ...tutorial.tutorialExtraJa, ...shell.shellJa, ...competitionExtra.competitionExtraJa, ...competitionPublic.competitionPublicJa, ...domain.domainJa, ...wcaPuzzle.wcaPuzzleExtraJa, ...management.adminManagementJa, ...cspPracticeCatalogs.ja, ...wcaCustomRankingCatalogs.ja, ...wcaPlayerRatingCatalogs.ja },
  "yue-Hant-HK": { ...adminExtra.adminExtraYue, ...tutorial.tutorialExtraYue, ...shell.shellYue, ...competitionExtra.competitionExtraYue, ...competitionPublic.competitionPublicYue, ...domain.domainYue, ...wcaPuzzle.wcaPuzzleExtraYue, ...management.adminManagementYue, ...cspPracticeCatalogs["yue-Hant-HK"], ...wcaCustomRankingCatalogs["yue-Hant-HK"], ...wcaPlayerRatingCatalogs["yue-Hant-HK"] },
  ko: { ...adminExtra.adminExtraKo, ...tutorial.tutorialExtraKo, ...shell.shellKo, ...competitionExtra.competitionExtraKo, ...competitionPublic.competitionPublicKo, ...domain.domainKo, ...wcaPuzzle.wcaPuzzleExtraKo, ...management.adminManagementKo, ...cspPracticeCatalogs.ko, ...wcaCustomRankingCatalogs.ko, ...wcaPlayerRatingCatalogs.ko },
  fr: { ...adminExtra.adminExtraFr, ...tutorial.tutorialExtraFr, ...shell.shellFr, ...competitionExtra.competitionExtraFr, ...competitionPublic.competitionPublicFr, ...domain.domainFr, ...wcaPuzzle.wcaPuzzleExtraFr, ...management.adminManagementFr, ...cspPracticeCatalogs.fr, ...wcaCustomRankingCatalogs.fr, ...wcaPlayerRatingCatalogs.fr },
  es: { ...adminExtra.adminExtraEs, ...tutorial.tutorialExtraEs, ...shell.shellEs, ...competitionExtra.competitionExtraEs, ...competitionPublic.competitionPublicEs, ...domain.domainEs, ...wcaPuzzle.wcaPuzzleExtraEs, ...management.adminManagementEs, ...cspPracticeCatalogs.es, ...wcaCustomRankingCatalogs.es, ...wcaPlayerRatingCatalogs.es },
};
export type MessageKey = PlayerCardMessageKey | LegacyMessageKey | CspPracticeMessageKey | TwoSolverScoreMessageKey | OneLookMessageKey | keyof typeof languageNames | keyof typeof team.teamMatchZhCN | keyof typeof competition.competitionAdminZhCN | keyof typeof puzzle.puzzleExtraZhCN | keyof typeof site.siteContentZhCN | keyof typeof shared.sharedZhCN | keyof typeof additions["zh-CN"] | keyof typeof finishing.finishingZhCN | advertisements.AdvertisementMessageKey | SiteAnnouncementMessageKey | ServerMonitorMessageKey | ForumMessageKey | VideoReviewMessageKey | NotificationMessageKey | WcaDiyRankingMessageKey;

export const catalogs: Record<Locale, Record<MessageKey, string>> = {
  "zh-CN": { ...serverMonitorCatalog("zh-CN"), ...playerCardCatalogs["zh-CN"], ...wcaDiyRankingCatalog("zh-CN"), ...notificationCatalog("zh-CN"), ...forumCatalog("zh-CN"), ...videoReviewCatalog("zh-CN"), ...zhCN, ...languageNames, ...team.teamMatchZhCN, ...competition.competitionAdminZhCN, ...puzzle.puzzleExtraZhCN, ...site.siteContentZhCN, ...shared.sharedZhCN, ...additions["zh-CN"], ...finishing.finishingZhCN, ...advertisements.advertisementZhCN, ...twoSolverScoreCatalog("zh-CN"), ...oneLookCatalog("zh-CN"), ...siteAnnouncementCatalog(0) },
  "en-US": { ...serverMonitorCatalog("en-US"), ...playerCardCatalogs["en-US"], ...wcaDiyRankingCatalog("en-US"), ...notificationCatalog("en-US"), ...forumCatalog("en-US"), ...videoReviewCatalog("en-US"), ...enUS, ...languageNames, ...team.teamMatchEnUS, ...competition.competitionAdminEnUS, ...puzzle.puzzleExtraEnUS, ...site.siteContentEnUS, ...shared.sharedEnUS, ...additions["en-US"], ...finishing.finishingEnUS, ...advertisements.advertisementEnUS, ...twoSolverScoreCatalog("en-US"), ...oneLookCatalog("en-US"), ...siteAnnouncementCatalog(1) },
  ja: { ...serverMonitorCatalog("ja"), ...playerCardCatalogs["ja"], ...wcaDiyRankingCatalog("ja"), ...notificationCatalog("ja"), ...forumCatalog("ja"), ...videoReviewCatalog("ja"), ...ja, ...languageNames, ...team.teamMatchJa, ...competition.competitionAdminJa, ...puzzle.puzzleExtraJa, ...site.siteContentJa, ...shared.sharedJa, ...additions.ja, ...finishing.finishingJa, ...advertisements.advertisementJa, ...twoSolverScoreCatalog("ja"), ...oneLookCatalog("ja"), ...siteAnnouncementCatalog(2) },
  "yue-Hant-HK": { ...serverMonitorCatalog("yue-Hant-HK"), ...playerCardCatalogs["yue-Hant-HK"], ...wcaDiyRankingCatalog("yue-Hant-HK"), ...notificationCatalog("yue-Hant-HK"), ...forumCatalog("yue-Hant-HK"), ...videoReviewCatalog("yue-Hant-HK"), ...yue, ...languageNames, ...team.teamMatchYue, ...competition.competitionAdminYue, ...puzzle.puzzleExtraYue, ...site.siteContentYue, ...shared.sharedYue, ...additions["yue-Hant-HK"], ...finishing.finishingYue, ...advertisements.advertisementYue, ...twoSolverScoreCatalog("yue-Hant-HK"), ...oneLookCatalog("yue-Hant-HK"), ...siteAnnouncementCatalog(3) },
  ko: { ...serverMonitorCatalog("ko"), ...playerCardCatalogs["ko"], ...wcaDiyRankingCatalog("ko"), ...notificationCatalog("ko"), ...forumCatalog("ko"), ...videoReviewCatalog("ko"), ...ko, ...languageNames, ...team.teamMatchKo, ...competition.competitionAdminKo, ...puzzle.puzzleExtraKo, ...site.siteContentKo, ...shared.sharedKo, ...additions.ko, ...finishing.finishingKo, ...advertisements.advertisementKo, ...twoSolverScoreCatalog("ko"), ...oneLookCatalog("ko"), ...siteAnnouncementCatalog(4) },
  fr: { ...serverMonitorCatalog("fr"), ...playerCardCatalogs["fr"], ...wcaDiyRankingCatalog("fr"), ...notificationCatalog("fr"), ...forumCatalog("fr"), ...videoReviewCatalog("fr"), ...fr, ...languageNames, ...team.teamMatchFr, ...competition.competitionAdminFr, ...puzzle.puzzleExtraFr, ...site.siteContentFr, ...shared.sharedFr, ...additions.fr, ...finishing.finishingFr, ...advertisements.advertisementFr, ...twoSolverScoreCatalog("fr"), ...oneLookCatalog("fr"), ...siteAnnouncementCatalog(5) },
  es: { ...serverMonitorCatalog("es"), ...playerCardCatalogs["es"], ...wcaDiyRankingCatalog("es"), ...notificationCatalog("es"), ...forumCatalog("es"), ...videoReviewCatalog("es"), ...es, ...languageNames, ...team.teamMatchEs, ...competition.competitionAdminEs, ...puzzle.puzzleExtraEs, ...site.siteContentEs, ...shared.sharedEs, ...additions.es, ...finishing.finishingEs, ...advertisements.advertisementEs, ...twoSolverScoreCatalog("es"), ...oneLookCatalog("es"), ...siteAnnouncementCatalog(6) },
};
export function translate(locale: Locale, key: MessageKey): string {
  const catalog = catalogs[isLocale(locale) ? locale : "zh-CN"];
  if (Object.hasOwn(catalog, key)) return catalog[key];
  return Object.hasOwn(catalogs["zh-CN"], key) ? catalogs["zh-CN"][key] : key;
}

export function translateWithParams(
  locale: Locale,
  key: MessageKey,
  params: Record<string, string | number>,
): string {
  return formatMessage(isLocale(locale) ? locale : "zh-CN", key, translate(locale, key), params);
}
