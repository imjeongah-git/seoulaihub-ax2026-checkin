import { freeAdminRequest } from './ax-free-admin-data.js';

const byId = (id) => document.getElementById(id);
const value = (id) => byId(id).value;
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
const time = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'medium',
});
const oneDay = 86400000;
const dateLabel = (ms) => ms ? time.format(ms) : '—';
const normalized = (text) => String(text ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function option(label, key) {
  const node = element('option', label);
  node.value = key;
  return node;
}

function appendRow(table, columns) {
  const row = element('tr');
  for (const column of columns) {
    const cell = element('td');
    cell.append(column instanceof Node ? column : document.createTextNode(column ?? '—'));
    row.append(cell);
  }
  table.append(row);
}

function action(label, callback) {
  const node = element('button', label);
  node.type = 'button';
  node.className = 'button button-quiet';
  node.onclick = callback;
  return node;
}

function fileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });
}

export function buildAdmin(getUser, getDb) {
  let controller = new AbortController();
  let rosterData = null;
  let legacyRecord = null;
  let manualId = null;
  let editKey = null;
  let operationId = null;
  let evidenceUrl = null;
  let exportUrl = null;

  async function request(path, options = {}) {
    return freeAdminRequest(getDb(), getUser(), path, { ...options, signal: controller.signal });
  }

  async function perform(statusId, button, task) {
    const signal = controller.signal;
    if (button) button.disabled = true;
    byId(statusId).textContent = '처리 중…';
    try {
      const message = await task(signal);
      if (!signal.aborted) byId(statusId).textContent = message || '';
    } catch (error) {
      if (!signal.aborted) byId(statusId).textContent = error.message;
    } finally {
      if (button) button.disabled = false;
    }
  }

  function releasePreview() {
    if (evidenceUrl) URL.revokeObjectURL(evidenceUrl);
    evidenceUrl = null;
    byId('axEvidenceContent').replaceChildren();
    byId('axEvidenceDownload').removeAttribute('href');
  }

  function evidencePreview(path) {
    return perform('axRosterStatus', null, async (signal) => {
      const blob = await (await request(path)).blob();
      if (signal.aborted) return;
      releasePreview();
      evidenceUrl = URL.createObjectURL(blob);
      byId('axEvidenceDownload').href = evidenceUrl;
      const preview = element(blob.type === 'application/pdf' ? 'iframe' : 'img');
      preview.src = evidenceUrl;
      if (preview.tagName === 'IMG') preview.alt = '참석 서명 스캔';
      else {
        preview.title = '참석 서명 스캔 PDF';
        preview.setAttribute('sandbox', '');
      }
      byId('axEvidenceContent').append(preview);
      if (!byId('axEvidenceDialog').open) byId('axEvidenceDialog').showModal();
    });
  }

  byId('axEvidenceDialog').addEventListener('close', releasePreview);
  byId('axEvidenceClose').onclick = () => byId('axEvidenceDialog').close();

  function analytics() {
    return perform('axAnalyticsStatus', byId('axAnalyticsQuery'), async (signal) => {
      const criteria = new URLSearchParams({ from: value('axFrom'), to: value('axTo') });
      const report = await (await request('analytics?' + criteria)).json();
      if (signal.aborted) return;
      const daily = byId('axAnalyticsDays');
      const byPosition = byId('axAnalyticsPositions');
      daily.replaceChildren();
      byPosition.replaceChildren();
      for (const row of report.days) {
        appendRow(daily, [row.date, row.collected ? row.click : '미수집', row.collected ? row.redirect : '미수집']);
      }
      const anyCollected = report.days.some((row) => row.collected);
      for (const row of report.positions) {
        appendRow(byPosition, [row.label, anyCollected ? row.click : '미수집', anyCollected ? row.redirect : '미수집']);
      }
      for (const [kind, id] of [['click', 'axClickTotal'], ['redirect', 'axRedirectTotal']]) {
        byId(id).textContent = anyCollected ? report.totals[kind].toLocaleString('ko-KR') + '건' : '미수집';
      }
      byId('axTrackingStart').textContent = report.startedAt ?
        '수집 시작 ' + dateLabel(report.startedAt) + ' (한국시간)' : '수집 시작 시각이 설정되지 않았습니다.';
    });
  }

  byId('axAnalyticsForm').onsubmit = (event) => { event.preventDefault(); analytics(); };

  function candidateLabel(person) {
    return [person.name, person.org, person.registration, person.sourceRow ? person.sourceRow + '행' : '']
      .filter(Boolean).join(' · ');
  }

  function toggleManualFields() {
    const standalone = !value('axPerson') && !legacyRecord;
    byId('axManualIdentity').hidden = !standalone;
    byId('axName').required = standalone && !editKey;
  }

  function optionsForPeople(selected = value('axPerson')) {
    const search = normalized(value('axPeopleSearch'));
    const list = byId('axPerson');
    list.replaceChildren(option('등록 명단에 없음 · 별도 참석 기록', ''));
    for (const person of rosterData?.candidates || []) {
      const label = candidateLabel(person);
      if (person.id === selected || normalized(label).includes(search)) list.append(option(label, person.id));
    }
    list.value = selected && [...list.options].some((item) => item.value === selected) ? selected : '';
    toggleManualFields();
  }

  function clearAttendanceForm() {
    byId('axAttendanceForm').reset();
    byId('axLegacySelection').replaceChildren();
    byId('axLegacyScanLabel').hidden = true;
    legacyRecord = null;
    manualId = null;
    editKey = null;
    operationId = null;
    for (const id of ['axPerson', 'axPeopleSearch', 'axName', 'axOrg']) byId(id).disabled = false;
    optionsForPeople('');
  }

  byId('axPerson').onchange = toggleManualFields;
  byId('axPeopleSearch').oninput = () => optionsForPeople();
  byId('axAttendanceClear').onclick = clearAttendanceForm;
  byId('axScan').onchange = () => {
    if (byId('axScan').files.length) byId('axUseLegacyScan').checked = false;
  };
  byId('axUseLegacyScan').onchange = () => {
    if (byId('axUseLegacyScan').checked) byId('axScan').value = '';
  };

  async function updateRoster(signal) {
    const report = await (await request('roster')).json();
    if (signal.aborted) return '';
    rosterData = report;
    optionsForPeople();
    const table = byId('axRosterRows');
    table.replaceChildren();
    for (const entry of report.entries) {
      const path = [entry.system && entry.registration + ' · 시스템 체크인', entry.source].filter(Boolean).join(' / ');
      const signature = entry.scan || entry.signature === '전자서명'
        ? action(entry.signature, () => evidencePreview('evidence/' + encodeURIComponent(entry.key)))
        : entry.signature;
      let reason = entry.reason || '—';
      if (entry.confirmedBy) {
        reason = element('div');
        reason.append(element('p', entry.reason),
          action('수기 기록 수정', () => editAttendance(entry)));
      }
      appendRow(table, [entry.name, entry.org, path, dateLabel(entry.at), signature, reason]);
    }
    byId('axRosterCount').textContent = '참석 확인 ' + report.entries.length.toLocaleString('ko-KR') + '명';
    return '참석자명부를 불러왔습니다.';
  }

  function editAttendance(entry) {
    clearAttendanceForm();
    editKey = entry.key;
    byId('axName').value = entry.name;
    byId('axOrg').value = entry.org;
    byId('axReason').value = entry.reason;
    byId('axBasis').value = entry.basis;
    optionsForPeople(entry.personId || '');
    for (const id of ['axPerson', 'axPeopleSearch', 'axName', 'axOrg']) byId(id).disabled = true;
    byId('axLegacySelection').append(element('p',
      entry.name + ' · ' + entry.org + ' · ' + entry.confirmedBy + ' · ' + dateLabel(entry.confirmedAt)));
    byId('axReason').focus();
  }

  function openLegacyRecord(record) {
    if (!rosterData) {
      byId('axRosterStatus').textContent = '참석자명부를 먼저 불러와 주세요.';
      return;
    }
    clearAttendanceForm();
    legacyRecord = record;
    const matching = rosterData.candidates.filter((person) =>
      normalized(person.name) === normalized(record.name) && normalized(person.org) === normalized(record.org));
    optionsForPeople(matching.length === 1 ? matching[0].id : '');
    // Ambiguous names stay in the review form until the administrator makes a choice.
    byId('axUseLegacyScan').checked = record.scanAvailable;
    byId('axLegacyScanLabel').hidden = !record.scanAvailable;
    const summary = element('p', record.row + '행 · ' + record.name + ' · ' + record.org + ' · ' +
      (record.checkin || '체크인 시각 없음'));
    const hint = element('p', matching.length === 1 ? '일치 후보를 선택했습니다. 참석자 정보를 확인해 주세요.'
      : '등록 명단에서 참가자를 직접 선택하거나 명단 외 참석으로 확인해 주세요.');
    const scan = record.scanAvailable
      ? action('시트 스캔 미리보기', () => evidencePreview('legacy-scan?' + new URLSearchParams({
        row: record.row, key: record.key,
      })))
      : element('p', record.hasScan ? '시트에 서명 표시가 있습니다. 원본 스캔을 직접 첨부해 주세요.'
        : '시트에 연결된 서명 스캔이 없습니다.');
    byId('axLegacySelection').replaceChildren(summary, hint, scan);
    byId('axReason').value = '원본 시트 수기 기록 확인';
    byId('axBasis').value = '설문지 응답 시트1 ' + record.row + '행의 체크인 및 서명 항목 확인';
    byId('axPerson').focus();
  }

  async function updateLegacy(signal) {
    const { records, omitted } = await (await request('legacy')).json();
    if (signal.aborted) return '';
    const table = byId('axLegacyRows');
    table.replaceChildren();
    for (const record of records) {
      appendRow(table, [String(record.row), record.name, record.org, record.checkin || '—',
        record.hasScan ? '표시 있음' : '—', action('검토', () => openLegacyRecord(record))]);
    }
    byId('axLegacyTable').hidden = !records.length;
    return '확인 대기 ' + records.length.toLocaleString('ko-KR') + '건' +
      (omitted ? ' · 이름 또는 전화번호 누락으로 보류 ' + omitted.toLocaleString('ko-KR') + '건' : '');
  }

  byId('axRosterReload').onclick = () => perform('axRosterStatus', byId('axRosterReload'), updateRoster);
  byId('axLegacyLoad').onclick = () => perform('axLegacyStatus', byId('axLegacyLoad'), updateLegacy);

  byId('axAttendanceForm').onsubmit = (event) => {
    event.preventDefault();
    const legacy = legacyRecord;
    if (!manualId) manualId = crypto.randomUUID();
    if (!operationId) operationId = crypto.randomUUID();
    const body = {
      editKey, operationId,
      personId: value('axPerson') || null, manualId, name: value('axName'), org: value('axOrg'),
      reason: value('axReason'), basis: value('axBasis'), useLegacyScan: byId('axUseLegacyScan').checked,
      legacyRow: legacy?.row, legacyKey: legacy?.key,
    };
    const file = byId('axScan').files[0];
    if (legacy && !body.personId && !confirm('등록 명단 외 참석으로 별도 추가할까요? 기존 참가자라면 명단에서 선택할 수 있습니다.')) {
      return;
    }
    perform('axRosterStatus', byId('axAttendanceSave'), async (signal) => {
      if (file) {
        if (file.size > 5 * 1024 * 1024) throw new Error('5 MB 이하의 파일을 선택해 주세요.');
        body.scan = await fileBase64(file);
      }
      if (signal.aborted) return;
      await request('attendance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (signal.aborted) return;
      clearAttendanceForm();
      await updateRoster(signal);
      if (legacy) perform('axLegacyStatus', byId('axLegacyLoad'), updateLegacy);
      return '참석 확인을 저장했습니다.';
    });
  };

  byId('axRosterExport').onclick = () => perform('axRosterStatus', byId('axRosterExport'), async (signal) => {
    const file = await (await request('export')).blob();
    if (signal.aborted) return;
    if (exportUrl) URL.revokeObjectURL(exportUrl);
    exportUrl = URL.createObjectURL(file);
    const link = element('a');
    link.href = exportUrl;
    link.download = 'AX2026_참석자명부_' + day.format(Date.now()) + '.xlsx';
    link.click();
    return '참석자명부를 내려받았습니다.';
  });

  function reset() {
    controller.abort();
    controller = new AbortController();
    if (byId('axEvidenceDialog').open) byId('axEvidenceDialog').close();
    releasePreview();
    if (exportUrl) URL.revokeObjectURL(exportUrl);
    exportUrl = null;
    rosterData = null;
    clearAttendanceForm();
    for (const id of ['axAnalyticsDays', 'axAnalyticsPositions', 'axRosterRows', 'axLegacyRows',
      'axTrackingStart', 'axAnalyticsStatus', 'axRosterStatus', 'axLegacyStatus', 'axRosterCount',
      'axClickTotal', 'axRedirectTotal']) byId(id).replaceChildren();
    byId('axLegacyTable').hidden = true;
    byId('axFrom').value = day.format(Date.now() - 6 * oneDay);
    byId('axTo').value = day.format(Date.now());
  }

  reset();
  return {
    reset,
    opened(panel) {
      if (panel === 'axAnalytics') analytics();
      if (panel === 'axRoster') perform('axRosterStatus', byId('axRosterReload'), updateRoster);
    },
  };
}
