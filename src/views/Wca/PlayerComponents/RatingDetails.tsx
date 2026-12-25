import { CubesCn } from '@/components/CubeIcon/cube';
import { useIntlMessage } from '@/hooks/useIntlMessage';
import { getIntlLocale } from '@/i18n/locales';
import type { RatingMessage } from '@/i18n/messages/wca-player-rating';
import { secondTimeFormat } from '../utils/wca_results';
import { formatRankingResult } from '../CustomRanking/ranking';
import { blindBestWeight, breadthWeight, championshipPoints, displayOverallBreakdown, displayOverallPoints, experienceTargets, fewestMoveScale, gradeBands, level, maxScore, meanWeight, milestones,
  overallScale, overallWeights, sampleSize, topWeights, worldWeights, fallbackKinchTarget, type OverallRating, type RatedPB, type RatingAxis, type RatingReport, type RatingTotal } from './ratingScores';
import type { RatingSnapshot } from '@/services/cubing-pro/wca/types';
import { competitiveGate, nextAverageGate, speedRankTiers } from './speedScores';
import { eventTargets, resultGap, type TargetEvent } from './ratingTargets';
import { curveLimits, trendLimits } from './ratingTrends';

export function Grade({ score }: { score: number }) {
  const grade = level(score);
  return <strong className="rating-grade rating-band" data-band={grade?.band}>{grade?.grade ?? '—'}</strong>;
}

export function OverallPoints({ overall }: { overall: RatingTotal }) {
  if (!overall.score) return null;
  return <span className="rating-points rating-band" data-band={level(overall.score)?.band}>{displayOverallPoints(overall)}</span>;
}

const otherAxes = ['stability', 'improvement', 'activity', 'experience', 'honors'] as const;

// Keep extra precision when rounding would show the next grade and a zero gap.
export function displayPoints(value: number) {
  const rounded = Math.round(value * 100) / 100;
  return Math.floor(rounded) > Math.floor(value) ? Math.min(value, Math.floor(value) + 0.9999) : rounded;
}

