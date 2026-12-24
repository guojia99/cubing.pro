import { Modal } from "antd";
import { useState } from "react";
import { LuCircleHelp, LuExternalLink, LuMusic2 } from "react-icons/lu";
import type { Story } from "./charts";
import { tracks, type MusicChoice } from "./music";

export function MusicPicker({ label, value, onChange, disabled }: {
  label: Story["label"]; value: MusicChoice; onChange: (choice: MusicChoice) => void; disabled: boolean;
}) {
  const [showInfo, setShowInfo] = useState(false);
  return <div className="recap-music">
    <label>
      <LuMusic2 aria-hidden />{label("music")}
      <select disabled={disabled} value={value} aria-label={label("music")}
        onChange={(event) => onChange(event.target.value as MusicChoice)}>
        <option value="noMusic">{label("noMusic")}</option>
        {tracks.map(({ id }) => <option key={id} value={id}>{label(id)}</option>)}
      </select>
    </label>
    <button type="button" aria-label={label("musicInfo")} aria-haspopup="dialog" onClick={() => setShowInfo(true)}>
      <LuCircleHelp aria-hidden />
    </button>
    <Modal open={showInfo} centered zIndex={1500} width={460} footer={null} onCancel={() => setShowInfo(false)} title={label("musicInfo")}>
      <div className="recap-music-info">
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
