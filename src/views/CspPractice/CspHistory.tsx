"use client";

import { Box, Button, Flex, HStack, Text, VStack } from "@chakra-ui/react";
import { useEffect, useState } from "react";
import { LuCalculator, LuChevronLeft, LuChevronRight, LuTrash2 } from "react-icons/lu";
import { useI18n } from "@/contexts/I18nProvider";
import { playCspMoves } from "@/services/cubing-pro/algs/csp";
import {
  clearFormulaPracticeHistory, deleteFormulaPracticeRecord, getFormulaPracticeHistoryPage,
  practiceShortAverage, type FormulaPracticeRecord, type HistoryPageResult,
} from "@/services/cubing-pro/algs/formulaPracticeHistory";
import type { ProficiencyLevel } from "@/services/cubing-pro/algs/formulaPracticeProficiency";
import PracticeProficiency from "@/views/Algs/components/PracticeProficiency";
import { formatPracticeTime } from "@/views/Algs/components/formulaPracticeTimer";
import CspTracePanel from "./CspTracePanel";
import { CSP_SCOPE } from "./practice";
import ScrambleText from "./ScrambleText";

const PAGE_SIZE = 12;

export function useCspRecords(revision: number) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<HistoryPageResult | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setError(false);
    void getFormulaPracticeHistoryPage(...CSP_SCOPE, page, PAGE_SIZE).then(result => {
      if (!active) return;
      if (page > 1 && !result.records.length) setPage(Math.max(1, Math.ceil(result.total / PAGE_SIZE)));
      else setData(result);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [page, revision, refresh]);
  return { data: data?.page === page ? data : null, error, setPage, reload: () => setRefresh(n => n + 1) };
}

export function Averages({ records }: { records: FormulaPracticeRecord[] }) {
  const { t } = useI18n();
  return <HStack gap="4" color="fg.muted" fontSize="xs">
    {([5, 12] as const).map(n => {
      const average = practiceShortAverage(records, n);
      return <span key={n}>{t(`algs.practice.ao${n}`)} <strong>{average === null ? "—" : formatPracticeTime(average)}</strong></span>;
    })}
  </HStack>;
}

function RecordTrace({ scramble }: { scramble: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const state = scramble.trim() && playCspMoves(scramble);
  if (!state) return null;
  return <>
    <Button size="xs" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
      <LuCalculator />{t("csp.trace.title")}
    </Button>
    {open && <CspTracePanel state={state} />}
  </>;
}

export default function CspHistory({ history, name, levels, rate, onRemove }: {
  history: ReturnType<typeof useCspRecords>;
  name: (record: FormulaPracticeRecord) => string;
  levels: Record<string, ProficiencyLevel>;
  rate: (key: string, level: ProficiencyLevel) => void;
  onRemove: (id?: string) => void;
}) {
  const { locale, t, tf } = useI18n();
  const { data, error, setPage, reload } = history;
  const [confirm, setConfirm] = useState<FormulaPracticeRecord | "clear" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const remove = async () => {
    if (!confirm || busy) return;
    setBusy(true);
    try {
      if (confirm === "clear") await clearFormulaPracticeHistory(...CSP_SCOPE);
      else await deleteFormulaPracticeRecord(...CSP_SCOPE, confirm.id);
      onRemove(confirm === "clear" ? undefined : confirm.id);
      setConfirm(null);
      reload();
    } catch { setFailed(true); }
    finally { setBusy(false); }
  };
  if (confirm) return <VStack gap="4" py="5" textAlign="center">
    {confirm !== "clear" && <strong>{name(confirm)} · {formatPracticeTime(confirm.timeMs)}</strong>}
    <Text>{t(confirm === "clear" ? "algs.practiceHistoryStats.clearConfirm" : "algs.formulaPractice.confirmDelete")}</Text>
    {failed && <Text role="alert" color="signal.destructive">{t("algs.practice.actionError")}</Text>}
    <HStack>
      <Button variant="outline" disabled={busy} onClick={() => { setConfirm(null); setFailed(false); }}>{t("algs.practice.cancel")}</Button>
      <Button colorPalette="red" loading={busy} onClick={remove}>{t("algs.practice.confirmAction")}</Button>
    </HStack>
  </VStack>;
  if (error) return <VStack><Text role="alert">{t("algs.practice.dataError")}</Text><Button onClick={reload}>{t("algs.practice.retry")}</Button></VStack>;
  if (!data) return <Text>{t("algs.practice.loadingHistory")}</Text>;
  const { records, total, page } = data;
  const pages = Math.ceil(total / PAGE_SIZE);
  return <VStack align="stretch" gap="3">
    <Text color="fg.muted" fontSize="sm">{t("csp.practice.localOnly")}</Text>
    {total === 0 ? <Text textAlign="center" py="8">{t("algs.formulaPractice.historyEmpty")}</Text> : <>
      <Flex justify="space-between" wrap="wrap" align="center" gap="2">
        <Text as="span" fontSize="sm">{tf("algs.formulaPractice.totalRecords", { total })}</Text>
        {page === 1 && <Averages records={records} />}
        <Button size="xs" colorPalette="red" variant="ghost" onClick={() => setConfirm("clear")}><LuTrash2 />{t("algs.practice.clearHistory")}</Button>
      </Flex>
      {records.map(record => (
        <Box key={record.id} borderTopWidth="1px" pt="3" fontSize="sm">
          <details>
            <summary className="csp-record">
              <strong>{formatPracticeTime(record.timeMs)}</strong>
              <span>{name(record)}</span>
              <time dateTime={new Date(record.createdAt).toISOString()}>{new Date(record.createdAt).toLocaleString(locale)}</time>
            </summary>
            <VStack bg="bg.subtle" borderRadius="md" p="3" my="2" gap="2">
              <Text fontSize="xs" color="fg.muted">{t("csp.practice.scramble")}</Text>
              <ScrambleText scramble={record.scramble} />
              {record.algs.length > 0 && <>
                <Text fontSize="xs" color="fg.muted">{t("algs.practice.answer")}</Text>
                {record.algs.map((alg, index) => <Text key={index} fontFamily="mono" textAlign="center">{alg}</Text>)}
              </>}
              <RecordTrace scramble={record.scramble} />
            </VStack>
          </details>
          <Flex justify="space-between" align="center" gap="1" wrap="wrap" mt="1">
            <PracticeProficiency value={levels[record.formulaKey]} onChange={level => rate(record.formulaKey, level)} />
            <Button size="xs" variant="ghost" color="fg.muted" aria-label={t("algs.practice.delete")} onClick={() => setConfirm(record)}><LuTrash2 /></Button>
          </Flex>
        </Box>
      ))}
      {pages > 1 && <HStack justify="center" fontSize="xs">
        <Button size="sm" variant="outline" aria-label={t("algs.practice.previousPage")} disabled={page === 1} onClick={() => setPage(page - 1)}><LuChevronLeft /></Button>
        {tf("algs.practice.page", { page, pages, total })}
        <Button size="sm" variant="outline" aria-label={t("algs.practice.nextPage")} disabled={page === pages} onClick={() => setPage(page + 1)}><LuChevronRight /></Button>
      </HStack>}
    </>}
  </VStack>;
}
