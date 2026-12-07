import { useEffect, useId, useState, type FormEvent } from "react";
import { Button, Heading } from "@chakra-ui/react";
import { LuBookOpen, LuCalendarDays, LuCalendarRange, LuLink2, LuShuffle, LuTrophy } from "react-icons/lu";

import { Surface } from "@/components/ui/page";
import { useI18n } from "@/contexts/I18nProvider";
import {
  FmError, fmSourceUrl, loadFmLeagueWeeks, loadFmPractices, loadFmSeasons,
  type FmErrorCode,
} from "@/services/333-fm";
import { localDate, localIsoWeek, type ImportRequest } from "./scrambles";
import styles from "./FmcScratchSheet.module.css";

const modes = [
  { id: "link", Icon: LuLink2 },
  { id: "practice", Icon: LuBookOpen },
  { id: "league", Icon: LuTrophy },
  { id: "daily", Icon: LuCalendarDays },
  { id: "weekly", Icon: LuCalendarRange },
  { id: "random", Icon: LuShuffle },
] as const;
type Mode = (typeof modes)[number]["id"];

const practiceExample = "2018GUOZ01";
const exampleUrl = fmSourceUrl({ kind: "practice", userId: practiceExample, practice: 14 });

type FormProps = {
  importing: boolean;
  onImport: (request: ImportRequest) => void;
  onCancel: () => void;
};

export function SourcePicker({ importing, onImport, onCancel, disabled, error }: FormProps & {
  disabled: boolean;
  error: FmErrorCode | null;
}) {
  const { t } = useI18n();
  const headingId = useId();
  const groupId = useId();
  const [mode, setMode] = useState<Mode>("link");
  const [url, setUrl] = useState("");
  const formProps = { importing, onImport, onCancel };

  return (
    <Surface as="section" aria-labelledby={headingId} className={`${styles.panel} ${styles.sourcePanel}`}>
      <Heading as="h2" size="md" id={headingId}>{t("fmc.source")}</Heading>
      <fieldset disabled={disabled} className={styles.sourceFields}>
        <div role="radiogroup" aria-labelledby={headingId} className={styles.sourceModes}>
          {modes.map(({ id, Icon }) => (
            <label key={id} className={styles.option}>
              <input type="radio" name={groupId} value={id} checked={mode === id} onChange={() => {
                onCancel();
                setMode(id);
              }} />
              <span><Icon aria-hidden="true" />{t(`fmc.mode.${id}`)}</span>
            </label>
          ))}
        </div>
        {mode === "link" && (
          <form className={styles.form} onSubmit={event => {
            event.preventDefault();
            onImport({ kind: "link", url });
          }}>
            <label className={styles.field}>
              {t("fmc.link")}
              <input required type="text" inputMode="url" autoComplete="off" spellCheck={false}
                placeholder={exampleUrl} value={url} onChange={event => {
                  onCancel();
                  setUrl(event.target.value);
                }} />
            </label>
            <ImportButton importing={importing} />
          </form>
        )}
        {mode === "practice" && <PracticeForm {...formProps} />}
        {mode === "league" && <LeagueForm {...formProps} />}
        {mode === "daily" && <DatedForm key="daily" kind="daily" {...formProps} />}
        {mode === "weekly" && <DatedForm key="weekly" kind="weekly" {...formProps} />}
        {mode === "random" && (
          <div className={styles.form}>
            <p className={styles.hint}>{t("fmc.randomHelp")}</p>
            <Button type="button" colorPalette="accent" size="sm" disabled={importing} onClick={() => onImport({ kind: "random" })}>
              <LuShuffle aria-hidden="true" />{t("fmc.generate")}
            </Button>
          </div>
        )}
        <div className={styles.hint} role="status">
          {importing ? t(mode === "random" ? "fmc.generating" : "fmc.importing") : null}
        </div>
        {error && <p className={styles.error} role="alert">{t(`fmc.error.${error}`)}</p>}
      </fieldset>
    </Surface>
  );
}

function ImportButton({ importing }: Pick<FormProps, "importing">) {
  const { t } = useI18n();
  return <Button type="submit" colorPalette="accent" size="sm" disabled={importing}>{t("fmc.import")}</Button>;
}

type Catalog<T> = { data: T[] } | { error: FmErrorCode } | "loading" | null;

function useCatalog<K extends string | number, T>(key: K | null, load: (key: K, signal: AbortSignal) => Promise<T[]>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: K; attempt: number; value: Exclude<Catalog<T>, "loading" | null> }>();

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    function finish(value: NonNullable<typeof result>["value"]) {
      if (!signal.aborted && key !== null) setResult({ key, attempt, value });
    }
    load(key, signal).then(
      data => finish({ data }),
      error => finish({ error: error instanceof FmError ? error.code : "network" }),
    );
    return () => controller.abort();
  }, [key, attempt, load]);

  const value: Catalog<T> = key === null ? null : result?.key === key && result.attempt === attempt ? result.value : "loading";
  return { value, retry: () => setAttempt(current => current + 1) };
}

function catalogItems<T>(value: Catalog<T>): T[] {
  return value && value !== "loading" && "data" in value ? value.data : [];
}

function CatalogNotice({ value, retry }: { value: Catalog<unknown>; retry?: () => void }) {
  const { t } = useI18n();
  if (!value) return null;
  if (value === "loading") return <p role="status" className={styles.hint}>{t("fmc.loadingList")}</p>;
  if ("error" in value) {
    return (
      <div className={styles.catalogNotice}>
        <p role="alert" className={styles.error}>{t(`fmc.error.${value.error}`)}</p>
        {retry && <Button type="button" size="xs" variant="outline" onClick={retry}>{t("fmc.retry")}</Button>}
      </div>
    );
  }
  return value.data.length ? null : <p role="status" className={styles.hint}>{t("fmc.emptyList")}</p>;
}

