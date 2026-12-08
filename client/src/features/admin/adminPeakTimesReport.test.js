import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Peak Times uses live data with shiftable 8-hour windows across all hours', async () => {
  const source = await readFile(
    new URL('./AdminReportsPage.jsx', import.meta.url),
    'utf8',
  );
  const api = await readFile(
    new URL('../../services/adminReportsApi.js', import.meta.url),
    'utf8',
  );
  const tooltipStyles = await readFile(
    new URL('./adminChartTooltipStyles.js', import.meta.url),
    'utf8',
  );
  const styles = await readFile(new URL('./admin.css', import.meta.url), 'utf8');

  assert.match(source, /getAdminPeakTimesReport\(\{ token, range, signal: controller\.signal \}\)/);
  assert.match(source, /const PEAK_HEATMAP_WINDOW_HOURS = 8/);
  assert.match(source, /const PEAK_HEATMAP_SHIFT_HOURS = 4/);
  assert.match(source, /current \+ amount/);
  assert.match(source, /translateX\(-\$\{\(heatmapHourStart \/ 24\) \* 100\}%\)/);
  assert.match(source, /const allHours = Array\.from\(\{ length: 24 \}/);
  assert.match(source, /admin-heatmap__hours-track/);
  assert.match(source, /contentStyle=\{ADMIN_CHART_TOOLTIP_CONTENT_STYLE\}/);
  assert.match(tooltipStyles, /backgroundColor: 'rgba\(18,34,52,0\.97\)'/);
  assert.match(tooltipStyles, /color: '#F8FAFC'/);
  assert.match(source, /'Busiest 3-hour window'/);
  assert.match(source, /<PeakReport key=\{range\} range=\{range\} token=\{session\?\.access_token\} \/>/);
  assert.match(api, /apiRequest\('\/admin\/reports\/peaks'/);
  assert.match(api, /query: \{ range \}/);
  assert.match(styles, /repeat\(24, minmax\(0, 1fr\)\)/);
  assert.match(styles, /width:\s*300%/);
  assert.match(styles, /transition:\s*transform 320ms/);
  assert.match(styles, /admin-heatmap__cell\s*{[^}]*min-height:\s*32px/s);
  assert.doesNotMatch(styles, /admin-heatmap\s*{[^}]*overflow-x:\s*auto/s);
});

test('Demand & Wastage is muted and no longer imports demonstration figures', async () => {
  const source = await readFile(
    new URL('./AdminReportsPage.jsx', import.meta.url),
    'utf8',
  );

  assert.match(source, /aria-disabled=\{unavailable \|\| undefined\}/);
  assert.match(source, /admin-reports__tab-status">Unavailable/);
  assert.match(source, /Demand &amp; wastage reporting is paused/);
  assert.doesNotMatch(source, /DEMAND_REPORT|PEAK_REPORT/);
});