export function useRatingText() {
  const { locale, formatMessage } = useIntlMessage();
  const t = (key: RatingMessage, values?: Record<string, string | number>) =>
    formatMessage({ id: `wca.rating.${key}` }, values);
  const numbers = new Intl.NumberFormat(getIntlLocale(locale), { maximumFractionDigits: 4 });
  const num = numbers.format;
  const pct = (value: number) => `${num(value)}%`;
  const percentOptions = { maximumFractionDigits: 2, style: 'percent' } as const;
  const percent = new Intl.NumberFormat(getIntlLocale(locale), percentOptions);
  const signed = new Intl.NumberFormat(getIntlLocale(locale), { ...percentOptions, signDisplay: 'exceptZero' });
  const rate = (value: number | null) => value === null ? '—' : percent.format(value);
  const change = (value: number | null) => value === null ? '—' : signed.format(value);
  const event = (id: string) => CubesCn(id, locale);
  const axisName = (axis: RatingAxis) => 'event' in axis ? event(axis.event) : t(axis.key);
  const tierName = (tier: keyof typeof championshipPoints) => formatMessage({ id: `wca.grandSlam.${tier}Championship` });

  function rule(key: RatingAxis['key']) {
    switch (key) {
      case 'single': case 'average': return t('metricRule', {
        first: pct(topWeights[0]), second: pct(topWeights[1]), third: pct(topWeights[2]), mean: pct(meanWeight),
      });
      case 'coverage': return t('coverageRule', { breadth: pct(breadthWeight), strength: pct(100 - breadthWeight) });
      case 'stability': return t('stabilityRule', {
        n: sampleSize, min: curveLimits.minimum, tolerance: rate(curveLimits.tolerance), cap: rate(curveLimits.cap),
        across: rate(curveLimits.competitionWeight), singles: rate(1 - curveLimits.competitionWeight),
      });
      case 'improvement': return t('improvementRule', {
        days: trendLimits.days, n: trendLimits.periods, min: trendLimits.recentPeriods, cap: rate(trendLimits.cap),
        long: rate(trendLimits.longWeight), recent: rate(1 - trendLimits.longWeight),
      });
      case 'experience': return t('experienceRule', {
        n: experienceTargets.career, target: experienceTargets.majors, ...championshipPoints,
        career: rate(experienceTargets.careerWeight), majors: rate(1 - experienceTargets.careerWeight),
      });
      case 'activity': case 'honors': return t(`${key}Rule`, { n: milestones[key] });
      default: return t('groupRule');
    }
  }

  function rank(pb: RatedPB, onBoard: boolean) {
    const position = pb.rank > 0 ? `#${num(pb.rank)}` : '—';
    const top = pb.percentile === null ? '' : ` · ${t('top', { pct: pct(pb.percentile) })}`;
    const byMoves = !onBoard && pb.event === '333fm';
    const worldTop = onBoard && pb.worldTop ? ` · ${t('world')} #${pb.worldTop}` : '';
    const kinch = byMoves || pb.kinch === null || !pb.benchmark ? '' : ` · Kinch ${rate(pb.kinch)} (${formatRankingResult(pb.benchmark, pb.event, pb.metric)})`;
    const entrants = pb.completion?.participants;
    const base = pb.completion ? ` · ${entrants ? `${t('entrants')} ${num(entrants)} · ${t('base')}` : t('estimatedBase')} ${num(displayPoints(pb.completion.floor))}` : '';
    return `${t(onBoard ? 'board' : 'world')} ${position} / ${pb.count ? num(pb.count) : '—'}${top}${worldTop}${kinch}${base}`;
  }

  function evidence(axis: RatingAxis, includePBs = true) {
    if ('event' in axis) {
      if (!axis.single && !axis.average) return [t(axis.event === 'fto' ? 'ftoEmpty' : 'noPB')];
      const lines = !includePBs ? [] : [axis.single, axis.average].flatMap(pb => pb ? [
        `${t(pb.metric)} ${formatRankingResult(pb.best, pb.event, pb.metric)} · ${level(pb.score)?.grade ?? '—'}`,
      ] : []);
      return [...lines, axis.score ? `${t('weighted')} ${num(displayPoints(axis.points))} / ${maxScore}` : t('noRank')];
    }
    if ('members' in axis) {
      const coverage = t('covered', { n: axis.coverage, total: axis.members.length });
      if (axis.strongest && axis.points !== null && axis.mean !== null) return [coverage,
        `${t('weighted')} ${num(displayPoints(axis.points))} / ${maxScore}`,
        `${event(axis.strongest.event)} ${num(displayPoints(axis.strongest.points))} × ${pct(blindBestWeight)}`,
        `${t('mean')} ${num(displayPoints(axis.mean))} × ${pct(100 - blindBestWeight)}`];
      return [coverage, axis.mean === null ? t('noRank') : `${t('mean')} ${num(displayPoints(axis.mean))} / ${maxScore}`];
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
      case 'stability': {
        if (!axis.attempts) return [t('noAttempts')];
        const solved = t('solved', { n: num(axis.successes), total: num(axis.attempts) });
        if (!axis.score) return [solved, t('noCurve')];
        return [`${t('curve')} ${rate(axis.curve)} · ${t('completion')} ${rate(axis.completion)}`,
          `${solved} · ${t('progressRate')} ${rate(axis.rate)}`];
      }
      case 'improvement': {
        if (!axis.trends.length) return [t('noTrend', { n: trendLimits.periods })];
        const recent = axis.trends.filter(trend => trend.recentChange !== null);
        const rising = (changes: (number | null)[]) => changes.length
          ? t('rising', { n: changes.filter(value => value !== null && value > 0).length, total: changes.length }) : '—';
        return [`${t('events', { n: axis.trends.length })} · ${t('progressRate')} ${rate(axis.rate)}`,
          `${t('longTerm')} ${rising(axis.trends.map(trend => trend.longChange))} · ${t('pastYear')} ${rising(recent.map(trend => trend.recentChange))}`];
      }
      case 'activity': return [axis.score ? t('recent', { n: axis.value }) : t('noHistory')];
      case 'experience': {
        if (!axis.score) return [t('noHistory')];
        const career = `${t('career', { n: axis.value })} · ${t('progressRate')} ${rate(axis.rate)}`;
        if (!axis.hasData) return [career, t('noChampionships')];
        const tiers = Object.keys(championshipPoints) as (keyof typeof championshipPoints)[];
        return [career, t('majors', { n: axis.championships.length, points: axis.points }),
          tiers.map(tier => `${tierName(tier)} ${axis.championships.filter(item => item.tier === tier).length}`).join(' · ')];
      }
      case 'honors': return axis.score ? [t('points', { n: axis.value }),
        t('honorPoints', { medals: axis.medals, records: axis.recordPoints })] : [t('noHistory')];
    }
  }

  function next(axis: RatingAxis) {
    if (!axis.score) return '';
    if (axis.score === maxScore && ('event' in axis || ('members' in axis && axis.members.length === 1))) return t('exRule');
    if (axis.score >= maxScore) return t('highest');
    if ('needsEvent' in axis && axis.needsEvent) return t('moreEvents');
    const grade = level('nextScore' in axis ? axis.nextScore : axis.score + 1)!.grade;
    const member = 'event' in axis ? axis : 'members' in axis && axis.members.length === 1 ? axis.members[0] : null;
    const average = member?.average;
    const primary = average?.points ? average : member?.single;
    const rankGoal = speedRankTiers.find(tier => tier.score === axis.score + 1);
    if (primary?.speedRank && rankGoal) {
      const goal = t('rankGoal', { grade, metric: t(primary.metric), rank: num(rankGoal.rank) });
      const time = primary.speed?.times[rankGoal.key];
      return time ? `${goal} · ${formatRankingResult(time, primary.event, primary.metric)}` : goal;
    }
    if (average?.speed?.times.s && member?.single && member.single.points >= axis.score + 1) {
      const gate = nextAverageGate(average.points);
      const time = gate && average.speed.times[gate.key];
      if (time && gate.points === axis.score + 1 && time < average.best) {
        const format = (value: number) => formatRankingResult(value, average.event, 'average');
        return t('averageGoal', { grade, time: format(time), gap: format(average.best - time) });
      }
    }
    let gap: string;
    if ('weighted' in axis || 'members' in axis || 'event' in axis) {
      const value = 'weighted' in axis ? axis.weighted : axis.points!;
      gap = t('points', { n: num(Math.max(0.0001, axis.score + 1 - displayPoints(value))) });
    } else if ('gap' in axis) {
      const unit = axis.key === 'honors' ? 'points' : 'comps';
      gap = t(unit, { n: axis.gap });
    } else {
      const target = axis.score / (maxScore - 1);
      const delta = 100 * (target - axis.rate);
      gap = t('pctPoints', { n: Math.ceil(delta * 100) / 100 });
    }
    return t('next', { grade, gap });
  }
  return { t, num, pct, rate, change, tierName, event, axisName, rule, rank, evidence, next };
}

