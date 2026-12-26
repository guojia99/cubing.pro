'use client';

import 'antd/dist/reset.css';
import '../wca-ui.css';

import { AppstoreOutlined, SearchOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { ClientOnly } from '@chakra-ui/react';
import { Alert, Button, Empty, Input, Pagination, Segmented, Select, Spin } from 'antd';
import { isAxiosError } from 'axios';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CubesCn } from '@/components/CubeIcon/cube';
import { CubeIcon } from '@/components/CubeIcon/cube_icon';
import { PageHeader, Surface } from '@/components/ui/page';
import { useI18n } from '@/contexts/I18nProvider';
import { getIntlLocale } from '@/i18n/locales';
import { CountryList } from '@/services/cubing-pro/wca/country';
import { getRatingRankings, type RatingFilters, type RatingStatus } from '@/services/cubing-pro/wca/ratings';
import { RankingLoadError, useRankingData } from '../DiyRanking/rankingControls';
import { RatingViewSwitch } from '../PlayerComponents/PlayerRating';
import { getLocalizedCountryLabel } from '../utils/countryLabel';
import { minRatingEvents, pageSizes, parseFilters, ratingPresets, serializeFilters, type Layout } from './filters';
import { RatingEntry } from './RatingEntry';
import './RatingRanking.css';

function EventPicker({ available, selection, apply }: {
  available: string[]; selection: string[]; apply: (events?: string[]) => void;
}) {
  const { t, locale } = useI18n();
  const [draft, setDraft] = useState(selection);
  const presets = ratingPresets(available);
  const draftKey = draft.join();
  const changed = draftKey !== selection.join();
  const toggle = (event: string) => {
    const selected = new Set(draft);
    if (selected.has(event)) selected.delete(event);
    else selected.add(event);
    setDraft(available.filter(id => selected.has(id)));
  };
  return (
    <section className="rb-picker" aria-label={t('wca.rating.allEvents')}>
      {presets.length > 0 && (
        <div className="rb-presets" role="group" aria-label={t('wca.rating.quickSelect')}>
          <span>{t('wca.rating.quickSelect')}</span>
          {presets.map(({ key, events }) => (
            <button key={key} type="button" aria-pressed={draftKey === events.join()}
              title={events.map(event => CubesCn(event, locale)).join(' · ')} onClick={() => setDraft(events)}>
              {t(`wca.rating.${key}`)}
            </button>
          ))}
        </div>
      )}
      <div className="rb-events">
        {available.map(event => (
          <button key={event} type="button" aria-label={CubesCn(event, locale)} title={CubesCn(event, locale)}
            aria-pressed={draft.includes(event)} onClick={() => toggle(event)}>
            {CubeIcon(event, event, {}, locale)}
          </button>
        ))}
      </div>
      <div className="rb-line">
        <span aria-live="polite">{draft.length} / {available.length} · {t('wca.rating.selectRule')}</span>
        <div className="rb-actions">
          <Button size="small" type="text" onClick={() => setDraft(available)}>{t('wca.rating.selectAll')}</Button>
          <Button size="small" type="text" onClick={() => setDraft([])}>{t('wca.rating.clear')}</Button>
          <Button size="small" type="primary" disabled={!changed || draft.length < minRatingEvents}
            onClick={() => apply(draft.length === available.length ? undefined : draft)}>{t('wca.rating.apply')}</Button>
        </div>
      </div>
    </section>
  );
}

