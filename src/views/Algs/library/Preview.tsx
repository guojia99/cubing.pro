"use client";
import { useState } from "react";
import { Button, HStack, VStack, Text } from "@chakra-ui/react";
import PuzzleDiagram from "@/components/puzzles/PuzzleDiagram";
import { resolvePuzzle } from "@/components/puzzles/model";
import type { Formula, Snapshot } from "@/services/cubing-pro/algs/library";
import { useLibraryText } from "./messages";
import FormulaPracticeModal from "../components/FormulaPracticeModal";
import FormulaExportDialog from "../components/FormulaExportDialog";
import { useI18n } from "@/contexts/I18nProvider";

export function puzzleFor(cube: string) {
  const [kind, category] = cube.split(":");
  return resolvePuzzle(kind, category);
}
export function Summary({ data }: { data: Partial<Formula> & Snapshot["data"] }) {
  const l = useLibraryText();
  return (
    <VStack align="stretch" gap="1" overflowWrap="anywhere">
      <strong>
        {data.title} · {data.cube}
      </strong>
      <Text color="fg.muted">{data.tags.map((tag) => "#" + tag).join(" ")}</Text>
      <Text whiteSpace="pre-wrap">
        {l("setup")}: {data.setup === null ? l("missing") : data.setup || l("solved")}
      </Text>
      {data.solutions.map((s, i) => (
        <Text key={i} fontFamily="mono" whiteSpace="pre-wrap">
          {i + 1}. {s}
        </Text>
      ))}
      {data.notes && (
        <Text whiteSpace="pre-wrap">
          {l("notes")}: {data.notes}
        </Text>
      )}
    </VStack>
  );
}
export function Preview({ data }: { data: Snapshot["data"] }) {
  const [index, select] = useState(0);
  const l = useLibraryText();
  const puzzle = puzzleFor(data.cube);
  if (!puzzle) return <Text>{l("unsupported")}</Text>;
  return (
    <VStack>
      <PuzzleDiagram
        cube={puzzle}
        classId="personal"
        setName=""
        groupName=""
        formula={data.solutions[index] ?? data.solutions[0]}
        scramble={data.setup ?? ""}
        stateSource={data.setup === null ? "formula" : "scramble"}
        solvedSetup={data.setup === ""}
        interactive
        maxWidth={300}
        maxHeight={260}
        fallback={<Text>{l("unsupported")}</Text>}
      />
      {data.solutions.length > 1 && (
        <HStack wrap="wrap">
          {data.solutions.map((_, i) => (
            <Button key={i} size="xs" variant={i === index ? "solid" : "outline"} onClick={() => select(i)}>
              {l("solutions")} {i + 1}
            </Button>
          ))}
        </HStack>
      )}
    </VStack>
  );
}
export function Practice({ item, scope }: { item: Snapshot; scope: string }) {
  const [open, setOpen] = useState(false);
  const l = useLibraryText();
  const { data, id } = item;
  const puzzle = puzzleFor(data.cube);
  if (!puzzle) return null;
  const alg = {
    name: data.title,
    algs: data.solutions,
    caseId: id,
    scrambles: data.setup === null ? undefined : [data.setup],
  };
  return (
    <>
      <Button size="xs" variant="outline" onClick={() => setOpen(true)}>
        {l("practice")}
      </Button>
      {open && (
        <FormulaPracticeModal
          open
          onClose={() => setOpen(false)}
          cube={puzzle}
          classId={"personal:" + scope + ":" + id}
          flatAlgs={[{ alg, setName: data.cube, groupName: data.title }]}
          removeInitialAuf={false}
        />
      )}
    </>
  );
}
export function SummaryExport({ items }: { items: Snapshot[] }) {
  const { locale } = useI18n();
  const l = useLibraryText();
  if (!items.length) return null;
  return (
    <FormulaExportDialog
      title={l("personal")}
      cube="personal"
      classId="personal"
      locale={locale}
      removeInitialAuf={false}
      groups={items.map(({ data }) => ({
        setName: data.cube,
        groupName: data.tags.join(" · "),
        algs: data.solutions.map((s, i) => ({
          name: data.title + (data.solutions.length > 1 ? " · " + (i + 1) : ""),
          algs: [s],
          scrambles: data.setup === null ? undefined : [data.setup],
        })),
      }))}
    />
  );
}
