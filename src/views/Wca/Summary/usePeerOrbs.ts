import { useEffect, useState } from "react";
import type { PeerBackground } from "./peerBackground";

type Layer = ReturnType<typeof import("./peerOrbs").createPeerOrbs>;

// Keep the choice across period changes. Never create a WebGL context for
// the flat view, and release the context on deselection or route unmount.
export function usePeerOrbs() {
  const [background, setBackground] = useState<PeerBackground>("cubes");
  const [layer, setLayer] = useState<Layer | "loading">();
  useEffect(() => {
    if (layer !== "loading") return () => layer?.dispose();
    let active = true;
    import("./peerOrbs").then(({ createPeerOrbs }) => {
      if (active) setLayer(createPeerOrbs());
    }).catch(() => { if (active) setLayer(undefined); });
    return () => { active = false; };
  }, [layer]);
  return {
    background, setBackground,
    loading: layer === "loading",
    draw: layer === "loading" ? undefined : layer?.draw,
    toggle: () => setLayer(layer ? undefined : "loading"),
  };
}