function Search({ query, commit }: { query: string; commit: (q: string) => void }) {
  const { t } = useI18n();
  const [text, setText] = useState(query);
  const [previous, setPrevious] = useState(query);
  if (query !== previous) {
    setPrevious(query);
    setText(query);
  }
  useEffect(() => {
    if (text.trim() === query) return;
    const timer = window.setTimeout(() => commit(text.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [text, query, commit]);
  return <Input allowClear maxLength={32} value={text} prefix={<SearchOutlined />}
    aria-label={t('wca.diyRanking.playerLookup')} placeholder={t('wca.diyRanking.playerLookup')}
    onChange={event => setText(event.target.value)} onPressEnter={() => commit(text.trim())} />;
}

function Loading() {
  return <div className="rb-loading" role="status"><Spin /></div>;
}

export function WcaRatingRankingView() {
  const { t } = useI18n();
  return (
    <div className="wca-page rating-board">
      <PageHeader eyebrow={t('nav.wca')} title={t('shell.route.wca-rating-ranking')}
        description={t('wca.rating.rankingSource')} />
      <Surface>
        {/* Static exports have no query string. Mount controls with the actual deep link. */}
        <ClientOnly fallback={<Loading />}><RankingContent /></ClientOnly>
      </Surface>
    </div>
  );
}

function RankingContent() {
  const { t, tf, locale } = useI18n();
  const pathname = usePathname() ?? '/wca/rating-ranking/';
  const params = useSearchParams();
  const layout = params?.get('layout') === 'list' ? 'list' : 'cards';
  // Layout is local to the browser. Switching it reuses the same ranking response.
  const key = serializeFilters(parseFilters(params?.toString() ?? ''));
  const filters = useMemo(() => parseFilters(key), [key]);
  const anchor = useRef<HTMLDivElement>(null);
  const countries = useRankingData(CountryList);
  const options = useMemo(() => (countries.data ?? []).map(country => ({
    value: country.id, label: getLocalizedCountryLabel(country.id, countries.data, locale), iso: country.iso2,
  })).sort((a, b) => a.label.localeCompare(b.label, getIntlLocale(locale))), [countries.data, locale]);
  const load = useCallback(async (signal: AbortSignal) => {
    try {
      return { page: await getRatingRankings(filters, signal) };
    } catch (error) {
      if (isAxiosError<RatingStatus>(error) && error.response?.status === 503 &&
        ['pending', 'building'].includes(error.response.data?.status)) return { preparing: true };
      throw error;
    }
  }, [filters]);
  const { data, loading, failed, retry } = useRankingData(load);
  const page = !loading && !failed ? data?.page : undefined;
  const available = data?.page?.available_events;
  const change = useCallback((patch: Partial<RatingFilters>, nextLayout: Layout = layout, replace = false) => {
    const search = serializeFilters({ ...filters, page: 1, ...patch }, nextLayout);
    const href = search ? `${pathname}?${search}` : pathname;
    if (replace) window.history.replaceState(null, '', href);
    else window.history.pushState(null, '', href);
  }, [filters, layout, pathname]);
  const search = useCallback((q: string) => {
    if (q !== (filters.q ?? '')) change({ q }, layout, true);
  }, [change, filters.q, layout]);
  const pagination = page && page.total > 0 && (
    <Pagination size="small" responsive current={filters.page} total={page.total} pageSize={filters.size}
      showSizeChanger pageSizeOptions={pageSizes} showLessItems onChange={(page, size) => {
        change({ page: size === filters.size ? page : 1, size });
        anchor.current?.scrollIntoView({ block: 'start' });
      }} />
  );
  return (
    <div ref={anchor} className="rb-content">
      <div className="rb-line rb-controls">
        <RatingViewSwitch view={filters.view} onChange={view => { if (view !== filters.view) change({ view }); }} />
        <Segmented<Layout> aria-label={t('wca.rating.layout')} value={layout}
          onChange={value => change({ page: filters.page }, value)} options={[
            { value: 'cards', icon: <AppstoreOutlined />, label: t('wca.rating.cards') },
            { value: 'list', icon: <UnorderedListOutlined />, label: t('wca.rating.list') },
          ]} />
        <div className="rb-filters">
          <Select aria-label={t('wca.players.country')} loading={countries.loading}
            value={options.find(c => c.iso === filters.country)?.value ?? filters.country ?? ''}
            options={[{ value: '', label: t('wca.diyRanking.worldwide') }, ...options]}
            showSearch={{ optionFilterProp: ['label', 'value', 'iso'] }}
            onChange={country => change({ country, scope: country ? 'country' : 'world' })} />
          <Search query={filters.q ?? ''} commit={search} />
        </div>
      </div>
      {countries.failed && <RankingLoadError retry={countries.retry} />}
      {filters.view === 'allEvents' && available && (
        <EventPicker key={`${available}/${filters.events}`} available={available} selection={filters.events ?? available}
          apply={events => change({ events })} />
      )}
      {loading && <Loading />}
      {failed && <div className="rb-error"><RankingLoadError retry={retry} />
        <Button onClick={() => change(parseFilters(''))}>{t('wca.rating.reset')}</Button></div>}
      {!loading && data?.preparing && <Alert type="info" showIcon title={t('wca.rating.preparing')}
        action={<Button onClick={retry}>{t('wca.diyRanking.retry')}</Button>} />}
      {page && <>
        {page.status !== 'ready' && <Alert type={page.status === 'failed' ? 'warning' : 'info'} showIcon
          title={`${t(page.status === 'failed' ? 'wca.rating.updateFailed' : 'wca.rating.updating')} ${page.pending_as_of ?? ''}`} />}
        <div className="rb-line rb-info">
          <span>{tf('wca.diyRanking.rosterCount', { n: page.total.toLocaleString(getIntlLocale(locale)) })}
            {' · '}<time dateTime={page.as_of}>{tf('wca.rating.exportDay', { date: page.as_of })}</time></span>
          {pagination}
        </div>
        {page.data.length ? <div className="rb-entries" data-layout={layout}>
          {page.data.map(player => <RatingEntry key={player.wca_id} player={player} view={page.view} layout={layout}
            custom={page.view === 'allEvents' && (page.events?.length ?? 0) < page.available_events.length}
            country={getLocalizedCountryLabel(player.country_iso2 || player.country_id, countries.data, locale)} />)}
        </div> : <Empty />}
        {page.total > filters.size && pagination}
      </>}
    </div>
  );
}
