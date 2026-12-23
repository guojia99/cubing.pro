"use client";

import { translateShared } from "@/i18n/messages/shared";
import { translateWcaPuzzleExtra } from "@/i18n/messages/wca-puzzle-extra";

import {
  Badge,
  Box,
  Button,
  Card,
  CloseButton,
  Collapsible,
  Dialog,
  Drawer,
  Flex,
  Grid,
  GridItem,
  Heading,
  HStack,
  IconButton,
  Input,
  Separator,
  SimpleGrid,
  Skeleton,
  Spinner,
  Tabs,
  Text,
  VStack,
} from "@chakra-ui/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { LuArrowLeft, LuArrowUp, LuListFilter, LuSettings } from "react-icons/lu";

import { useI18n } from "@/contexts/I18nProvider";
import { translatePuzzleExtra as extra } from "@/i18n/messages/puzzle-extra";
import {
  getAlgCubeClass,
  type AlgClassDetail,
  type AlgItem,
} from "@/services/cubing-pro/algs/algs";
import {
  buildGroupKey,
} from "@/services/cubing-pro/algs/formulaPracticeSelection";
import {
  getFormulaProficiency,
} from "@/services/cubing-pro/algs/formulaPracticeProficiency";

import { SetDiscussionButton, DiscussionButton, ForumScope } from "./forum/ForumScope";
import AlgsFormulaCard from "./components/AlgsFormulaCard";
import AlgsFormulaCardWide from "./components/AlgsFormulaCardWide";
import FormulaExportDialog from "./components/FormulaExportDialog";
import AlgsFilterPanel from "./components/AlgsFilterPanel";
import AlgsPageSettingsPanel from "./components/AlgsPageSettingsPanel";
import AlgsModal from "./components/AlgsModal";
import AlgsPracticeToolsPanel from "./components/AlgsPracticeToolsPanel";
import FormulaRandomPickModal from "./components/FormulaRandomPickModal";
import FormulaPracticeModal from "./components/FormulaPracticeModal";
import BatchCustomFormulaModal from "./components/BatchCustomFormulaModal";
import UsageInstructionsModal from "./components/UsageInstructionsModal";
import type { FormulaItem } from "./types";

import {
  getColumnsPerRow,
  setColumnsPerRow as persistColumnsPerRow,
  getHideAltFormulas,
  setHideAltFormulas as persistHideAltFormulas,
  getHiddenFormulaKeys,
  setHiddenFormulaKeys as persistHiddenFormulaKeys,
  getUseVisualCubeRenderer,
  setUseVisualCubeRenderer as persistUseVisualCubeRenderer,
  getFormulaFontSize,
  setFormulaFontSize as persistFormulaFontSize,
  getDiagramSize,
  setDiagramSize as persistDiagramSize,
  getHideFormulaDiagram,
  setHideFormulaDiagram as persistHideFormulaDiagram,
  getRemoveInitialAuf,
  setRemoveInitialAuf as persistRemoveInitialAuf,
  buildAlgsKey,
} from "./utils/storage";
import {
  getFormulaFontFamily,
  setFormulaFontFamily as persistFormulaFontFamily,
  type FormulaFontFamilyId,
} from "./utils/formulaFontFamily";
import { useReleaseOverlayOnUnmount } from "@/lib/overlayCleanup";
import { isVisualCubeCube } from "./utils/visualCubeCube";
import { selectedFormula } from "./utils/selectedFormula";
import { splitInitialAuf } from "./utils/initialAuf";
import { getAlgDisplayName, getAlgGroupName } from "./utils/algDisplayName";
import { getCustomAlgs } from "@/services/cubing-pro/algs/customAlgs";
import { collectFormulaVariantKeys, collectVisibleFormulaKeys, collectVisibleRawFormulaKeys } from "./utils/algsFormulaFilter";
import { groupFormulaItemsByCase, legacyFormulaKey } from "./utils/formulaPracticeCases";
import { parseFormulaDeepLink, resolveFormulaDeepLink } from "./utils/formulaDeepLink";
import "./styles/algsDetail.css";
import "./styles/algsUi.css";

interface ModalState {
  items: FormulaItem[];
  index: number;
  initialLibraryIndex?: number;
}

interface Props {
  cube: string;
  classId: string;
}

