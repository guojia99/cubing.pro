"use client";
import { useEffect, useState } from "react";
import { Alert, InputNumber, Modal, Space, message } from "antd";
import { quota, type Usage } from "@/services/cubing-pro/algs/library";
import { bytes } from "@/views/Algs/library/entries";
import { useLibraryText } from "@/views/Algs/library/messages";

export function FormulaQuotaModal({ id, name, close }: { id: number; name: string; close: () => void }) {
  const l = useLibraryText();
  const [usage, setUsage] = useState<Usage>();
  const [limit, setLimit] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    quota(id)
      .then((u) => {
        if (active) {
          setUsage(u);
          setLimit(u.total / 1048576);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [id]);
  const total = limit === null ? -1 : Math.round(limit * 1048576);
  async function submit() {
    setBusy(true);
    try {
      await quota(id, total);
      message.success(l("saved"));
      close();
    } catch {
      setError(true);
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      title={l("quota") + " · " + name}
      onCancel={close}
      onOk={submit}
      confirmLoading={busy}
      okButtonProps={{ disabled: !usage || total < 0 || total > 1073741824 }}
    >
      <Space orientation="vertical">
        {error && <Alert type="error" message={l("error")} />}
        {usage && (
          <div>
            {l("used")} {bytes(usage.used)} / {bytes(usage.total)} · {l("left")} {bytes(usage.remaining)}
          </div>
        )}
        <label>
          {l("total")} ({l("unit")}){" "}
          <InputNumber min={0} max={1024} step={1} value={limit} onChange={setLimit} disabled={!usage || busy} />
        </label>
        {usage && total >= 0 && total < usage.used && <Alert type="warning" message={l("over")} />}
      </Space>
    </Modal>
  );
}
