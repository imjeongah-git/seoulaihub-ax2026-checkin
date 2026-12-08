import {
  Bytes, collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp, Timestamp,
} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js';
import { applyEventEndpoint } from './ax-free-config.js';
import { rosterWorkbook } from './ax-roster-xlsx.js';

const master = 'master@example.org';
const definitions = {
  people: 'stage2_people',
  signatures: 'stage2_outbox',
  manual: 'ax_attendance_confirmations',
  evidence: 'ax_attendance_evidence',
  source: 'ax_attendance_source_links',
};
const maxScan = 5 * 1024 * 1024;
const chunkLength = 640 * 1024;
const identifier = /^[a-zA-Z0-9_-]{1,100}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const json = (data) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
const binary = (chunks, type) => new Response(new Blob(chunks, { type }));

function millis(value) {
  return value?.toMillis?.() ?? (value ? Date.parse(value) || null : null);
}

function inputText(value, size, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > size) {
    throw new Error(label + ' 항목을 확인해 주세요.');
  }
  return value.trim();
}

async function script(action, user, signal, args = {}) {
  if (!applyEventEndpoint) throw new Error(action === 'analytics' ? '신청 추적 데이터 연결 준비 중입니다.' : '원본 시트 연결 준비 중입니다. 수기 서명은 파일로 첨부할 수 있습니다.');
  const token = await user.getIdToken();
  const response = await fetch(applyEventEndpoint, {
    method: 'POST', credentials: 'omit', signal,
    body: JSON.stringify({ ...args, action, token }),
  });
  if (!response.ok) throw new Error('Apps Script에 연결하지 못했습니다.');
  const result = await response.json();
  if (!result.ok) throw new Error(result.error || '요청을 처리하지 못했습니다.');
  return result.data;
}

function decodeScan(value) {
  if (!value || typeof value !== 'string' || value.length > Math.ceil(maxScan / 3) * 4) {
    throw new Error('5 MB 이하의 PDF·PNG·JPG 파일을 선택해 주세요.');
  }
  return Bytes.fromBase64String(value);
}

function scanMime(bytes) {
  const array = bytes.toUint8Array();
  if (array.length > maxScan) throw new Error('첨부 파일이 5 MB를 초과했습니다.');
  if ([37, 80, 68, 70, 45].every((byte, i) => array[i] === byte)) return 'application/pdf';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => array[i] === byte)) return 'image/png';
  if ([255, 216, 255].every((byte, i) => array[i] === byte)) return 'image/jpeg';
  throw new Error('PDF·PNG·JPG 파일을 선택해 주세요.');
}

async function roster(db) {
  const [registered, confirmations, signatures] = await Promise.all(
    [definitions.people, definitions.manual, definitions.signatures].map(name => getDocsFromServer(collection(db, name)))
  );
  const signed = new Set(signatures.docs.filter(snap => {
    const data = snap.data();
    return data.state === 'pending' || data.fileId || data.signatureSha256;
  }).map(snap => snap.id));
  const entries = new Map();
  const candidates = [];
  for (const snap of registered.docs) {
    const p = snap.data();
    if (p.testOnly || !p.name) continue;
    const person = {
      id: snap.id, name: p.name, org: p.org || '',
      registration: p.onsiteRegistration ? '현장등록' : '사전등록', sourceRow: p.sourceRow || null,
    };
    candidates.push(person);
    if (p.status !== 'complete') continue;
    const key = 'person-' + snap.id;
    entries.set(key, { ...person, key, system: true, at: millis(p.checkedInAt),
      signature: signed.has(snap.id) || p.signatureUrl ? '전자서명' : '서명 미확보' });
  }
  for (const snap of confirmations.docs) {
    const data = snap.data(), existing = entries.get(snap.id);
    entries.set(snap.id, {
      ...existing, key: snap.id, name: existing?.name || data.name, org: existing?.org || data.org,
      registration: existing?.registration || data.registration, personId: data.personId,
      at: existing?.at ?? millis(data.attendedAt) ?? millis(data.confirmedAt),
      source: data.legacyKey ? '원본 시트 확인' : '수기 참석 확인', reason: data.reason, basis: data.basis,
      signature: data.scan ? '수기서명 스캔 첨부' : existing?.signature || '서명 미확보',
      scan: !!data.scan, confirmedBy: data.confirmedBy, confirmedAt: millis(data.confirmedAt),
    });
  }
  const compare = (a, b) => a.name.localeCompare(b.name, 'ko') || a.org.localeCompare(b.org, 'ko');
  return { candidates: candidates.sort(compare), entries: Array.from(entries.values()).sort(compare) };
}

