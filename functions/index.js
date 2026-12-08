'use strict';

const { createHash } = require('node:crypto');
const { onRequest } = require('firebase-functions/v2/https');
const { defineString } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { GoogleAuth } = require('google-auth-library');
const ExcelJS = require('exceljs');

initializeApp();
const db = getFirestore();
const region = 'asia-northeast3';
const master = 'master@example.org';
const positions = { header: '상단', closing: '하단' };
const destination = defineString('AX_APPLICATION_URL', { default: 'https://forms.gle/YOUR_FORM_LINK' });
const landingOrigin = defineString('AX_LANDING_ORIGIN', { default: 'https://seoul-ai-ax-2026.seoul-ai-hub-4154.chatgpt.site' });
const trackingStart = defineString('AX_TRACKING_STARTED_AT', { default: '' });
const people = db.collection('stage2_people');
const signatures = db.collection('stage2_outbox');
const additions = db.collection('ax_attendance_confirmations');
const evidence = db.collection('ax_attendance_evidence');
const logs = db.collection('ax_landing_events');
const spreadsheetId = 'YOUR_SPREADSHEET_ID';
const sheetRange = "'설문지 응답 시트1'!A:Q";
const google = new GoogleAuth({
  scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly', 'https://www.googleapis.com/auth/drive.readonly'],
});
const seoulDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
const seoulTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'medium',
});
const maxScan = 5 * 1024 * 1024;
const chunkBytes = 640 * 1024;
const dayMs = 86400000;
const documentId = /^[a-zA-Z0-9_-]{1,96}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function route(req, prefix) {
  return req.path.slice(prefix.length).split('/').filter(Boolean);
}

async function authorized(req) {
  const bearer = /^Bearer (\S+)$/.exec(req.get('Authorization') || '');
  if (!bearer) throw new RequestError(401, '다시 로그인해 주세요.');
  const user = await getAuth().verifyIdToken(bearer[1], true).catch(() => null);
  if (!user || user.email !== master || user.email_verified !== true ||
      user.firebase?.sign_in_provider !== 'google.com') {
    throw new RequestError(403, '마스터 관리자만 사용할 수 있습니다.');
  }
  return user;
}

function required(value, length, message) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > length) {
    throw new RequestError(400, message);
  }
  return value.trim();
}

function isoDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(value + 'T00:00:00+09:00');
  return Number.isFinite(ms) && seoulDate.format(ms) === value ? ms : NaN;
}

function startedAt() {
  const value = trackingStart.value();
  const ms = value && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

exports.axApply = onRequest({ region, maxInstances: 3, timeoutSeconds: 10 }, async (req, res) => {
  res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
  const [kind, position, extra] = route(req, '/ax-apply');
  if (extra || !Object.hasOwn(positions, position || '')) return res.sendStatus(404);
  const start = startedAt();
  const event = { time: FieldValue.serverTimestamp(), position, destination: 'registration' };
  if (kind === 'click') {
    if (req.method !== 'POST') return res.sendStatus(405);
    const origin = req.get('Origin');
    if (origin !== landingOrigin.value()) return res.sendStatus(403);
    res.set('Access-Control-Allow-Origin', origin).vary('Origin');
    if (start === null || Date.now() < start) return res.sendStatus(204);
    try {
      await logs.add({ ...event, kind: 'click' });
      return res.sendStatus(204);
    } catch {
      return res.sendStatus(503);
    }
  }
  if (kind !== 'go') return res.sendStatus(404);
  if (!['GET', 'HEAD'].includes(req.method)) return res.sendStatus(405);
  const target = new URL(destination.value());
  if (target.protocol !== 'https:' || target.username || target.password) return res.sendStatus(503);
  if (req.method === 'GET' && start !== null && Date.now() >= start) {
    let timer;
    try {
      await Promise.race([
        logs.add({ ...event, kind: 'redirect' }),
        new Promise((_, reject) => { timer = setTimeout(reject, 900); }),
      ]);
    } catch {
      console.warn('AX application redirect log unavailable');
    } finally {
      clearTimeout(timer);
    }
  }
  return res.redirect(302, target.href);
});

async function getAnalytics(query) {
  const start = isoDay(query.from), end = isoDay(query.to);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end - start >= 93 * dayMs) {
    throw new RequestError(400, '조회 기간을 최대 93일로 지정해 주세요.');
  }
  const active = startedAt();
  const days = new Map();
  for (let ms = start; ms <= end; ms += dayMs) {
    days.set(seoulDate.format(ms), {
      date: seoulDate.format(ms), collected: active !== null && ms + dayMs > active && ms <= Date.now(),
      click: 0, redirect: 0,
    });
  }
  const byPosition = Object.fromEntries(Object.entries(positions).map(([id, label]) => [
    id, { label, click: 0, redirect: 0 },
  ]));
  const totals = { click: 0, redirect: 0 };
  if (active !== null && Math.max(start, active) < end + dayMs) {
    const events = logs.where('time', '>=', Timestamp.fromMillis(Math.max(start, active)))
      .where('time', '<', Timestamp.fromMillis(end + dayMs));
    for await (const snapshot of events.stream()) {
      const { time, kind, position } = snapshot.data();
      if (!Object.hasOwn(totals, kind) || !Object.hasOwn(byPosition, position)) continue;
      const date = days.get(seoulDate.format(time.toMillis()));
      if (!date?.collected) continue;
      date[kind]++;
      byPosition[position][kind]++;
      totals[kind]++;
    }
  }
  return { startedAt: active, totals, days: [...days.values()], positions: Object.values(byPosition) };
}

