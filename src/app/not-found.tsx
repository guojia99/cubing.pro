"use client";

import { Box, Button, Heading, Stack, VisuallyHidden } from "@chakra-ui/react";
import NextLink from "next/link";
import type { CSSProperties } from "react";
import { LuArrowLeft } from "react-icons/lu";

import { CUBE_COLOR_HEX } from "@/components/puzzles/preferences";
import { useI18n } from "@/contexts/I18nProvider";
import { translateShell } from "@/i18n/messages/shell";

import styles from "./NotFound.module.css";

// Each face has nine stickers. The numbers pick one of the digit's two opposing colors.
const primaryFace = [
  0, 0, 0,
  0, 0, 0,
  0, 0, 0,
] as const;
const secondaryFace = [
  1, 1, 1,
  1, 1, 1,
  1, 1, 1,
] as const;
const primaryWithStripe = [
  0, 0, 1,
  0, 0, 1,
  0, 0, 1,
] as const;
const secondaryWithStripe = [
  1, 1, 1,
  1, 1, 1,
  0, 0, 0,
] as const;

const four = [
  [null, null, primaryFace, null],
  [null, secondaryFace, primaryWithStripe, null],
  [primaryWithStripe, null, primaryFace, null],
  [secondaryFace, primaryFace, secondaryWithStripe, primaryFace],
  [null, null, secondaryFace, null],
  [null, null, primaryFace, null],
].flat();
const zero = [
  [null, primaryFace, secondaryFace, null],
  [secondaryWithStripe, null, null, primaryWithStripe],
  [primaryFace, null, null, secondaryFace],
  [secondaryFace, null, null, primaryFace],
  [primaryWithStripe, null, null, secondaryWithStripe],
  [null, secondaryFace, primaryFace, null],
].flat();

const digits = [
  { faces: four, colors: ["red", "orange"] },
  { faces: zero, colors: ["white", "yellow"] },
  { faces: four, colors: ["blue", "green"] },
] as const;
const stickerStyles = [styles.primarySticker, styles.secondarySticker];

export default function NotFound() {
  const { locale } = useI18n();

  return (
    <Box
      as="main"
      id="app-main"
      display="grid"
      placeItems="center"
      minH="100dvh"
      bg="bg"
      px={{ base: "5", md: "8" }}
      py="8"
    >
      <Stack align="center" gap={{ base: "6", md: "8" }} w="full" maxW="40rem">
        <Heading as="h1" w="full">
          <VisuallyHidden>404 · {translateShell(locale, "shell.notFound.title")}</VisuallyHidden>
          <span className={styles.artwork} aria-hidden="true">
            {digits.map(({ faces, colors: [primary, secondary] }) => (
              <span
                key={primary}
                className={styles.digit}
                style={{
                  "--cube-primary": CUBE_COLOR_HEX[primary],
                  "--cube-secondary": CUBE_COLOR_HEX[secondary],
                } as CSSProperties}
              >
                {faces.map((face, faceIndex) => (
                  <span key={faceIndex} className={face ? styles.cube : undefined}>
                    {face?.map((sticker, stickerIndex) => (
                      <span key={stickerIndex} className={stickerStyles[sticker]} />
                    ))}
                  </span>
                ))}
              </span>
            ))}
          </span>
        </Heading>
        <Button
          asChild
          variant="outline"
          h="11"
          px="5"
          borderRadius="full"
          borderColor="border.strong"
          bg="bg.elevated"
          color="fg"
          _hover={{ bg: "accent.soft", borderColor: "accent" }}
        >
          <NextLink href="/" prefetch={false}>
            <LuArrowLeft aria-hidden="true" />
            {translateShell(locale, "shell.home")}
          </NextLink>
        </Button>
      </Stack>
    </Box>
  );
}
