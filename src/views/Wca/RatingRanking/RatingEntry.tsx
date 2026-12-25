import { CubesCn } from '@/components/CubeIcon/cube';
import { WcaPlayerLink } from '@/components/Link/WcaLinks';
import { useI18n } from '@/contexts/I18nProvider';
import type { RatingRow } from '@/services/cubing-pro/wca/ratings';
import { displayPoints, Grade, OverallPoints } from '../PlayerComponents/RatingDetails';
import { RatingRadar, scoreKeyByView, type RadarSummary, type RatingView } from '../PlayerComponents/PlayerRating';
import { level, maxScore, plotRadius } from '../PlayerComponents/ratingScores';
import { formatWcaPersonName } from '../utils/personName';
import type { Layout } from './filters';

type PlotEntry = RadarSummary & { points: number };

function plotEntries({ breakdown }: RatingRow, view: RatingView): PlotEntry[] {
  if (view === 'allEvents') {
    return breakdown.events.map(({ key, score, points }) => ({
      key: `event-${key}`, event: key, world: true, score, points, radius: plotRadius(score, points),
    }));
  }
  return breakdown[view].map(({ key, score, points }) => {
    // The five history spokes use whole grades, just like the player page.
    const continuous = view === 'groups' || key === 'single' || key === 'average' || key === 'coverage';
    return { key, score, points, radius: plotRadius(score, continuous ? points : score) };
  });
}

type Props = { player: RatingRow; view: RatingView; layout: Layout; country: string; custom: boolean };

export function RatingEntry({ player, view, layout, country, custom }: Props) {
  const { t, locale } = useI18n();
  const axes = plotEntries(player, view);
  return (
    <WcaPlayerLink className="player-rating-compact rb-entry" wcaId={player.wca_id} title={player.name} data-view={view}>
      <span className="rating-card-heading">
        <span className="rb-name">
          {player.rank > 0 && <span className="rb-rank">#{player.rank}</span>}
          {formatWcaPersonName(player.name)}
        </span>
        <span className="rb-meta">{player.wca_id} · {country}</span>
        <span className="rating-overall-label">
          {t(`wca.rating.${custom ? 'selectedScore' : scoreKeyByView[view]}`)}
          <span className="rating-overall-value"><OverallPoints overall={player} /><Grade score={player.score} /></span>
        </span>
      </span>
      <span className="rb-body">
        <span className="rating-card-chart"><RatingRadar axes={axes} /></span>
        {layout === 'list' && (
          <span className="rb-details">
            {axes.map(axis => (
              <span key={axis.key} className="rb-axis">
                <span>{'event' in axis ? CubesCn(axis.event, locale) : t(`wca.rating.${axis.key}`)}</span>
                <span className="rating-track rating-band" data-band={level(axis.score)?.band}>
                  <span style={{ width: `${100 * axis.points / maxScore}%` }} />
                </span>
                <span>{axis.score ? displayPoints(axis.points) : '—'}</span>
                <Grade score={axis.score} />
              </span>
            ))}
          </span>
        )}
      </span>
    </WcaPlayerLink>
  );
}
