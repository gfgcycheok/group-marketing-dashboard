/**
 * Group Marketing Performance Dashboard
 * Reads the DAILY branch tabs (Date | Ads Spend | Revenue | FB Lead | Sales Lead | Organic Lead | Appointment | No Booking ...)
 * from every brand's Google Sheet and serves the dashboard. Monthly / weekly numbers are rebuilt from the
 * daily rows, so any date range works and always matches your sheet.
 *
 * ─── SETUP ───────────────────────────────────────────────────────────────
 * 1. Fill in BRANDS below: one entry per brand, its spreadsheet ID, and its daily tabs.
 *    spreadsheetId: ''  means "the spreadsheet this script is attached to".
 *    tabs: { 'Exact tab name' : 'Name to show on the dashboard' }
 * 2. Columns are found by their header text (see HEADERS), so column order can differ between brands.
 */

const BRANDS = [
  {
    name: 'LaBéBé',
    spreadsheetId: '', // this file (Labebe Ads Data)
    targetTab: 'Target Summary',
    tabs: {
      'Puchong':     'Puchong',
      'SKembangan':  'Seri Kembangan',
      'Kuchai':      'Kuchai Lama - Confinement',
      'Selayang':    'Ninso Selayang',
      'Klang':       'Klang',
      'Amansari':    'JB',               // check: is Amansari your JB tab?
      'Google':      'Google',
      'InfantCare':  'Infant Care',
      'C.Meal':      'Confinement Meal',
      'Retargeting': 'Retargeting',
    },
  },
  // Paste each brand's spreadsheet ID (the long code in its URL between /d/ and /edit) and its tab names:
  {
    name: 'Event Spaces',
    spreadsheetId: '1ykPjj4asKP_0z98sFH-a9fC_ayIaOs_uW-Brokm4X7E', // Event Space Ads Data
    targetTab: 'Target Summary',
    tabs: {
      'Glasshouse': 'Glasshouse',
      'Artelier':   'Artelier Hall',
      'Lena':       'Lena Hall',
      'Dynasty':    'Dynasty Hall',
      'Gocos':      'Gocos',
      'DeGarden':   'De Garden',
      'Penang':     'Penang',
      'Ipoh':       'Ipoh',
      'Melaka':     'Melaka',
      'BP':         'Batu Pahat',
      'Google':     'Event Spaces - Google',
      'TSR':        'TSR',
    },
  },
  {
    name: 'MICE Team',
    spreadsheetId: '1Cf-oUUgCjX2Dp99AAJz0jsBOoa9UEVaxGRMP0brznUA', // MICE Team Ads Data
    tabs: {
      'K10-WS':            'K10',   // WS and LF are combined into one K10 line
      'K10-LF':            'K10',
      'K11 - PWTC':        'K11 - PWTC',
      'K12 - Romania':     'K12 - Romania',
      'K15 - Ipoh':        'K15 - Tower Regency (Ipoh)',
      'K17 - Melaka':      'K17 - Melaka',
      'KL - ALL':          'KL - All',
      'K19 - Penang':      'K19 - Royal Penang',
      'K25 - Batu Pahat':  'K25 - Batu Pahat',
    },
  },
  {
    name: 'Hemei',
    spreadsheetId: '1ZyD1OlOKV1BuczBYOaREcNPT45m2DMHgoMDnADtZYV0', // Hemei Ads Data
    targetTab: 'Target Summary',   // used once a Target Summary tab is added
    tabs: {
      'Cheras':        'Cheras',
      'SeriKembangan': 'Seri Kembangan',
      'Selayang':      'Ninso Selayang',
      'Klang':         'Klang',
      'SriDamansara':  'Sri Damansara',
      'Ipoh':          'Ipoh',
      'Iskandar':      'JB - Amansari',
      'Stulang':       'JB - Stulang',
      'ShahAlam':      'Shah Alam',
      'Kuchai':        'Kuchai Lama',
    },
  },
  { name: 'Kingston Hotels', spreadsheetId: '', tabs: {} },
  { name: 'Swing & Pillow',  spreadsheetId: '', tabs: {} },
  { name: 'Lilla Resort',    spreadsheetId: '', tabs: {} },
];

