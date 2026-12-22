import { CubesCn } from '@/components/CubeIcon/cube';
import { useIntlMessage } from '@/hooks/useIntlMessage';
import { getIntlLocale } from '@/i18n/locales';
import type { RatingMessage } from '@/i18n/messages/wca-player-rating';
import { formatRankingResult } from '../CustomRanking/ranking';
import { eventOrder } from '../utils/events';
import { gradeBands, level, maxScore, milestones, nextRank, rankScore, type RatedPB, type RatingAxis } from './ratingScores';

export function Grade({ score }: { score: number }) {
  const grade = level(score);
  return <strong className="rating-grade" data-band={grade?.band}>{grade?.grade ?? '—'}</strong>;
}

const otherAxes = ['coverage', 'stability', 'improvement', 'activity', 'experience', 'honors'] as const;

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
      case 'single': case 'average': return t('rankRule');
      case 'coverage': return t('coverageRule', { n: eventOrder.length });
      case 'stability': case 'improvement': return t(`${key}Rule`);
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
    if ('best' in axis) {
      const pb = axis.best;
      if (!pb) return [t('noPB')];
      const lines = [`${event(pb.event)} · ${formatRankingResult(pb.best, pb.event, pb.metric)}`, rank(pb)];
      if (!pb.score) lines.push(t('noRank'));
      return lines;
    }
    switch (axis.key) {
      case 'coverage': return [t('covered', { n: axis.covered, total: axis.total })];
      case 'stability': return axis.attempts ? [t('solved', { n: axis.successes, total: axis.attempts }),
        pct(100 * axis.successes / axis.attempts)] : [t('noAttempts')];
      case 'improvement': return axis.total ? [t('trends', { n: axis.trends.length, points: num(axis.points), total: axis.total }),
        pct(100 * axis.points / axis.total)] : [t('noTrend')];
      case 'activity': return [axis.score ? t('recent', { n: axis.value }) : t('noHistory')];
      case 'experience': return [axis.score ? t('career', { n: axis.value }) : t('noHistory')];
      case 'honors': return axis.score ? [t('points', { n: axis.value }),
        t('honorPoints', { medals: axis.medals, records: axis.recordPoints })] : [t('noHistory')];
    }
  }

  function next(axis: RatingAxis) {
    if (!axis.score) return '';
    if (axis.score === maxScore) return t('highest');
    if ('best' in axis) {
      const pb = axis.best;
      if (!pb?.count) return '';
      const rank = nextRank(axis.score, pb.count);
      const grade = level(rankScore(rank, pb.count))!.grade;
      return t('rankGap', { grade, rank: num(rank), gap: pb.rank - rank });
    }
    const grade = level('nextScore' in axis ? axis.nextScore : axis.score + 1)!.grade;
    let gap: string;
    if ('members' in axis) {
      gap = t('points', { n: num(axis.score + 1 - axis.mean!) });
    } else if ('gap' in axis) {
      const unit = axis.key === 'coverage' ? 'events' : axis.key === 'honors' ? 'points' : 'comps';
      gap = t(unit, { n: axis.gap });
    } else {
      const target = axis.score / (maxScore - 1);
      const delta = axis.key === 'stability' ? 70 + 30 * target - 100 * axis.successes / axis.attempts
        : 100 * (target - axis.points / axis.total);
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
      <p>{t('scaleRule')}</p>
      {otherAxes.map(key => <p key={key}><b>{t(key)}</b> {rule(key)}</p>)}
      <h3>{t('groups')}</h3>
      <p>{t('groupRule')}</p>
    </div>
  );
}

export function RatingDetails({ axis }: { axis: RatingAxis }) {
  const { t, event, rank, num, evidence, next, rule } = useRatingText();
  const gap = next(axis);
  return (
    <div className="rating-detail">
      <div className="rating-summary">
        {evidence(axis).map(line => <div key={line}>{line}</div>)}
        {gap && <strong>{gap}</strong>}
      </div>
      <p>{rule(axis.key)}</p>
      {'best' in axis && axis.score > 0 && axis.best?.rank !== 1 && (
        <div className="rating-cutoff"><Grade score={axis.score} /> ≤ {num(level(axis.score)!.limit / 100)}%</div>
      )}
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
