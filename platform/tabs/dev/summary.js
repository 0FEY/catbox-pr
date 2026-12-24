const T = s => window.catboxT?.(s) || s;

export function summaryLine(parts) {
  const summary = document.createElement('small');
  summary.className = 'compact-summary';
  for (const [index, part] of parts.entries()) {
    const item = document.createElement('span');
    item.textContent = (index ? ' · ' : '') + T(part);
    summary.append(item);
  }
  return summary;
}

export function pushSummary(overview) {
  const parts = [`${overview.testRuns} 次推送档测试`];
  if (Number.isInteger(overview.untestedPushes)) parts.push(`${overview.untestedPushes} 次推送未测`);
  if (Number.isInteger(overview.commitsSinceTest)) parts.push(commitsSinceLabel(overview.commitsSinceTest));
  return summaryLine(parts);
}

export const commitsSinceLabel = count => count === null ? '暂无完成记录' : `上次测试后新增 ${count} 条提交`;
export const commitsSincePushLabel = count => count === null ? '暂无推送记录' : `上次推送后新增 ${count} 条提交`;
export const isManualTier = id => id === 'review' || id === 'tester';
export const issuesFoundLabel = count => Number.isInteger(count) ? `挑出 ${count} 个问题` : '问题数未记录';