// Header text the script accepts for each field. Matching ignores capitals and spaces,
// so 'FBLead' matches 'fb lead' and 'NoBooking' matches 'no booking'.
// Add your other brands' wording here, e.g. 'enquiry' for leads or 'event confirmed' for bookings.
const HEADERS = {
  date:        ['date', 'day', '日期'],
  spend:       ['ads spend', 'ad spend', 'spend', 'spending', 'amount spent', '广告费'],
  revenue:     ['revenue', 'sales', 'sales amount', '销售额'],
  fbLead:      ['fb lead', 'meta lead', 'lead (marketing)', 'marketing lead', 'leads'],
  salesLead:   ['sales lead', 'sales team lead', 'lead (sales)', 'whatsapp lead', 'enquiry'],
  organicLead: ['organic lead', 'organic'],
  appt:        ['appointment', 'no appointment', 'no appt', 'appointments', 'site visit', 'viewing'],
  booking:     ['no booking', 'booking', 'bookings', 'closed'],
};

// The sheets take ~2 minutes to read, so a background job (installAutoRefresh) re-reads them
// every 15 minutes and the dashboard always gets the saved copy instantly.
const CACHE_MINUTES = 360; // Apps Script's maximum (6 hours)
const REFRESH_EVERY_MINUTES = 15;

// Access key for the GitHub Pages dashboard. Set it in Project Settings → Script Properties
// (property name: ACCESS_KEY), then enter the same key on the dashboard's "Connect data" screen.
// Anyone without this key gets nothing back from the data link.
const ACCESS_KEY = PropertiesService.getScriptProperties().getProperty('ACCESS_KEY') || 'change-me-to-a-long-secret';

/* ─── Entry points ─────────────────────────────────────────────────────── */

// Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone)
//   …/exec                       → the dashboard itself
//   …/exec?format=json&key=XXXX  → raw data for the GitHub Pages dashboard
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.format === 'json') {
    let body = keyError_(p.key);
    if (!body) body = p.action === 'comments' ? { comments: getActionComments() } : getDashboardData(p.refresh === '1');
    return json_(body);
  }
  return HtmlService.createHtmlOutputFromFile('Dashboard')
    .setTitle('Group Marketing Performance')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Action plan comments posted from the GitHub Pages dashboard
function doPost(e) {
  let body;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    body = keyError_(req.key);
    if (!body) {
      if (req.action === 'addComment') body = { comments: addActionComment(req.comment || {}) };
      else body = { error: 'Unknown action.' };
    }
  } catch (err) { body = { error: String(err.message || err) }; }
  return json_(body);
}

function keyError_(key) {
  if (!ACCESS_KEY || ACCESS_KEY === 'change-me-to-a-long-secret') return { error: 'Set ACCESS_KEY in Project Settings first.' };
  if (key !== ACCESS_KEY) return { error: 'Wrong access key.' };
  return null;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ─── Action plans (saved in a tab of the spreadsheet this script belongs to) ── */

const ACTION_SHEET = 'Dashboard Action Plans';
const ACTION_HEADERS = ['Timestamp', 'Brand', 'Branch / Product', 'Finding', 'Action Plan', 'Posted By', 'Finding Key'];

function actionSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(ACTION_SHEET);
  if (!sh) {
    sh = ss.insertSheet(ACTION_SHEET);
    sh.getRange(1, 1, 1, ACTION_HEADERS.length).setValues([ACTION_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.setColumnWidth(4, 260); sh.setColumnWidth(5, 420);
  }
  return sh;
}

// Newest first
function getActionComments() {
  const sh = actionSheet_();
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, ACTION_HEADERS.length).getValues()
    .filter(r => r[4] !== '')
    .map(r => ({
      t: r[0] instanceof Date ? r[0].toISOString() : String(r[0]),
      brand: String(r[1]), branch: String(r[2]), finding: String(r[3]),
      text: String(r[4]), by: String(r[5]), key: String(r[6]),
    }))
    .reverse();
}

function addActionComment(c) {
  const clean = (v, max) => String(v == null ? '' : v).replace(/^[=+\-@]/, "'$&").slice(0, max);
  const text = String(c.text || '').trim();
  if (!text) throw new Error('Action plan is empty.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    actionSheet_().appendRow([new Date(), clean(c.brand, 60), clean(c.branch, 80), clean(c.finding, 200),
      clean(text, 1000), clean(c.by || 'Someone', 40), clean(c.key, 200)]);
  } finally { lock.releaseLock(); }
  return getActionComments();
}

