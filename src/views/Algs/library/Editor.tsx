"use client";
import { useState } from "react";
import { Button, Dialog, HStack, Input, Portal, Textarea, VStack } from "@chakra-ui/react";
import type { Entry, Formula } from "@/services/cubing-pro/algs/library";
import { useLibraryText } from "./messages";
import { Preview } from "./Preview";

interface EditorProps {
  entry: Entry;
  busy: boolean;
  close: () => void;
  save: (item: Entry) => void;
  error: string;
}

// Keep the dialog root mounted so it releases the page's interaction lock on close.
export function Editor({ entry, ...props }: Omit<EditorProps, "entry"> & { entry?: Entry }) {
  return (
    <Dialog.Root
      open={!!entry}
      lazyMount
      unmountOnExit
      placement="center"
      size="lg"
      scrollBehavior="inside"
      onOpenChange={({ open }) => {
        if (!open && !props.busy) props.close();
      }}
    >
      {entry && <EditorFields key={entry.id} entry={entry} {...props} />}
    </Dialog.Root>
  );
}

function EditorFields({ entry, busy, close, save, error }: EditorProps) {
  const l = useLibraryText();
  const [draft, setDraft] = useState<Formula>(entry.data);
  const [tags, setTags] = useState(draft.tags.join(", "));
  const patch = (values: Partial<Formula>) => setDraft((d) => ({ ...d, ...values }));
  const valid = draft.title.trim() && draft.cube.trim() && draft.solutions.every((s) => s.trim());
  return (
    <Portal>
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content>
          <Dialog.Header>
            <Dialog.Title>{entry.data.title ? l("edit") : l("new")}</Dialog.Title>
          </Dialog.Header>
          <Dialog.Body>
            <VStack align="stretch" gap="3">
              <label>
                {l("title")}
                <Input maxLength={200} value={draft.title} onChange={(e) => patch({ title: e.target.value })} />
              </label>
              <label>
                {l("cube")}
                <Input
                  list="personal-puzzles"
                  maxLength={64}
                  value={draft.cube}
                  onChange={(e) => patch({ cube: e.target.value })}
                />
              </label>
              <datalist id="personal-puzzles">
                {[
                  "222",
                  "333",
                  "333oh",
                  "444",
                  "555",
                  "666",
                  "777",
                  "minx",
                  "skewb",
                  "sq1",
                  "pyram",
                  "fto",
                  "special:Pyraminx",
                  "special:FTO",
                  "bigcube:PLLP",
                  "bigcube:L2E",
                  "bigcube:LCE",
                  ...[4, 5, 6, 7].flatMap((n) =>
                    ["OLLP", "PLLP", "L2E", "L2C", "LCE"].map((c) => "bigcube:" + n + "x" + n + " " + c),
                  ),
                ].map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <label>
                {l("setup")} · {draft.setup === null ? l("missing") : draft.setup === "" ? l("solved") : ""}
                <Textarea
                  fontFamily="mono"
                  maxLength={16384}
                  rows={2}
                  value={draft.setup ?? ""}
                  onChange={(e) => patch({ setup: e.target.value })}
                />
              </label>
              {draft.setup === null && (
                <Button size="xs" onClick={() => patch({ setup: "" })}>
                  {l("solved")}
                </Button>
              )}
              {draft.solutions.map((s, i) => (
                <HStack key={i}>
                  <label style={{ flex: 1 }}>
                    {l("solutions")} {i + 1}
                    <Textarea
                      fontFamily="mono"
                      rows={2}
                      maxLength={16384}
                      value={s}
                      onChange={(e) =>
                        patch({ solutions: draft.solutions.map((old, j) => (i === j ? e.target.value : old)) })
                      }
                    />
                  </label>
                  {draft.solutions.length > 1 && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => patch({ solutions: draft.solutions.filter((_, j) => i !== j) })}
                    >
                      {l("delete")}
                    </Button>
                  )}
                </HStack>
              ))}
              <Button
                variant="outline"
                size="xs"
                disabled={draft.solutions.length >= 100}
                onClick={() => patch({ solutions: [...draft.solutions, ""] })}
              >
                + {l("solutions")}
              </Button>
              <label>
                {l("tags")}
                <Input value={tags} onChange={(e) => setTags(e.target.value)} />
              </label>
              <label>
                {l("notes")}
                <Textarea rows={3} value={draft.notes} onChange={(e) => patch({ notes: e.target.value })} />
              </label>
              {valid && <Preview data={draft} />}
            </VStack>
          </Dialog.Body>
          <Dialog.Footer flexWrap="wrap">
            {error && <span role="alert">{error}</span>}
            <Button variant="outline" disabled={busy} onClick={close}>
              {l("cancel")}
            </Button>
            <Button
              colorPalette="brand"
              loading={busy}
              disabled={!valid}
              onClick={() =>
                save({
                  ...entry,
                  data: {
                    ...draft,
                    cube: draft.cube.trim(),
                    tags: Array.from(
                      new Set(
                        tags
                          .split(/[,，]/)
                          .map((s) => s.trim())
                          .filter(Boolean),
                      ),
                    ),
                  },
                })
              }
            >
              {l("save")}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Portal>
  );
}