export function RatingRules({ onBoard }: { onBoard: boolean }) {
  const { t, pct, rule, rate } = useRatingText();
  const dimensions = Object.keys(overallWeights) as (keyof typeof overallWeights)[];
  return (
    <div className="rating-guide">
      <p>{t('custom')}</p>
      <h3>{t('overall')}</h3>
      <p>{t('overallRule')}</p>
      <p>{dimensions.map(key => `${t(key)} ${pct(overallWeights[key])}`).join(' · ')}</p>
      <h3>{t('single')} / {t('average')}</h3>
      <p>{rule('single')}</p>
      <p><Grade score={maxScore + 1} /> {t('exRule')}</p>
      {!onBoard && <><h3>{t('speed')}</h3><p>{t('speedRule')}</p><p>{t('speedRanks')}</p></>}
      <p>{onBoard ? t('boardRankRule', { kinch: pct(100 - worldWeights.percentile), percentile: pct(worldWeights.percentile) })
        : t('rankRule', { kinch: pct(worldWeights.kinch), rank: pct(worldWeights.rank),
          percentile: pct(worldWeights.percentile), target: rate(fallbackKinchTarget) })}</p>
      <p>{t('kinchRule')}</p>
      <p>{t('percentileRule')}</p>
      <table aria-label={t(onBoard ? 'board' : 'world')}>
        <tbody>
          {gradeBands.map(([band, ...limits], i) => (
            <tr key={band}>
              {limits.map((limit, j) => (
                <td key={limit}><Grade score={maxScore - i * 3 - j} /> <span>{limit === 10000 ? `> ${pct(98)}` : `≤ ${pct(limit / 100)}`}</span></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!onBoard && <>
        <h3>{t('blind')}</h3>
        <p>{t('blindRule')}</p>
        <h3>{t('fewest')}</h3>
        <p>{t('fewestRule')}</p>
        <table aria-label={t('fewest')}>
          <thead><tr><th>{t('single')}</th><th>{t('average')}</th><th>{t('score')}</th></tr></thead>
          <tbody>{fewestMoveScale.map(row => (
            <tr key={row.single}><td>{row.single}</td><td>{row.average}</td><td>{row.points} <Grade score={row.points} /></td></tr>
          ))}</tbody>
        </table>
      </>}
      <h3>{t('overview')}</h3>
      <p><b>{t('coverage')}</b> {rule('coverage')}</p>
      <p>{t('scaleRule')}</p>
      {otherAxes.map(key => <p key={key}><b>{t(key)}</b> {rule(key)}</p>)}
      <h3>{t('groupOverall')}</h3>
      <p>{t('groupOverallRule')}</p>
      <p>{t('groupRule')}</p>
      {!onBoard && <p>{t('blindGroupRule', { best: pct(blindBestWeight), mean: pct(100 - blindBestWeight) })}</p>}
      <h3>{t('eventOverall')}</h3>
      <p>{t('allEventsRule')}</p>
    </div>
  );
}

export function EventOverallDetails({ ratings }: { ratings: RatingReport }) {
  const { t, event, num } = useRatingText();
  const overall = ratings.eventOverall;
  return (
    <div className="rating-detail">
      <div className="rating-summary">
        {overall.score > 0 && <div>{t('eventOverall')} <OverallPoints overall={overall} /> / {maxScore * overallScale}</div>}
        {t('covered', { n: overall.count, total: overall.total })}
      </div>
      <p>{t('allEventsRule')}</p>
      <table className="rating-history rating-breakdown" aria-label={t('eventOverall')}>
        <thead><tr><th>{t('event')}</th><th>{t('single')}</th><th>{t('average')}</th><th>{t('weighted')}</th></tr></thead>
        <tbody>{ratings.allEvents.map(item => (
          <tr key={item.key}>
            <th scope="row">{event(item.event)}</th>
            <td><Grade score={item.single?.score ?? 0} /></td>
            <td><Grade score={item.average?.score ?? 0} /></td>
            <td>{item.points ? num(displayPoints(item.points)) : '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function OverallSummary({ overall, label }: { overall: RatingTotal; label: string }) {
  const { t } = useRatingText();
  const { score } = overall;
  const total = displayOverallPoints(overall);
  return (
    <div className="rating-summary">
      {score ? <>
        <div>{label} <OverallPoints overall={overall} /> / {maxScore * overallScale}</div>
        <strong>{score === maxScore ? t('highest') : t('next', {
          grade: level(score + 1)!.grade, gap: t('points', { n: (score + 1) * overallScale - total }),
        })}</strong>
      </> : t('noRank')}
    </div>
  );
}

export function GroupOverallDetails({ ratings }: { ratings: RatingReport }) {
  const { t, num } = useRatingText();
  return (
    <div className="rating-detail">
      <OverallSummary overall={ratings.groupOverall} label={t('groupOverall')} />
      <p>{t('groupOverallRule')}</p>
      <table className="rating-history rating-breakdown" aria-label={t('groupOverall')}>
        <thead><tr><th>{t('groups')}</th><th>{t('groupCoverage')}</th><th>{t('score')} / {maxScore}</th></tr></thead>
        <tbody>{ratings.groups.map(group => (
          <tr key={group.key}>
            <th scope="row">{t(group.key)} <Grade score={group.score} /></th>
            <td>{group.coverage}/{group.members.length}</td>
            <td>{num(displayPoints(group.points ?? 0))}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export function OverallDetails({ overall }: { overall: OverallRating }) {
  const { t, rate } = useRatingText();
  return (
    <div className="rating-detail">
      <OverallSummary overall={overall} label={t('weighted')} />
      <table className="rating-history rating-breakdown" aria-label={t('overall')}>
        <thead><tr><th>{t('dimension')}</th><th>{t('score')}</th><th>{t('weight')}</th><th>{t('weighted')}</th></tr></thead>
        <tbody>{displayOverallBreakdown(overall).map(row => (
          <tr key={row.key}>
            <th scope="row">{t(row.key)} <Grade score={row.score} /></th>
            <td>{row.points ?? '—'}</td>
            <td>{rate(row.share)}</td>
            <td>{row.weighted ?? '—'}</td>
          </tr>
        ))}</tbody>
      </table>
      <p>{t('overallRule')}</p>
    </div>
  );
}

const tierNames = { 3: 'world', 10: 'elite', 25: 'world', 50: 'nearElite', 200: 'tierOne', 1000: 'tierTwo' } as const;

function EventTargets({ member, targets }: { member: TargetEvent; targets?: RatingSnapshot }) {
  const { t, num } = useRatingText();
  const { event } = member;
  const { rows, current, speed, reference, pointsOnly } = eventTargets(member, targets?.events);
  const rankRanges = { 3: '1–3', 10: rows.some(row => row.rank === 3) ? '4–10' : '1–10', 25: '11–25', 50: '26–50' };
  const metrics = (['single', 'average'] as const).filter(metric =>
    (metric === 'single' || event !== '333mbf') && (!pointsOnly || member[metric]));
  function target(row: typeof rows[number], metric: typeof metrics[number]) {
    const cell = row[metric];
    if (!cell) return '—';
    const pb = member[metric];
    const { cutoff, met, next } = cell;
    if (pointsOnly || cutoff === 'rank') return met ? <b>✓</b> : '—';
    if (cutoff === 'valid') return met ? <b>✓ {t('validPB')}</b> : t('validPB');
    const value = formatRankingResult(cutoff, event, metric);
    if (met) return <b>✓ {value}</b>;
    if (!next || !pb || pb.best <= cutoff) return value;
    const gap = resultGap(event, metric, pb.best, cutoff);
    const diff = gap.unit === 'netCubes' || gap.unit === 'fewerMisses' ? t(gap.unit, { n: gap.value })
      : t('speedGap', { time: gap.unit === 'time' ? secondTimeFormat(gap.value / 100, event === '333mbf') : formatRankingResult(gap.value, event, metric) });
    return <>{value}<small>{diff}</small></>;
  }
  return (
    <>
      <table className="rating-history rating-speed" aria-label={t('speedTiers')}>
        <thead><tr><th>{t('speedTiers')}</th>{metrics.map(metric => <th key={metric}>{t(metric)}</th>)}<th>{t('score')}</th></tr></thead>
        <tbody>{rows.map(row => (
          <tr key={row.score} data-gate={row.score === competitiveGate.points || undefined}
            aria-current={row === current ? 'step' : undefined}>
            <th scope="row">
              <Grade score={row.score} />
              {row.score === competitiveGate.points && <span>{t('speedGate')}</span>}
              {row.rank && <span>{t(tierNames[row.rank])} · {row.rank === 200 || row.rank === 1000
                ? t('top', { pct: num(row.rank) }) : `#${rankRanges[row.rank]}`}</span>}
            </th>
            {metrics.map(metric => <td key={metric}>{target(row, metric)}</td>)}
            <td>{row.points ?? '—'}</td>
          </tr>
        ))}</tbody>
      </table>
      <p>{metrics.length > 0 && t('speedMet')} {pointsOnly ? t('targetsPending') : reference ? t('targetReference')
        : event === '333fm' ? t('moveTargets') : speed && event !== 'fto' ? t('speedSnapshot') : t('worldSnapshot')}
        {!pointsOnly && !reference && targets?.as_of && <time dateTime={targets.as_of}>{t('exportDate')} {targets.as_of}</time>}
      </p>
      {speed && !pointsOnly && <>
        {(member.average?.speed?.times.s || member.single?.speed?.times.s) && <p>{t('speedNote')}</p>}
        {rows.some(row => row.rank) && <p>{t('speedRanks')}</p>}
      </>}
    </>
  );
}

export function RatingDetails({ axis, onBoard, targets }: { axis: RatingAxis; onBoard: boolean; targets?: RatingSnapshot }) {
  const { t, event, rank, num, pct, rate, change, tierName, evidence, next, rule } = useRatingText();
  const gap = next(axis);
  const members = 'members' in axis ? axis.members : 'event' in axis && (!onBoard || axis.single || axis.average) ? [axis] : [];
  return (
    <div className="rating-detail">
      <div className="rating-summary">
        {evidence(axis, false).map(line => <div key={line}>{line}</div>)}
        {gap && <strong>{gap}</strong>}
      </div>
      {!('event' in axis) && <p>{rule(axis.key)}</p>}
      {!onBoard && axis.key === 'blind' && <p>{t('blindGroupRule', { best: pct(blindBestWeight), mean: pct(100 - blindBestWeight) })}</p>}
      {!onBoard && members.some(item => item.single?.completion || item.average?.completion) && <p>{t('blindRule')}</p>}
      {!onBoard && members.some(item => item.event === '333fm') && <p>{t('fewestRule')}</p>}
      {'pbs' in axis && axis.pbs.map((pb, i) => (
        <div className="rating-event" data-speed={pb.speed && true} key={pb.event}>
          <div>
            <b>{event(pb.event)}</b> {formatRankingResult(pb.best, pb.event, pb.metric)}
            {pb.score > 0 && i < topWeights.length && <span className="rating-bonus">+{pct(topWeights[i])}</span>}
          </div>
          <span className="rating-event-rank">{rank(pb, onBoard)}</span>
          <span className="rating-event-score">{pb.score > 0 && t('points', { n: num(displayPoints(pb.points)) })} <Grade score={pb.score} /></span>
        </div>
      ))}
      {axis.key === 'coverage' && axis.entries.map(item => (
        <div key={item.event} className="rating-trend">
          <span>{event(item.event)}</span>
          {item.points ? <b>{t('points', { n: num(displayPoints(item.points)) })}</b>
            : <span>{t(item.single || item.average ? 'noRank' : 'noPB')}</span>}
        </div>
      ))}
      {axis.key === 'stability' && axis.breakdown.length > 0 && (
        <table className="rating-history">
          <thead><tr><th>{t('event')}</th><th>{t('across')}</th><th>{t('single')}</th><th>{t('successes')}</th></tr></thead>
          <tbody>{axis.breakdown.map(sample => (
            <tr key={sample.event}>
              <th scope="row">{event(sample.event)}</th>
              <td>{rate(sample.across)}</td><td>{rate(sample.singles)}</td>
              <td>{num(sample.successes)}/{num(sample.attempts)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {axis.key === 'improvement' && axis.trends.length > 0 && (
        <table className="rating-history">
          <thead><tr><th>{t('event')}</th><th>{t('periods')}</th><th>{t('longTerm')}</th><th>{t('pastYear')}</th></tr></thead>
          <tbody>{axis.trends.map(trend => (
            <tr key={trend.event}>
              <th scope="row">{event(trend.event)} <span>{t(trend.metric)}</span></th>
              <td>{trend.periods}</td><td>{change(trend.longChange)}</td><td>{change(trend.recentChange)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {axis.key === 'experience' && axis.championships.map(item => (
        <div key={item.id} className="rating-trend rating-championship">
          <span>{item.name}</span><b>{tierName(item.tier)} · {t('points', { n: championshipPoints[item.tier] })}</b>
        </div>
      ))}
      {members.map(member => (
        <section key={member.event} className="rating-member">
          {'members' in axis && <header>
            <b>{event(member.event)} <Grade score={member.score} /></b>
            <span>{t('weighted')} {member.points ? `${num(displayPoints(member.points))} / ${maxScore}` : '—'}</span>
          </header>}
          {!member.single && !member.average ? 'members' in axis && <span>{t('noPB')}</span> : [member.single, member.average].map(pb => pb && (
            <div className="rating-event rating-pb" data-speed={!onBoard && members.length === 1 || undefined} key={pb.metric}>
              <span>{t(pb.metric)} <b>{formatRankingResult(pb.best, pb.event, pb.metric)}</b>
                <span className="rating-bonus">{pct(member.weights[pb.metric])}</span>
              </span>
              <span className="rating-event-rank">{rank(pb, onBoard)}</span>
              <span className="rating-event-score">{pb.score > 0 && t('points', { n: num(displayPoints(pb.points)) })} <Grade score={pb.score} /></span>
            </div>
          ))}
          {member.cappedSingle && <p className="rating-single-cap">{t('singleCap', {
            grade: level(member.cappedSingle)!.grade, points: num(member.cappedSingle),
          })}</p>}
          {!onBoard && members.length === 1 && <EventTargets member={member} targets={targets} />}
        </section>
      ))}
    </div>
  );
}
