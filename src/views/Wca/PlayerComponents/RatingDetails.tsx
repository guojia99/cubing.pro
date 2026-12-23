import { CubesCn } from '@/components/CubeIcon/cube';
import { useIntlMessage } from '@/hooks/useIntlMessage';
import { getIntlLocale } from '@/i18n/locales';
import type { RatingMessage } from '@/i18n/messages/wca-player-rating';
import { formatRankingResult } from '../CustomRanking/ranking';
import { eventOrder } from '../utils/events';
import { breadthWeight, gradeBands, level, maxScore, meanWeight, milestones, sampleSize, topWeights,
  type RatedPB, type RatingAxis } from './ratingScores';

export function Grade({ score }: { score: number }) {
  const grade = level(score);
  return <strong className="rating-grade" data-band={grade?.band}>{grade?.grade ?? '—'}</strong>;
}

const otherAxes = ['stability', 'improvement', 'activity', 'experience', 'honors'] as const;

// Keep extra precision when rounding would show the next grade and a zero gap.
function displayPoints(value: number) {
  const rounded = Math.round(value * 100) / 100;
  return Math.floor(rounded) > Math.floor(value) ? value : rounded;
}

export function useRatingText() {
  const { locale, formatMessage } = useIntlMessage();
  const t = (key: RatingMessage, values?: Record<string, string | number>) =>
    formatMessage({ id: `wca.rating.${key}` }, values);
  const numbers = new Intl.NumberFormat(getIntlLocale(locale), { maximumFractionDigits: 4 });
  const num = numbers.format;
  const pct = (value: number) => `${num(value)}%`;
  const event = (id: string) => CubesCn(id, locale);

  function rule(key: RatingAxis['key']) {
    switch (key) {
      case 'single': case 'average': return t('metricRule', {
        first: pct(topWeights[0]), second: pct(topWeights[1]), third: pct(topWeights[2]), mean: pct(meanWeight),
      });
      case 'coverage': return t('coverageRule', { n: eventOrder.length, breadth: pct(breadthWeight), strength: pct(100 - breadthWeight) });
      case 'stability': return t('stabilityRule', { n: sampleSize });
      case 'improvement': return t('improvementRule');
      case 'activity': case 'experience': case 'honors': return t(`${key}Rule`, { n: milestones[key] });
      default: return t('groupRule');
    }
  }

  function rank(pb: RatedPB) {
    const position = pb.rank > 0 ? `#${num(pb.rank)}` : '—';
    const top = pb.percentile === null ? '' : ` · ${t('top', { pct: pct(pb.percentile) })}`;
    return `${t('world')} ${position} / ${pb.count ? num(pb.count) : '—'}${top}`;
  }

  function evidence(axis: RatingAxis) {
    if ('members' in axis) {
      const coverage = t('covered', { n: axis.coverage, total: axis.members.length });
      return [coverage, axis.mean === null ? t('noRank') : `${t('mean')} ${num(axis.mean)} / ${maxScore}`];
    }
    if ('weighted' in axis) {
      const lines = axis.key === 'coverage' ? [t('covered', { n: axis.covered, total: axis.total })] : [];
      if (!axis.count) {
        const hasPB = 'pbs' in axis ? axis.pbs.length : axis.covered;
        return [...lines, t(hasPB ? 'noRank' : 'noPB')];
      }
      lines.push(`${t('weighted')} ${num(displayPoints(axis.weighted))} / ${maxScore}`,
        `${t('events', { n: axis.count })} · ${t('eventMean')} ${num(displayPoints(axis.mean))}`);
      if ('pbs' in axis) {
        lines.push(axis.pbs.slice(0, Math.min(topWeights.length, axis.count))
          .map(pb => `${event(pb.event)} ${level(pb.score)!.grade}`).join(' · '));
      }
      return lines;
    }
    switch (axis.key) {
      case 'stability': return axis.attempts ? [t('solved', { n: axis.successes, total: axis.attempts }),
        pct(100 * axis.successes / axis.attempts)] : [t('noAttempts')];
      case 'improvement': return axis.total ? [t('trends', { n: axis.trends.length, points: num(axis.points), total: axis.total }),
        `${t('progressRate')} ${pct(100 * axis.rate)}`] : [t('noTrend')];
      case 'activity': return [axis.score ? t('recent', { n: axis.value }) : t('noHistory')];
      case 'experience': return [axis.score ? t('career', { n: axis.value }) : t('noHistory')];
      case 'honors': return axis.score ? [t('points', { n: axis.value }),
        t('honorPoints', { medals: axis.medals, records: axis.recordPoints })] : [t('noHistory')];
    }
  }

  function next(axis: RatingAxis) {
    if (!axis.score) return '';
    if (axis.score === maxScore) return t('highest');
    if ('needsEvent' in axis && axis.needsEvent) return t('moreEvents');
    const grade = level('nextScore' in axis ? axis.nextScore : axis.score + 1)!.grade;
    let gap: string;
    if ('weighted' in axis || 'members' in axis) {
      const value = 'weighted' in axis ? displayPoints(axis.weighted) : axis.mean!;
      gap = t('points', { n: num(axis.score + 1 - value) });
    } else if ('gap' in axis) {
      const unit = axis.key === 'honors' ? 'points' : 'comps';
      gap = t(unit, { n: axis.gap });
    } else {
      const target = axis.score / (maxScore - 1);
      const delta = axis.key === 'stability' ? 100 * (Math.sqrt(target) - axis.successes / axis.attempts)
        : 100 * (target - axis.rate);
      gap = t('pctPoints', { n: Math.ceil(delta * 100) / 100 });
    }
    return t('next', { grade, gap });
  }
  return { t, num, pct, event, rule, rank, evidence, next };
}

