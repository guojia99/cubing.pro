import { useEffect, useRef, useState } from "react";
import { LuFileUp, LuX } from "react-icons/lu";
import { readCamera, type CameraFrame } from "./cameraEvidence";
import type { CameraResult } from "./cameraSearch";
import type { RecordEvent } from "./diagnostics";
import type { Scan, Source } from "./media";
import type { Translate } from "./stages";
import s from "./studio.module.css";

type Props = {
  scan: Scan;
  source: Source;
  report?: CameraResult;
  issue?: string;
  change: (frames?: CameraFrame[]) => void;
  record: RecordEvent;
  tr: Translate;
  percent: (n: number) => string;
  preciseSeconds: (n: number) => string;
  seek: (time: number) => void;
};

export function CameraPanel({ scan, source, report, issue, change, record, tr, percent, preciseSeconds, seek }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<symbol | null>(null);
  const [status, setStatus] = useState<"idle" | "busy" | "error">("idle");
  useEffect(() => {
    setStatus("idle");
    return () => {
      pending.current = null;
    };
  }, [source, scan]);
  async function load(file: File) {
    const id = Symbol();
    pending.current = id;
    setStatus("busy");
    try {
      const frames = await readCamera(file, source, scan);
      if (pending.current !== id) return;
      change(frames);
      record("camera-imported", { samples: frames.length });
      setStatus("idle");
    } catch {
      if (pending.current === id) {
        record("camera-rejected");
        setStatus("error");
      }
    }
  }
  const quality = report?.quality;
  return (
    <section className={s.actions} aria-label={tr("三阶视觉校准", "3×3 camera calibration")}>
      <div className={`${s.row} ${s.actionTools}`}>
        <strong>{tr("三阶视觉校准", "3×3 camera calibration")}</strong>
        <input
          ref={input}
          type="file"
          hidden
          accept=".json"
          aria-label={tr("视觉证据文件", "Camera evidence file")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void load(file);
          }}
        />
        {report ? (
          <button
            onClick={() => {
              change();
              record("camera-removed");
            }}
          >
            <LuX /> {tr("移除视觉证据", "Remove camera data")}
          </button>
        ) : (
          <button disabled={status === "busy"} onClick={() => input.current?.click()}>
            <LuFileUp /> {status === "busy" ? tr("校验中", "Checking") : tr("导入视觉证据", "Import camera data")}
          </button>
        )}
      </div>
      {status === "error" && (
        <small role="alert">
          {tr("证据无效，请核对原片、识别区域与逐帧时间。", "Check the video, crop and frame timestamps.")}
        </small>
      )}
      {!report && (
        <small>
          {tr(
            "用本地脚本的 --camera 选项生成 JSON，导入后确认打乱。",
            "Generate JSON with --camera, import it, then confirm the scramble.",
          )}
        </small>
      )}
      {quality && (
        <small role="status">
          {tr("在画", "In frame")} {percent(quality.coverage)} · {tr("清晰帧", "Clear")} {quality.clear} /{" "}
          {quality.total}
          {" · "}
          {tr("疑似干扰帧", "Possible interference")} {quality.interference}
        </small>
      )}
      {issue && <small role="alert">{issue}</small>}
      {!!report?.steps.length && (
        <>
          <small>
            {tr("状态窗口", "State windows")} {report.windows} · {tr("手势同向", "Gesture agrees")}{" "}
            {report.steps.filter((s) => s.gesture > 0).length}
            {" · "}
            {tr("手势反向", "Gesture differs")} {report.steps.filter((s) => s.gesture < 0).length}
          </small>
          <div className={s.row}>
            {report.steps.map(
              (step, i) =>
                step.inferred && (
                  <button key={i} className={s.actionStop} onClick={() => seek(step.time)}>
                    {tr("推断", "Inferred")} #{i + 1} {step.move} · {preciseSeconds(step.time)}
                  </button>
                ),
            )}
          </div>
        </>
      )}
    </section>
  );
}
