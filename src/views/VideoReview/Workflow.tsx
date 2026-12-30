import { useState } from "react";
import { LuCheck, LuClapperboard, LuCloudUpload, LuFilm, LuGauge, LuScanLine, LuShuffle } from "react-icons/lu";
import type { Translate } from "./stages";
import s from "./studio.module.css";

export type Step = "upload" | "method" | "review" | "export";
export type Method = "scramble" | "video";

export function Steps({ tr, step, available, navigate, locked }: {
  tr: Translate;
  step: Step;
  available: Step;
  navigate: (step: Step) => void;
  locked: boolean;
}) {
  const labels = {
    upload: tr("上传视频", "Upload"),
    method: tr("选择方式", "Method"),
    review: tr("分析与复盘", "Review"),
    export: tr("导出视频", "Export"),
  };
  const steps = Object.keys(labels) as Step[];
  return (
    <nav className={s.steps} aria-label={tr("复盘步骤", "Review steps")}>
      {steps.map((id, i) => {
        const complete = i < steps.indexOf(step);
        return (
          <button
            key={id}
            aria-label={labels[id]}
            aria-current={step === id ? "step" : undefined}
            disabled={locked || i > steps.indexOf(available)}
            data-complete={complete}
            onClick={() => navigate(id)}
          >
            <span aria-hidden>{complete ? <LuCheck /> : i + 1}</span>
            {labels[id]}
          </button>
        );
      })}
    </nav>
  );
}

function VideoIcon() {
  return (
    <svg viewBox="0 0 204 134" width="204" height="134" fill="none" aria-hidden>
      <g strokeLinecap="round" strokeLinejoin="round">
        <rect x="42" y="18" width="125" height="91" rx="12" transform="rotate(9 105 63)" fill="#96dbe9" />
        <rect x="32" y="19" width="134" height="94" rx="12" fill="#fff" stroke="#174e71" strokeWidth="3" />
        <rect x="40" y="27" width="118" height="68" rx="6" fill="#e1f4fd" />
        <path d="M47 104h104" stroke="#b3dcef" strokeWidth="4" />
        <path d="M47 104h42" stroke="#0f9fbc" strokeWidth="4" />
        <circle cx="89" cy="104" r="4" fill="#0f9fbc" />
        <g stroke="#123e5b" strokeWidth="2.5">
          <path d="M72 44l27-14 27 14-27 15z" fill="#ffdb66" />
          <path d="M72 44l27 15v30L72 74z" fill="#21c7bc" />
          <path d="M126 44L99 59v30l27-15z" fill="#379fee" />
          <path d="M81 39.3l27 14.7v30m-18-49.3L117 49v30m-36 0V49l27-14.3M90 84V54l27-14.7M72 54l27 15 27-15M72 64l27 15 27-15" />
        </g>
        <circle cx="157" cy="96" r="22" fill="#087faf" stroke="#fff" strokeWidth="4" />
        <path d="M152 87v18l14-9z" fill="#fff" stroke="#fff" strokeWidth="2" />
        <path d="M16 50V38m-6 6h12M187 66V56m-5 5h10" stroke="#30b6d1" strokeWidth="3" />
        <path d="M17 85l-4 7m166-72 6-6m-3 15 9-2" stroke="#f7ae37" strokeWidth="4" />
      </g>
    </svg>
  );
}

export function Upload({ tr, rateRequirements, browse, open }: {
  tr: Translate;
  rateRequirements: string;
  browse: () => void;
  open: (file?: File) => void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <section className={s.upload}>
      <div
        className={s.drop}
        data-dragging={dragging}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          open(e.dataTransfer.files[0]);
        }}
      >
        <VideoIcon />
        <h2>{dragging ? tr("松开以载入视频", "Drop to open") : tr("拖入一段还原视频", "Drop a solve video here")}</h2>
        <p>{tr("选择原片后，可使用打乱公式或直接分析视频。", "Next, add a scramble or analyze the footage directly.")}</p>
        <button className={s.primary} onClick={browse}>
          <LuCloudUpload aria-hidden />{tr("选择本地视频", "Choose local video")}
        </button>
        <small>MP4 · MOV · WebM</small>
      </div>
      <div className={s.tips}>
        <div>
          <LuClapperboard aria-hidden />
          <strong>{tr("画面要求", "Framing")}</strong>
          <p>{tr("保留观察阶段，让魔方清晰入镜，尽量避免其他魔方干扰。", "Include inspection and keep one cube clearly in view.")}</p>
        </div>
        <div>
          <LuGauge aria-hidden />
          <strong>{tr("原片帧率", "Frame rate")}</strong>
          <p>{rateRequirements}</p>
        </div>
      </div>
    </section>
  );
}

export function Methods({ tr, method, choose }: {
  tr: Translate;
  method?: Method;
  choose: (method: Method) => void;
}) {
  const options = [
    { id: "scramble", Icon: LuShuffle, label: tr("提供打乱公式", "Use a scramble"),
      hint: tr("查找比赛打乱，或手动输入公式。", "Find a competition scramble or enter one.") },
    { id: "video", Icon: LuScanLine, label: tr("直接分析视频", "Analyze from video"),
      hint: tr("自动识别项目和动作，可稍后补打乱。", "Detect the event and turns. Add a scramble later.") },
  ] as const;
  return (
    <div className={s.methods} role="group" aria-label={tr("分析方式", "Analysis method")}>
      {options.map(({ id, Icon, label, hint }) => (
        <button key={id} aria-label={label} aria-pressed={method === id} onClick={() => choose(id)}>
          <Icon aria-hidden />
          <span><strong>{label}</strong><small>{hint}</small></span>
          <span aria-hidden>{method === id && <LuCheck />}</span>
        </button>
      ))}
    </div>
  );
}

export function SourceLabel({ name }: { name: string }) {
  return <strong className={s.sourceLabel} title={name}><LuFilm aria-hidden />{name}</strong>;
}
