import { memo, useEffect, useMemo, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight, LuDownload } from "react-icons/lu";
import { occlusionEvidence } from "./diagnostics";
import { captureStills, download, type Scan, type Source } from "./media";
import { occlusionCrop, occlusionPages, type Alerts } from "./occlusionFrames";
import type { Range } from "./recognition";
import type { Translate } from "./stages";
import s from "./studio.module.css";

type Props = {
  source: Source;
  scan: Scan;
  alerts: Alerts;
  range: Range;
  time?: number;
  seek: (time: number) => void;
  seekStat: (time: number) => void;
  tr: Translate;
};

type Page = ReturnType<typeof occlusionPages>[number];
const stamp = (time: number) => `${time.toFixed(3)} s`;

// Keep markings below the image, not on the fingers or stickers being checked.
function saveSheet(page: Page, images: ImageData[], alerts: Alerts) {
  const canvas = document.createElement("canvas");
  const { width, height } = images[0];
  const columns = Math.min(images.length, 5);
  const bar = 40;
  canvas.width = columns * width;
  canvas.height = Math.ceil(images.length / columns) * (height + bar);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#102338";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = "bold 24px system-ui";
  ctx.textAlign = "center";
  images.forEach((pixels, i) => {
    const x = (i % columns) * width, y = Math.floor(i / columns) * (height + bar);
    const { time } = page.samples[i];
    const hit = alerts.times.has(time);
    ctx.putImageData(pixels, x, y);
    if (hit) {
      ctx.fillStyle = "#b51d39";
      ctx.fillRect(x, y + height, width, bar);
    }
    ctx.fillStyle = "white";
    ctx.fillText(`${hit ? "● " : ""}${stamp(time)}`, x + width / 2, y + height + 28, width);
  });
  canvas.toBlob(blob => {
    if (blob) download(blob, `occlusion-${page.peak.time.toFixed(3)}s.png`);
  }, "image/png");
}

const Still = memo(function Still({ pixels }: { pixels: ImageData }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { ref.current?.getContext("2d")?.putImageData(pixels, 0, 0); }, [pixels]);
  return <canvas aria-hidden="true" ref={ref} width={pixels.width} height={pixels.height} />;
});

