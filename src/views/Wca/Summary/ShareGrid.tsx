import { Alert, Button, Modal, Spin } from "antd";
import { useEffect, useState } from "react";
import { LuGrid3X3 } from "react-icons/lu";
import type { Story } from "./charts";
import { save } from "./export";
import { gridTile } from "./grid";

export function ShareGrid({ story, disabled }: { story: Story; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button icon={<LuGrid3X3 />} disabled={disabled} onClick={() => setOpen(true)}>{story.label("grid")}</Button>
    {open && <GridDialog story={story} close={() => setOpen(false)} />}
  </>;
}

type Tile = { blob: Blob; url: string; name: string };
function GridDialog({ story, close }: { story: Story; close: () => void }) {
  const { label, p, report, theme, range } = story;
  const filename = `CubingPro-${report.wca_id}-${p.career ? "career-" : ""}${range.replace("–", "-")}-${theme}`;
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false), [packing, setPacking] = useState(false);
  useEffect(() => {
    let active = true;
    const images: Tile[] = [];
    const render = async () => {
      setTiles([]); setError(false);
      const canvas = document.createElement("canvas");
      // Encode sequentially to limit peak memory on phones. The thumbnails and
      // both download methods use the exact same PNGs in row-major order.
      for (let i = 0; i < 9; i++) {
        gridTile(story, i, canvas);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
        if (!active) return;
        if (!blob) throw new Error("PNG encoding failed");
        images.push({ blob, url: URL.createObjectURL(blob), name: `0${i + 1}-${filename}.png` });
      }
      canvas.width = canvas.height = 0;
      setTiles(images);
    };
    void render().catch(() => { if (active) setError(true); });
    return () => { active = false; images.forEach(({ url }) => URL.revokeObjectURL(url)); };
  }, [story, filename]);
  const saveAll = async () => {
    // Chromium can drop the last files in a burst after another download.
    setSaving(true);
    try {
      for (const [i, { blob, name }] of tiles.entries()) {
        if (i) await new Promise(resolve => setTimeout(resolve, 160));
        save(blob, name);
      }
    } catch { setError(true); } finally { setSaving(false); }
  };
  const zip = async () => {
    setPacking(true);
    try {
      const { zipSync } = await import("fflate");
      const files = await Promise.all(tiles.map(async ({ blob, name }) => [name, new Uint8Array(await blob.arrayBuffer())]));
      const bytes = zipSync(Object.fromEntries(files), { level: 0 });
      save(new Blob([new Uint8Array(bytes)], { type: "application/zip" }), `${filename}.zip`);
    } catch { setError(true); } finally { setPacking(false); }
  };
  return <Modal centered open zIndex={1500} width={552} className="recap-share" title={label("grid")} onCancel={close} footer={<>
    <Button disabled={!tiles.length || saving} loading={packing} onClick={zip}>{label("gridZip")}</Button>
    <Button type="primary" disabled={!tiles.length || packing} loading={saving} onClick={saveAll}>{label("gridSave")}</Button>
  </>}>
    {error && <Alert type="error" title={label("exportError")} />}
    {!tiles.length && !error && <Spin />}
    <div className="recap-share-grid">{tiles.map(({ url, name }, i) => <a key={name} href={url} download={name}>
      {/* Native blob URLs support long-press saving in mobile browsers. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={`${label("grid")} 0${i + 1}`} width={1080} height={1080} />
    </a>)}</div>
    <p>{label("gridNote")}</p>
  </Modal>;
}
