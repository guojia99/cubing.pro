import { Box, Button, HStack, SimpleGrid, VStack, Text } from "@chakra-ui/react";
import type { Entry } from "@/services/cubing-pro/algs/library";
import { preview, type Decision } from "./entries";
import { Summary } from "./Preview";
import { useLibraryText } from "./messages";

export function MergePreview({
  local,
  cloud,
  accept,
  busy,
}: {
  local: Entry[];
  cloud: Entry[];
  busy: boolean;
  accept: (item: Entry, choice: Decision, remote?: Entry) => void;
}) {
  const l = useLibraryText();
  return (
    <Box borderWidth="1px" borderRadius="xl" p="4" bg="bg.subtle">
      <details open>
        <summary style={{ cursor: "pointer" }}>
          {l("merge")} · {local.length}
        </summary>
        {preview(local, cloud).map(({ item, remote, same }) => (
          <Box key={item.id} borderTopWidth="1px" pt="3" mt="3">
            <SimpleGrid columns={{ base: 1, md: remote && !same ? 2 : 1 }} gap="4">
              <VStack align="stretch">
                <Text fontSize="sm" color="fg.muted">
                  {l("local")}
                </Text>
                <Summary data={item.data} />
              </VStack>
              {remote && !same && (
                <VStack align="stretch">
                  <Text fontSize="sm" color="fg.muted">
                    {l("cloud")}
                  </Text>
                  <Summary data={remote.data} />
                </VStack>
              )}
            </SimpleGrid>
            <HStack wrap="wrap" mt="3">
              {same ? (
                <Text>{l("same")}</Text>
              ) : (
                <Button disabled={busy} size="sm" colorPalette="brand" onClick={() => accept(item, "local", remote)}>
                  {remote ? l("local") + " · " + l("keep") : l("sync")}
                </Button>
              )}
              {(same || remote) && (
                <Button
                  disabled={busy}
                  size="sm"
                  variant="outline"
                  onClick={() => accept(item, "cloud", same ?? remote)}
                >
                  {l("cloud")} · {l("keep")}
                </Button>
              )}
              {remote && !same && (
                <Button disabled={busy} size="sm" variant="outline" onClick={() => accept(item, "both", remote)}>
                  {l("both")}
                </Button>
              )}
            </HStack>
          </Box>
        ))}
      </details>
    </Box>
  );
}
