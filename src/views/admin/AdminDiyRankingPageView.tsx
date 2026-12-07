"use client";

import "antd/dist/reset.css";
import "./admin-ui.css";

import { Flex, VStack } from "@chakra-ui/react";
import { Alert, Button, Form, Input, Modal, Popconfirm, Space, Table, Tag, message as antMessage } from "antd";
import type { ColumnsType } from "antd/es/table";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { AdminGuard } from "@/components/admin/AdminGuard";
import { WcaPersonSearchSelect } from "@/components/admin/WcaPersonSearchSelect";
import { PageHeader } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import {
  apiCreateRanking,
  apiDeleteRanking,
  apiGetAllDiyRankingKey,
  apiLookupDiyRankingPersons,
  apiUpdateRankingWithKey,
} from "@/services/cubing-pro/statistics/diy_ranking";
import type { StaticAPI } from "@/services/cubing-pro/statistics/typings";
import { formatWcaPersonName } from "@/views/Wca/utils/personName";
import { extractWcaIds, isWcaId } from "@/views/Wca/utils/wcaIds";
import { useAdminManagement } from "@/views/admin/useAdminManagement";

const SITE_MEMBERS = "diy_rankings_cubing_pro";

function roster(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return [...new Set(parsed.flatMap((id) => typeof id === "string" && id.trim() ? [id.trim().toUpperCase()] : []))];
    }
  } catch {
    return [];
  }
  return [];
}

