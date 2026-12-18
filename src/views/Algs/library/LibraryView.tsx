"use client";
import { Suspense } from "react";
import { VStack, Spinner } from "@chakra-ui/react";
import { useAuth } from "@/contexts/AuthProvider";
import { PageHeader } from "@/components/ui/page";
import { ForumScope } from "../forum/ForumScope";
import { LibraryNav } from "./LibraryNav";
import { useLibraryText } from "./messages";
import { Personal } from "./Personal";
import { Shared } from "./Shared";
import "../styles/algsUi.css";

export function LibraryView({ shared = false }: { shared?: boolean }) {
  const { currentUser, loading } = useAuth();
  const owner = currentUser?.id ?? 0;
  const l = useLibraryText();
  return (
    <Suspense fallback={<Spinner />}>
      <ForumScope>
        <VStack align="stretch" gap="5" maxW="5xl" mx="auto" w="full">
          <PageHeader title={l(shared ? "shared" : "personal")} />
          <LibraryNav />
          {loading ? (
            <Spinner />
          ) : shared ? (
            <Shared key={owner} owner={owner} auth={currentUser?.Auth ?? 0} />
          ) : (
            <Personal key={owner} owner={owner} />
          )}
        </VStack>
      </ForumScope>
    </Suspense>
  );
}
