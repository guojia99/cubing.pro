"use client";

import { Box, Button, Flex, HStack, Text } from "@chakra-ui/react";
import { Fragment, useState } from "react";
import { LuChevronDown, LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { getIntlLocale } from "@/i18n/locales";
import type { ProficiencyLevel } from "@/services/cubing-pro/algs/formulaPracticeProficiency";
import PracticeProficiency from "@/views/Algs/components/PracticeProficiency";
import CspCasePreview from "./CspCasePreview";
import { cspProficiencyStats, type CspPracticeItem, type CspRating } from "./practice";

const colors: Record<CspRating, string> = {
  mastered: "signal.success", skilled: "accent", average: "signal.info",
  unskilled: "signal.warning", unknown: "signal.destructive", unrated: "border.strong",
};
const PAGE_SIZE = 5;

type Props = {
  items: CspPracticeItem[];
  selectedItems: CspPracticeItem[];
  levels: Record<string, ProficiencyLevel>;
  rate: (id: string, level: ProficiencyLevel) => void;
  displayCaseName: (name: string, variant?: string) => string;
};

function RatingCases({ items, levels, rate, displayCaseName }: Omit<Props, "selectedItems">) {
  const { t } = useI18n();
  const [page, setPage] = useState(1);
  const pages = Math.ceil(items.length / PAGE_SIZE);
  // Changing a rating moves a case out of this group, possibly removing the last page.
  const current = Math.min(page, pages);
  return <Box px="2">
    {items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map(item => {
      const name = displayCaseName(item.shapeName, item.variant);
      return <Flex key={item.id} role="group" aria-label={name} align="center" py="1" gap="2" borderTopWidth="1px">
        <CspCasePreview item={item} small />
        <Flex flex="1" minW="0" align="center" justify={{ base: "center", sm: "space-between" }} wrap="wrap" gapX="2">
          <Text as="span" fontWeight="medium" textAlign="center" overflowWrap="anywhere">{name}</Text>
          <PracticeProficiency value={levels[item.id]} onChange={level => rate(item.id, level)} />
        </Flex>
      </Flex>;
    })}
    {pages > 1 && <HStack justify="center" gap="3" py="1" fontSize="xs">
      <Button size="sm" variant="outline" aria-label={t("algs.practice.previousPage")} disabled={current === 1} onClick={() => setPage(current - 1)}><LuChevronLeft /></Button>
      <span>{current} / {pages}</span>
      <Button size="sm" variant="outline" aria-label={t("algs.practice.nextPage")} disabled={current === pages} onClick={() => setPage(current + 1)}><LuChevronRight /></Button>
    </HStack>}
  </Box>;
}

export default function CspProficiencyStats({ items, selectedItems, ...props }: Props) {
  const { t, tf, locale } = useI18n();
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [expanded, setExpanded] = useState<CspRating | null>(null);
  const { total, rated, rows } = cspProficiencyStats(selectedOnly ? selectedItems : items, props.levels);
  const percent = new Intl.NumberFormat(getIntlLocale(locale), { style: "percent", maximumFractionDigits: 1 });

  return <>
    <Flex justify="space-between" align="center" gap="2" wrap="wrap" mb="3">
      <HStack bg="segment.track" p="1" gap="1" rounded="lg" minW="0">
        {[false, true].map(selected => <Button key={String(selected)} size="xs" variant={selected === selectedOnly ? "solid" : "ghost"}
          colorPalette="brand" color={selected === selectedOnly ? "brand.contrast" : "fg"}
          aria-pressed={selected === selectedOnly} disabled={selected && !selectedItems.length}
          whiteSpace="normal" h="auto" minH="8" px="2" onClick={() => { setSelectedOnly(selected); setExpanded(null); }}>
          {t(selected ? "csp.practice.selectedCases" : "csp.practice.allCases")}
        </Button>)}
      </HStack>
      <Text as="span" role="status" fontSize="sm" fontWeight="medium">{tf("csp.practice.rated", { count: rated, total })}</Text>
    </Flex>
    <Flex h="2" rounded="full" overflow="hidden" mb="3" aria-hidden>
      {rows.map(row => <Box key={row.level} flexGrow={row.items.length} bg={colors[row.level]} />)}
    </Flex>
    <table className="csp-stats">
      <thead><tr>
        <th scope="col">{t("algs.proficiency")}</th>
        <th scope="col">{t("csp.practice.odd")}</th>
        <th scope="col">{t("csp.practice.even")}</th>
        <th scope="col">{t("csp.practice.total")}</th>
        <th scope="col">{t("csp.practice.share")}</th>
      </tr></thead>
      <tbody>{rows.map(row => {
        const { level, items, odd, even } = row;
        const label = level === "unrated" ? t("csp.practice.unrated") : t(`algs.formulaPractice.proficiency.${level}`);
        const open = expanded === level && items.length > 0;
        return <Fragment key={level}>
          <tr className="csp-stat-row">
            <th scope="row">
              <button type="button" disabled={!items.length} aria-expanded={open} onClick={() => setExpanded(open ? null : level)}>
                <Box as="span" boxSize="2" rounded="full" bg={colors[level]} flexShrink={0} />
                {label}
                {!!items.length && <LuChevronDown aria-hidden />}
              </button>
            </th>
            <td>{odd}</td><td>{even}</td><td><strong>{items.length}</strong></td>
            <td>{percent.format(total ? items.length / total : 0)}</td>
          </tr>
          {open && <tr><td colSpan={5}><RatingCases items={items} {...props} /></td></tr>}
        </Fragment>;
      })}</tbody>
    </table>
  </>;
}
