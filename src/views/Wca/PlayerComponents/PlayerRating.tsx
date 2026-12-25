import { useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Modal, Tooltip } from 'antd';
import { QuestionCircleOutlined, RightOutlined } from '@ant-design/icons';
import { CubeIcon } from '@/components/CubeIcon/cube_icon';
import { useI18n } from '@/contexts/I18nProvider';
import type { RatingSnapshot, WCACompetition, WcaProfile, WCAResult } from '@/services/cubing-pro/wca/types';
import { exScore, gradeBands, level, maxScore, playerRating, ratingDate, ratingRadius, type RatingAxis, type RatingReport } from './ratingScores';
import { competitiveGate } from './speedScores';
import { EventOverallDetails, Grade, GroupOverallDetails, OverallDetails, OverallPoints, RatingDetails, RatingRules, useRatingText } from './RatingDetails';
import './PlayerRating.css';

type Props = {
  profile: WcaProfile;
  results: WCAResult[];
  competitions: WCACompetition[];
  children: ReactNode;
};
export const scoreKeyByView = { overview: 'overall', groups: 'groupOverall', allEvents: 'eventOverall' } as const;
export type RatingView = keyof typeof scoreKeyByView;
const views = Object.keys(scoreKeyByView) as RatingView[];

export function RatingViewSwitch({ view, onChange }: { view: RatingView; onChange: (view: RatingView) => void }) {
  const { t } = useI18n();
  return (
    <div className="view-mode-toggle rating-view-switch">
      {views.map(mode => (
        <button key={mode} type="button" aria-pressed={view === mode} onClick={() => onChange(mode)}
          className={`toggle-option${view === mode ? ' active' : ''}`}>{t(`wca.rating.${mode}`)}</button>
      ))}
    </div>
  );
}

export type RadarSummary = { score: number; radius: number } & (
  | { key: Exclude<RatingAxis['key'], `event-${string}`> }
  | { key: `event-${string}`; event: string; world: boolean }
);

type RadarProps<T> = {
  axes: T[];
  renderLabel?: (axis: T, label: ReactNode, style: CSSProperties) => ReactNode;
};

// Cards use plain labels so the whole chart can be a single keyboard-accessible button.
export function RatingRadar<T extends RatingAxis | RadarSummary>({ axes, renderLabel }: RadarProps<T>) {
  const { t, locale } = useI18n();
  const fill = useId();
  const showGate = axes.some(axis => 'event' in axis && axis.world);
  const gateRadius = 100 * competitiveGate.points / maxScore;
  const vertices = axes.map((axis, index) => {
    const angle = index * 2 * Math.PI / axes.length;
    const x = Math.sin(angle), y = -Math.cos(angle);
    const radius = 'radius' in axis ? axis.radius : ratingRadius(axis);
    return { axis, x, y, px: x * radius, py: y * radius };
  });
  const polygon = (radius: number) => vertices.map(({ x, y }) => `${x * radius},${y * radius}`).join(' ');

  return (
    <span className="rating-plot">
      <svg aria-hidden="true" viewBox="-100 -100 200 200" className="rating-radar">
        <defs>
          <linearGradient id={fill} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.42" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        {gradeBands.map(([band], i) => (
          showGate && band === 'S'
            ? <polygon key={band} className="rating-ring rating-s-gate rating-band" data-band="S" points={polygon(gateRadius)} />
            : <polygon key={band} className="rating-ring" points={polygon(100 * (1 - i / gradeBands.length))} />
        ))}
        {vertices.map(({ x, y, axis }) => (
          <line key={axis.key} x1="0" y1="0" x2={x * 100} y2={y * 100} />
        ))}
        <polygon className="rating-shape" fill={`url(#${fill})`} points={vertices.map(v => `${v.px},${v.py}`).join(' ')} />
        {showGate && <text className="rating-s-label rating-band" data-band="S" x="13" y={-gateRadius - 1} textAnchor="middle">S</text>}
        {vertices.map(({ px, py, axis }) => axis.score > 0 && (
          <circle key={axis.key} cx={px} cy={py} className={axis.score === exScore ? 'rating-ex-point' : undefined}
            r={axis.score === exScore ? 4.5 : 3.3} />
        ))}
      </svg>
      {vertices.map(({ axis, x, y }) => {
        const extra = axis.score === exScore ? 7 : 0;
        const style = {
          left: `calc(${50 + x * 50}% + ${x} * (var(--rating-label-x, 34px) + ${extra}px))`,
          top: `calc(${50 + y * 50}% + ${y} * (var(--rating-label-y, 28px) + ${extra}px))`,
        };
        const label = <>{'event' in axis ? CubeIcon(axis.event, axis.key, {}, locale)
          : <span>{t(`wca.rating.${axis.key}`)}</span>}<Grade score={axis.score} /></>;
        return renderLabel ? renderLabel(axis, label, style)
          : <span key={axis.key} className="rating-axis" style={style}>{label}</span>;
      })}
    </span>
  );
}