function PracticeForm({ importing, onImport, onCancel }: FormProps) {
  const { t } = useI18n();
  const [input, setInput] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [choiceUrl, setChoiceUrl] = useState("");
  const practices = useCatalog(userId, loadFmPractices);
  const options = catalogItems(practices.value);
  const practice = options.find(item => item.url === choiceUrl) ?? options[0];

  function lookup(event: FormEvent) {
    event.preventDefault();
    onCancel();
    const id = input.trim().toUpperCase();
    if (id === userId) practices.retry();
    else setUserId(id);
  }

  return (
    <div className={styles.form}>
      <form className={styles.form} onSubmit={lookup}>
        <label className={styles.field}>
          {t("fmc.userId")}
          <input required autoComplete="off" spellCheck={false} placeholder={practiceExample} value={input} onChange={event => {
            onCancel();
            setInput(event.target.value);
            setUserId(null);
            setChoiceUrl("");
          }} />
        </label>
        <Button type="submit" size="sm" variant="outline" disabled={practices.value === "loading"}>{t("fmc.findPractices")}</Button>
      </form>
      <CatalogNotice value={practices.value} />
      {practice && (
        <form className={styles.form} onSubmit={event => {
          event.preventDefault();
          onImport({ kind: "link", url: practice.url });
        }}>
          <label className={styles.field}>
            {t("fmc.choosePractice")}
            <select value={practice.url} onChange={event => {
              onCancel();
              setChoiceUrl(event.target.value);
            }}>
              {options.map(item => <option key={item.url} value={item.url}>{item.name}</option>)}
            </select>
          </label>
          <ImportButton importing={importing} />
        </form>
      )}
    </div>
  );
}

const loadSeasons = (_key: string, signal: AbortSignal) => loadFmSeasons(signal);

function LeagueForm({ importing, onImport, onCancel }: FormProps) {
  const { t, tf } = useI18n();
  const [seasonNumber, setSeasonNumber] = useState<number>();
  const [weekUrl, setWeekUrl] = useState("");
  const seasons = useCatalog("league", loadSeasons);
  const seasonOptions = catalogItems(seasons.value);
  const season = seasonOptions.find(item => item.number === seasonNumber) ?? seasonOptions[0];
  const weeks = useCatalog(season?.number ?? null, loadFmLeagueWeeks);
  const weekOptions = catalogItems(weeks.value);
  const week = weekOptions.find(item => item.url === weekUrl)
    ?? weekOptions.find(item => item.status === 1)
    ?? weekOptions.findLast(item => item.status > 0)
    ?? weekOptions[0];

  return (
    <form className={styles.form} onSubmit={event => {
      event.preventDefault();
      if (week) onImport({ kind: "link", url: week.url });
    }}>
      <CatalogNotice {...seasons} />
      {season && (
        <label className={styles.field}>
          {t("fmc.season")}
          <select value={season.number} onChange={event => {
            onCancel();
            setSeasonNumber(Number(event.target.value));
            setWeekUrl("");
          }}>
            {seasonOptions.map(item => <option key={item.number} value={item.number}>{item.title}</option>)}
          </select>
        </label>
      )}
      <CatalogNotice {...weeks} />
      {week && (
        <>
          <label className={styles.field}>
            {t("fmc.week")}
            <select value={week.url} onChange={event => {
              onCancel();
              setWeekUrl(event.target.value);
            }}>
              {weekOptions.map(item => (
                <option key={item.url} value={item.url}>
                  {item.status === 0 ? tf("fmc.upcoming", { name: item.name }) : item.name}
                </option>
              ))}
            </select>
          </label>
          <ImportButton importing={importing} />
        </>
      )}
    </form>
  );
}

function DatedForm({ kind, importing, onImport, onCancel }: FormProps & { kind: "daily" | "weekly" }) {
  const { t } = useI18n();
  const [day, setDay] = useState(() => localDate());
  const [dateWeek, setDateWeek] = useState(() => {
    const { year, week } = localIsoWeek();
    return { year: String(year), week: String(week) };
  });

  return (
    <form className={styles.form} onSubmit={event => {
      event.preventDefault();
      onImport(kind === "daily" ? { kind, day } : { kind, year: +dateWeek.year, week: +dateWeek.week });
    }}>
      {kind === "daily" ? (
        <label className={styles.field}>
          {t("fmc.day")}
          <input required type="date" value={day} onChange={event => {
            onCancel();
            setDay(event.target.value);
          }} />
        </label>
      ) : (
        <div className={styles.dateFields}>
          <label className={styles.field}>
            {t("fmc.year")}
            <input required type="number" min="1" max="9999" value={dateWeek.year} onChange={event => {
              onCancel();
              setDateWeek({ ...dateWeek, year: event.target.value });
            }} />
          </label>
          <label className={styles.field}>
            {t("fmc.weekNumber")}
            <input required type="number" min="1" max="53" value={dateWeek.week} onChange={event => {
              onCancel();
              setDateWeek({ ...dateWeek, week: event.target.value });
            }} />
          </label>
        </div>
      )}
      <ImportButton importing={importing} />
      <Button type="button" variant="outline" size="sm" disabled={importing} onClick={() => onImport({ kind: "ongoing", competition: kind })}>
        {t(kind === "daily" ? "fmc.currentDay" : "fmc.currentWeek")}
      </Button>
    </form>
  );
}
