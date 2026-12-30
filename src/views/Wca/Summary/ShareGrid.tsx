import { Alert, Button, Modal, Select, Spin } from "antd";
import { useEffect, useRef, useState } from "react";
import { LuGrid3X3 } from "react-icons/lu";
import type { Story } from "./charts";
import { save } from "./export";
import { achievementOptions, gridStats, gridTile, type Achievement } from "./grid";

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
  const options = achievementOptions(story);
  const [selection, setSelection] = useState<Achievement>(options[0]);
  const choice = options.includes(selection) ? selection : options[0];
  const stats = gridStats(story, choice);
  const cache = useRef(new Map<number | Achievement, Tile>());
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false), [packing, setPacking] = useState(false);
  useEffect(() => {
    const images = cache.current;
    return () => {
      images.forEach(({ url }) => URL.revokeObjectURL(url));
      images.clear();
    };
  }, [story, filename]);
  useEffect(() => {
    let active = true;
    const images: Tile[] = [];
    const render = async () => {
      setTiles([]); setError(false);
      const canvas = document.createElement("canvas");
      // Encode sequentially to limit peak memory on phones. The thumbnails and
      // both download methods use the exact same PNGs in row-major order.
      for (let i = 0; i < 9; i++) {
        const key = i === 7 ? choice : i;
        const cached = cache.current.get(key);
        if (cached) { images.push(cached); continue; }
        gridTile(story, i, canvas, choice);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
        if (!active) return;
        if (!blob) throw new Error("PNG encoding failed");
        const tile = { blob, url: URL.createObjectURL(blob), name: `0${i + 1}-${filename}.png` };
        cache.current.set(key, tile);
        images.push(tile);
      }
      canvas.width = canvas.height = 0;
      setTiles(images);
    };
    void render().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [story, filename, choice]);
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
    {options.length > 1 && <div className="recap-share-choice">
      <span>{label("gridEighth")}</span>
      <Select aria-label={label("gridEighth")} value={choice} onChange={setSelection} disabled={saving || packing}
        options={options.map(value => ({ value, label: label(value) }))} />
    </div>}
    {error && <Alert type="error" title={label("exportError")} />}
    <div className="recap-share-grid">
      {!tiles.length && !error && <Spin />}
      {tiles.map(({ url, name }, i) => <a key={name} href={url} download={name}>
        {/* Native blob URLs support long-press saving in mobile browsers. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={`${label("grid")} 0${i + 1} · ${stats[i] ? `${stats[i].name} ${stats[i].value}` : story.name}`} width={1080} height={1080} />
      </a>)}
    </div>
    <p>{label("gridNote")}</p>
  </Modal>;
}
