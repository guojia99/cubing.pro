import { Box, Text } from "@chakra-ui/react";
import { Fragment } from "react";

// Keep each (top, bottom) / together when a long scramble wraps on mobile.
export default function ScrambleText({ scramble }: { scramble: string }) {
  return (
    <Text as="code" textAlign="center" textWrap="balance" fontSize="inherit" fontFamily="mono" lineHeight="tall">
      {scramble.split("/ ").map((step, i, steps) => (
        <Fragment key={i}>
          {i > 0 && " "}
          <Box as="span" whiteSpace="nowrap">{step}{i < steps.length - 1 && "/"}</Box>
        </Fragment>
      ))}
    </Text>
  );
}
