import { Box, Text } from "@chakra-ui/react";
import { Fragment } from "react";

// Keep each (top, bottom) / together when a long scramble wraps on mobile.
export default function ScrambleText({ scramble }: { scramble: string }) {
  return (
    <Text as="code" textAlign="center" textWrap="balance" fontSize="inherit" fontFamily="mono" lineHeight="tall">
      {scramble.split(/(?<=\/)(?=\s|\()/).map((step, i, steps) => (
        <Fragment key={i}>
          <Box as="span" whiteSpace="nowrap">{step}</Box>{i < steps.length - 1 && <wbr />}
        </Fragment>
      ))}
    </Text>
  );
}