export default function PlayerRating({ profile, results, competitions, children }: Props) {
  const { personal_records, competition_count } = profile;
  const asOf = profile.rating_targets?.as_of;
  const ratings = useMemo(() => playerRating(personal_records ?? {}, competitions, results, competition_count, ratingDate(asOf)),
    [personal_records, competitions, results, competition_count, asOf]);
  return <PlayerRatingCard ratings={ratings} targets={profile.rating_targets}>{children}</PlayerRatingCard>;
}

function OverallScore({ ratings, view }: { ratings: RatingReport; view: RatingView }) {
  const { t } = useI18n();
  const key = scoreKeyByView[view];
  const overall = ratings[key];
  return (
    <span className="rating-overall-label">
      <span>{t(`wca.rating.${key}`)}</span>
      <span className="rating-overall-value"><OverallPoints overall={overall} /> <Grade score={overall.score} /></span>
    </span>
  );
}

type PanelProps = { ratings: RatingReport; targets?: RatingSnapshot; onBoard?: boolean; children: ReactNode;
  view?: RatingView; onViewChange?: (view: RatingView) => void };

type CompactProps = {
  variant: 'compact'; view: RatingView; title: string; onClick: () => void; children: ReactNode;
} & ({ ratings: RatingReport } | { ratings?: undefined; fallback: ReactNode });

// A compact card has one action. Only a full card needs axis controls, tooltips and dialogs.
export function PlayerRatingCard(props: (PanelProps & { variant?: 'full' }) | CompactProps) {
  if (props.variant !== 'compact') return <RatingPanel {...props} />;
  const { ratings, title, onClick, children, view } = props;
  return (
    <button type="button" className="player-rating-compact" data-view={view} title={title} onClick={onClick}
      aria-haspopup={ratings ? 'dialog' : undefined}>
      <span className="rating-card-heading">
        {children}
        {ratings && <OverallScore ratings={ratings} view={view} />}
      </span>
      <span className="rating-card-chart">
        {ratings ? <RatingRadar<RatingAxis> axes={ratings[view]} /> : props.fallback}
      </span>
    </button>
  );
}

