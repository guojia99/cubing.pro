import { useId, useMemo, useState, type ReactNode } from 'react';
import { Modal, Tooltip } from 'antd';
import { QuestionCircleOutlined, RightOutlined } from '@ant-design/icons';
import { CubeIcon } from '@/components/CubeIcon/cube_icon';
import { useI18n } from '@/contexts/I18nProvider';
import type { WCACompetition, WcaProfile, WCAResult } from '@/services/cubing-pro/wca/types';
import { exScore, gradeBands, level, maxScore, playerRating, type RatingAxis, type RatingReport } from './ratingScores';
import { EventOverallDetails, Grade, OverallDetails, OverallPoints, RatingDetails, RatingRules, useRatingText } from './RatingDetails';
import './PlayerRating.css';

type Props = {
  profile: WcaProfile;
  results: WCAResult[];
  competitions: WCACompetition[];
  children: ReactNode;
};
const views = ['overview', 'groups', 'allEvents'] as const;
export type RatingView = typeof views[number];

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

type RadarProps = {
  axes: RatingAxis[];
  onSelect?: (key: RatingAxis['key']) => void;
  tooltips?: ReactNode[];
};

// Cards use plain labels so the whole chart can be a single keyboard-accessible button.
function RatingRadar({ axes, onSelect, tooltips }: RadarProps) {
  const { t, locale } = useI18n();
  const fill = useId();
  const vertices = axes.map((axis, index) => {
    const angle = index * 2 * Math.PI / axes.length;
    const x = Math.sin(angle), y = -Math.cos(angle);
    const radius = axis.score === exScore ? 108 : 100 * axis.score / maxScore;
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
          <polygon key={band} className="rating-ring" points={polygon(100 * (1 - i / gradeBands.length))} />
        ))}
        {vertices.map(({ x, y, axis }) => (
          <line key={axis.key} x1="0" y1="0" x2={x * 100} y2={y * 100} />
        ))}
        <polygon className="rating-shape" fill={`url(#${fill})`} points={vertices.map(v => `${v.px},${v.py}`).join(' ')} />
        {vertices.map(({ px, py, axis }) => axis.score > 0 && (
          <circle key={axis.key} cx={px} cy={py} className={axis.score === exScore ? 'rating-ex-point' : undefined}
            r={axis.score === exScore ? 4.5 : 3.3} />
        ))}
      </svg>
      {vertices.map(({ axis, x, y }, index) => {
        const extra = axis.score === exScore ? 7 : 0;
        const style = {
          left: `calc(${50 + x * 50}% + ${x} * (var(--rating-label-x, 34px) + ${extra}px))`,
          top: `calc(${50 + y * 50}% + ${y} * (var(--rating-label-y, 28px) + ${extra}px))`,
        };
        const label = <>{'event' in axis ? CubeIcon(axis.event, axis.key, {}, locale)
          : <span>{t(`wca.rating.${axis.key}`)}</span>}<Grade score={axis.score} /></>;
        return onSelect ? (
          <Tooltip key={axis.key} title={tooltips?.[index]} trigger={['hover', 'focus']}>
            <button type="button" className="rating-axis" onClick={() => onSelect(axis.key)} style={style}>{label}</button>
          </Tooltip>
        ) : <span key={axis.key} className="rating-axis" style={style}>{label}</span>;
      })}
    </span>
  );
}

export default function PlayerRating({ profile, results, competitions, children }: Props) {
  const { personal_records, competition_count } = profile;
  const ratings = useMemo(() => playerRating(personal_records ?? {}, competitions, results, competition_count),
    [personal_records, competitions, results, competition_count]);
  return <PlayerRatingCard ratings={ratings}>{children}</PlayerRatingCard>;
}

