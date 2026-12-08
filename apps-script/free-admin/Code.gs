const AX_MASTER = 'master@example.org';
const AX_ORIGINAL = 'YOUR_SPREADSHEET_ID';
const AX_SOURCE_ID = 300903727;
const AX_ZONE = 'Asia/Seoul';
const AX_LIMIT = 2000;
const AX_FILE_MAX = 5 * 1024 * 1024;
const AX_POSITIONS = { header: '상단', closing: '하단' };

function doPost(event) {
  try {
    const text = event && event.postData && event.postData.contents;
    if (typeof text !== 'string' || text.length > 8192) throw new Error('요청 형식을 확인해 주세요.');
    const input = JSON.parse(text);
    if (input.action === 'event') {
      axTrack_(input);
      return axJson_({ ok: true });
    }
    axAuthorize_(input.token);
    let data;
    if (input.action === 'analytics') data = axAnalytics_(input);
    else if (input.action === 'legacy') {
      const review = axLegacy_();
      data = { ...review, records: review.records.map(({ fileId, ...record }) => record) };
    } else if (input.action === 'legacy-scan') {
      const row = axLegacy_().records.find(record => record.row === input.row && record.key === input.key);
      if (!row || !row.fileId) throw new Error('연결된 스캔이 없습니다. 파일을 직접 첨부해 주세요.');
      data = axFile_(DriveApp.getFileById(row.fileId));
    } else if (input.action === 'signed-file') {
      const folder = PropertiesService.getScriptProperties().getProperty('AX_ELECTRONIC_SIGNATURE_FOLDER_ID');
      if (!folder || typeof input.fileId !== 'string' || !/^[A-Za-z0-9_-]{12,}$/.test(input.fileId)) {
        throw new Error('전자서명 폴더 설정을 확인해 주세요.');
      }
      const file = DriveApp.getFileById(input.fileId);
      const parents = file.getParents();
      let allowed = false;
      while (parents.hasNext()) if (parents.next().getId() === folder) { allowed = true; break; }
      if (!allowed) throw new Error('운영 전자서명 파일을 찾을 수 없습니다.');
      data = axFile_(file);
    } else throw new Error('요청 경로를 확인해 주세요.');
    return axJson_({ ok: true, data });
  } catch (error) {
    return axJson_({ ok: false, error: '요청을 처리하지 못했습니다. 마스터 로그인과 스크립트 설정을 확인해 주세요.' });
  }
}

function axJson_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function axFile_(file) {
  if (file.getSize() > AX_FILE_MAX) throw new Error('5 MB 이하의 스캔을 직접 첨부해 주세요.');
  const mime = file.getMimeType();
  if (!['image/jpeg', 'image/png', 'application/pdf'].includes(mime)) {
    throw new Error('PDF·PNG·JPG 파일을 직접 첨부해 주세요.');
  }
  return { mime, base64: Utilities.base64Encode(file.getBlob().getBytes()) };
}

function axAuthorize_(token) {
  if (typeof token !== 'string' || token.length > 6000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
    throw new Error('로그인 필요');
  }
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('AX_FIREBASE_API_KEY');
  const project = 'YOUR_FIREBASE_PROJECT_ID';
  if (!key) throw new Error('Firebase 설정 누락');
  const response = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' +
    encodeURIComponent(key), {
      method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: token }),
      muteHttpExceptions: true,
    });
  if (response.getResponseCode() !== 200) throw new Error('인증 실패');
  const account = JSON.parse(response.getContentText()).users?.[0];
  const claims = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(token.split('.')[1])).getDataAsString());
  if (!account || account.disabled || account.email !== AX_MASTER || account.emailVerified !== true ||
      account.localId !== claims.sub || claims.email !== AX_MASTER || claims.email_verified !== true ||
      claims.firebase?.sign_in_provider !== 'google.com' || claims.aud !== project ||
      claims.iss !== 'https://securetoken.google.com/' + project ||
      !Number.isFinite(claims.auth_time) || claims.auth_time < Number(account.validSince || 0)) {
    throw new Error('마스터 관리자만 접근 가능');
  }
}

