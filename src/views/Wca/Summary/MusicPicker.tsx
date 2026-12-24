import { Modal } from "antd";
import { useEffect, useRef, useState } from "react";
import { LuCircleHelp, LuExternalLink, LuMusic2, LuUpload, LuX } from "react-icons/lu";
import type { Story } from "./charts";
import { maxMusicMB, maxMusicMinutes, MusicSizeError, readLocalMusic, tracks, type LocalMusic, type MusicChoice } from "./music";

export function useMusicPicker() {
  const [choice, setChoice] = useState<MusicChoice>("noMusic");
  const [local, setLocal] = useState<LocalMusic>();
  const [status, setStatus] = useState<"readingMusic" | "invalidMusic" | "musicLimit">();
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  const select = (next: MusicChoice) => {
    current.current?.abort();
    setChoice(next);
    setStatus(undefined);
  };
  const upload = async (file: File) => {
    current.current?.abort();
    const task = new AbortController();
    current.current = task;
    setStatus("readingMusic");
    try {
      const music = await readLocalMusic(file, task.signal);
      if (task.signal.aborted) return;
      setLocal(music);
      setChoice(music);
      setStatus(undefined);
    } catch (error) {
      if (!task.signal.aborted) setStatus(error instanceof MusicSizeError ? "musicLimit" : "invalidMusic");
    } finally {
      if (current.current === task) current.current = null;
    }
  };
  const remove = () => {
    select(typeof choice === "object" ? "noMusic" : choice);
    setLocal(undefined);
  };
  return { choice, local, select, upload, remove, status, reading: status === "readingMusic" };
}

export function MusicPicker({ label, music, disabled }: {
  label: Story["label"]; music: ReturnType<typeof useMusicPicker>; disabled: boolean;
}) {
  const { choice, local, select, upload, remove, status, reading } = music;
  const input = useRef<HTMLInputElement>(null);
  const [showInfo, setShowInfo] = useState(false);
  const limit = label("musicLimit", maxMusicMB, String(maxMusicMinutes));
  return <div className="recap-music">
    <label>
      <LuMusic2 aria-hidden />{label("music")}
      <select disabled={disabled} value={typeof choice === "object" ? "local" : choice} aria-label={label("music")}
        title={typeof choice === "object" ? choice.name : undefined}
        onChange={(event) => {
          const id = event.target.value;
          if (id === "local" && local) select(local);
          else select(tracks.find(track => track.id === id)?.id ?? "noMusic");
        }}>
        <option value="noMusic">{label("noMusic")}</option>
        {tracks.map(({ id }) => <option key={id} value={id}>{label(id)}</option>)}
        {local && <option value="local">{local.name}</option>}
      </select>
    </label>
    <input ref={input} hidden type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac" disabled={disabled}
      onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void upload(file);
      }} />
    <div className="recap-music-tools">
      <button type="button" className="recap-upload" disabled={disabled} onClick={() => input.current?.click()}
        title={`${label("localMusicInfo")} ${limit}`}>
        <LuUpload aria-hidden />{label(local ? "replaceMusic" : "uploadMusic")}
      </button>
      {local && <button type="button" aria-label={label("removeMusic")} title={label("removeMusic")} disabled={disabled} onClick={remove}>
        <LuX aria-hidden />
      </button>}
      <button type="button" aria-label={label("musicInfo")} aria-haspopup="dialog" onClick={() => setShowInfo(true)}>
        <LuCircleHelp aria-hidden />
      </button>
    </div>
    {status && <small role={reading ? "status" : "alert"}>{status === "musicLimit" ? limit : label(status)}</small>}
    <Modal open={showInfo} centered zIndex={1500} width={460} footer={null} onCancel={() => setShowInfo(false)} title={label("musicInfo")}>
      <div className="recap-music-info">
        <p>{label("localMusicInfo")} {limit}</p>
        <p>{label("musicRights")}</p>
        <ul>{tracks.map(({ id, work, artist, source }) => <li key={id}>
          <a href={source} target="_blank" rel="noopener noreferrer">
            <span>{label(id)} <LuExternalLink aria-hidden /></span>
            <small>{work} · {label("recording", artist)}</small>
          </a>
        </li>)}</ul>
        <p>{label("musicDisclaimer")}</p>
        <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener noreferrer">
          CC0 1.0 Universal <LuExternalLink aria-hidden />
        </a>
      </div>
    </Modal>
  </div>;
}