export function OcclusionSheet({ source, scan, alerts, range, time, seek, seekStat, tr }: Props) {
  const pages = useMemo(() => occlusionPages(scan, alerts), [scan, alerts]);
  const [index, setIndex] = useState(0);
  // Follow the player's warning jumps, but don't reset the page when someone
  // clicks a clear frame before or after the event to inspect the transition.
  const active = time !== undefined && alerts.times.has(time) ? pages.findIndex(({ event, samples }) =>
    time >= event.start && time <= event.end && samples[0].time <= time && time <= samples[samples.length - 1].time) : -1;
  useEffect(() => { if (active >= 0) setIndex(active); }, [active]);
  const page = pages[index] ?? pages[0];
  const [capture, setCapture] = useState<{ page: Page; images?: ImageData[] }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!page) return;
    const controller = new AbortController();
    const { signal } = controller;
    setCapture(undefined);
    const crop = occlusionCrop(source, scan, page.samples);
    captureStills(source, scan, page.samples, crop, signal).then(
      images => { if (!signal.aborted) setCapture({ page, images }); },
      () => { if (!signal.aborted) setCapture({ page }); },
    );
    return () => controller.abort();
  }, [page, source, scan, retry]);
  if (!page) return null;
  const { event, samples, peak } = page;
  const images = capture?.page === page ? capture.images : undefined;
  const stage = event.end < range.start ? tr("起手前", "Before start") : event.start > range.end ? tr("结束后", "After finish")
    : event.start >= range.start && event.end <= range.end ? tr("计时中", "During solve") : tr("跨计时边界", "Across timer boundary");
  const currentHit = samples.find(sample => sample.time === time && alerts.times.has(sample.time));
  const focus = currentHit ?? peak;
  const { blocked, area, readable } = occlusionEvidence(focus)!;
  const title = tr("遮挡帧对照", "Occlusion frames");
  function changePage(next: number) {
    setIndex(next);
    seek(pages[next].peak.time);
  }
  return (
    <section className={`${s.card} ${s.sheet}`} aria-label={title}>
      <div className={s.row}>
        <h2>{title}</h2>
        {pages.length > 1 && <div className={s.row}>
          <button aria-label={tr("上一页遮挡帧", "Previous occlusion page")} disabled={!index} onClick={() => changePage(index - 1)}>
            <LuChevronLeft aria-hidden="true" />
          </button>
          {index + 1} / {pages.length}
          <button aria-label={tr("下一页遮挡帧", "Next occlusion page")} disabled={index === pages.length - 1} onClick={() => changePage(index + 1)}>
            <LuChevronRight aria-hidden="true" />
          </button>
        </div>}
        <button disabled={!images} onClick={() => images && saveSheet(page, images, alerts)}>
          <LuDownload aria-hidden="true" />{tr("下载拼图", "Save PNG")}
        </button>
      </div>
      <div>
        <strong>{stage} · {event.start.toFixed(3)}{event.end !== event.start && `–${event.end.toFixed(3)}`} s · {tr(`命中 ${event.frames} 帧`, `${event.frames} flagged`)}</strong>
        <p>{currentHit ? tr("当前命中帧", "Current flagged frame") : tr("本页遮挡最多的帧", "Most covered frame on this page")} · {stamp(focus.time)}{tr(
          `：主面疑似被手指挡住 ${blocked}/${area} 格，各面合计可读 ${readable} 格。`,
          `: Fingers may cover ${blocked}/${area} stickers on the main face. ${readable} readable across all faces.`,
        )}</p>
        <small>{tr("红底时间为命中帧，点任一帧回看原片。", "Red timestamps mark flagged frames. Select any frame to replay it.")}
          {!scan.frameTimes?.length && tr(" 当前浏览器仅支持近似取帧。", " This browser can only seek approximately.")}</small>
      </div>
      {images ? (
        <div className={s.stills}>
          {samples.map(({ time: pts }, i) => {
            const hit = alerts.times.has(pts);
            return <button key={pts} data-hit={hit || undefined} aria-current={pts === time ? "time" : undefined}
              aria-label={`${tr("回看", "View")} ${stamp(pts)}${hit ? tr("，疑似遮挡", ", suspected occlusion") : ""}`}
              onClick={() => seekStat(pts)}>
              <Still pixels={images[i]} />
              <span>{hit && "● "}{stamp(pts)}</span>
            </button>;
          })}
        </div>
      ) : capture?.page === page ? (
        <div className={s.row}>
          <small>{tr("未能取到对应的原片帧。", "Could not retrieve the matching source frames.")}</small>
          <button onClick={() => setRetry(n => n + 1)}>{tr("重新取帧", "Retry capture")}</button>
        </div>
      ) : <small role="status">{tr("正在从原片取帧…", "Capturing source frames…")}</small>}
      <details>
        <summary>{tr("为什么提示遮挡？", "Why was this flagged?")}</summary>
        <small>{tr(
          "指尖位置和格内肤色同时吻合，才算疑似遮挡。单纯模糊、定位失败或读不到颜色不算。这里只提示局部读数减少，不代表全程核验失败。",
          "Both a fingertip and skin-coloured pixels must overlap a sticker. Blur, a lost grid or a missing colour alone do not count. This is a local warning, not a failed solve check.",
        )}</small>
        <small>{tr(
          "主面至少 20% 被挡、可读不超过 65%，各面合计不足一面，且运动证据不足以补偿。一般需至少 3 帧、跨度达到 0.14 秒；间隔超过 0.12 秒另计。",
          "At least 20% of the main face is covered, at most 65% is readable, fewer than a full face of stickers are readable overall and motion support is insufficient. Normally 3 or more hits must span 0.14 s. Gaps over 0.12 s separate events.",
        )}</small>
        <small>{tr(
          "如果主面至少 60% 被挡，各面可读格合计不足半面，单帧即可触发。",
          "One frame is enough if at least 60% of the main face is covered and less than half a face is readable in total.",
        )}</small>
      </details>
    </section>
  );
}