// Adds a "Dashboard" menu inside the sheet
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Dashboard')
    .addItem('Open dashboard', 'openDashboard')
    .addItem('Clear data cache', 'clearCache')
    .addToUi();
}

function openDashboard() {
  const html = HtmlService.createHtmlOutputFromFile('Dashboard').setWidth(1500).setHeight(920);
  SpreadsheetApp.getUi().showModalDialog(html, 'Group Marketing Performance');
}

// Run this ONCE from the editor (select it in the function list, click Run) to start the
// 15-minute background refresh. Running it again replaces the old schedule.
function installAutoRefresh() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'refreshDashboardCache')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('refreshDashboardCache').timeBased().everyMinutes(REFRESH_EVERY_MINUTES).create();
  refreshDashboardCache();
}

// Called by the background trigger: reads every sheet and saves the result for the dashboard.
function refreshDashboardCache() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // a refresh is already running
  try { getDashboardData(true); } finally { lock.releaseLock(); }
}

function clearCache() {
  const c = CacheService.getScriptCache();
  const n = Number(c.get('dash_n') || 0);
  const keys = ['dash_n']; for (let i = 0; i < n; i++) keys.push('dash_' + i);
  c.removeAll(keys);
}

/* ─── Data ─────────────────────────────────────────────────────────────── */

function getDashboardData(force) {
  // Forced reads overwrite the saved copy only when finished, so viewers never wait.
  if (!force) { const hit = readCache_(); if (hit) return hit; }

  const tz = Session.getScriptTimeZone();
  const out = {
    brands: BRANDS.map(b => b.name),
    rows: [], targets: [], errors: [], live: true,
    today: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'),
    pulled: Utilities.formatDate(new Date(), tz, 'd MMM, h:mm a'),
  };

  BRANDS.forEach(brand => {
    const tabNames = Object.keys(brand.tabs || {});
    if (!tabNames.length) return;

    let ss;
    try {
      ss = brand.spreadsheetId ? SpreadsheetApp.openById(brand.spreadsheetId) : SpreadsheetApp.getActiveSpreadsheet();
      if (!ss) throw new Error('paste this file\'s spreadsheet ID into BRANDS');
    } catch (e) { out.errors.push(brand.name + ': cannot open spreadsheet (' + e.message + ')'); return; }

    tabNames.forEach(tab => {
      const sh = ss.getSheetByName(tab);
      if (!sh) { out.errors.push(brand.name + ': tab "' + tab + '" not found'); return; }
      const values = sh.getDataRange().getValues();
      const hr = findHeaderRow_(values);
      if (hr < 0) { out.errors.push(brand.name + ' / ' + tab + ': no "Date" header in the first 10 rows'); return; }
      const col = mapColumns_(values[hr]);
      const product = brand.tabs[tab];

      for (let r = hr + 1; r < values.length; r++) {
        const row = values[r];
        const d = toISO_(row[col.date], tz);
        if (!d) continue;
        const rec = [brand.name, product, d,
          num_(row, col.spend), num_(row, col.revenue), num_(row, col.fbLead), num_(row, col.salesLead),
          num_(row, col.organicLead), num_(row, col.appt), num_(row, col.booking)];
        if (rec.slice(3).some(v => v)) out.rows.push(rec);
      }
    });

    if (brand.targetTab) readTargets_(ss, brand, out, tz);
  });

  writeCache_(out);
  return out;
}

/* ─── Monthly targets ("Target Summary" tab) ───────────────────────────────
 * Layout: one block per month. A header row has the month in column A and
 * "Branch Name" / "Hall Name" in column B; the rows under it with a month in
 * column A are that month's branch targets. The "Total" row is skipped.
 */
