import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Peak Times uses live range-filtered data and a complete 24-hour heatmap', async () => {
  const source = await readFile(
    new URL('./AdminReportsPage.jsx', import.meta.url),
    'utf8',
  );
  const api = await readFile(
    new URL('../../services/adminReportsApi.js', import.meta.url),
    'utf8',
  );
  const styles = await readFile(new URL('./admin.css', import.meta.url), 'utf8');

  assert.match(source, /getAdminPeakTimesReport\(\{ token, range, signal: controller\.signal \}\)/);
  assert.match(source, /Array\.from\(\{ length: 24 \}/);
  assert.match(source, /'Busiest 3-hour window'/);
  assert.match(source, /<PeakReport key=\{range\} range=\{range\} token=\{session\?\.access_token\} \/>/);
  assert.match(api, /apiRequest\('\/admin\/reports\/peaks'/);
  assert.match(api, /query: \{ range \}/);
  assert.match(styles, /repeat\(24, minmax\(44px, 1fr\)\)/);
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
