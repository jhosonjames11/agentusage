import { agentColor, agentName } from '../domain/agents.mjs';

const cacheColors = {
  freshInput: '#a590fa', cacheRead: '#52dcb1', cacheWrite: '#ffab72', output: '#67b6fc',
};

export function agentSeries(agents) {
  return [...agents].sort((a, b) => b.total - a.total).map(agent => ({
    ...agent, key: agent.agent, color: agentColor(agent.agent), name: agentName(agent.agent),
  }));
}

export function cacheSeries(totals, t) {
  return Object.entries(cacheColors).map(([key, color]) => ({ key, color, name: t(key), total: totals[key] }));
}
