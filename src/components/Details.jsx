import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { compact, fullNumber, usd, percent } from '../domain/usage.mjs';
import { agentName, agentColor } from '../domain/agents.mjs';
import { useI18n } from '../i18n/I18n.jsx';
import { agentSeries, cacheSeries } from './series.js';

function Distribution({ items, total, cache = false }) {
  const { t, locale } = useI18n();
  const [focus, setFocus] = useState(null);
  const selected = items.find(item => item.key === focus);
  const classified = items.reduce((sum, item) => sum + item.total, 0);
  const scale = Math.max(total, classified);
  let offset = 0;
  const arcs = items.filter(item => item.total > 0).map(item => {
    const length = item.total / scale * 100;
    const gap = length === 100 ? 0 : Math.min(.65, length / 4);
    const arc = { ...item, length: length - gap, offset: offset + gap / 2 };
    offset += length;
    return arc;
  });
  return <section className="panel distribution">
    <div className="section-heading">
      <h2>{t(cache ? 'compositionTitle' : 'byAgent')}</h2>
      <span className="section-meta">{t('tokens')}</span>
    </div>
    <div className="ring-container">
      <div className="ring">
        <svg viewBox="0 0 200 200" fill="none" strokeWidth="19" aria-hidden="true">
          <circle cx="100" cy="100" r="87" stroke="var(--track)"/>
          {arcs.map(arc => <circle key={arc.key} cx="100" cy="100" r="87" pathLength="100" transform="rotate(-90 100 100)"
            stroke={arc.color} strokeDasharray={`${arc.length} 100`} strokeDashoffset={-arc.offset}
            opacity={!selected || selected.key === arc.key ? 1 : .35}
            onMouseEnter={() => setFocus(arc.key)} onMouseLeave={() => setFocus(null)}/>)}
        </svg>
        <div className="ring-label">
          <strong title={fullNumber(selected?.total ?? total, locale)}>{compact(selected?.total ?? total, locale)}</strong>
          <span>{selected?.name ?? t('totalTokens')}</span>
        </div>
      </div>
    </div>
    <div className="distribution-list">
      {items.map(item => <div key={item.key} className="distribution-row" onMouseEnter={() => setFocus(item.key)} onMouseLeave={() => setFocus(null)}>
        <i style={{ background: item.color }}/><span>{item.name}</span>
        <strong title={fullNumber(item.total, locale)}>{compact(item.total, locale)}</strong>
        <b>{percent(total ? item.total / total : null)}</b>
        {!cache && <small>{usd(item.cost)}{item.partialCost ? ' · ' + t('partialKnown') : ''}</small>}
      </div>)}
      {!items.length && <div className="small-empty">{t('noRows')}</div>}
    </div>
    {cache && <p className="breakdown-note">{t('cacheFormula')}{classified !== total && ' · ' + t('breakdownNotice')}</p>}
  </section>;
}

export function AgentBreakdown({ view }) {
  return <Distribution items={agentSeries(view.agents)} total={view.totals.total}/>;
}

export function CacheBreakdown({ totals }) {
  const { t } = useI18n();
  return <Distribution cache items={cacheSeries(totals, t)} total={totals.total}/>;
}

function CostCell({ row }) {
  const { t } = useI18n();
  return <td className="cost-cell">{usd(row.cost)}{row.partialCost && <small>{t('partialKnown')}</small>}</td>;
}

export function ModelBreakdown({ models }) {
  const { t, locale } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const max = models[0]?.total || 1;
  const Icon = expanded ? ChevronUp : ChevronDown;
  return <section className="panel table-panel">
    <div className="section-heading">
      <h2>{t('modelUsage')}<span className="count">{models.length}</span></h2>
      <span className="section-meta">{t('modelsSort')}</span>
    </div>
    {models.length ? <div className="table-scroll"><table className="models">
      <thead><tr>{['model', 'agent', 'totalTokens', 'hitRate', 'estimatedCost'].map(key => <th key={key}>{t(key)}</th>)}</tr></thead>
      <tbody>{(expanded ? models : models.slice(0, 8)).map(model =>
        <tr key={`${model.agent}:${model.name}`}>
          <td title={model.name}>{model.name}</td>
          <td><span className="agent-name"><i style={{ background: agentColor(model.agent) }}/>{agentName(model.agent)}</span></td>
          <td><div className="model-total" title={fullNumber(model.total, locale)}>
            <div className="model-bar"><div style={{ background: agentColor(model.agent), width: `${model.total / max * 100}%` }}/></div>
            {compact(model.total, locale)}
          </div></td>
          <td>{percent(model.hitRate)}</td><CostCell row={model}/>
        </tr>)}</tbody>
    </table></div> : <div className="small-empty">{t('noModels')}</div>}
    {models.length > 8 && <button className="expand" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
      {t(expanded ? 'showLess' : 'showAll')}<Icon size={15}/>
    </button>}
  </section>;
}

export function PeriodDetails({ buckets, group }) {
  const { t, locale } = useI18n();
  return <section className="panel table-panel">
    <div className="section-heading">
      <h2>{t('periodDetails')}<span className="count">{buckets.length}</span></h2>
      <span className="section-meta">{t('aggregation', { group: t(group) })} · {t('recentFirst')}</span>
    </div>
    <div className="table-scroll"><table>
      <thead><tr>{['period', 'inputTotal', 'output', 'cacheRead', 'cacheWrite', 'hitRate', 'estimatedCost'].map(key => <th key={key}>{t(key)}</th>)}</tr></thead>
      <tbody>{[...buckets].reverse().map(row => <tr key={row.date}>
        <td>{group === 'month' ? row.date.slice(0, 7) : group === 'week' ? t('weekStart', { date: row.date }) : row.date}</td>
        {['input', 'output', 'cacheRead', 'cacheWrite'].map(key => <td key={key} title={fullNumber(row[key], locale)}>{compact(row[key], locale)}</td>)}
        <td>{percent(row.hitRate)}</td><CostCell row={row}/>
      </tr>)}</tbody>
    </table></div>
    {!buckets.length && <div className="small-empty">{t('noRows')}</div>}
  </section>;
}
