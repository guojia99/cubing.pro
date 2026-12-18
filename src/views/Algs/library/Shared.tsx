"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Box, Button, HStack, Input, Text, VStack } from "@chakra-ui/react";
import { hasAnyAuth, Auth } from "@/lib/auth";
import {
  getReactions,
  publications,
  react,
  saveEntry,
  withdraw,
  type Publication,
  type Reactions,
  type Snapshot,
} from "@/services/cubing-pro/algs/library";
import { DiscussionButton } from "../forum/ForumScope";
import { copy, matches } from "./entries";
import { Preview, Practice, Summary } from "./Preview";
import { useLibraryText } from "./messages";

export function Shared({ owner, auth }: { owner: number; auth: number }) {
  const l = useLibraryText();
  const router = useRouter();
  const id = useSearchParams()?.get("id") || undefined;
  const [mode, setMode] = useState<"shared" | "mine" | "favorites">("shared");
  const [page, setPage] = useState(1),
    [q, setQ] = useState("");
  const [data, setData] = useState<{ items: Publication[]; total: number }>();
  const [prefs, setPrefs] = useState<Reactions>();
  const [version, refresh] = useState(0),
    [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"saved" | "error" | "full">();
  const favorite = mode === "favorites" && !id;
  const moderator = hasAnyAuth(auth, [Auth.AuthAdmin, Auth.AuthSuperAdmin]);
  useEffect(() => {
    let active = true;
    setData(undefined);
    if (!favorite) {
      const timer = setTimeout(
        () => {
          publications(id ? 1 : page, id ? "" : q, id, !id && mode === "mine" ? owner : undefined)
            .then((v) => {
              if (active) setData(v);
            })
            .catch(() => {
              if (active) setMessage("error");
            });
        },
        q ? 280 : 0,
      );
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }
  }, [owner, mode, page, q, version, id, favorite]);
  useEffect(() => {
    let active = true;
    if (owner)
      getReactions()
        .then((v) => {
          if (active) setPrefs(v);
        })
        .catch(() => {
          if (active) setMessage("error");
        });
    return () => {
      active = false;
    };
  }, [owner, version]);
  async function action(run: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      await run();
      setMessage("saved");
      refresh((v) => v + 1);
    } catch (e) {
      setMessage(
        (e as { response?: { data?: { msg?: string } } }).response?.data?.msg === "quota_exceeded" ? "full" : "error",
      );
    } finally {
      setBusy(false);
    }
  }
  const favorites = prefs?.favorites.filter((it) => matches({ ...it.data, notes: "" }, q)) ?? [];
  const items: Snapshot[] = favorite ? favorites.slice((page - 1) * 20, page * 20) : (data?.items ?? []);
  const count = favorite ? favorites.length : (data?.total ?? 0);
  return (
    <VStack align="stretch" gap="4">
      <HStack wrap="wrap">
        {(["shared", "mine", "favorites"] as const).map(
          (tab) =>
            (owner > 0 || tab === "shared") && (
              <Button
                key={tab}
                size="sm"
                variant={!id && mode === tab ? "solid" : "outline"}
                onClick={() => {
                  setPage(1);
                  setQ("");
                  setMode(tab);
                  setMessage(undefined);
                  if (id) router.push("/algs/shared/");
                }}
              >
                {l(tab)}
              </Button>
            ),
        )}
      </HStack>
      {!id && (
        <Input
          type="search"
          aria-label={l("search")}
          placeholder={l("search")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      )}
      {message && <Text role="status">{l(message)}</Text>}
      {(favorite ? prefs : data) && !items.length && <Text>{l("empty")}</Text>}
      {items.map((item) => {
        const pub = "authorId" in item ? (item as Publication) : undefined;
        const saved = prefs?.favorites.some((f) => f.id === item.id) ?? false;
        const voted = prefs?.votes?.includes(item.id) ?? false;
        return (
          <Box key={item.id} borderWidth="1px" p="4" borderRadius="xl">
            {pub && (
              <Link href={"/algs/shared/?id=" + item.id}>
                <Text fontSize="sm" color="brand.fg">
                  {pub.author} · {new Date(pub.publishedAt).toLocaleDateString()} ↗
                </Text>
              </Link>
            )}
            <Summary data={item.data} />
            <details open={Boolean(id)}>
              <summary style={{ cursor: "pointer", marginBlock: 10 }}>{l("diagram")}</summary>
              <Preview data={item.data} />
            </details>
            <HStack wrap="wrap">
              {pub && (
                <>
                  <Button
                    size="xs"
                    variant={voted ? "solid" : "outline"}
                    aria-pressed={voted}
                    disabled={!prefs || busy}
                    onClick={() => void action(() => react(item.id, "vote", voted))}
                  >
                    {l("vote")} · {pub.votes}
                  </Button>
                  <DiscussionButton kind="shared" id={item.id} />
                </>
              )}
              <Practice item={item} scope={"shared:" + owner} />
              {prefs && (
                <>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (!saved || confirm(l("unfavorite") + "?"))
                        void action(() => react(item.id, "favorite", saved));
                    }}
                  >
                    {l(saved ? "unfavorite" : "favorite")}
                  </Button>
                  <Button
                    size="xs"
                    colorPalette="brand"
                    disabled={busy}
                    onClick={() => void action(() => saveEntry(copy(item)))}
                  >
                    {l("copy")}
                  </Button>
                </>
              )}
              {pub && (pub.authorId === owner || moderator) && (
                <Button
                  size="xs"
                  colorPalette="red"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(l("delete") + " · " + item.data.title + "?"))
                      void action(async () => {
                        await withdraw(item.id, pub.authorId !== owner);
                        if (id) router.replace("/algs/shared/");
                      });
                  }}
                >
                  {l(pub.authorId === owner ? "withdraw" : "hide")}
                </Button>
              )}
            </HStack>
          </Box>
        );
      })}
      {!id && (page > 1 || count > 20) && (
        <HStack>
          <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
            ‹
          </Button>
          {page} / {Math.ceil(count / 20)}
          <Button disabled={page * 20 >= count} onClick={() => setPage(page + 1)}>
            ›
          </Button>
        </HStack>
      )}
    </VStack>
  );
}
