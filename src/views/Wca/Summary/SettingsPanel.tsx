import { Button, Checkbox, Dropdown, Modal } from "antd";
import { useEffect, useState } from "react";
import { LuGauge, LuSettings2 } from "react-icons/lu";
import type { Story } from "./charts";
import { availableModules } from "./story";
import { defaults, loadSettings, modules, selectModules, settingsKey, speedFor, speeds, type Scene, type Settings } from "./settings";

export function useSettings() {
  const [settings, setSettings] = useState(loadSettings);
  useEffect(() => {
    try { localStorage.setItem(settingsKey, JSON.stringify(settings)); }
    catch { /* In private browsing the in-memory settings still work. */ }
  }, [settings]);
  return { settings, setSettings };
}
export type Preferences = ReturnType<typeof useSettings>;

function SpeedMenu({ title, speed, change }: { title: string; speed: number; change: (speed: number) => void }) {
  return <Dropdown trigger={["click"]} classNames={{ root: "recap-speed-menu" }} menu={{ selectable: true, selectedKeys: [String(speed)],
    items: speeds.map((value) => ({ key: String(value), label: `${value}×`, onClick: () => change(value) })),
  }}>
    <Button className="recap-speed" size="small" icon={<LuGauge />} aria-label={`${title} ${speed}×`} title={title}>{speed}×</Button>
  </Dropdown>;
}

export function SpeedPicker({ scene, label, prefs: { settings, setSettings } }: {
  scene: Scene; label: Story["label"]; prefs: Preferences;
}) {
  return <SpeedMenu title={`${label(scene)} · ${label("speed")}`} speed={speedFor(settings, scene)}
    change={(value) => setSettings((prev) => ({ ...prev, overrides: { ...prev.overrides, [scene]: value } }))} />;
}

export function SettingsPanel({ story, prefs: { settings, setSettings } }: { story: Story; prefs: Preferences }) {
  const [draft, setDraft] = useState<Settings>();
  const { label } = story;
  const available = availableModules(story);
  return <>
    <Button icon={<LuSettings2 />} onClick={() => setDraft(settings)}>{label("settings")}</Button>
    <Modal title={label("settings")} centered open={!!draft} width={760} onCancel={() => setDraft(undefined)}
      onOk={() => { if (draft) setSettings(draft); setDraft(undefined); }} okText={label("apply")} cancelText={label("cancel")}>
      {draft && <>
        <div className="recap-settings-row">
          <strong>{label("allSpeeds")}</strong>
          <SpeedMenu title={label("allSpeeds")} speed={draft.speed} change={(speed) => setDraft({ ...draft, speed, overrides: {} })} />
          <Button type="link" onClick={() => setDraft(defaults)}>{label("resetSettings")}</Button>
        </div>
        <div className="recap-settings-row">
          <strong>{label("modules")} · {available.filter((key) => !draft.hidden.includes(key)).length} / {available.length}</strong>
          <Button type="link" onClick={() => setDraft(selectModules(draft, available, "all"))}>{label("selectAll")}</Button>
          <Button type="link" onClick={() => setDraft(selectModules(draft, available, "invert"))}>{label("invert")}</Button>
        </div>
        <div className="recap-module-grid">
          {modules.map((key) => <Checkbox key={key} disabled={!available.includes(key)}
            checked={available.includes(key) && !draft.hidden.includes(key)}
            onChange={() => setDraft(selectModules(draft, [key], "invert"))}>{label(key)}</Checkbox>)}
        </div>
      </>}
    </Modal>
  </>;
}
