"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, HStack, Input, Text, VStack } from "@chakra-ui/react";
import { useRouter } from "next/navigation";
import { downloadBlob } from "@/lib/svgDownload";
import {
  deleteEntry,
  getLibrary,
  saveEntry,
  publish,
  type Entry,
  type Usage,
} from "@/services/cubing-pro/algs/library";
import { changeDevice, deviceEntries, importDevice } from "./device";
import { blank, bytes, matches, parseBackup, type Decision } from "./entries";
import { Editor } from "./Editor";
import { MergePreview } from "./MergePreview";
import { Preview, Practice, Summary, SummaryExport } from "./Preview";
import { useLibraryText } from "./messages";

function Capacity({ usage }: { usage: Usage }) {
  const l = useLibraryText();
  return (
    <Box borderRadius="xl" bg="brand.subtle" p="4">
      <HStack justify="space-between" wrap="wrap">
        <strong>{l("quota")}</strong>
        <Text fontSize="sm">
          {l("used")} {bytes(usage.used)} / {bytes(usage.total)} · {l("left")} {bytes(usage.remaining)}
        </Text>
      </HStack>
      <progress
        aria-label={l("quota")}
        max={usage.total || 1}
        value={usage.used}
        style={{ width: "100%", height: 10, accentColor: "#0284c7" }}
      />
      {usage.used > usage.total && <Text role="status">{l("over")}</Text>}
    </Box>
  );
}

