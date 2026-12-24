import React from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download, Layers } from 'lucide-react';
import { exportCsv, periodRange, shiftPeriod, today, TIMEZONE } from '../domain/usage.mjs';
import { useI18n } from '../i18n/I18n.jsx';

const PERIODS = [['day', 'today'], ['week', 'thisWeek'], ['month', 'thisMonth'], ['30days', 'last30'], ['all', 'allHistory'], ['custom', 'custom']];

export function GroupSelect({ value, onChange }) {
  const { t } = useI18n();
  return <label className="select-box">
    <select aria-label={t('grouping')} value={value} onChange={event => onChange(event.target.value)}>
      {['day', 'week', 'month'].map(group => <option key={group} value={group}>{t('groupingOption', { group: t(group) })}</option>)}
    </select>
    <ChevronDown size={14}/>
  </label>;
}

export default function Filters({ filters, onChange, catalog, sources, buckets }) {
  const { t, language } = useI18n();
  const setPeriod = period => {
    const anchor = today();
    const range = period === 'custom' ? { start: filters.start || anchor, end: filters.end || anchor } : periodRange(period, anchor);
    onChange({ ...filters, period, anchor, ...range });
  };
  const shift = direction => {
    const anchor = shiftPeriod(filters.anchor, filters.period, direction);
    onChange({ ...filters, anchor, ...periodRange(filters.period, anchor) });
  };
  const download = () => {
    const blob = new Blob([exportCsv(buckets, language)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${t('exportPrefix')}-${filters.agent}-${filters.group}-${filters.start || 'all'}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const withData = catalog.filter(agent => sources?.[agent.id]?.rows?.length);
  const withoutData = catalog.filter(agent => !sources?.[agent.id]?.rows?.length);
  const { period, start, end } = filters;
  const canShift = !['custom', 'all'].includes(period);
  const date = value => value.replaceAll('-', '.');
  return <section className="filter-bar" aria-label={t('filtersLabel')}>
    <div className="segments periods" role="group" aria-label={t('dateRange')}>
      {PERIODS.map(([value, key]) => <button key={value} onClick={() => setPeriod(value)} aria-pressed={period === value}>{t(key)}</button>)}
    </div>
    <div className="date-display" title={t('timezone', { zone: TIMEZONE })}>
      {canShift && <button aria-label={t('previousPeriod')} onClick={() => shift(-1)}><ChevronLeft size={16}/></button>}
      <CalendarDays size={15}/>
      {period === 'custom' ? <>
        <input type="date" aria-label={t('startDate')} value={start} max={end || undefined} onChange={event => onChange({ ...filters, start: event.target.value })}/>
        <span>{t('to')}</span>
        <input type="date" aria-label={t('endDate')} value={end} min={start || undefined} onChange={event => onChange({ ...filters, end: event.target.value })}/>
      </> : <span>{!start ? t('allSavedHistory') : start === end ? date(start) : `${date(start)} – ${date(end)}`}</span>}
      {canShift && <button aria-label={t('nextPeriod')} disabled={end >= today()} onClick={() => shift(1)}><ChevronRight size={16}/></button>}
    </div>
    <div className="filter-actions">
      <label className="select-box agent-select">
        <Layers size={15}/>
        <select aria-label={t('tool')} value={filters.agent} onChange={event => onChange({ ...filters, agent: event.target.value })}>
          <option value="all">{t('allAgents')}</option>
          {[[withData, 'withData'], [withoutData, 'withoutData']].filter(([agents]) => agents.length).map(([agents, key]) =>
            <optgroup key={key} label={t(key)}>{agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</optgroup>)}
        </select>
        <ChevronDown size={15}/>
      </label>
      <button className="export-button" onClick={download} disabled={!buckets.length}><Download size={15}/>{t('export')}</button>
    </div>
  </section>;
}
