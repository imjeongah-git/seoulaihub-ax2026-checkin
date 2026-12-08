'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ExcelJS = require('node:module').createRequire(path.join(__dirname, '..', 'functions', 'package.json'))('exceljs');

function fixture() {
  const data = new Map();
  const options = {
    AX_TRACKING_STARTED_AT: '2026-11-17T00:00:00+09:00',
    AX_LANDING_ORIGIN: 'https://landing.example',
  };
  const clock = Date.parse('2026-11-17T02:00:00Z');
  const stamp = (ms) => ({ toMillis: () => ms });
  const collection = (name) => {
    const docs = () => [...data].filter(([key]) => key.slice(0, key.lastIndexOf('/')) === name)
      .map(([key, value]) => ({ id: key.split('/').pop(), data: () => value }));
    const query = (filters = []) => ({
      where(field, operator, value) { return query([...filters, [field, operator, value]]); },
      async *stream() {
        for (const doc of docs()) {
          if (filters.every(([field, operator, value]) => {
            const actual = doc.data()[field].toMillis();
            return operator === '>=' ? actual >= value.toMillis() : actual < value.toMillis();
          })) yield doc;
        }
      },
    });
    return {
      ...query(),
      doc(id = 'auto-' + (++sequence)) {
        const key = name + '/' + id;
        return { id, key, get: async () => ({ data: () => data.get(key) }),
          collection: (child) => collection(key + '/' + child) };
      },
      get: async () => ({ docs: docs() }),
      select: () => collection(name),
      add: async (event) => {
        if (failLog) throw new Error('Log unavailable');
        data.set(name + '/event-' + (++sequence), event);
      },
    };
  };
  let sequence = 0, failLog = false;
  const db = {
    collection,
    getAll: (...refs) => Promise.all(refs.map(ref => ref.get())),
    runTransaction: async (fn) => {
      const writes = [];
      const result = await fn({
        get: (ref) => ref.get(),
        set: (ref, value) => writes.push([ref, value]),
        create: (ref, value) => writes.push([ref, value]),
      });
      for (const [ref, value] of writes) data.set(ref.key, value);
      return result;
    },
  };
  const heading = Array.from({ length: 17 }, () => ({}));
  const old = Array.from({ length: 17 }, () => ({}));
  const incomplete = Array.from({ length: 17 }, () => ({}));
  function cell(row, index, value) { row[index] = { formattedValue: value }; }
  cell(heading, 4, '성명'); cell(heading, 13, '체크인'); cell(heading, 16, '서명 url');
  cell(old, 1, '2026-10-20 13:00'); cell(old, 3, '샘플연구소'); cell(old, 4, '김예시');
  cell(old, 7, '010-0000-0000'); cell(old, 13, '2026-11-17 13:04');
  cell(old, 16, 'https://drive.google.com/file/d/fake_ScanIdentifier/view');
  cell(incomplete, 4, '미완성'); cell(incomplete, 13, '완료');
  const scan = Buffer.from('%PDF-1.5 test');
  const googleClient = {
    async request(input) {
      if (input.url.includes('sheets.googleapis.com')) {
        assert.equal(input.params.ranges, "'설문지 응답 시트1'!A:Q");
        return { data: { sheets: [{ properties: { sheetId: 300903727 }, data: [{
          rowData: [heading, old, incomplete].map(values => ({ values })),
        }] }] } };
      }
      return { data: input.params.alt === 'media' ? scan : { size: String(scan.length) } };
    },
  };
  const mocks = {
    'firebase-functions/v2/https': { onRequest: (_, fn) => fn },
    'firebase-functions/params': { defineString: (key, opts) => ({ value: () => options[key] ?? opts?.default }) },
    'firebase-admin/app': { initializeApp() {} },
    'firebase-admin/auth': { getAuth: () => ({
      async verifyIdToken(token, revoke) {
        assert.equal(revoke, true);
        return { email: token === 'admin' ? 'master@example.org' : 'staff@example.invalid',
          email_verified: true, firebase: { sign_in_provider: 'google.com' } };
      },
    }) },
    'firebase-admin/firestore': { getFirestore: () => db,
      Timestamp: { fromMillis: stamp }, FieldValue: { serverTimestamp: () => stamp(clock) } },
    'google-auth-library': { GoogleAuth: class { getClient() { return googleClient; } } },
    exceljs: ExcelJS,
  };
  const api = {};
  const source = fs.readFileSync(path.join(__dirname, '..', 'functions', 'index.js'), 'utf8');
  vm.runInThisContext('(function (exports, require, console) {\n' + source + '\n})')(
    api, (name) => mocks[name] || require(name), { warn() {}, error() {} });
  function request(handler, input, details = {}) {
    const url = new URL(input, 'https://localhost');
    const headers = details.headers || {};
    const req = {
      path: url.pathname, method: details.method || 'GET',
      body: details.body, query: Object.fromEntries(url.searchParams),
      is: () => true, get: (key) => headers[key],
    };
    const out = { code: 200, body: null, headers: {} };
    const res = {
      set(key, value) { out.headers[key] = value; return this; },
      vary() { return this; },
      status(code) { out.code = code; return this; },
      sendStatus(code) { out.code = code; return this; },
      redirect(code, location) { out.code = code; out.location = location; return this; },
      json(body) { out.body = JSON.parse(JSON.stringify(body)); return this; },
      send(body) { out.body = body; return this; },
    };
    return api[handler](req, res).then(() => out);
  }
  const admin = (input, details) => request('axAdmin', '/ax-admin/' + input, {
    ...details, headers: { Authorization: 'Bearer admin' },
  });
  return { options, data, stamp, scan, request, admin, fail: () => { failLog = true; } };
}