async function save(db, user, signal, input) {
  const reason = inputText(input.reason, 200, '확인 사유');
  const basis = inputText(input.basis, 500, '확인 근거');
  const editKey = input.editKey || null;
  if (editKey && !/^(?:person-|sheet-|manual-)[a-zA-Z0-9_-]{1,100}$/.test(editKey)) throw new Error('기록을 다시 선택해 주세요.');
  const previous = editKey ? (await getDocFromServer(doc(db, definitions.manual, editKey))).data() : null;
  if (editKey && !previous) throw new Error('수정할 기록을 찾을 수 없습니다.');
  const personId = previous ? previous.personId : input.personId || null;
  if (personId && !identifier.test(personId)) throw new Error('참가자를 다시 선택해 주세요.');
  let source = null;
  if (input.legacyRow) {
    const { records } = await script('legacy', user, signal);
    source = records.find(row => row.row === input.legacyRow && row.key === input.legacyKey);
    if (!source) throw new Error('원본 시트가 변경됐습니다. 미리보기를 다시 불러와 주세요.');
  }
  if (!editKey && !personId && !source && !uuid.test(input.manualId || '')) throw new Error('수기 기록 식별자를 확인해 주세요.');
  const key = editKey || (personId ? 'person-' + personId : source ? 'sheet-' + source.key : 'manual-' + input.manualId);
  const evidence = input.useLegacyScan ? await script('legacy-scan', user, signal, { row: source?.row, key: source?.key }) : null;
  const raw = input.scan || evidence?.base64;
  const scan = raw ? decodeScan(raw) : null;
  const type = scan ? scanMime(scan) : null;
  const chunks = [];
  if (scan) {
    const base64 = scan.toBase64();
    for (let i = 0; i < base64.length; i += chunkLength) {
      chunks.push(Bytes.fromBase64String(base64.slice(i, i + chunkLength)));
    }
  }
  signal.throwIfAborted();
  const record = doc(db, definitions.manual, key);
  const history = doc(collection(record, 'history'), uuid.test(input.operationId || '') ? input.operationId : crypto.randomUUID());
  const sourceLink = source ? doc(db, definitions.source, source.key) : null;
  const file = scan ? doc(collection(db, definitions.evidence)) : null;
  await runTransaction(db, async (tx) => {
    signal.throwIfAborted();
    const receipt = await tx.get(history);
    if (receipt.exists()) return;
    const prior = (await tx.get(record)).data();
    const person = personId ? (await tx.get(doc(db, definitions.people, personId))).data() : null;
    const linked = sourceLink ? (await tx.get(sourceLink)).data() : null;
    if (editKey && !prior) throw new Error('수정할 기록을 찾을 수 없습니다.');
    if (personId && (!person?.name || person.testOnly)) throw new Error('등록 명단에서 참가자를 찾을 수 없습니다.');
    if (linked && linked.key !== key) throw new Error('이미 다른 참석 기록에 연결된 원본 행입니다.');
    const name = person?.name || prior?.name || inputText(source?.name || input.name, 120, '성명');
    const org = person?.org ?? prior?.org ?? (source?.org || input.org || '').trim().slice(0, 200);
    const details = {
      personId, name, org, reason, basis,
      registration: person ? (person.onsiteRegistration ? '현장등록' : '사전등록') : '명단 외 참석',
      confirmedBy: user.email, confirmedAt: serverTimestamp(),
      attendedAt: source?.checkedAt ? Timestamp.fromMillis(source.checkedAt) : prior?.attendedAt ?? null,
      legacyKey: source?.key ?? prior?.legacyKey ?? null,
      scan: file ? { id: file.id, mime: type, chunks: chunks.length } : prior?.scan ?? null,
    };
    tx.set(record, details);
    tx.set(history, details);
    if (sourceLink && !linked) tx.set(sourceLink, { key });
    if (file) {
      chunks.forEach((bytes, index) => tx.set(doc(file, 'chunks', String(index)), { bytes }));
    }
  });
  return { key };
}

async function evidence(db, user, signal, key) {
  if (!/^[a-zA-Z0-9_-]{1,112}$/.test(key)) throw new Error('증빙 기록을 확인해 주세요.');
  const record = (await getDocFromServer(doc(db, definitions.manual, key))).data();
  if (record?.scan) {
    const { id, mime, chunks } = record.scan;
    const parts = await Promise.all(Array.from({ length: chunks }, (_, index) =>
      getDocFromServer(doc(db, definitions.evidence, id, 'chunks', String(index)))));
    if (parts.some(snapshot => !snapshot.exists())) throw new Error('첨부 파일이 손상되었거나 삭제되었습니다.');
    return binary(parts.map(snapshot => snapshot.data().bytes.toUint8Array()), mime);
  }
  if (key.startsWith('person-')) {
    const id = key.slice(7);
    const signature = (await getDocFromServer(doc(db, definitions.signatures, id))).data();
    const inline = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(signature?.signature || '');
    if (inline) return binary([decodeScan(inline[1]).toUint8Array()], 'image/png');
    if (signature?.fileId) {
      const file = await script('signed-file', user, signal, { fileId: signature.fileId });
      return binary([decodeScan(file.base64).toUint8Array()], file.mime);
    }
  }
  throw new Error('확인할 서명 파일이 없습니다.');
}

export async function freeAdminRequest(db, user, path, options) {
  const { signal } = options;
  if (!db || user?.email !== master || user.emailVerified !== true) throw new Error('마스터 관리자만 사용할 수 있습니다.');
  signal.throwIfAborted();
  const url = new URL(path, location.origin);
  const [action, key] = url.pathname.split('/').filter(Boolean);
  if (action === 'roster') return json(await roster(db));
  if (action === 'export') return new Response(rosterWorkbook((await roster(db)).entries));
  if (action === 'attendance') return json(await save(db, user, signal, JSON.parse(options.body)));
  if (action === 'evidence') return evidence(db, user, signal, key);
  if (action === 'analytics') return json(await script('analytics', user, signal, Object.fromEntries(url.searchParams)));
  if (action === 'legacy-scan') {
    const file = await script(action, user, signal, { row: Number(url.searchParams.get('row')), key: url.searchParams.get('key') });
    return binary([decodeScan(file.base64).toUint8Array()], file.mime);
  }
  if (action === 'legacy') {
    const [{ records, omitted }, imports] = await Promise.all([
      script(action, user, signal), getDocsFromServer(collection(db, definitions.source)),
    ]);
    const imported = new Set(imports.docs.map(snapshot => snapshot.id));
    return json({ records: records.filter(record => !imported.has(record.key)), omitted });
  }
  throw new Error('관리자 기능 경로를 확인해 주세요.');
}
