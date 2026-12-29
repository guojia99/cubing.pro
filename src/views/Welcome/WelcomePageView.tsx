"use client";

import { Stack } from "@chakra-ui/react";
import NextLink from "next/link";
import { LuArrowUpRight, LuBookOpen, LuGithub, LuMessageSquare, LuTrophy, LuCalendarDays } from "react-icons/lu";

import { useI18n } from "@/contexts/I18nProvider";
import { getSiteContent } from "@/i18n/messages/site-content";
import { ExternalLinksHomeSection } from "@/views/ExternalLinks/ExternalLinksHomeSection";
import { AdvertisementCarousel } from "./AdvertisementCarousel";
import { BuyCoffeeQuickJump } from "./BuyCoffeeQuickJump";
import { HomeIllustration } from "./HomeIllustration";
import { ThanksSection } from "./ThanksSection";
import { WelcomeInfoCards } from "./WelcomeInfoCards";
import "./welcome.css";

export function WelcomePageView() {
  const { t, locale } = useI18n();
  const sc = getSiteContent(locale);
  return (
    <Stack className="welcome-page" gap={{ base: "4", md: "6" }} maxW="var(--page-max)" mx="auto" w="full">
      <section className="welcome-hero">
        <div className="welcome-intro">
          <div className="welcome-brand">CUBING PRO</div>
          <h1>{sc("siteContent.heroTitle")}</h1>
          <p>{sc("siteContent.heroIntro")}</p>
          <div className="welcome-actions">
            <NextLink href="/algs"><LuBookOpen />{t("nav.algs")}</NextLink>
            <NextLink href="/group-competitions/competitions"><LuTrophy />{t("nav.groupCompetitions")}</NextLink>
            <NextLink href="/wca/summary"><LuCalendarDays />{t("shell.route.wca-summary")}</NextLink>
          </div>
        </div>
        <HomeIllustration />
      </section>
      <WelcomeInfoCards />
      <ThanksSection />
      <AdvertisementCarousel />
      <ExternalLinksHomeSection />
      <BuyCoffeeQuickJump />
      <div className="welcome-contribute">
        <a href="https://github.com/guojia99/cubing.pro" target="_blank" rel="noopener noreferrer" title={sc("siteContent.githubDescription")}>
          <LuGithub />{sc("siteContent.githubRepository")}<LuArrowUpRight />
        </a>
        <a href="https://github.com/guojia99/cubing.pro/issues/new" target="_blank" rel="noopener noreferrer" title={sc("siteContent.githubIssueDescription")}>
          <LuMessageSquare />{sc("siteContent.githubIssue")}<LuArrowUpRight />
        </a>
      </div>
    </Stack>
  );
}