function OverallScore({ overall }: { overall: RatingReport['overall' | 'eventOverall'] }) {
  const { t } = useI18n();
  return (
    <span className="rating-overall-label">
      <span>{t('count' in overall ? 'wca.rating.eventOverall' : 'wca.rating.overall')}</span>
      <span className="rating-overall-value"><OverallPoints overall={overall} /> <Grade score={overall.score} /></span>
    </span>
  );
}

type PanelProps = { ratings: RatingReport; onBoard?: boolean; children: ReactNode;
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
        {ratings && <OverallScore overall={view === 'allEvents' ? ratings.eventOverall : ratings.overall} />}
      </span>
      <span className="rating-card-chart">
        {ratings ? <RatingRadar axes={ratings[view]} /> : props.fallback}
      </span>
    </button>
  );
}

function RatingPanel({ ratings, onBoard = false, children, view: controlledView, onViewChange }: PanelProps) {
  const [localView, setLocalView] = useState<RatingView>('overview');
  const view = controlledView ?? localView;
  const allEvents = view === 'allEvents';
  const overall = allEvents ? ratings.eventOverall : ratings.overall;
  const [dialog, setDialog] = useState<RatingAxis['key'] | 'overall' | 'rules' | null>(null);
  const { t, axisName, evidence, next, rule } = useRatingText();
  const axes: RatingAxis[] = ratings[view];
  const selection = axes.find(axis => axis.key === dialog);
  const title = dialog === 'overall' ? <>{t(allEvents ? 'eventOverall' : 'overall')} <Grade score={overall.score} /></>
    : selection ? <>{axisName(selection)} <Grade score={selection.score} /></> : t('rules');
  const tooltips = axes.map(axis => {
    const label = axisName(axis);
    const hint = next(axis);
    return (
      <div className="rating-tooltip" key={axis.key}>
        <b>{label} · {level(axis.score)?.grade ?? '—'}</b>
        {evidence(axis).map(line => <div key={line}>{line}</div>)}
        <div>{hint || rule(axis.key)}</div>
      </div>
    );
  });

  return (
    <div className="player-rating-layout" data-view={view}>
      <div className="player-rating-identity">
        {children}
        <button type="button" className="rating-overall" aria-haspopup="dialog" onClick={() => setDialog('overall')}>
          <OverallScore overall={overall} /><RightOutlined aria-hidden="true" />
        </button>
      </div>
      <div className="rating-toolbar">
        <RatingViewSwitch view={view} onChange={onViewChange ?? setLocalView} />
        <button type="button" className="rating-help" onClick={() => setDialog('rules')}>
          <QuestionCircleOutlined /> {t('rules')}
        </button>
      </div>
      <div className="rating-chart" role="group" aria-label={t(view)}>
        <RatingRadar axes={axes} onSelect={setDialog} tooltips={tooltips} />
      </div>
      <div className="rating-bars">
        {axes.map((axis, index) => (
          <Tooltip key={axis.key} title={tooltips[index]} trigger={['hover', 'focus']}>
            <button type="button" className="rating-row rating-band" data-axis={axis.key} data-band={level(axis.score)?.band}
              onClick={() => setDialog(axis.key)}>
              <span className="rating-axis-name">{axisName(axis)}</span>
              <span className="rating-track"><span style={{ width: `${100 * Math.min(axis.score, maxScore) / maxScore}%` }} /></span>
              {'members' in axis && <small>{axis.coverage}/{axis.members.length}</small>}
              <Grade score={axis.score} />
            </button>
          </Tooltip>
        ))}
      </div>
      <Modal open={dialog !== null} onCancel={() => setDialog(null)} footer={null} width={600} centered
        className="player-rating-modal" title={title}>
        {dialog === 'overall' && (allEvents ? <EventOverallDetails ratings={ratings} /> : <OverallDetails overall={ratings.overall} />)}
        {selection && <RatingDetails axis={selection} onBoard={onBoard} />}
        {dialog === 'rules' && <RatingRules onBoard={onBoard} />}
      </Modal>
    </div>
  );
}