function axTrackingStart_() {
  const value = PropertiesService.getScriptProperties().getProperty('AX_TRACKING_STARTED_AT');
  const ms = value && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

function axTrack_(input) {
  if (!['click', 'redirect'].includes(input.kind) || !Object.hasOwn(AX_POSITIONS, input.position)) return;
  const now = Date.now();
  const start = axTrackingStart_();
  if (start === null || now < start) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(350)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const day = Utilities.formatDate(new Date(now), AX_ZONE, 'yyyy-MM-dd');
    const count = JSON.parse(props.getProperty('AX_LOG_COUNT') || '{}');
    const used = count.day === day ? Number(count.used) || 0 : 0;
    if (used >= AX_LIMIT) return;
    props.setProperty('AX_LOG_COUNT', JSON.stringify({ day, used: used + 1 }));
    axLogSheet_().appendRow([new Date(now).toISOString(), input.kind, input.position, 'registration']);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function axLogSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('AX_ANALYTICS_SHEET_ID');
  if (!id || id === AX_ORIGINAL) throw new Error('별도 분석 장부가 필요합니다.');
  const sheet = SpreadsheetApp.openById(id).getSheetByName('신청 추적');
  if (!sheet) throw new Error('분석 장부에 신청 추적 탭이 없습니다.');
  return sheet;
}

function axDay_(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return NaN;
  const ms = Date.parse(value + 'T00:00:00+09:00');
  return Number.isFinite(ms) && Utilities.formatDate(new Date(ms), AX_ZONE, 'yyyy-MM-dd') === value ? ms : NaN;
}

function axAnalytics_(input) {
  const from = axDay_(input.from), to = axDay_(input.to), dayMs = 86400000;
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from || to - from >= 93 * dayMs) {
    throw new Error('조회 기간은 최대 93일입니다.');
  }
  const start = axTrackingStart_();
  const totals = { click: 0, redirect: 0 };
  const positions = {};
  Object.keys(AX_POSITIONS).forEach(key => { positions[key] = { label: AX_POSITIONS[key], click: 0, redirect: 0 }; });
  const days = new Map();
  for (let ms = from; ms <= to; ms += dayMs) {
    const date = Utilities.formatDate(new Date(ms), AX_ZONE, 'yyyy-MM-dd');
    days.set(date, { date, collected: start !== null && ms + dayMs > start && ms <= Date.now(), click: 0, redirect: 0 });
  }
  if (start !== null && Math.max(from, start) < to + dayMs) {
    const sheet = axLogSheet_();
    const endRow = sheet.getLastRow();
    if (endRow >= 2) {
      const entries = sheet.getRange(2, 1, endRow - 1, 3).getValues();
      for (const [at, kind, position] of entries) {
        if (!Object.hasOwn(totals, kind) || !Object.hasOwn(positions, position)) continue;
        const ms = at instanceof Date ? at.getTime() : Date.parse(at);
        if (!(ms >= start && ms >= from && ms < to + dayMs)) continue;
        const daily = days.get(Utilities.formatDate(new Date(ms), AX_ZONE, 'yyyy-MM-dd'));
        if (!daily?.collected) continue;
        daily[kind]++;
        positions[position][kind]++;
        totals[kind]++;
      }
    }
  }
  return { startedAt: start, totals, days: Array.from(days.values()), positions: Object.values(positions) };
}

function axLegacy_() {
  const sheet = SpreadsheetApp.openById(AX_ORIGINAL).getSheets().find(tab => tab.getSheetId() === AX_SOURCE_ID);
  if (!sheet) throw new Error('원본 시트 없음');
  const range = sheet.getRange(1, 1, sheet.getLastRow(), 17);
  const shown = range.getDisplayValues(), cells = range.getValues();
  const head = shown[0] || [];
  if (head[4] !== '성명' || head[13] !== '체크인' || head[16].trim() !== '서명 url') throw new Error('원본 열 구조 변경');
  if (shown.length <= 1) return { records: [], omitted: 0 };
  const links = sheet.getRange(2, 17, shown.length - 1, 1).getRichTextValues();
  let omitted = 0;
  const records = [];
  shown.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;
    const [org, name] = [row[3], row[4]].map(value => value.trim());
    const phone = row[7].replace(/\D/g, '');
    const checkin = row[13].trim();
    const hyperlink = links[index]?.[0]?.getLinkUrl() || row[16];
    const fileId = /^https:\/\/(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=)([A-Za-z0-9_-]{12,})(?:[/?&#]|$)/
      .exec(hyperlink)?.[1] || null;
    const hasScan = !!(hyperlink || cells[index + 1][16]?.valueType === SpreadsheetApp.ValueType.IMAGE);
    const hasCheckin = !!checkin && !/^(false|0|-|미완료|미체크인|미참석|대기|미등록)$/i.test(checkin);
    if (!hasCheckin && !hasScan) return;
    if (!name || phone.length < 4) { omitted++; return; }
    const source = [row[1], name.normalize('NFKC'), org.normalize('NFKC'), phone].join('\n');
    const key = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, source, Utilities.Charset.UTF_8)
      .map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
    const rawDate = cells[index + 1][13];
    const checkedAt = rawDate instanceof Date ? rawDate.getTime() : null;
    records.push({ key, row: rowNumber, name, org, checkin, scanAvailable: !!fileId, hasScan, checkedAt, fileId });
  });
  return { records, omitted };
}