const TARGET_HEADERS = {
  revenue: ['new revenue', 'revenue', 'revenue target', 'sales target'],
  spend:   ['spending', 'spend', 'ads spend', 'budget'],
  booking: ['booking target', 'booking', 'bookings', 'sales'],
  appt:    ['appointment', 'appointments', 'appt', 'appt target'],
  lead:    ['lead target', 'lead', 'leads'],
  cpl:     ['target cpl', 'cpl'],
};

function readTargets_(ss, brand, out, tz) {
  const sh = ss.getSheetByName(brand.targetTab);
  if (!sh) return; // no Target Summary tab yet: skip quietly
  const values = sh.getDataRange().getValues();
  let col = null;
  for (let r = 0; r < values.length; r++) {
    const row = values[r];
    const b = norm_(row[1]);
    if (b === 'branchname' || b === 'hallname' || b === 'branch' || b === 'hall') {
      col = {};
      const h = row.map(norm_);
      Object.keys(TARGET_HEADERS).forEach(k => {
        for (const a of TARGET_HEADERS[k]) {
          const i = h.findIndex((x, j) => j > 1 && (x === norm_(a) || (k === 'appt' && x.indexOf('appt') === 0)));
          if (i > -1) { col[k] = i; break; }
        }
      });
      continue;
    }
    if (!col) continue;
    const month = toMonth_(row[0], tz);
    const name = String(row[1] || '').trim();
    if (!month || !name || /^total$/i.test(name)) continue;
    out.targets.push({
      b: brand.name, m: month, name: name,
      revenue: num_(row, col.revenue), spend: num_(row, col.spend), booking: num_(row, col.booking),
      appt: num_(row, col.appt), lead: num_(row, col.lead), cpl: num_(row, col.cpl),
    });
  }
}

// "Nov'26", "Nov 2026", "November 2026" or a date → "2026-11"
function toMonth_(v, tz) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, tz, 'yyyy-MM');
  const m = String(v || '').trim().match(/^([A-Za-z]{3})[a-z]*[\s'’\-]*(\d{2,4})$/);
  if (!m) return null;
  const mi = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[1].toLowerCase());
  if (mi < 0) return null;
  const y = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  return y + '-' + ('0' + (mi + 1)).slice(-2);
}

/* ─── Helpers ──────────────────────────────────────────────────────────── */

function norm_(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }

function findHeaderRow_(values) {
  for (let r = 0; r < Math.min(10, values.length); r++) {
    if (values[r].some(c => HEADERS.date.map(norm_).indexOf(norm_(c)) > -1)) return r;
  }
  return -1;
}

function mapColumns_(header) {
  const col = {};
  const h = header.map(norm_);
  Object.keys(HEADERS).forEach(field => {
    for (const alias of HEADERS[field]) {
      const i = h.indexOf(norm_(alias));
      if (i > -1 && Object.values(col).indexOf(i) === -1) { col[field] = i; break; }
    }
  });
  return col;
}

function num_(row, i) {
  if (i == null) return 0;
  const v = row[i];
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  const n = parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
  return isFinite(n) ? n : 0;
}

function toISO_(v, tz) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const m = String(v || '').trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/); // dd/mm/yyyy
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  const m2 = String(v || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m2 ? m2[0] : null;
}

// Cache in 90 KB chunks (Apps Script limit is 100 KB per key)
function writeCache_(obj) {
  try {
    const s = JSON.stringify(obj), size = 90000, c = CacheService.getScriptCache(), map = {};
    const n = Math.ceil(s.length / size);
    for (let i = 0; i < n; i++) map['dash_' + i] = s.substr(i * size, size);
    map.dash_n = String(n);
    c.putAll(map, CACHE_MINUTES * 60);
  } catch (e) { /* cache is optional */ }
}

function readCache_() {
  try {
    const c = CacheService.getScriptCache(), n = Number(c.get('dash_n') || 0);
    if (!n) return null;
    const keys = []; for (let i = 0; i < n; i++) keys.push('dash_' + i);
    const got = c.getAll(keys); let s = '';
    for (const k of keys) { if (got[k] == null) return null; s += got[k]; }
    return JSON.parse(s);
  } catch (e) { return null; }
}