function UpdatePersonModal({
  board,
  onClose,
  onSaved,
}: {
  board: StaticAPI.DiyRankKeyValue;
  onClose: () => void;
  onSaved: (description: string, persons: string[]) => void;
}) {
  const { t } = useI18n();
  const m = useAdminManagement();
  const [message, messageHolder] = antMessage.useMessage();
  const [persons, setPersons] = useState(() => roster(board.Value));
  const [names, setNames] = useState<Record<string, string>>({});
  const [inputValue, setInputValue] = useState("");
  const [importText, setImportText] = useState("");
  const [description, setDescription] = useState(board.Description);
  const [saving, setSaving] = useState(false);
  const [lookupFailed, setLookupFailed] = useState(false);
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const lookupIds = persons.filter((id) => isWcaId(id) && !Object.hasOwn(names, id)).join(",");

  useEffect(() => {
    if (!lookupIds) return;
    const controller = new AbortController();
    void apiLookupDiyRankingPersons(lookupIds.split(","), controller.signal)
      .then((people) => {
        if (controller.signal.aborted) return;
        setNames((previous) => ({ ...previous, ...Object.fromEntries(people.map((person) => [person.wca_id, person.name])) }));
        setLookupFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLookupFailed(true);
      });
    return () => controller.abort();
  }, [lookupIds, lookupAttempt]);

  const addPersons = (ids: string[]) => {
    setPersons((previous) => [...new Set([...previous, ...ids])]);
  };

  const handleAddPerson = () => {
    const id = inputValue.trim().toUpperCase();
    if (!id) return;
    if (!isWcaId(id)) {
      void message.error(m("adminManagement.invalidPersonCode"));
      return;
    }
    addPersons([id]);
    setInputValue("");
  };

  const handleImport = () => {
    const ids = extractWcaIds(importText);
    if (ids.length === 0) {
      void message.warning(t("wca.customRanking.noIds"));
      return;
    }
    addPersons(ids);
    setImportText("");
  };

  const handleSubmit = async () => {
    const invalidId = persons.find((id) => !isWcaId(id));
    if (invalidId) {
      void message.error(m("adminManagement.invalidPerson", { person: invalidId }));
      return;
    }
    setSaving(true);
    try {
      const name = description.trim();
      await apiUpdateRankingWithKey(board.id, name, persons);
      onSaved(name || board.Description, persons);
    } catch {
      void message.error(m("adminManagement.updateFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={m("adminManagement.editRanking", { name: board.Description || board.id })}
      open
      width={720}
      onCancel={() => { if (!saving) onClose(); }}
      onOk={() => void handleSubmit()}
      cancelText={t("teamMatch.cancel")}
      okText={t("competitionAdmin.submit")}
      cancelButtonProps={{ disabled: saving }}
      confirmLoading={saving}
    >
      {messageHolder}
      <VStack align="stretch" gap="4">
        <label>
          {m("adminManagement.description")}
          <Input
            value={description}
            maxLength={100}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={m("adminManagement.enterDescription")}
          />
        </label>
        <Space.Compact block>
          <Input
            aria-label={t("wca.players.wcaId")}
            placeholder={m("adminManagement.personCode")}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onPressEnter={handleAddPerson}
          />
          <Button onClick={handleAddPerson}>{t("teamMatch.add")}</Button>
        </Space.Compact>
        <WcaPersonSearchSelect onSelect={(person) => {
          const id = person.wca_id.toUpperCase();
          setNames((previous) => ({ ...previous, [id]: person.name }));
          addPersons([id]);
        }} />
        <VStack align="stretch" gap="2">
          <Input.TextArea
            aria-label={t("wca.customRanking.input")}
            placeholder={t("wca.diyRanking.importPlaceholder")}
            rows={3}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            onPaste={(e) => {
              const html = e.clipboardData.getData("text/html");
              if (!html) return;
              e.preventDefault();
              const plainText = e.clipboardData.getData("text/plain");
              const ids = extractWcaIds([plainText, html].join("\n"));
              const pasted = ids.length > 0 ? ids.join("\n") : plainText;
              const { selectionStart, selectionEnd } = e.currentTarget;
              setImportText((previous) => previous.slice(0, selectionStart) + pasted + previous.slice(selectionEnd));
            }}
          />
          <Button style={{ alignSelf: "flex-end" }} disabled={!importText.trim()} onClick={handleImport}>
            {t("wca.diyRanking.import")}
          </Button>
        </VStack>
        {lookupFailed && lookupIds && (
          <Alert
            type="warning"
            title={t("wca.players.errorNetwork")}
            action={<Button size="small" onClick={() => {
              setLookupFailed(false);
              setLookupAttempt((previous) => previous + 1);
            }}>{t("wca.diyRanking.retry")}</Button>}
          />
        )}
        <Table
          size="small"
          rowKey={(row) => row.id}
          dataSource={persons.map((id) => ({ id }))}
          pagination={{ pageSize: 8, hideOnSinglePage: true, showSizeChanger: false }}
          scroll={{ x: "max-content" }}
          columns={[
            { title: t("wca.players.wcaId"), dataIndex: "id" },
            {
              title: t("wca.diyRanking.name"),
              key: "name",
              render: (_, { id }) => {
                if (Object.hasOwn(names, id)) return formatWcaPersonName(names[id] || "") || t("wca.diyRanking.nameMissing");
                if (!isWcaId(id)) return m("adminManagement.invalidPersonCode");
                return lookupFailed ? "—" : t("wca.diyRanking.namePending");
              },
            },
            {
              title: t("teamMatch.actions"),
              key: "actions",
              align: "right",
              render: (_, { id }) => <Button danger type="link" size="small" onClick={() => setPersons((previous) => previous.filter((person) => person !== id))}>
                {m("adminManagement.remove")}
              </Button>,
            },
          ]}
        />
      </VStack>
    </Modal>
  );
}

function CreateRankingModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useI18n();
  const m = useAdminManagement();
  const [message, messageHolder] = antMessage.useMessage();
  const [form] = Form.useForm<{ key: string; description: string }>();
  const [saving, setSaving] = useState(false);

  const handleFinish = async ({ key, description }: { key: string; description: string }) => {
    setSaving(true);
    try {
      await apiCreateRanking(key.trim(), description.trim());
      onCreated();
    } catch {
      void message.error(m("adminManagement.createFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={m("adminManagement.createRanking")}
      open
      onCancel={() => { if (!saving) onClose(); }}
      confirmLoading={saving}
      cancelButtonProps={{ disabled: saving }}
      cancelText={t("teamMatch.cancel")}
      okText={t("competitionAdmin.submit")}
      onOk={form.submit}
    >
      {messageHolder}
      <Form form={form} layout="vertical" onFinish={(values) => void handleFinish(values)}>
        <Form.Item
          label={m("adminManagement.key")}
          name="key"
          rules={[
            { required: true, whitespace: true, message: m("adminManagement.keyRequired") },
            { max: 50, message: m("adminManagement.keyMax") },
          ]}
        >
          <Input placeholder={m("adminManagement.keyExample")} />
        </Form.Item>
        <Form.Item
          label={m("adminManagement.description")}
          name="description"
          rules={[
            { required: true, whitespace: true, message: m("adminManagement.descriptionRequired") },
            { max: 100, message: m("adminManagement.descriptionMax") },
          ]}
        >
          <Input.TextArea rows={3} placeholder={m("adminManagement.rankingDescription")} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function AdminDiyRankingContent() {
  const { t, tf } = useI18n();
  const m = useAdminManagement();
  const [message, messageHolder] = antMessage.useMessage();
  const [boards, setBoards] = useState<StaticAPI.DiyRankKeyValue[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<StaticAPI.DiyRankKeyValue>();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<string>();
  const request = useRef<AbortController | null>(null);

  const fetchBoards = useCallback(async () => {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    setLoading(true);
    setFailed(false);
    try {
      const res = await apiGetAllDiyRankingKey({ signal: current.signal });
      if (!current.signal.aborted) setBoards(res.data ?? []);
    } catch {
      if (!current.signal.aborted) setFailed(true);
    } finally {
      if (!current.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBoards();
    return () => request.current?.abort();
  }, [fetchBoards]);

  const deleteBoard = async (id: string) => {
    setDeleting(id);
    try {
      await apiDeleteRanking(id);
      setBoards((previous) => previous.filter((board) => board.id !== id));
      void message.success(m("adminManagement.deleted"));
    } catch {
      void message.error(m("adminManagement.deleteFailed"));
    } finally {
      setDeleting(undefined);
    }
  };

  const columns: ColumnsType<StaticAPI.DiyRankKeyValue> = [
    {
      title: t("competitionAdmin.name"),
      dataIndex: "Description",
      render: (name, board) => <Link href={`/wca/diy-ranking?board=${encodeURIComponent(board.id)}`}>{name || board.id}</Link>,
    },
    {
      title: m("adminManagement.key"),
      dataIndex: "id",
      render: (id: string) => <Tag>{id}</Tag>,
    },
    {
      title: t("competitionAdmin.players"),
      dataIndex: "Value",
      render: (value: string) => roster(value).length,
    },
    {
      title: t("teamMatch.actions"),
      key: "actions",
      align: "right",
      render: (_, board) => (
        <Space>
          <Button size="small" disabled={board.id === SITE_MEMBERS || loading || deleting !== undefined} onClick={() => setEditing(board)}>
            {t("teamMatch.edit")}
          </Button>
          <Popconfirm
            title={tf("wca.diyRanking.deleteConfirm", { name: board.Description || board.id })}
            okText={t("teamMatch.delete")}
            cancelText={t("teamMatch.cancel")}
            okButtonProps={{ danger: true }}
            onConfirm={() => deleteBoard(board.id)}
          >
            <Button size="small" danger disabled={board.id === SITE_MEMBERS || loading || deleting !== undefined} loading={deleting === board.id}>
              {t("teamMatch.delete")}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const keyword = search.trim().toLowerCase();
  const visibleBoards = boards.filter((board) => board.id.toLowerCase().includes(keyword) || (board.Description ?? "").toLowerCase().includes(keyword));

  return (
    <VStack className="admin-page" align="stretch" gap="4">
      {messageHolder}
      <PageHeader eyebrow={t("nav.admin.admins")} title={m("adminManagement.rankingTitle")} />
      <Flex gap="3" wrap="wrap" justify="space-between">
        <Input
          placeholder={t("wca.diyRanking.searchBoards")}
          aria-label={t("wca.diyRanking.searchBoards")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
          style={{ maxWidth: 340 }}
        />
        <Button type="primary" disabled={loading || deleting !== undefined} onClick={() => setCreating(true)}>
          {t("teamMatch.add")}
        </Button>
      </Flex>
      {failed && <Alert type="error" title={t("wca.diyRanking.loadError")} action={<Button onClick={() => void fetchBoards()}>{t("wca.diyRanking.retry")}</Button>} />}
      <Table
        scroll={{ x: "max-content" }}
        dataSource={visibleBoards}
        columns={columns}
        rowKey="id"
        loading={loading}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        size="small"
      />
      {editing && <UpdatePersonModal
        board={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(description, persons) => {
          setBoards((previous) => previous.map((board) => board.id === editing.id ? { ...board, Description: description, Value: JSON.stringify(persons) } : board));
          setEditing(undefined);
          void message.success(t("profile.saveOk"));
        }}
      />}
      {creating && <CreateRankingModal
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false);
          void fetchBoards();
        }}
      />}
    </VStack>
  );
}

export function AdminDiyRankingPageView() {
  return <AdminGuard><AdminDiyRankingContent /></AdminGuard>;
}