export function Personal({ owner }: { owner: number }) {
  const l = useLibraryText();
  const router = useRouter();
  const [local, setLocal] = useState<Entry[]>([]),
    [cloud, setCloud] = useState<Entry[]>([]);
  const [usage, setUsage] = useState<Usage>();
  const [editing, setEditing] = useState<{ entry: Entry; previous?: Entry; device: boolean }>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [query, setQuery] = useState("");
  const [device, setDevice] = useState(!owner);
  const [page, setPage] = useState(0);
  const [ready, setReady] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const reload = useCallback(async () => {
    const seq = ++request.current;
    const [offline, online] = await Promise.allSettled([
      deviceEntries(),
      owner ? getLibrary() : Promise.resolve(undefined),
    ]);
    if (seq !== request.current) return;
    if (offline.status === "fulfilled") {
      setLocal(offline.value);
      setReady(true);
    }
    if (online.status === "fulfilled" && online.value) {
      setCloud(online.value.items);
      setUsage(online.value.usage);
    }
    if (online.status === "rejected" || offline.status === "rejected") setError("error");
  }, [owner]);
  useEffect(() => {
    void reload();
  }, [reload]);
  async function act(action: () => Promise<void>) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (e) {
      const reason = (e as { response?: { data?: { msg?: string } } }).response?.data?.msg;
      setError(reason === "quota_exceeded" ? "full" : reason === "revision_conflict" ? "conflict" : "error");
    } finally {
      await reload();
      setBusy(false);
    }
  }
  const msg = error ? l(error === "full" ? "full" : error === "conflict" ? "conflict" : "error") : "";
  const filtered = (device ? local : cloud).filter((item) => matches(item.data, query));
  const current = Math.min(page, Math.max(0, Math.ceil(filtered.length / 20) - 1));
  const edit = (entry?: Entry) => {
    setError("");
    setEditing({ entry: entry ?? { id: crypto.randomUUID(), data: blank() }, previous: entry, device });
  };
  function save(entry: Entry) {
    void act(async () => {
      parseBackup(JSON.stringify({ version: 1, items: [entry] }));
      if (editing?.device) await changeDevice(entry, editing.previous);
      else {
        try {
          await saveEntry(entry);
        } catch (e) {
          // Keep the draft on this device for manual comparison, including on quota failure.
          await importDevice([{ id: entry.id, data: entry.data }]);
          setEditing(undefined);
          throw e;
        }
      }
      setEditing(undefined);
    });
  }
  function accept(item: Entry, choice: Decision, remote?: Entry) {
    if (choice === "cloud" && !window.confirm(l("removeLocal"))) return;
    void act(async () => {
      if (choice === "cloud") {
        const latest = await getLibrary();
        if (!latest.items.some((e) => e.id === remote?.id && e.revision === remote.revision)) throw Error("changed");
      } else
        await saveEntry(
          choice === "both" ? { ...item, id: crypto.randomUUID() } : { ...item, revision: remote?.revision },
        );
      await changeDevice(undefined, item);
    });
  }
  return (
    <VStack align="stretch" gap="4">
      {usage ? <Capacity usage={usage} /> : !owner && <Text color="fg.muted">{l("login")}</Text>}
      {msg && (
        <HStack role="alert" color="red.fg">
          {msg}
          <Button size="xs" variant="outline" onClick={() => void act(async () => {})}>
            {l("retry")}
          </Button>
        </HStack>
      )}
      {owner > 0 && usage && local.length > 0 && (
        <MergePreview local={local} cloud={cloud} accept={accept} busy={busy} />
      )}
      <HStack wrap="wrap">
        {owner > 0 &&
          [false, true].map((d) => (
            <Button
              size="sm"
              variant={device === d ? "solid" : "outline"}
              key={String(d)}
              onClick={() => {
                setDevice(d);
                setPage(0);
              }}
            >
              {d ? l("local") : l("cloud")} · {d ? local.length : cloud.length}
            </Button>
          ))}
        <Button colorPalette="brand" size="sm" disabled={busy || !(device ? ready : usage)} onClick={() => edit()}>
          + {l("new")}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => file.current?.click()}>
          {l("import")} {l("json")}
        </Button>
        <input
          hidden
          ref={file}
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            const upload = e.target.files?.[0];
            e.target.value = "";
            if (!upload) return;
            void act(async () => {
              await importDevice(parseBackup(await upload.text()));
              setDevice(true);
              setPage(0);
            });
          }}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!filtered.length}
          onClick={() =>
            downloadBlob(
              new Blob([JSON.stringify({ version: 1, items: filtered.map(({ id, data }) => ({ id, data })) })], {
                type: "application/json",
              }),
              "formulas.json",
            )
          }
        >
          {l("backup")} {l("json")}
        </Button>
        <SummaryExport items={filtered} />
      </HStack>
      <Input
        type="search"
        placeholder={l("search")}
        aria-label={l("search")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setPage(0);
        }}
      />
      {filtered.slice(current * 20, current * 20 + 20).map((item) => (
        <Box key={item.id} borderWidth="1px" borderRadius="xl" p="4">
          <Summary data={item.data} />
          <details>
            <summary style={{ cursor: "pointer", marginBlock: 10 }}>{l("diagram")}</summary>
            <Preview data={item.data} />
          </details>
          <HStack wrap="wrap">
            <Button size="xs" variant="outline" disabled={busy} onClick={() => edit(item)}>
              {l("edit")}
            </Button>
            <Practice item={item} scope={device ? "local" : String(owner)} />
            {!device && (
              <Button
                size="xs"
                colorPalette="brand"
                disabled={busy}
                onClick={() => {
                  if (confirm(l("confirm")))
                    void act(async () => {
                      const p = await publish(item);
                      router.push("/algs/shared/?id=" + p.id);
                    });
                }}
              >
                {l("publish")}
              </Button>
            )}
            <Button
              size="xs"
              colorPalette="red"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                if (confirm(l("delete") + " · " + item.data.title + "?"))
                  void act(async () => {
                    if (device) await changeDevice(undefined, item);
                    else await deleteEntry(item);
                  });
              }}
            >
              {l("delete")}
            </Button>
          </HStack>
        </Box>
      ))}
      {!filtered.length && <Text color="fg.muted">{l("empty")}</Text>}
      {filtered.length > 20 && (
        <HStack>
          <Button disabled={!current} onClick={() => setPage(current - 1)}>
            ‹
          </Button>
          {current + 1} / {Math.ceil(filtered.length / 20)}
          <Button disabled={(current + 1) * 20 >= filtered.length} onClick={() => setPage(current + 1)}>
            ›
          </Button>
        </HStack>
      )}
      {editing && (
        <Editor entry={editing.entry} busy={busy} save={save} close={() => setEditing(undefined)} error={msg} />
      )}
    </VStack>
  );
}
