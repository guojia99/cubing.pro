import { useId, useMemo, useState } from 'react';
import { Modal, Tooltip } from 'antd';
import { QuestionCircleOutlined } from '@ant-design/icons';
import type { WCACompetition, WcaProfile, WCAResult } from '@/services/cubing-pro/wca/types';
import { gradeBands, level, maxScore, playerRating, type RatingAxis } from './ratingScores';
import { Grade, RatingDetails, RatingRules, useRatingText } from './RatingDetails';
import './PlayerRating.css';

type Props = { profile: WcaProfile; results: WCAResult[]; competitions: WCACompetition[] };
type View = 'overview' | 'groups';

export default function PlayerRating({ profile, results, competitions }: Props) {
  const { personal_records, competition_count } = profile;
  const ratings = useMemo(() => playerRating(personal_records ?? {}, competitions, results, competition_count),
    [personal_records, competitions, results, competition_count]);
  const [view, setView] = useState<View>('overview');
  const [dialog, setDialog] = useState<RatingAxis['key'] | 'rules' | null>(null);
  const { t, evidence, next, rule } = useRatingText();
  const fill = useId();
  const axes: RatingAxis[] = ratings[view];
  const selection = axes.find(axis => axis.key === dialog);
  const vertices = axes.map((axis, index) => {
    const angle = index * 2 * Math.PI / axes.length;
    const x = Math.sin(angle), y = -Math.cos(angle);
    const radius = 100 * axis.score / maxScore;
    const label = t(axis.key);
    const hint = next(axis);
    const tooltip = (
      <div className="rating-tooltip">
        <b>{label} · {level(axis.score)?.grade ?? '—'}</b>
        {evidence(axis).map(line => <div key={line}>{line}</div>)}
        <div>{hint || rule(axis.key)}</div>
      </div>
    );
    return { axis, x, y, px: x * radius, py: y * radius, label, tooltip };
  });
  const polygon = (radius: number) => vertices.map(({ x, y }) => `${x * radius},${y * radius}`).join(' ');

  return (
    <>
      <div className="rating-toolbar">
        <div className="view-mode-toggle">
          {(['overview', 'groups'] as const).map(mode => (
            <button key={mode} type="button" aria-pressed={view === mode} onClick={() => setView(mode)}
              className={`toggle-option${view === mode ? ' active' : ''}`}>{t(mode)}</button>
          ))}
        </div>
        <button type="button" className="rating-help" onClick={() => setDialog('rules')}>
          <QuestionCircleOutlined /> {t('rules')}
        </button>
      </div>
      <div className="rating-chart" role="group" aria-label={t(view)}>
        <div className="rating-plot">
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
              <circle key={axis.key} cx={px} cy={py} r="3.3" />
            ))}
          </svg>
          {vertices.map(({ axis, x, y, label, tooltip }) => (
            <Tooltip key={axis.key} title={tooltip} trigger={['hover', 'focus']}>
              <button type="button" className="rating-axis" onClick={() => setDialog(axis.key)}
                style={{ left: `calc(${50 + x * 50}% + ${x * 34}px)`, top: `calc(${50 + y * 50}% + ${y * 28}px)` }}>
                <span>{label}</span><Grade score={axis.score} />
              </button>
            </Tooltip>
          ))}
        </div>
      </div>
      <div className="rating-bars">
        {vertices.map(({ axis, label, tooltip }) => (
          <Tooltip key={axis.key} title={tooltip} trigger={['hover', 'focus']}>
            <button type="button" className="rating-row" data-axis={axis.key} data-band={level(axis.score)?.band}
              onClick={() => setDialog(axis.key)}>
              <span>{label}</span>
              <span className="rating-track"><span style={{ width: `${100 * axis.score / maxScore}%` }} /></span>
              {'members' in axis && <small>{axis.coverage}/{axis.members.length}</small>}
              <Grade score={axis.score} />
            </button>
          </Tooltip>
        ))}
      </div>
      <Modal open={dialog !== null} onCancel={() => setDialog(null)} footer={null} width={600} centered
        className="player-rating-modal" title={selection ? <>{t(selection.key)} <Grade score={selection.score} /></> : t('rules')}>
        {selection ? <RatingDetails axis={selection} /> : dialog === 'rules' && <RatingRules />}
      </Modal>
    </>
  );
}
