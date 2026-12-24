import React from 'react';
import { ArrowDownLeft, ArrowUpRight, CircleDollarSign, DatabaseZap } from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer, YAxis } from 'recharts';
import { compact, fullNumber, usd, percent } from '../domain/usage.mjs';
import { useI18n } from '../i18n/I18n.jsx';

function Sparkline({ buckets, field }) {
  if (buckets.filter(row => row[field] != null).length < 2) return null;
  const id = `spark-${field}`;
  return <div className="sparkline" aria-hidden="true">
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={buckets} margin={{ top: 4, right: 2, bottom: 0, left: 2 }} accessibilityLayer={false}>
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".32"/>
          <stop offset="100%" stopColor="currentColor" stopOpacity="0"/>
        </linearGradient></defs>
        <YAxis hide domain={['dataMin', 'dataMax']}/>
        <Area dataKey={field} type="monotone" stroke="currentColor" strokeWidth={1.8}
          fill={`url(#${id})`} fillOpacity={1} dot={false} isAnimationActive={false}/>
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}

export default function Metrics({ totals, buckets }) {
  const { t, locale } = useI18n();
  const metrics = [
    { field: 'cost', icon: CircleDollarSign, label: t('estimatedCost'), value: usd(totals.cost), note: t(totals.partialCost ? 'costKnown' : 'costLabel'), title: t('costHelp') },
    { field: 'input', icon: ArrowDownLeft, label: t('inputTokens'), value: compact(totals.input, locale), note: t('inputLabel'), title: fullNumber(totals.input, locale) + ' · ' + t('inputNote') },
    { field: 'output', icon: ArrowUpRight, label: t('outputTokens'), value: compact(totals.output, locale), note: t('outputLabel'), title: fullNumber(totals.output, locale) + ' · ' + t('outputNote') },
    { field: 'hitRate', icon: DatabaseZap, label: t('cacheHitRate'), value: percent(totals.hitRate), note: t('readLabel', { tokens: compact(totals.cacheRead, locale) }), title: t('cacheHelp') },
  ];
  return <section className="metrics" aria-label={t('periodMetrics')}>
    {metrics.map(({ field, icon: Icon, label, value, note, title }) =>
      <div className={`panel metric ${field}`} key={field} title={title}>
        <span className="metric-label"><i><Icon size={17}/></i>{label}</span>
        <strong className="metric-value" data-long={value.length > 9 || undefined}>{value}</strong>
        <span className="metric-note">{note}</span>
        <Sparkline buckets={buckets} field={field}/>
      </div>)}
  </section>;
}