export function AlgsDetailView({ cube, classId }: Props) {
  const { t, locale } = useI18n();
  const query = useSearchParams()?.toString() ?? "";
  const deepLink = useMemo(() => parseFormulaDeepLink(query), [query]);
  const routeKey = JSON.stringify([cube, classId]);
  const deepLinkFingerprint = JSON.stringify([cube, classId, query]);
  const handledDeepLink = useRef<string | null>(null);
  const [loadedRoute, setLoadedRoute] = useState<string | null>(null);
  const [deepLinkNotice, setDeepLinkNotice] = useState<"invalid" | "missing" | "ambiguous" | null>(null);

  const [data, setData] = useState<AlgClassDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedSets, setSelectedSets] = useState<string[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [hiddenFormulaKeys, setHiddenKeys] = useState<string[]>([]);
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentWidth, setContentWidth] = useState(0);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState("appearance");
  const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const afterSettingsClose = useRef<(() => void) | null>(null);
  const [formulaFontSize, setFontSizeState] = useState(() => getFormulaFontSize());
  const [removeInitialAuf, setRemoveInitialAuf] = useState(getRemoveInitialAuf);
  const [formulaFontFamily, setFontFamilyState] = useState<FormulaFontFamilyId>(() => getFormulaFontFamily());
  const [useVisualCube, setVisualCubeState] = useState(() => getUseVisualCubeRenderer());
  const [columnsPerRow, setColumnsState] = useState(() => getColumnsPerRow(cube, classId));
  const [hideAltFormulas, setHideAltState] = useState(() => getHideAltFormulas(cube, classId));
  const [diagramSize, setDiagramSizeState] = useState(() => getDiagramSize());
  const [hideFormulaDiagram, setHideFormulaDiagramState] = useState(() =>
    getHideFormulaDiagram(),
  );

  useEffect(() => {
    const element = contentRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setContentWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [loading, data]);

  const cardMinWidth = Math.max(196, hideFormulaDiagram ? 0 : diagramSize + 22);
  const gridColumns = Math.min(columnsPerRow, Math.max(1, Math.floor((contentWidth - 26 + 8) / (cardMinWidth + 8))));
  const cardLayout = {
    "--algs-grid-columns": gridColumns,
    "--algs-diagram-height": `${hideFormulaDiagram ? 0 : diagramSize}px`,
    "--algs-formula-height": `${formulaFontSize * 1.4 * 3 + 12}px`,
    "--algs-wide-formula-height": `${formulaFontSize * 1.45 * 2}px`,
    "--algs-wide-formula-rows": hideAltFormulas ? 1 : 4,
  } as CSSProperties;

  const [statModalOpen, setStatModalOpen] = useState(false);
  const [modalState, setModalState] = useState<ModalState | null>(null);
  const [formulaRandomModalOpen, setFormulaRandomModalOpen] = useState(false);
  const [formulaRandomModalMode, setFormulaRandomModalMode] = useState<
    "random" | "history"
  >("random");
  const [formulaRandomRefreshKey, setFormulaRandomRefreshKey] = useState(0);
  const [unskilledRefreshKey, setUnskilledRefreshKey] = useState(0);
  const [usageInstructionsOpen, setUsageInstructionsOpen] = useState(false);
  const [formulaPracticeOpen, setFormulaPracticeOpen] = useState(false);
  const [batchCustomOpen, setBatchCustomOpen] = useState(false);

  const handleChanged = useCallback(() => {
    setRefreshVersion((version) => version + 1);
    setUnskilledRefreshKey((version) => version + 1);
  }, []);

  const handleRemoveInitialAuf = useCallback((enabled: boolean) => {
    persistRemoveInitialAuf(enabled);
    setRemoveInitialAuf(enabled);
  }, []);

  useReleaseOverlayOnUnmount();

  useEffect(() => {
    setColumnsState(getColumnsPerRow(cube, classId));
    setHideAltState(getHideAltFormulas(cube, classId));
  }, [cube, classId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadedRoute(null);
    setSearch("");
    setModalState(null);
    getAlgCubeClass(cube, classId)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setLoadedRoute(routeKey);
        const sKeys = d.setKeys ?? d.sets.map((s) => s.name);
        setSelectedSets(sKeys);
        const gKeys: string[] = [];
        d.sets.forEach((set) => {
          const names = set.groups_keys ?? set.groups.map((g) => g.name);
          names.forEach((gName) => {
            gKeys.push(buildGroupKey(set.name, gName));
          });
        });
        setSelectedGroups(gKeys);
        setHiddenKeys(getHiddenFormulaKeys(cube, classId));
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cube, classId, routeKey]);

  useEffect(() => {
    handledDeepLink.current = null;
    setDeepLinkNotice(null);
    setModalState(null);
  }, [deepLinkFingerprint]);

  useEffect(() => {
    if (handledDeepLink.current === deepLinkFingerprint) return;
    if (deepLink.kind === "none") {
      handledDeepLink.current = deepLinkFingerprint;
      return;
    }
    if (deepLink.kind === "invalid") {
      handledDeepLink.current = deepLinkFingerprint;
      setDeepLinkNotice("invalid");
      return;
    }
    // A route can render once with the previous route's data before its fetch effect runs.
    if (loading || !data || loadedRoute !== routeKey) return;
    const target = deepLink.kind === "solution" ? { solutionId: deepLink.solutionId } : deepLink.target;
    let cancelled = false;
    const resolve = async () => {
      let result = resolveFormulaDeepLink(data, target);
      if (result.kind === "missing" && cube === "sq1" && classId === "CSP") {
        // Only the linked dialog uses historical data. Keep the grid and practice list current.
        try {
          const archive = await getAlgCubeClass(cube, classId, "legacy");
          result = resolveFormulaDeepLink(archive, target);
        } catch {
          // Preserve the usual missing-link notice if the archive is unavailable.
        }
      }
      if (cancelled) return;
      handledDeepLink.current = deepLinkFingerprint;
      if (result.kind !== "found") {
        setDeepLinkNotice(result.kind);
        return;
      }
      setModalState({ items: result.items, index: result.index, initialLibraryIndex: result.libraryIndex });
    };
    void resolve();
    return () => { cancelled = true; };
  }, [deepLink, deepLinkFingerprint, loading, data, loadedRoute, routeKey, cube, classId]);

  const setKeys = useMemo(
    () => data?.setKeys ?? data?.sets.map((s) => s.name) ?? [],
    [data],
  );

  const hiddenSet = useMemo(() => new Set(hiddenFormulaKeys), [hiddenFormulaKeys]);

  const visibleGroups = useMemo(() => {
    if (!data) return [];
    const result: {
      setName: string;
      setId?: string;
      groupName: string;
      groupId?: string;
      setColorIndex: number;
      algs: AlgItem[];
    }[] = [];

    data.sets.forEach((set, si) => {
      if (!selectedSets.includes(set.name)) return;
      const gNames = set.groups_keys ?? set.groups.map((g) => g.name);
      const groups = set.groups;
      gNames.forEach((gName, gi) => {
        const gKey = buildGroupKey(set.name, gName);
        if (!selectedGroups.includes(gKey)) return;
        const formulaItems = (groups[gi]?.algs ?? []).map((alg) => ({
          alg,
          setName: set.name,
          groupName: gName,
        }));
        const algs = groupFormulaItemsByCase(formulaItems).flatMap((item) => {
          const caseKey = legacyFormulaKey(item);
          if (hiddenSet.has(caseKey)) return [];
          const visibleVariants = (item.variants ?? [item]).filter(
            (variant) => !hiddenSet.has(legacyFormulaKey(variant)),
          );
          if (visibleVariants.length === 0) return [];
          return groupFormulaItemsByCase(visibleVariants).map((visibleItem) => visibleItem.alg);
        });
        if (algs.length > 0) {
          result.push({
            setName: set.name,
            setId: set.setId,
            groupName: gName,
            groupId: groups[gi]?.groupId,
            setColorIndex: si,
            algs,
          });
        }
      });
    });

    return result;
  }, [data, selectedSets, selectedGroups, hiddenSet]);

  const allModalItems = useMemo(() => {
    const items: FormulaItem[] = [];
    visibleGroups.forEach((g) => {
      g.algs.forEach((alg) => {
        const variants = (alg.catalogVariants ?? [alg]).map((variant) => ({
          alg: variant,
          setName: g.setName,
          groupName: g.groupName,
        }));
        items.push({ alg, setName: g.setName, groupName: g.groupName, variants });
      });
    });
    return items;
  }, [visibleGroups]);

  // Search only changes the library display, never the selected practice scope.
  const displayedGroups = useMemo(() => {
    void refreshVersion; // Local custom formulas can change without a data refetch.
    const query = deferredSearch.trim().toLocaleLowerCase();
    if (!query) return visibleGroups;
    return visibleGroups.flatMap((group) => {
      const algs = group.algs.filter((alg) => {
        const custom = getCustomAlgs(buildAlgsKey(cube, classId, group.setName, group.groupName, alg.name));
        const formulas = [...alg.algs, ...custom];
        return [group.setName, group.groupName, getAlgGroupName(locale, classId, group.groupName, group.setName), alg.name,
          getAlgDisplayName(alg, locale, group.setName), ...formulas,
          ...formulas.map((text) => splitInitialAuf(cube, classId, text, removeInitialAuf).formula)]
          .some((value) => value.toLocaleLowerCase().includes(query));
      });
      return algs.length ? [{ ...group, algs }] : [];
    });
  }, [visibleGroups, deferredSearch, cube, classId, locale, refreshVersion, removeInitialAuf]);
  const displayedCount = displayedGroups.reduce((count, group) => count + group.algs.length, 0);

  const settingsPreview = useMemo(() => {
    void refreshVersion;
    const first = allModalItems[0];
    if (!first) {
      return {
        formula: "",
        name: "",
        imageSvg: "",
        scramble: "",
        setName: "",
        groupName: "",
      };
    }
    const { formula, scramble } = selectedFormula(cube, classId, first.setName, first.groupName, first.alg);
    return {
      formula,
      name: getAlgDisplayName(first.alg, locale, first.setName),
      imageSvg: first.alg.image ?? "",
      scramble,
      setName: first.setName,
      groupName: first.groupName,
    };
  }, [allModalItems, cube, classId, locale, refreshVersion]);

  const totalFormulas = useMemo(
    () => visibleGroups.reduce((s, g) => s + g.algs.length, 0),
    [visibleGroups],
  );

  const proficiencyStats = useMemo(() => {
    void refreshVersion;
    void statModalOpen; // Also reload changes made in the existing proficiency tool.
    const map = getFormulaProficiency(cube, classId);
    const entries = Object.values(map);
    return {
      total: entries.length,
      mastered: entries.filter((l) => l === "mastered").length,
      skilled: entries.filter((l) => l === "skilled").length,
      average: entries.filter((l) => l === "average").length,
      unskilled: entries.filter((l) => l === "unskilled").length,
      unknown: entries.filter((l) => l === "unknown").length,
    };
  }, [cube, classId, refreshVersion, statModalOpen]);

  const setFormulaCounts = useMemo(() => {
    if (!data) return [];
    return data.sets.map((set) => ({
      name: set.name,
      count: set.groups.reduce((s, g) => s + g.algs.length, 0),
    }));
  }, [data]);

  const handleSetToggle = useCallback((name: string) => {
    setSelectedSets((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name],
    );
  }, []);

  const handleGroupToggle = useCallback((key: string) => {
    setSelectedGroups((prev) =>
      prev.includes(key) ? prev.filter((g) => g !== key) : [...prev, key],
    );
  }, []);

  const handleFormulaToggle = useCallback(
    (key: string) => {
      const variantKeys = data ? collectFormulaVariantKeys(data, key) : [];
      setHiddenKeys((prev) => {
        const isVisible = !prev.includes(key)
          && variantKeys.some((variantKey) => !prev.includes(variantKey));
        const next = isVisible
          ? [...prev, key]
          : prev.filter((hiddenKey) => hiddenKey !== key && !variantKeys.includes(hiddenKey));
        persistHiddenFormulaKeys(cube, classId, next);
        return next;
      });
    },
    [cube, classId, data],
  );

  const handleSetSelectAll = useCallback(() => {
    if (!data) return;
    setSelectedSets(data.setKeys ?? data.sets.map((s) => s.name));
  }, [data]);

  const handleSetDeselectAll = useCallback(() => setSelectedSets([]), []);

  const handleGroupSelectAll = useCallback(() => {
    if (!data) return;
    const all: string[] = [];
    data.sets.forEach((set) => {
      const names = set.groups_keys ?? set.groups.map((g) => g.name);
      names.forEach((gName) => all.push(buildGroupKey(set.name, gName)));
    });
    setSelectedGroups(all);
  }, [data]);

  const handleGroupDeselectAll = useCallback(() => setSelectedGroups([]), []);

  const handleFormulaSelectAll = useCallback(() => {
    if (!data) return;
    const scope = new Set([
      ...collectVisibleFormulaKeys(data, selectedSets, selectedGroups),
      ...collectVisibleRawFormulaKeys(data, selectedSets, selectedGroups),
    ]);
    setHiddenKeys((previous) => {
      const next = previous.filter((key) => !scope.has(key));
      persistHiddenFormulaKeys(cube, classId, next);
      return next;
    });
  }, [data, selectedSets, selectedGroups, cube, classId]);

  const handleFormulaDeselectAll = useCallback(() => {
    if (!data) return;
    const keys = collectVisibleFormulaKeys(data, selectedSets, selectedGroups);
    setHiddenKeys((previous) => {
      const next = [...new Set([...previous, ...keys])];
      persistHiddenFormulaKeys(cube, classId, next);
      return next;
    });
  }, [data, selectedSets, selectedGroups, cube, classId]);

  const handleFontSizeChange = useCallback((n: number) => {
    persistFormulaFontSize(n);
    setFontSizeState(n);
  }, []);

  const handleFontFamilyChange = useCallback((id: FormulaFontFamilyId) => {
    persistFormulaFontFamily(id);
    setFontFamilyState(id);
  }, []);

  const handleColumnsChange = useCallback(
    (n: number) => {
      persistColumnsPerRow(cube, classId, n);
      setColumnsState(n);
    },
    [cube, classId],
  );

  const handleVisualCubeChange = useCallback((b: boolean) => {
    persistUseVisualCubeRenderer(b);
    setVisualCubeState(b);
  }, []);

  const handleHideAltFormulasChange = useCallback(
    (b: boolean) => {
      persistHideAltFormulas(cube, classId, b);
      setHideAltState(b);
    },
    [cube, classId],
  );

  const handleDiagramSizeChange = useCallback((n: number) => {
    persistDiagramSize(n);
    setDiagramSizeState(n);
  }, []);

  const handleHideFormulaDiagramChange = useCallback((b: boolean) => {
    persistHideFormulaDiagram(b);
    setHideFormulaDiagramState(b);
  }, []);

  const handleScrollTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openSettings = (tab: "appearance" | "filter", trigger: HTMLButtonElement) => {
    settingsTriggerRef.current = trigger;
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const closeSettingsThen = (action: () => void) => {
    afterSettingsClose.current = action;
    setSettingsOpen(false);
  };

  const handleOpenModalByIndex = useCallback(
    (index: number) => {
      setModalState({ items: allModalItems, index });
    },
    [allModalItems],
  );

  const handleOpenModal = useCallback(
    (setName: string, groupName: string, alg: AlgItem) => {
      const idx = allModalItems.findIndex(
        (m) =>
          m.setName === setName &&
          m.groupName === groupName &&
          m.alg.name === alg.name,
      );
      handleOpenModalByIndex(idx >= 0 ? idx : 0);
    },
    [allModalItems, handleOpenModalByIndex],
  );

  const handleModalNavigate = useCallback((index: number) => {
    setModalState((prev) => (prev ? { items: prev.items, index } : null));
  }, []);

  const handleModalClose = useCallback(() => setModalState(null), []);

  useEffect(() => {
    if (loading || !data) return;
    const anchor = window.location.hash.slice(1);
    if (anchor.startsWith("set-")) document.getElementById(anchor)?.scrollIntoView({ block: "start" });
  }, [loading, data]);

  const formulaGroups = useMemo(() => displayedGroups.map((group, index) => {
    const label = getAlgGroupName(locale, classId, group.groupName, group.setName);
    return (
      <Fragment key={`${group.setId ?? group.setColorIndex}::${group.groupId ?? group.groupName}`}>
        {data!.sets.length > 1 && (index === 0 || displayedGroups[index - 1].setColorIndex !== group.setColorIndex) && (
          <HStack id={group.setId ? `set-${group.setId}` : undefined} scrollMarginTop="24" flexWrap="wrap" gap={2} mt={2}>
            <Heading as="h2" fontSize="md">{group.setName}</Heading>
            <SetDiscussionButton id={group.setId} name={group.setName} />
          </HStack>
        )}
      <Card.Root
        id={`algs-group-${encodeURIComponent(buildGroupKey(group.setName, group.groupName))}`}
        className="algs-detail-group"
        variant="outline"
        borderRadius="xl"
        bg="bg.elevated"
        borderColor="border"
        minW={0}
      >
        <Card.Body p={3} gap={0}>
          <HStack className="algs-detail-group-heading" flexWrap="wrap" gap={2} mb={2} align="center" minW={0}>
            <Badge
              colorPalette="brand"
              variant="subtle"
              borderRadius="md"
              px={2}
              py={0}
              h="22px"
              lineHeight="20px"
              fontSize="11px"
              flexShrink={0}
            >
              {group.setName}
            </Badge>
            <Heading as="h2"
              fontSize="xs"
              fontWeight="medium"
              color="fg.muted"
              lineHeight="22px"
              truncate
              title={label}
            >
              {label}
            </Heading>
            {group.groupId && <DiscussionButton kind="group" id={group.groupId} />}
            <Text fontSize="11px" lineHeight="22px" color="fg.muted" ml="auto" flexShrink={0}>
              {group.algs.length}
            </Text>
          </HStack>

          <Grid className={`algs-case-grid${columnsPerRow === 1 ? " algs-case-grid--wide" : ""}`}>
            {group.algs.map((alg) => {
              const cardKey = `${group.setName}:${group.groupName}:${alg.name}`;
              if (columnsPerRow === 1) {
                return (
                  <GridItem key={cardKey} minW={0}>
                    <AlgsFormulaCardWide
                      cube={cube}
                      classId={classId}
                      setName={group.setName}
                      groupName={group.groupName}
                      alg={alg}
                      setColorIndex={group.setColorIndex}
                      formulaFontSize={formulaFontSize}
                      formulaFontFamily={formulaFontFamily}
                      useVisualCube={useVisualCube}
                      diagramSize={diagramSize}
                      hideFormulaDiagram={hideFormulaDiagram}
                      removeInitialAuf={removeInitialAuf}
                      hideAltFormulas={hideAltFormulas}
                      refreshVersion={refreshVersion}
                      onOpenModal={() =>
                        handleOpenModal(
                          group.setName,
                          group.groupName,
                          alg,
                        )
                      }
                    />
                  </GridItem>
                );
              }
              return (
                <GridItem key={cardKey} minW={0}>
                  <AlgsFormulaCard
                    cube={cube}
                    classId={classId}
                    setName={group.setName}
                    groupName={group.groupName}
                    alg={alg}
                    setColorIndex={group.setColorIndex}
                    formulaFontSize={formulaFontSize}
                    formulaFontFamily={formulaFontFamily}
                    useVisualCube={useVisualCube}
                    diagramSize={diagramSize}
                    hideFormulaDiagram={hideFormulaDiagram}
                    removeInitialAuf={removeInitialAuf}
                    refreshVersion={refreshVersion}
                    onClick={() =>
                      handleOpenModal(
                        group.setName,
                        group.groupName,
                        alg,
                      )
                    }
                  />
                </GridItem>
              );
            })}
          </Grid>
        </Card.Body>
      </Card.Root>
      </Fragment>
    );
  }), [data, displayedGroups, columnsPerRow, cube, classId, locale, formulaFontSize, formulaFontFamily, useVisualCube, diagramSize, hideFormulaDiagram, hideAltFormulas, removeInitialAuf, refreshVersion, handleOpenModal]);

  const showVisualCubeSwitch = isVisualCubeCube(cube);
  const showHideAltFormulas = columnsPerRow === 1;

  if (loading) {
    return (
      <VStack gap={4} py={8} align="stretch">
        <HStack gap={3}>
          <Skeleton height="32px" width="100px" />
          <Skeleton height="32px" width="200px" />
        </HStack>
        <Skeleton height="20px" width="160px" />
        <Separator />
        <Card.Root variant="outline" borderRadius="xl">
          <Card.Body p={4}>
            <Skeleton height="24px" width="120px" mb={3} />
            <SimpleGrid columns={{ base: 2, sm: 3, md: 5 }} gap={3}>
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} height="100px" borderRadius="lg" />
              ))}
            </SimpleGrid>
          </Card.Body>
        </Card.Root>
        <Separator />
        <Grid templateColumns={{ base: "1fr", md: "repeat(2, minmax(0, 1fr))", xl: "repeat(4, minmax(0, 1fr))" }} gap={4}>
          {Array.from({ length: 8 }).map((_, i) => (
            <GridItem key={i}>
              <Skeleton height="220px" borderRadius="xl" />
            </GridItem>
          ))}
        </Grid>
        <Flex justify="center" py={6}>
          <Spinner size="lg" colorPalette="brand" />
        </Flex>
      </VStack>
    );
  }

  if (!data) {
    return (
      <VStack gap={4} py={12}>
        <Text color="fg.muted" fontSize="lg">
          {t("algs.loadError")}
        </Text>
        <Button variant="outline" colorPalette="brand" asChild>
          <Link href="/algs">← {t("algs.backToList")}</Link>
        </Button>
      </VStack>
    );
  }

  const toolsPanel = allModalItems.length > 0 && (
    <AlgsPracticeToolsPanel
      cube={cube}
      classId={classId}
      flatAlgs={allModalItems}
      removeInitialAuf={removeInitialAuf}
      showRandomPick={allModalItems.length >= 8}
      formulaRandomRefreshKey={formulaRandomRefreshKey}
      unskilledRefreshKey={unskilledRefreshKey}
      onOpenRandom={() => closeSettingsThen(() => {
        setFormulaRandomModalMode("random");
        setFormulaRandomModalOpen(true);
      })}
      onOpenHistory={() => closeSettingsThen(() => {
        setFormulaRandomModalMode("history");
        setFormulaRandomModalOpen(true);
      })}
      onPickFormula={(index) => closeSettingsThen(() => handleOpenModalByIndex(index))}
      onOpenFormulaPractice={() => closeSettingsThen(() => setFormulaPracticeOpen(true))}
      onOpenBatchCustom={() => closeSettingsThen(() => setBatchCustomOpen(true))}
    />
  );

  return (
    <ForumScope cube={cube} classId={classId} resumeReady={loadedRoute === routeKey && (
      deepLink.kind === "none" || modalState !== null || deepLinkNotice !== null
    )}>
      <Box className="algs-detail-shell">
      {deepLinkNotice && (
        <HStack role="alert" borderWidth="1px" borderRadius="md" p={3} mb={3}>
          <Text flex={1}>{t(`algs.deepLink.${deepLinkNotice}`)}</Text>
          <CloseButton size="sm" aria-label={t("algs.deepLink.dismiss")} onClick={() => setDeepLinkNotice(null)} />
        </HStack>
      )}
      <Box className="algs-detail-workbench" style={cardLayout}>
        <header className="algs-detail-header">
          <HStack flexWrap="wrap" gap={2} minW={0} align="center">
            <IconButton variant="ghost" size="sm" flexShrink={0} asChild>
              <Link href="/algs" aria-label={t("algs.backToList")} title={t("algs.backToList")}>
                <LuArrowLeft aria-hidden="true" />
              </Link>
            </IconButton>
            <Heading as="h1" fontSize={{ base: "md", md: "lg" }} lineHeight="short" overflowWrap="anywhere">
              {data.name}
            </Heading>
            {data.sets.length === 1 && <HStack id={data.sets[0].setId ? `set-${data.sets[0].setId}` : undefined} scrollMarginTop="24" flexWrap="wrap" gap={2}>
              {classId === "FTO LP" ? <Link href="/algs/fto/FTO%20TCP">→ FTO TCP</Link>
                : classId === "FTO L2C" ? <Text fontWeight="medium">{extra(locale, "puzzleExtra.fto.lastCenters")}</Text>
                  : data.sets[0].name !== data.name && <Text fontWeight="medium">{data.sets[0].name}</Text>}
              <SetDiscussionButton id={data.sets[0].setId} name={data.sets[0].name} />
            </HStack>}
          </HStack>
          <Box className="algs-detail-toolbar">
            <Input type="search" size="sm" fontSize="xs" aria-label={extra(locale, "puzzleExtra.searchFormulas")}
              placeholder={extra(locale, "puzzleExtra.searchPlaceholder")}
              value={search} onChange={(event) => setSearch(event.target.value)} minW={0} bg="bg.elevated" />
            <Button size="sm" fontSize="xs" variant="outline" aria-haspopup="dialog" onClick={(event) => openSettings("filter", event.currentTarget)}>
              <LuListFilter aria-hidden="true" />
              {t("algs.detail.filterPanel")}
            </Button>
            <Button size="sm" fontSize="xs" colorPalette="brand" disabled={!allModalItems.length} onClick={() => setFormulaPracticeOpen(true)}>
              {t("algs.formulaPractice.title")}
            </Button>
            {cube.toLowerCase() === "sq1" && ["cs", "csp"].includes(classId.toLowerCase()) && (
              <Button size="sm" fontSize="xs" variant="outline" colorPalette="brand" asChild>
                <Link href="/tools/csp-practice">{t("csp.practice.title")}</Link>
              </Button>
            )}
            <FormulaExportDialog cube={cube} classId={classId} title={data.name} groups={displayedGroups}
              locale={locale} removeInitialAuf={removeInitialAuf} />
            <IconButton size="sm" variant="outline" aria-haspopup="dialog" aria-label={t("algs.config")} title={t("algs.config")} onClick={(event) => openSettings("appearance", event.currentTarget)}>
              <LuSettings aria-hidden="true" />
            </IconButton>
          </Box>
        </header>

        <VStack ref={contentRef} id="algs-formula-pane" className="algs-detail-content" align="stretch" gap={3} minW={0}>
          {classId === "FTO LP" && (
            <Box bg="accent.soft" borderRadius="lg" px={3} py={2} fontSize="sm">
              <Text>{extra(locale, "puzzleExtra.fto.lpGuide")}</Text>
              <Flex mt={1} columnGap={6} rowGap={1} wrap="wrap" fontFamily="mono" fontWeight="semibold">
                {["S = R' L R L'", "S' = L R' L' R", "H = R B' R' B", "H' = B' R B R'"].map(moves => (
                  <Text key={moves} as="code" whiteSpace="nowrap">{moves}</Text>
                ))}
              </Flex>
            </Box>
          )}
          <Text fontSize="xs" color="fg.muted" aria-live="polite">
            {displayedCount} / {totalFormulas} {t("algs.detail.statFormulas")}
          </Text>

        {displayedGroups.length === 0 && (
          <Box textAlign="center" py={12}>
            <Text color="fg.muted" fontSize="lg">
              {t("algs.noData")}
            </Text>
            <Button
              mt={3}
              size="sm"
              variant="outline"
              colorPalette="brand"
              onClick={() => {
                if (search) { setSearch(""); return; }
                setSelectedSets(setKeys);
                const allG: string[] = [];
                data.sets.forEach((set) => {
                  const names = set.groups_keys ?? set.groups.map((g) => g.name);
                  names.forEach((gName) =>
                    allG.push(buildGroupKey(set.name, gName)),
                  );
                });
                setSelectedGroups(allG);
                setHiddenKeys([]);
                persistHiddenFormulaKeys(cube, classId, []);
              }}
            >
              {extra(locale, search ? "puzzleExtra.clearSearch" : "puzzleExtra.resetFilters")}
            </Button>
          </Box>
        )}

        {formulaGroups}
        {displayedGroups.length > 1 && (
          <Button alignSelf="end" size="sm" variant="ghost" onClick={handleScrollTop}>
            <LuArrowUp aria-hidden="true" />
            {t("algs.detail.scrollTop")}
          </Button>
        )}
        </VStack>
      </Box>
      </Box>

      <FormulaRandomPickModal
        open={formulaRandomModalOpen}
        onClose={() => setFormulaRandomModalOpen(false)}
        mode={formulaRandomModalMode}
        cube={cube}
        classId={classId}
        flatAlgs={allModalItems}
        removeInitialAuf={removeInitialAuf}
        onPickFormula={handleOpenModalByIndex}
        onPickSuccess={() => setFormulaRandomRefreshKey((k) => k + 1)}
      />

      <UsageInstructionsModal
        open={usageInstructionsOpen}
        onClose={() => setUsageInstructionsOpen(false)}
      />

      <FormulaPracticeModal
        open={formulaPracticeOpen}
        onClose={() => {
          setFormulaPracticeOpen(false);
          setUnskilledRefreshKey((k) => k + 1);
          setRefreshVersion((version) => version + 1);
        }}
        cube={cube}
        classId={classId}
        flatAlgs={allModalItems}
        removeInitialAuf={removeInitialAuf}
        refreshVersion={refreshVersion}
      />

      <BatchCustomFormulaModal
        open={batchCustomOpen}
        onClose={() => { setBatchCustomOpen(false); handleChanged(); }}
        cube={cube}
        classId={classId}
        flatAlgs={allModalItems}
        removeInitialAuf={removeInitialAuf}
        useVisualCube={useVisualCube}
        formulaFontFamily={formulaFontFamily}
      />

      <Drawer.Root
        open={settingsOpen}
        onOpenChange={({ open }) => setSettingsOpen(open)}
        onExitComplete={() => {
          const action = afterSettingsClose.current;
          afterSettingsClose.current = null;
          action?.();
        }}
        finalFocusEl={() => settingsTriggerRef.current}
        placement="end"
        lazyMount
      >
        <Drawer.Backdrop />
        <Drawer.Positioner>
          <Drawer.Content className="algs-detail-drawer" w={{ base: "100%", md: "480px" }} maxW="100vw">
            <Drawer.Header>
              <Drawer.Title>{t("algs.config")}</Drawer.Title>
              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" color="signal.destructive" borderRadius="4px" />
              </Drawer.CloseTrigger>
            </Drawer.Header>
            <Drawer.Body overflowY="auto" minH={0}>
              <Tabs.Root value={settingsTab} onValueChange={({ value }) => setSettingsTab(value)} size="sm" lazyMount>
                <Tabs.List flexWrap="wrap">
                  <Tabs.Trigger value="appearance">{t("appearance.title")}</Tabs.Trigger>
                  <Tabs.Trigger value="filter">{t("algs.detail.filterPanel")}</Tabs.Trigger>
                  <Tabs.Trigger value="tools">{t("algs.detail.practiceTools")}</Tabs.Trigger>
                </Tabs.List>
                <Tabs.Content value="filter">
                  <Text fontSize="xs" color="fg.muted" mb={2}>{extra(locale, "puzzleExtra.practiceScope")}</Text>
                  <AlgsFilterPanel
                    data={data}
                    selectedSets={selectedSets}
                    selectedGroups={selectedGroups}
                    hiddenFormulaKeys={hiddenFormulaKeys}
                    onSetToggle={handleSetToggle}
                    onGroupToggle={handleGroupToggle}
                    onFormulaToggle={handleFormulaToggle}
                    onSetSelectAll={handleSetSelectAll}
                    onSetDeselectAll={handleSetDeselectAll}
                    onGroupSelectAll={handleGroupSelectAll}
                    onGroupDeselectAll={handleGroupDeselectAll}
                    onFormulaSelectAll={handleFormulaSelectAll}
                    onFormulaDeselectAll={handleFormulaDeselectAll}
                  />
                  {displayedGroups.length > 1 && (
                    <nav aria-label={t("algs.detail.group")} className="algs-detail-group-links">
                      {displayedGroups.map((group) => {
                        const anchor = `algs-group-${encodeURIComponent(buildGroupKey(group.setName, group.groupName))}`;
                        return (
                          <a key={anchor} href={`#${anchor}`} onClick={(event) => {
                            event.preventDefault();
                            closeSettingsThen(() => {
                              window.history.replaceState(window.history.state, "", `#${anchor}`);
                              document.getElementById(anchor)?.scrollIntoView({ block: "start" });
                            });
                          }}>
                            <span>{group.setName} · {getAlgGroupName(locale, classId, group.groupName, group.setName)}</span><span>{group.algs.length}</span>
                          </a>
                        );
                      })}
                    </nav>
                  )}
                </Tabs.Content>
                <Tabs.Content value="appearance">
                  <AlgsPageSettingsPanel
                    cube={cube}
                    classId={classId}
                    formulaFontSize={formulaFontSize}
                    onFormulaFontSizeChange={handleFontSizeChange}
                    formulaFontFamily={formulaFontFamily}
                    onFormulaFontFamilyChange={handleFontFamilyChange}
                    columnsPerRow={columnsPerRow}
                    onColumnsPerRowChange={handleColumnsChange}
                    diagramSize={diagramSize}
                    onDiagramSizeChange={handleDiagramSizeChange}
                    hideFormulaDiagram={hideFormulaDiagram}
                    onHideFormulaDiagramChange={handleHideFormulaDiagramChange}
                    removeInitialAuf={removeInitialAuf}
                    onRemoveInitialAufChange={handleRemoveInitialAuf}
                    showVisualCubeSwitch={showVisualCubeSwitch}
                    useVisualCube={useVisualCube}
                    onUseVisualCubeChange={handleVisualCubeChange}
                    showHideAltFormulas={showHideAltFormulas}
                    hideAltFormulas={hideAltFormulas}
                    onHideAltFormulasChange={handleHideAltFormulasChange}
                    previewFormula={settingsPreview.formula}
                    previewName={settingsPreview.name}
                    previewImageSvg={settingsPreview.imageSvg}
                    previewScramble={settingsPreview.scramble}
                    previewSetName={settingsPreview.setName}
                    previewGroupName={settingsPreview.groupName}
                  />
                </Tabs.Content>
                <Tabs.Content value="tools">
                  {toolsPanel}
                  <HStack flexWrap="wrap" mt={toolsPanel ? 3 : 0}>
                    <Button size="sm" variant="outline" onClick={() => closeSettingsThen(() => setStatModalOpen(true))}>
                      {t("algs.practice.stats")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => closeSettingsThen(() => setUsageInstructionsOpen(true))}>
                      {t("algs.usageInstructions.title")}
                    </Button>
                  </HStack>
                </Tabs.Content>
              </Tabs.Root>
            </Drawer.Body>
          </Drawer.Content>
        </Drawer.Positioner>
      </Drawer.Root>

      <Dialog.Root
        open={statModalOpen}
        onOpenChange={(e) => {
          if (!e.open) setStatModalOpen(false);
        }}
        size="md"
        placement="center"
      >
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content className="algs-dialog" borderRadius="2xl" maxH="90vh">
            <Dialog.Header>
              <Dialog.Title>
                {t("algs.practice.stats")}
              </Dialog.Title>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" color="signal.destructive" borderRadius="4px" />
              </Dialog.CloseTrigger>
            </Dialog.Header>
            <Dialog.Body overflowY="auto">
              <VStack gap={4} align="stretch">
                <Box textAlign="center" py={4}>
                  <Text
                    fontSize="5xl"
                    fontWeight="bold"
                    lineHeight={1}
                     color="accent"
                  >
                    {totalFormulas}
                  </Text>
                  <Text fontSize="sm" color="fg.muted" mt={2}>
                     {t("algs.detail.statFormulas")}
                  </Text>
                </Box>

                <Separator />

                <Box>
                  <Text fontSize="sm" fontWeight="semibold" mb={2}>
                    {t("algs.proficiency")}
                  </Text>
                  <HStack gap={2} flexWrap="wrap">
                    {setFormulaCounts.map(({ name, count }) => (
                      <Badge
                        key={name}
                        colorPalette="brand"
                        variant="subtle"
                        borderRadius="full"
                        px={3}
                        py={1}
                      >
                        {name}: {count}
                      </Badge>
                    ))}
                  </HStack>
                </Box>

                <Separator />

                <Box>
                  <Text fontSize="sm" fontWeight="semibold" mb={3}>
                    {t("algs.practice.stats")}
                  </Text>
                  <SimpleGrid columns={{ base: 2, sm: 3 }} gap={2}>
                    <Box
                      textAlign="center"
                      p={3}
                      borderRadius="lg"
                      bg="bg.muted"
                    >
                      <Text
                        fontWeight="bold"
                        fontSize="xl"
                        color="signal.success"
                      >
                        {proficiencyStats.mastered}
                      </Text>
                      <Text fontSize="2xs" color="fg.muted">
                        {translateShared(locale, "shared.proficiency.mastered")}
                      </Text>
                    </Box>
                    <Box
                      textAlign="center"
                      p={3}
                      borderRadius="lg"
                      bg="bg.muted"
                    >
                      <Text
                        fontWeight="bold"
                        fontSize="xl"
                        color="accent"
                      >
                        {proficiencyStats.skilled}
                      </Text>
                      <Text fontSize="2xs" color="fg.muted">
                        {translateShared(locale, "shared.proficiency.skilled")}
                      </Text>
                    </Box>
                    <Box
                      textAlign="center"
                      p={3}
                      borderRadius="lg"
                      bg="bg.muted"
                    >
                      <Text
                        fontWeight="bold"
                        fontSize="xl"
                        color="fg"
                      >
                        {proficiencyStats.average}
                      </Text>
                      <Text fontSize="2xs" color="fg.muted">
                        {translateShared(locale, "shared.proficiency.average")}
                      </Text>
                    </Box>
                    <Box
                      textAlign="center"
                      p={3}
                      borderRadius="lg"
                      bg="bg.muted"
                    >
                      <Text
                        fontWeight="bold"
                        fontSize="xl"
                        color="signal.destructive"
                      >
                        {proficiencyStats.unskilled}
                      </Text>
                      <Text fontSize="2xs" color="fg.muted">
                        {translateShared(locale, "shared.proficiency.unskilled")}
                      </Text>
                    </Box>
                    <Box
                      textAlign="center"
                      p={3}
                      borderRadius="lg"
                      bg="bg.muted"
                    >
                      <Text
                        fontWeight="bold"
                        fontSize="xl"
                        color="fg.muted"
                      >
                        {proficiencyStats.unknown}
                      </Text>
                      <Text fontSize="2xs" color="fg.muted">
                        {translateShared(locale, "shared.proficiency.unknown")}
                      </Text>
                    </Box>
                    <Box
                      textAlign="center"
                      p={3}
                      borderRadius="lg"
                      bg="accent.soft"
                    >
                      <Text
                        fontWeight="bold"
                        fontSize="xl"
                        color="accent"
                      >
                        {proficiencyStats.total}
                      </Text>
                      <Text fontSize="2xs" color="fg.muted">
                        {translateWcaPuzzleExtra(locale, "wcaPuzzleExtra.tracked")}
                      </Text>
                    </Box>
                  </SimpleGrid>
                </Box>

                <Separator />

                {data.sets.map((set) => {
                  const gNames =
                    set.groups_keys ?? set.groups.map((g) => g.name);
                  return (
                    <Collapsible.Root key={set.name}>
                      <Collapsible.Trigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          w="full"
                          justifyContent="space-between"
                          borderRadius="lg"
                          _hover={{ bg: "bg.muted" }}
                        >
                          <HStack gap={2}>
                            <Text fontWeight="semibold">{set.name}</Text>
                            <Badge variant="subtle" fontSize="2xs">
                              {set.groups.reduce(
                                (s, g) => s + g.algs.length,
                                0,
                              )}
                            </Badge>
                          </HStack>
                          <Text fontSize="xs" color="fg.muted">
                            {translateWcaPuzzleExtra(locale, "wcaPuzzleExtra.groups", { count: gNames.length })} ▾
                          </Text>
                        </Button>
                      </Collapsible.Trigger>
                      <Collapsible.Content>
                        <VStack align="stretch" gap={1} pl={4} pb={2}>
                          {set.groups.map((group) => (
                            <Flex
                              key={group.name}
                              justify="space-between"
                              align="center"
                              py={1.5}
                              px={3}
                              borderRadius="md"
                              _hover={{ bg: "bg.muted" }}
                              transition="background 0.15s"
                            >
                              <Text fontSize="sm" color="fg.muted">
                                {getAlgGroupName(locale, classId, group.name, set.name)}
                              </Text>
                              <Badge
                                variant="outline"
                                fontSize="xs"
                                borderRadius="full"
                                px={2}
                              >
                                {group.algs.length}
                              </Badge>
                            </Flex>
                          ))}
                        </VStack>
                      </Collapsible.Content>
                    </Collapsible.Root>
                  );
                })}
              </VStack>
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>

      <AlgsModal
        open={modalState !== null}
        onClose={handleModalClose}
        cube={cube}
        classId={classId}
        items={modalState?.items ?? []}
        currentIndex={modalState?.index ?? 0}
        initialLibraryIndex={modalState?.initialLibraryIndex}
        onNavigate={handleModalNavigate}
        useVisualCube={useVisualCube}
        formulaFontFamily={formulaFontFamily}
        diagramSize={diagramSize}
        hideFormulaDiagram={hideFormulaDiagram}
        removeInitialAuf={removeInitialAuf}
        onChanged={handleChanged}
      />
    </ForumScope>
  );
}