function norm(value) {
  return String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function timestamp(value) {
  if (!value) return null;
  return value.toMillis?.() ?? (Date.parse(value) || null);
}

function sheetsTime(cell) {
  const serial = cell?.effectiveValue?.numberValue;
  if (serial > 40000 && serial < 70000) return Math.round(Date.UTC(1899, 11, 30) + serial * dayMs - 9 * 3600000);
  const s = cell?.formattedValue?.trim() || '';
  const date = /^(\d{4})[./-]\s*(\d{1,2})[./-]\s*(\d{1,2})[.\sT]*(?:(오전|오후)\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (!date) return null;
  const [, y, m, d, meridiem, h, min, sec = '0'] = date;
  const hour = meridiem ? Number(h) % 12 + (meridiem === '오후' ? 12 : 0) : Number(h);
  return Date.UTC(+y, +m - 1, +d, hour - 9, +min, +sec);
}

function driveId(cell) {
  const link = cell?.hyperlink || cell?.formattedValue || '';
  const match = /^https:\/\/(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=)([A-Za-z0-9_-]{12,})(?:[/?&#]|$)/.exec(link);
  return match?.[1] || null;
}

async function readLegacy() {
  const client = await google.getClient();
  const params = {
    ranges: sheetRange,
    fields: 'sheets(properties(sheetId),data(startRow,rowData(values(formattedValue,effectiveValue(numberValue,boolValue),hyperlink))))',
  };
  const { data } = await client.request({
    url: 'https://sheets.googleapis.com/v4/spreadsheets/' + spreadsheetId, params,
  }).catch(() => { throw new RequestError(503, '원본 시트를 읽지 못했습니다. 서비스 계정 읽기 권한을 확인해 주세요.'); });
  const rows = data.sheets?.find(s => s.properties.sheetId === 300903727)?.data?.[0]?.rowData ?? [];
  const heading = rows[0]?.values ?? [];
  if (heading[4]?.formattedValue !== '성명' || heading[13]?.formattedValue !== '체크인' ||
      heading[16]?.formattedValue?.trim() !== '서명 url') {
    throw new RequestError(503, '원본 시트의 열 제목이 변경되어 가져오기를 중단했습니다.');
  }
  const records = [];
  let omitted = 0;
  for (const [i, row] of rows.slice(1).entries()) {
    const cell = row.values || [];
    const name = cell[4]?.formattedValue?.trim(), org = cell[3]?.formattedValue?.trim() || '';
    const checkin = cell[13]?.formattedValue?.trim() || '';
    const link = driveId(cell[16]);
    const hasScan = !!(link || cell[16]?.formattedValue?.trim());
    const phone = (cell[7]?.formattedValue || '').replace(/\D/g, '');
    const hasCheckin = !!checkin && !/^(false|0|-|미완료|미체크인|미참석|대기|미등록)$/i.test(checkin);
    if (!hasCheckin && !hasScan) continue;
    if (!name || phone.length < 4) {
      omitted++;
      continue;
    }
    const sourceKey = [cell[1]?.formattedValue || '', norm(name), norm(org), phone].join('\n');
    const key = createHash('sha256').update(sourceKey).digest('hex');
    records.push({ key, row: i + 2, name, org, checkin, scanAvailable: !!link, hasScan, checkedAt: sheetsTime(cell[13]), link });
  }
  return { records, omitted };
}

function scanBytes(bytes) {
  if (!bytes.length || bytes.length > maxScan) {
    throw new RequestError(400, '5 MB 이하의 PDF, PNG, JPG 파일을 선택해 주세요.');
  }
  if (bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) return 'application/pdf';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'image/jpeg';
  throw new RequestError(400, '5 MB 이하의 PDF, PNG, JPG 파일을 선택해 주세요.');
}

async function legacyScan(record) {
  if (!record?.link) throw new RequestError(400, '시트에 연결된 스캔 파일이 없습니다.');
  return driveScan(record.link);
}

async function driveScan(fileId) {
  const client = await google.getClient();
  const url = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId);
  try {
    const meta = await client.request({ url, params: { fields: 'size', supportsAllDrives: true } });
    if (!(Number(meta.data.size) > 0 && Number(meta.data.size) <= maxScan)) throw new Error();
    const file = await client.request({
      url, params: { alt: 'media', supportsAllDrives: true }, responseType: 'arraybuffer', maxContentLength: maxScan,
    });
    return Buffer.from(file.data);
  } catch {
    throw new RequestError(400, '스캔 파일을 읽을 수 없습니다. 관리자 화면에서 원본 파일을 직접 첨부해 주세요.');
  }
}

async function roster() {
  const [registered, confirmed, existingSignatures] = await Promise.all([
    people.get(), additions.get(), signatures.select('state', 'fileId', 'signatureSha256').get(),
  ]);
  const signed = new Set(existingSignatures.docs.filter(s => {
    const p = s.data();
    return p.state === 'pending' || !!(p.fileId || p.signatureSha256);
  }).map(s => s.id));
  const candidates = [], entries = new Map();
  for (const snap of registered.docs) {
    const p = snap.data();
    if (p.testOnly || !p.name) continue;
    const person = { id: snap.id, name: p.name, org: p.org || '',
      registration: p.onsiteRegistration ? '현장등록' : '사전등록', sourceRow: p.sourceRow || null };
    candidates.push(person);
    if (p.status !== 'complete') continue;
    entries.set('person-' + snap.id, { ...person, key: 'person-' + snap.id, system: true,
      at: timestamp(p.checkedInAt), signature: signed.has(snap.id) || p.signatureUrl ? '전자서명' : '서명 미확보' });
  }
  for (const snap of confirmed.docs) {
    const manual = snap.data();
    const system = entries.get(snap.id);
    entries.set(snap.id, {
      ...system, key: snap.id, personId: manual.personId,
      name: system?.name || manual.name, org: system?.org || manual.org,
      registration: system?.registration || manual.registration,
      at: system?.at ?? timestamp(manual.attendedAt) ?? timestamp(manual.confirmedAt),
      source: manual.legacyKey ? '원본 시트 확인' : '수기 참석 확인',
      reason: manual.reason, basis: manual.basis, signature: manual.scan ? '수기서명 스캔 첨부' : system?.signature || '서명 미확보',
      scan: !!manual.scan, confirmedBy: manual.confirmedBy, confirmedAt: timestamp(manual.confirmedAt),
    });
  }
  const koSort = (a, b) => a.name.localeCompare(b.name, 'ko') || a.org.localeCompare(b.org, 'ko');
  return { candidates: candidates.sort(koSort), entries: [...entries.values()].sort(koSort) };
}

async function saveAttendance(input, user) {
  const editKey = input.editKey || null;
  if (editKey && (typeof editKey !== 'string' || !/^(?:person-|sheet-|manual-)[a-zA-Z0-9_-]{1,100}$/.test(editKey))) {
    throw new RequestError(400, '수정할 참석 기록을 다시 선택해 주세요.');
  }
  const previousRecord = editKey ? (await additions.doc(editKey).get()).data() : null;
  if (editKey && !previousRecord) throw new RequestError(404, '수정할 참석 기록을 찾을 수 없습니다.');
  const personId = previousRecord ? previousRecord.personId : input.personId || null;
  if (personId && (typeof personId !== 'string' || !documentId.test(personId))) {
    throw new RequestError(400, '참가자를 다시 선택해 주세요.');
  }
  const reason = required(input.reason, 200, '참석 확인 사유를 입력해 주세요.');
  const basis = required(input.basis, 500, '참석 확인 근거를 입력해 주세요.');
  let legacy = null;
  if (input.legacyRow) {
    if (!Number.isSafeInteger(input.legacyRow) || !/^[a-f0-9]{64}$/.test(input.legacyKey || '')) {
      throw new RequestError(400, '원본 기록을 다시 선택해 주세요.');
    }
    const { records } = await readLegacy();
    legacy = records.find(row => row.row === input.legacyRow && row.key === input.legacyKey);
    if (!legacy) throw new RequestError(409, '원본 시트가 변경됐습니다. 미리보기를 다시 불러와 주세요.');
  }
  if (!editKey && !personId && !legacy && (typeof input.manualId !== 'string' || !uuid.test(input.manualId))) {
    throw new RequestError(400, '수기 기록 식별자가 잘못됐습니다.');
  }
  const key = editKey || (personId ? 'person-' + personId : legacy ? 'sheet-' + legacy.key : 'manual-' + input.manualId);
  const record = additions.doc(key);
  const history = record.collection('history').doc(
    typeof input.operationId === 'string' && uuid.test(input.operationId) ? input.operationId : undefined
  );
  const source = legacy ? db.collection('ax_attendance_source_links').doc(legacy.key) : null;
  if (input.scan !== undefined && (typeof input.scan !== 'string' ||
      input.scan.length > Math.ceil(maxScan / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(input.scan))) {
    throw new RequestError(400, '스캔 파일의 형식 또는 크기를 확인해 주세요.');
  }
  const bytes = input.useLegacyScan ? await legacyScan(legacy) :
    input.scan ? Buffer.from(input.scan, 'base64') : null;
  const mime = bytes ? scanBytes(bytes) : null;
  const chunks = bytes ? Math.ceil(bytes.length / chunkBytes) : 0;
  const file = bytes ? evidence.doc() : null;
  const manualName = personId ? '' : required(previousRecord?.name || legacy?.name || input.name, 120, '참석자 성명을 입력해 주세요.');
  const currentOrg = previousRecord ? previousRecord.org : legacy?.org || input.org;
  const manualOrg = !personId && currentOrg ?
    required(currentOrg, 200, '소속은 200자 이내로 입력해 주세요.') : '';
  await db.runTransaction(async tx => {
    const receipt = await tx.get(history);
    if (receipt.exists || receipt.data()) return;
    const previous = await tx.get(record);
    if (editKey && !previous.data()) throw new RequestError(404, '수정할 참석 기록을 찾을 수 없습니다.');
    const person = personId ? (await tx.get(people.doc(personId))).data() : null;
    const link = source ? (await tx.get(source)).data() : null;
    if (personId && (!person || person.testOnly || !person.name)) {
      throw new RequestError(404, '운영 등록 명단에서 참가자를 찾을 수 없습니다.');
    }
    if (link && link.key !== key) throw new RequestError(409, '이미 다른 참석 기록에 연결된 원본 행입니다.');
    const old = previous.data();
    if (old && !personId && !legacy && (old.name !== manualName || old.org !== manualOrg)) {
      throw new RequestError(409, '이미 사용된 수기 기록입니다.');
    }
    const scan = file ? { id: file.id, mime, chunks } : old?.scan ?? null;
    const data = {
      personId, name: person?.name || manualName, org: person?.org || manualOrg,
      registration: person ? (person.onsiteRegistration ? '현장등록' : '사전등록') : '명단 외 참석',
      reason, basis, confirmedBy: user.email, confirmedAt: FieldValue.serverTimestamp(),
      attendedAt: legacy?.checkedAt ? Timestamp.fromMillis(legacy.checkedAt) : old?.attendedAt ?? null,
      legacyKey: legacy?.key ?? old?.legacyKey ?? null, scan,
    };
    tx.set(record, data);
    // Keep a stable record of who approved each change and the evidence used at that time.
    tx.create(history, data);
    if (source && !link) tx.create(source, { key });
    if (file) {
      for (let i = 0; i < chunks; i++) {
        tx.create(file.collection('chunks').doc(String(i)), { bytes: bytes.subarray(i * chunkBytes, (i + 1) * chunkBytes) });
      }
    }
  });
  return { key };
}

async function exportRoster(res) {
  const { entries } = await roster();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '서울 AI 허브';
  const sheet = workbook.addWorksheet('참석자명부', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = [
    { header: '성명', width: 16 }, { header: '소속', width: 34 }, { header: '확인 경로', width: 38 },
    { header: '확인 시각 (한국시간)', width: 25 }, { header: '서명 상태', width: 22 },
    { header: '수기 확인 사유', width: 48 },
  ];
  for (const entry of entries) {
    const system = entry.system ? entry.registration + ' · 시스템 체크인' : '';
    sheet.addRow([entry.name, entry.org, [system, entry.source].filter(Boolean).join(' / '),
      entry.at ? seoulTime.format(entry.at) : '', entry.signature, entry.reason || '']);
  }
  sheet.autoFilter = 'A1:F1';
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF103D46' } };
  const buffer = await workbook.xlsx.writeBuffer();
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return res.send(Buffer.from(buffer));
}

exports.axAdmin = onRequest({ region, maxInstances: 4, timeoutSeconds: 60 }, async (req, res) => {
  res.set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff');
  try {
    const user = await authorized(req);
    const [action, id, extra] = route(req, '/ax-admin');
    if (extra) return res.sendStatus(404);
    if (req.method === 'GET') {
      if (action === 'analytics' && !id) return res.json(await getAnalytics(req.query));
      if (action === 'roster' && !id) return res.json(await roster());
      if (action === 'export' && !id) return await exportRoster(res);
      if (action === 'legacy' && !id) {
        const [{ records, omitted }, links] = await Promise.all([readLegacy(), db.collection('ax_attendance_source_links').get()]);
        const approved = new Set(links.docs.map(s => s.id));
        return res.json({ records: records.filter(row => !approved.has(row.key)).map(({ link, ...row }) => row), omitted });
      }
      if (action === 'legacy-scan' && !id) {
        const { records } = await readLegacy();
        const record = records.find(row => row.row === Number(req.query.row) && row.key === req.query.key);
        const bytes = await legacyScan(record);
        res.set('Content-Type', scanBytes(bytes));
        return res.send(bytes);
      }
      if (action === 'evidence' && /^[a-zA-Z0-9_-]{1,112}$/.test(id || '')) {
        const scan = (await additions.doc(id).get()).data()?.scan;
        if (!scan && id.startsWith('person-')) {
          const personId = id.slice('person-'.length);
          const [person, signature] = await db.getAll(people.doc(personId), signatures.doc(personId));
          const p = person.data(), s = signature.data();
          if (!p || p.testOnly || p.status !== 'complete') return res.sendStatus(404);
          const inline = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(s?.signature || '');
          const fileId = s?.fileId || driveId({ formattedValue: p.signatureUrl });
          const bytes = inline ? Buffer.from(inline[1], 'base64') : fileId ? await driveScan(fileId) : null;
          if (!bytes) return res.sendStatus(404);
          res.set('Content-Type', scanBytes(bytes));
          return res.send(bytes);
        }
        if (!scan) return res.sendStatus(404);
        const parts = await Promise.all(Array.from({ length: scan.chunks }, (_, i) =>
          evidence.doc(scan.id).collection('chunks').doc(String(i)).get()));
        const buffers = parts.map(part => part.data()?.bytes);
        if (buffers.some(part => !Buffer.isBuffer(part))) return res.sendStatus(404);
        res.set('Content-Type', scan.mime);
        return res.send(Buffer.concat(buffers));
      }
    }
    if (req.method === 'POST' && action === 'attendance' && !id) {
      if (!req.is('application/json') || !req.body || Array.isArray(req.body)) return res.sendStatus(400);
      return res.json(await saveAttendance(req.body, user));
    }
    return res.sendStatus(404);
  } catch (error) {
    if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
    console.error('AX admin request failed', error.code || error.name || 'unknown');
    return res.status(500).json({ error: '서버 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.' });
  }
});
