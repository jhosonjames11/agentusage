import React, { useState } from 'react';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Rectangle } from 'recharts';
import { ChartColumn, ChartLine } from 'lucide-react';
import { compact, usd, percent } from '../domain/usage.mjs';
import { useI18n } from '../i18n/I18n.jsx';
import { GroupSelect } from './Filters.jsx';
import { agentSeries, cacheSeries } from './series.js';

function ChartTooltip({ active, payload, label, cost }) {
  const { t, locale } = useI18n();
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const format = value => cost ? usd(value) : compact(value, locale);
  return <div className="chart-tooltip">
    <strong>{label}</strong>
    {payload.map(entry => <div key={entry.name}>
      <span><i style={{ background: entry.color }}/>{entry.name}</span><b>{format(entry.value)}</b>
    </div>)}
    <div className="tooltip-total"><span>{t(cost ? 'estimatedCost' : 'total')}</span><b>{format(cost ? row.cost : row.total)}</b></div>
    <small>{t('cacheHitRate')} {percent(row.hitRate)}{row.partialCost ? ` · ${t('partialKnown')}` : ''}</small>
  </div>;
}

const axisTick = { fill: 'var(--muted)', fontSize: 11.5 };
function amountTick(value, cost, locale) {
  if (cost && value > 0 && value < 1) return usd(value);
  const number = compact(value, locale).replace(/\.00([KMB])$/, '$1');
  return cost ? '$' + number : number;
}

export default function TrendChart({ view, group, tab, onGroup }) {
  const { t, locale } = useI18n();
  const [cost, setCost] = useState(false);
  const [lines, setLines] = useState(false);
  const cache = tab === 'cache' && !cost;
  const series = cache ? cacheSeries(view.totals, t) : agentSeries(view.agents);
  const value = (row, key) => cache ? row[key] : cost ? row.costByAgent[key] : row.tokensByAgent[key];
  const title = t(cache ? 'tokenAllocation' : cost ? 'costTrend' : 'tokenTrend');
  return <section className="panel trend">
    <div className="section-heading">
      <h2>{title}</h2>
      <div className="chart-controls">
        <div className="segments" role="group" aria-label={t('chartMetric')}>
          <button aria-pressed={!cost} onClick={() => setCost(false)}>{t('tokens')}</button>
          <button aria-pressed={cost} onClick={() => setCost(true)}>{t('cost')}</button>
        </div>
        <GroupSelect value={group} onChange={onGroup}/>
        <div className="segments plot-style" role="group" aria-label={t('chartStyle')}>
          <button aria-pressed={!lines} onClick={() => setLines(false)} title={t('bars')}><ChartColumn size={15}/></button>
          <button aria-pressed={lines} onClick={() => setLines(true)} title={t('lines')}><ChartLine size={15}/></button>
        </div>
      </div>
    </div>
    <div className="chart-legend">
      {series.map(entry => <span key={entry.key}><i style={{ background: entry.color }}/>{entry.name}</span>)}
    </div>
    <div className="chart-frame">
      {!view.buckets.length ? <div className="empty-chart">
        <ChartColumn size={32}/><h3>{t('emptyTitle')}</h3><p>{t('emptyBody')}</p>
      </div> : <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={view.buckets} margin={{ top: 10, right: 12, bottom: 4, left: -4 }} barCategoryGap="18%" accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="4 4"/>
          <XAxis dataKey="date" tickFormatter={date => group === 'month' ? date.slice(0, 7) : date.slice(5).replace('-', '/')}
            tick={axisTick} axisLine={{ stroke: 'var(--grid)' }} tickLine={false} minTickGap={20} dy={9} padding={lines ? { left: 18, right: 18 } : undefined}/>
          <YAxis tickFormatter={v => amountTick(v, cost, locale)} tick={axisTick} axisLine={false}
            tickLine={false} width={cost ? 78 : 61} tickMargin={10} tickCount={5} allowDecimals={cost}/>
          <Tooltip content={<ChartTooltip cost={cost}/>} cursor={lines ? { stroke: 'var(--muted)' } : { fill: 'var(--hover)' }} isAnimationActive={false}/>
          {series.map((entry, index) => {
            const dataKey = row => value(row, entry.key);
            if (lines) return <Line key={entry.key} name={entry.name} dataKey={dataKey} type="monotone" stroke={entry.color}
              strokeWidth={2.2} dot={view.buckets.length < 20 ? { r: 2.5, fill: entry.color } : false} isAnimationActive={false}/>;
            return <Bar key={entry.key} name={entry.name} dataKey={dataKey} stackId="usage" fill={entry.color}
              maxBarSize={54} isAnimationActive={false} shape={props => {
                const top = !series.some(({ key }, i) => i > index && value(props.payload, key) > 0);
                return <Rectangle {...props} radius={top ? [4, 4, 0, 0] : 0}/>;
              }}/>;
          })}
        </ComposedChart>
      </ResponsiveContainer>}
    </div>
    <div className="chart-footnote">
      <span>{cost ? t('costSummary', { cost: usd(view.totals.cost), days: view.totals.recordedDays }) : t('totalSummary', { tokens: compact(view.totals.total, locale), days: view.totals.recordedDays })}{cost && view.totals.partialCost ? ` · ${t('partialKnown')}` : ''}</span>
      <span>{t(group === 'day' ? 'retainedLogs' : 'rangeEdges')}</span>
    </div>
  </section>;
}