function RatingPanel({ ratings, targets, onBoard = false, children, view: controlledView, onViewChange }: PanelProps) {
  const [localView, setLocalView] = useState<RatingView>('overview');
  const view = controlledView ?? localView;
  const scoreKey = scoreKeyByView[view];
  const [dialog, setDialog] = useState<RatingAxis['key'] | 'overall' | 'rules' | null>(null);
  const [activeTip, setActiveTip] = useState<string | null>(null);
  useEffect(() => {
    if (!activeTip) return;
    const dismiss = () => setActiveTip(null);
    window.addEventListener('touchstart', dismiss, { capture: true, passive: true });
    window.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('touchstart', dismiss, true);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [activeTip]);
  const { t, axisName, evidence, next, rule } = useRatingText();
  const axes: RatingAxis[] = ratings[view];
  const selection = axes.find(axis => axis.key === dialog);
  const title = dialog === 'overall' ? <>{t(scoreKey)} <Grade score={ratings[scoreKey].score} /></>
    : selection ? <>{axisName(selection)} <Grade score={selection.score} /></> : t('rules');
  function tooltip(axis: RatingAxis) {
    const hint = next(axis);
    return (
      <div className="rating-tooltip">
        <b>{axisName(axis)} · {level(axis.score)?.grade ?? '—'}</b>
        {evidence(axis).map(line => <div key={line}>{line}</div>)}
        <div>{hint || rule(axis.key)}</div>
      </div>
    );
  }

  // Ant Design's hover trigger also opens on touchstart, before a swipe can be distinguished from a tap.
  function ratingButton(axis: RatingAxis, kind: 'axis' | 'row', content: ReactNode, style?: CSSProperties) {
    const id = `${kind}-${axis.key}`;
    const open = activeTip === id && dialog === null;
    const dismiss = () => { if (open) setActiveTip(null); };
    const row = kind === 'row';
    return (
      <Tooltip key={id} title={open && tooltip(axis)} trigger={[]} open={open} onOpenChange={dismiss}>
        <button type="button" aria-haspopup="dialog" className={row ? 'rating-row rating-band' : 'rating-axis'}
          data-axis={row ? axis.key : undefined} data-band={row ? level(axis.score)?.band : undefined} style={style}
          onPointerEnter={e => { if (e.pointerType === 'mouse') setActiveTip(id); }} onPointerLeave={dismiss}
          onFocus={e => { if (e.currentTarget.matches(':focus-visible')) setActiveTip(id); }} onBlur={dismiss}
          onClick={() => { setActiveTip(null); setDialog(axis.key); }}>
          {content}
        </button>
      </Tooltip>
    );
  }

  return (
    <div className="player-rating-layout" data-view={view}>
      <div className="player-rating-identity">
        {children}
        <button type="button" className="rating-overall" aria-haspopup="dialog" onClick={() => setDialog('overall')}>
          <OverallScore ratings={ratings} view={view} /><RightOutlined aria-hidden="true" />
        </button>
      </div>
      <div className="rating-toolbar">
        <RatingViewSwitch view={view} onChange={onViewChange ?? setLocalView} />
        <button type="button" className="rating-help" onClick={() => setDialog('rules')}>
          <QuestionCircleOutlined /> {t('rules')}
        </button>
      </div>
      <div className="rating-chart" role="group" aria-label={t(view)}>
        <RatingRadar axes={axes} renderLabel={(axis, label, style) => ratingButton(axis, 'axis', label, style)} />
      </div>
      <div className="rating-bars">
        {axes.map(axis => ratingButton(axis, 'row', <>
          <span className="rating-axis-name">{axisName(axis)}</span>
          <span className="rating-track"><span style={{ width: `${Math.min(ratingRadius(axis), 100)}%` }} /></span>
          {'members' in axis && <small>{axis.coverage}/{axis.members.length}</small>}
          <Grade score={axis.score} />
        </>))}
      </div>
      <Modal open={dialog !== null} onCancel={() => setDialog(null)} footer={null} width={600} centered
        className="player-rating-modal" title={title}>
        {dialog === 'overall' && scoreKey === 'overall' && <OverallDetails overall={ratings.overall} />}
        {dialog === 'overall' && scoreKey === 'groupOverall' && <GroupOverallDetails ratings={ratings} />}
        {dialog === 'overall' && scoreKey === 'eventOverall' && <EventOverallDetails ratings={ratings} />}
        {selection && <RatingDetails axis={selection} onBoard={onBoard} targets={targets} />}
        {dialog === 'rules' && <RatingRules onBoard={onBoard} />}
      </Modal>
    </div>
  );
}
