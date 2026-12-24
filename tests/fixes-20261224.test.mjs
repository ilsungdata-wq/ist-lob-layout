import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = name => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('ERP VOC date validation accepts 2027+ dates and rejects impossible calendar dates', () => {
  const source = read('st-info.js');
  assert.doesNotMatch(source, /202\[56\]/);
  const match = source.match(/const isValidIsoDate=([^;]+);/);
  assert.ok(match);
  const validate = vm.runInNewContext(`(${match[1]})`);
  assert.equal(validate('2026-12-24'), true);
  assert.equal(validate('2027-01-01'), true);
  assert.equal(validate('2028-02-29'), true);
  assert.equal(validate('2027-02-29'), false);
  assert.equal(validate('2027-13-01'), false);
  assert.equal(validate('2027-01-32'), false);
  assert.equal(validate('not-a-date'), false);
});

test('homepage S/T dashboard skips catalog RPC for anonymous viewers and lockView clears caches', () => {
  const source = read('st-info.js');
  assert.match(source, /if\(!canView\(\)\)\{homeDashboardKey='';host\.hidden=true;/);
  assert.match(source, /function lockView\(\)\{[^}]*sessionStorage\.removeItem\(CACHE_KEY\);erpReads\.clear\(\)/);
  assert.match(source, /offset\+=1000/);
});

test('LOB calculations stay consistent across Home and Tab 3 and exclude inactive stations', () => {
  const app = read('app.js');
  const lob = read('lob-summary.js');
  assert.doesNotMatch(lob, /Lưu mạc định/);
  assert.match(lob, /const active=\(m\.processes\|\|\[\]\)\.filter\(row=>row\.isActive!==false\)/);
  assert.match(lob, /measured=times\.filter\(v=>v>0\)/);
  assert.match(app, /function ensureSourceWorkforce\([\s\S]*?chưa đính kèm file Excel gốc/);
  assert.match(app, /function calculateMetrics\(rows\)\{const active=\(rows\|\|\[\]\)\.filter\(x=>x\.isActive!==false\)/);
});

test('PDF reference zoom controls route to ISTReferenceViewer and mobile zoom bar respects hidden', () => {
  const studio = read('studio.js');
  const print = read('viewer-print-ux.js');
  const css = read('overrides.css');
  assert.match(studio, /\$?\('shapeZoomOut'\)\.onclick=.*ISTReferenceViewer\?\.active\?\.\(\)\?globalThis\.ISTReferenceViewer\.zoomOut\(\)/);
  assert.match(studio, /\$?\('shapeZoomIn'\)\.onclick=.*ISTReferenceViewer\?\.active\?\.\(\)\?globalThis\.ISTReferenceViewer\.zoomIn\(\)/);
  assert.match(print, /ISTReferenceViewer\?\.active\?\.\(\)\?globalThis\.ISTReferenceViewer\.fit\(\)/);
  assert.match(css, /#mobileLayoutControls\[hidden\]\{display:none!important\}/);
  assert.match(css, /\.brand strong::after,\.brand strong:after\{content:none!important\}/);
});

test('index tab labels, i18n keys and Jig tab redesign elements are wired', () => {
  const html = read('index.html');
  const eq = read('equipment-field.js');
  const eqCss = read('equipment-field.css');
  assert.match(html, /TAB 3 · THÔNG TIN LOB/);
  assert.match(html, /TAB 4 · EQM/);
  assert.doesNotMatch(html, /TAB 2 · THÔNG TIN LOB|TAB 3 · EQM/);
  assert.match(eq, /id='eqKpiStrip'|eqKpiStrip/);
  assert.match(eq, /eq-state-pill/);
  assert.match(eq, /eq-kpi-bar/);
  assert.match(eqCss, /\.eq-kpi-strip/);
  assert.match(eqCss, /grid-template-areas:/);
});

test('SQL migration and deploy workflow cover st_erp_periods, catalog auth, UPH and st-erp-preview', () => {
  const sql = read('supabase/migrations/20261224000100_fix_st_periods_catalog_and_uph.sql');
  const wf = read('.github/workflows/deploy-pages.yml');
  const cfg = read('supabase/config.toml');
  assert.match(sql, /prev_mixed/);
  assert.match(sql, /if not public\.is_admin\(\) then/);
  assert.match(sql, /public\.st_labor_cost_at/);
  assert.match(sql, /when coalesce\(calculated\.neck_time, 0\) > 0 then round\(3600 \/ calculated\.neck_time, 1\)/);
  assert.match(sql, /Asia\/Bangkok/);
  assert.match(wf, /st-erp-preview/);
  assert.match(wf, /needs\.changes\.outputs\.st_erp_preview/);
  assert.doesNotMatch(wf, /git diff --quiet HEAD\^ HEAD/);
  assert.match(cfg, /\[functions\.st-erp-preview\]/);
});