test('click and redirect are separate, prior dates are uncollected, and log failure permits the redirect', async () => {
  const { request, admin, fail, options } = fixture();
  const clicked = await request('axApply', '/ax-apply/click/header', {
    method: 'POST', headers: { Origin: options.AX_LANDING_ORIGIN },
  });
  assert.equal(clicked.code, 204);
  const redirect = await request('axApply', '/ax-apply/go/closing?url=https://example.invalid');
  assert.equal(redirect.code, 302);
  assert.equal(redirect.location, 'https://forms.gle/YOUR_FORM_LINK');
  const report = await admin('analytics?from=2026-11-16&to=2026-11-17');
  assert.equal(report.code, 200);
  assert.deepEqual(report.body.totals, { click: 1, redirect: 1 });
  assert.equal(report.body.days[0].collected, false);
  assert.equal(report.body.positions[0].click, 1);
  fail();
  assert.equal((await request('axApply', '/ax-apply/go/header')).code, 302);
});

test('master-only roster combines onsite, verified sheet and standalone attendance, with private scans and readable XLSX', async () => {
  const { admin, request, data, stamp, scan } = fixture();
  data.set('stage2_people/onsite', { name: '김예시', org: '샘플연구소', status: 'complete',
    checkedInAt: stamp(Date.parse('2026-11-17T04:05:00Z')), onsiteRegistration: true });
  data.set('stage2_people/namesake', { name: '김예시', org: '다른소속', status: 'waiting' });
  data.set('stage2_people/test', { name: '가상 시험 계정', status: 'complete', testOnly: true });
  data.set('stage2_outbox/onsite', { state: 'pending', signature: 'data:image/png;base64,iVBORw0KGgo=' });
  assert.equal((await request('axAdmin', '/ax-admin/roster')).code, 401);
  assert.equal((await request('axAdmin', '/ax-admin/roster', { headers: { Authorization: 'Bearer staff' } })).code, 403);

  const legacy = await admin('legacy');
  assert.equal(legacy.code, 200);
  assert.equal(legacy.body.omitted, 1);
  const [row] = legacy.body.records;
  assert.equal(row.name, '김예시');
  assert.equal(row.link, undefined);
  assert.deepEqual((await admin('legacy-scan?row=' + row.row + '&key=' + row.key)).body, scan);
  const save = (body) => admin('attendance', { method: 'POST', body });
  const result = await save({ personId: 'onsite', legacyRow: row.row, legacyKey: row.key,
    reason: '종이 출석부', basis: '현장 운영자 확인', useLegacyScan: true });
  assert.equal(result.code, 200);
  assert.equal((await save({ personId: 'namesake', legacyRow: row.row, legacyKey: row.key,
    reason: '중복 시험', basis: '가상 기록' })).code, 409);
  assert.equal((await save({ manualId: 'a4604d63-af85-4f09-b5a1-81202d4aa946',
    name: '예시 VIP', org: '샘플기업', reason: 'VIP 수기 입장', basis: '현장 책임자 확인' })).code, 200);
  assert.deepEqual((await admin('evidence/' + result.body.key)).body, scan);
  assert.equal((await request('axAdmin', '/ax-admin/evidence/' + result.body.key,
    { headers: { Authorization: 'Bearer staff' } })).code, 403);
  const roster = await admin('roster');
  assert.equal(roster.body.entries.length, 2);
  assert.equal(roster.body.entries.find(entry => entry.system).registration, '현장등록');
  assert.equal(roster.body.entries.find(entry => entry.system).signature, '수기서명 스캔 첨부');
  assert.equal(roster.body.entries.find(entry => !entry.system).signature, '서명 미확보');
  const resultFile = await admin('export');
  assert.equal(resultFile.code, 200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(resultFile.body);
  const sheet = workbook.getWorksheet('참석자명부');
  assert.equal(sheet.actualRowCount, 3);
  assert.ok(sheet.getRow(2).values.includes('현장등록 · 시스템 체크인 / 원본 시트 확인'));
  assert.ok(sheet.getRow(3).values.includes('서명 미확보'));

  const vip = roster.body.entries.find(entry => !entry.system);
  const correction = {
    editKey: vip.key, operationId: 'a77caa38-af44-49cf-8cfc-8c76e3b038c7',
    reason: '서명 추가 확보', basis: '수기 서명지 제출', scan: scan.toString('base64'),
  };
  assert.equal((await save(correction)).code, 200);
  assert.equal((await save(correction)).code, 200);
  assert.deepEqual((await admin('evidence/' + vip.key)).body, scan);
  assert.equal([...data.keys()].filter(key => key.startsWith(
    'ax_attendance_confirmations/' + vip.key + '/history/')).length, 2);
});
