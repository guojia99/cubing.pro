import type { Metadata } from "next";
import { Suspense } from "react";

import { ExportPathMarker } from "@/components/routing/ExportPathMarker";
import { getDefaultMetadata } from "@/lib/defaultMetadata";
import TwoOneLookView from "@/views/TwoOneLook/TwoOneLookView";

export const metadata: Metadata = getDefaultMetadata("tool-two-one-look");

export default function TwoOneLookPage() {
  return (
    <>
      <ExportPathMarker path="/tools/one-look/222" />
      <Suspense fallback={null}>
        <TwoOneLookView />
      </Suspense>
    </>
  );
}
