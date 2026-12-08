import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  ADMIN_CHART_TOOLTIP_CONTENT_STYLE,
  ADMIN_CHART_TOOLTIP_ITEM_STYLE,
  ADMIN_CHART_TOOLTIP_LABEL_STYLE,
} from './adminChartTooltipStyles.js';

test('all Admin chart tooltips share the high-contrast tooltip treatment', async () => {
  const dashboard = await readFile(
    new URL('./AdminDashboardPage.jsx', import.meta.url),
    'utf8',
  );
  const reports = await readFile(
    new URL('./AdminReportsPage.jsx', import.meta.url),
    'utf8',
  );

  for (const [source, expectedTooltipCount] of [[dashboard, 2], [reports, 4]]) {
    assert.equal((source.match(/<Tooltip\b/g) || []).length, expectedTooltipCount);
    assert.equal(
      (source.match(/contentStyle=\{ADMIN_CHART_TOOLTIP_CONTENT_STYLE\}/g) || []).length,
      expectedTooltipCount,
    );
    assert.equal(
      (source.match(/labelStyle=\{ADMIN_CHART_TOOLTIP_LABEL_STYLE\}/g) || []).length,
      expectedTooltipCount,
    );
    assert.equal(
      (source.match(/itemStyle=\{ADMIN_CHART_TOOLTIP_ITEM_STYLE\}/g) || []).length,
      expectedTooltipCount,
    );
  }

  assert.equal(ADMIN_CHART_TOOLTIP_CONTENT_STYLE.backgroundColor, 'rgba(18,34,52,0.97)');
  assert.equal(ADMIN_CHART_TOOLTIP_CONTENT_STYLE.color, '#F8FAFC');
  assert.equal(ADMIN_CHART_TOOLTIP_LABEL_STYLE.color, '#F8FAFC');
  assert.equal(ADMIN_CHART_TOOLTIP_ITEM_STYLE.color, '#BFE3FF');
});