export function RatingRules() {
  const { t, pct, rule } = useRatingText();
  return (
    <div className="rating-guide">
      <p>{t('custom')}</p>
      <h3>{t('single')} / {t('average')}</h3>
      <p>{rule('single')}</p>
      <p>{t('rankRule')}</p>
      <table aria-label={t('world')}>
        <tbody>
          {gradeBands.map(([band, ...limits], i) => (
            <tr key={band}>
              {limits.map((limit, j) => (
                <td key={limit}><Grade score={maxScore - i * 3 - j} /> <span>≤ {pct(limit / 100)}</span></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <h3>{t('overview')}</h3>
      <p><b>{t('coverage')}</b> {rule('coverage')}</p>
      <p>{t('scaleRule')}</p>
      {otherAxes.map(key => <p key={key}><b>{t(key)}</b> {rule(key)}</p>)}
      <h3>{t('groups')}</h3>
      <p>{t('groupRule')}</p>
    </div>
  );
}

export function RatingDetails({ axis }: { axis: RatingAxis }) {
  const { t, event, rank, num, pct, evidence, next, rule } = useRatingText();
  const gap = next(axis);
  return (
    <div className="rating-detail">
      <div className="rating-summary">
        {evidence(axis).map(line => <div key={line}>{line}</div>)}
        {gap && <strong>{gap}</strong>}
      </div>
      <p>{rule(axis.key)}</p>
      {'pbs' in axis && axis.pbs.map((pb, i) => (
        <div className="rating-event" key={pb.event}>
          <div>
            <b>{event(pb.event)}</b> {formatRankingResult(pb.best, pb.event, pb.metric)}
            {pb.score > 0 && i < topWeights.length && <span className="rating-bonus">+{pct(topWeights[i])}</span>}
          </div>
          <span className="rating-event-rank">{rank(pb)}</span>
          <span className="rating-event-score">{pb.score > 0 && t('points', { n: pb.score })} <Grade score={pb.score} /></span>
        </div>
      ))}
      {axis.key === 'coverage' && axis.entries.map(item => (
        <div key={item.event} className="rating-trend">
          <span>{event(item.event)}</span>
          {item.strengthTenths ? <b>{t('points', { n: num(item.strengthTenths / 10) })}</b>
            : <span>{t(item.single || item.average ? 'noRank' : 'noPB')}</span>}
        </div>
      ))}
      {axis.key === 'stability' && axis.breakdown.map(sample => (
        <div key={sample.event} className="rating-trend">
          <span>{event(sample.event)}</span><b>{t('solved', { n: sample.successes, total: sample.attempts })}</b>
        </div>
      ))}
      {'members' in axis && axis.members.map(member => (
        <section key={member.event} className="rating-member">
          <header>
            <b>{event(member.event)}</b>
            <span>{t('weighted')} {member.tenths === null ? '—' : `${num(member.tenths / 10)} / ${maxScore}`}</span>
          </header>
          {!member.single && !member.average ? <span>{t('noPB')}</span> : [member.single, member.average].map(pb => pb && (
            <div className="rating-pb" key={pb.metric}>
              <span>{t(pb.metric)} <b>{formatRankingResult(pb.best, pb.event, pb.metric)}</b></span>
              <span>{rank(pb)}</span>
              <Grade score={pb.score} />
            </div>
          ))}
        </section>
      ))}
      {'trends' in axis && axis.trends.map(trend => (
        <div key={trend.event} className="rating-trend">
          <span>{event(trend.event)} · {t(trend.metric)}</span><b>{num(trend.wins)} / 9</b>
        </div>
      ))}
    </div>
  );
}
