"use client";
import Link from "next/link";
import { Button, HStack } from "@chakra-ui/react";
import { LuBookMarked, LuGlobe } from "react-icons/lu";
import { useLibraryText } from "./messages";

export function LibraryNav() {
  const l = useLibraryText();
  return (
    <HStack wrap="wrap">
      <Button asChild size="sm" colorPalette="brand">
        <Link href="/algs/custom/">
          <LuBookMarked />
          {l("personal")}
        </Link>
      </Button>
      <Button asChild size="sm" variant="outline" colorPalette="brand">
        <Link href="/algs/shared/">
          <LuGlobe />
          {l("shared")}
        </Link>
      </Button>
    </HStack>
  );
}
