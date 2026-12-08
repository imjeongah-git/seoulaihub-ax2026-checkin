/**
 * Scanner-compatible bridge for the existing fabricated stage2_people records.
 * This path is selected by its dedicated URL and accepts only testOnly:true documents.
 * It does not ingest the registration sheet or enable real attendee issuance.
 */
const PQ_STAGE2_INDEX_='index';
const PQ_STAGE2_NAMES_={
 '시험참석자가':'0191',
 '시험참석자나':'0192',
 '시험참석자다':'0193'
};
function pqStage2Doc_(id){return 'projects/'+PQ_PROJECT_+'/databases/(default)/documents/stage2_people/'+id;}
function pqStage2Get_(id){return pqFetch_('/stage2_people/'+id);}
function pqStage2Result_(p,id){if(p.photoConsent!==true)pqFail_('CONSENT_REQUIRED');return {ok:true,...pqSurveyState_(p),name:p.name,org:p.org,category:p.category,token:'AX26TEST:'+id,photoConsent:p.photoConsent};}
function pqStage2Enabled_(){return pqProps_().getProperty('PQ_STAGE2_TEST_ENABLED')==='true';}
function pqStage2IndexKey_(name,last4){return pqHash_('stage2-test|'+pqNorm_(name)+'|'+pqNorm_(last4));}
function pqEnableStage2TestQr_(){
 if(Session.getEffectiveUser().getEmail().toLowerCase()!=='master@example.org')throw Error('회사 관리자 계정만 실행할 수 있습니다.');
 if(pqProps_().getProperty('PQ_STAGE2_TEST_INDEX_READY')!=='true')throw Error('시험 명단 색인을 먼저 생성해 주세요.');
 pqProps_().setProperty('PQ_STAGE2_TEST_ENABLED','true');return '가짜 체크인 명단 QR 연동을 켰습니다.';
}
function pqDisableStage2TestQr_(){
 if(Session.getEffectiveUser().getEmail().toLowerCase()!=='master@example.org')throw Error('회사 관리자 계정만 실행할 수 있습니다.');
 pqProps_().setProperty('PQ_STAGE2_TEST_ENABLED','false');return '가짜 체크인 명단 QR 연동을 껐습니다.';
}

/** Run manually as the project owner after setupStage2_ has created fake records.
 * The query is server-side and retains only the three hard-coded fake test identities.
 * It indexes only hard-coded fake identities; real roster paths are never queried.
 */
function pqSetupStage2TestIndexes_(){
 if(Session.getEffectiveUser().getEmail().toLowerCase()!=='master@example.org')throw Error('회사 관리자 계정만 실행할 수 있습니다.');
 if(!pqProps_().getProperty('PQ_SECRET'))pqProps_().setProperty('PQ_SECRET',pqRandom_()+pqRandom_());
 const found=pqFetch_(':runQuery','post',{structuredQuery:{from:[{collectionId:'stage2_people'}],where:{fieldFilter:{field:{fieldPath:'testOnly'},op:'EQUAL',value:{booleanValue:true}}},limit:100}})||[];
 const byKey={};let matched=0;
 found.filter(x=>x.document).forEach(x=>{
  const id=x.document.name.split('/').pop(),p=pqData_(x.document),normalized=pqNorm_(p.name||''),last4=PQ_STAGE2_NAMES_[normalized];
  if(p.testOnly!==true||!last4||!/^[a-f0-9]{32}$/.test(id))return;
  const key=pqStage2IndexKey_(p.name,last4);if(!byKey[key])byKey[key]=[];byKey[key].push(id);matched++;
 });
 if(matched<1)throw Error('체크인 시험 명단에서 가짜 참석자를 확인하지 못했습니다. 공개 경로는 변경하지 않았습니다.');
 Object.keys(byKey).forEach(key=>{
  const ids=byKey[key],existing=pqGet_(PQ_STAGE2_INDEX_,key),fields={count:ids.length,testOnly:true};
  if(ids.length===1)fields.personId=ids[0];
  if(existing){const patch={name:existing.name,fields:pqFields_(fields)};pqFetch_('/qr_preview_index/'+key+'?updateMask.fieldPaths='+Object.keys(fields).map(encodeURIComponent).join('&')+'&currentDocument.updateTime='+encodeURIComponent(existing.updateTime),'patch',patch);}
  else pqFetch_(':commit','post',{writes:[{update:{name:pqDoc_(PQ_STAGE2_INDEX_,key),fields:pqFields_(fields)},currentDocument:{exists:false}}]});
 });
 pqProps_().setProperty('PQ_STAGE2_TEST_INDEX_READY','true');
 pqProps_().setProperty('PQ_STAGE2_TEST_ENABLED','false');
 return '가짜 체크인 명단 색인 완료.';
}

function pqStage2Lookup_(input){
 if(typeof input.name!=='string'||input.name.length>80||typeof input.last4!=='string'||input.last4.length>12)pqFail_('NOT_UNIQUE');
 const name=pqNorm_(input.name),last4=pqNorm_(input.last4);if(!name||!/^[0-9]{4}$/.test(last4))pqFail_('NOT_UNIQUE');
 const key=pqStage2IndexKey_(name,last4);pqIdentityBudget_(key);const index=pqGet_(PQ_STAGE2_INDEX_,key);
 if(!index)pqFail_('NOT_UNIQUE');const hit=pqData_(index);if(hit.testOnly!==true||hit.count!==1||!/^[a-f0-9]{32}$/.test(hit.personId||''))pqFail_('NOT_UNIQUE');
 const doc=pqStage2Get_(hit.personId);if(!doc)pqFail_('NOT_UNIQUE');const p=pqData_(doc);if(p.testOnly!==true)pqFail_('NOT_UNIQUE');
 const session=pqRandom_()+pqRandom_();CacheService.getScriptCache().put('pq-session-'+session,JSON.stringify({id:hit.personId,mode:'stage2-test',expires:Date.now()+600000}),600);
 return {ok:true,...pqSurveyState_(p),session,name:p.name,org:p.org,category:p.category,issued:p.photoConsent===true?pqStage2Result_(p,hit.personId):null};
}

function pqStage2Issue_(input,session){
 const doc=pqStage2Get_(session.id);if(!doc)pqFail_('EXPIRED');const p=pqData_(doc);if(p.testOnly!==true||p.status==='complete')pqFail_('EXPIRED');
 if(typeof p.photoConsent==='boolean')return pqStage2Result_(p,session.id);
 const issuedAt=new Date().toISOString(),patch={photoConsent:input.photoConsent,qrIssuedAt:issuedAt,qrConsentVersion:PQ_VERSION_};
 pqFetch_(':commit','post',{writes:[
  {update:{name:doc.name,fields:pqFields_(patch)},updateMask:{fieldPaths:Object.keys(patch)},currentDocument:{updateTime:doc.updateTime}},
  {update:{name:pqDoc_('stage2_qr_outbox',session.id),fields:pqFields_({state:'pending',personId:session.id,photoConsent:input.photoConsent,issuedAt,testOnly:true})},currentDocument:{exists:false}}
 ]});
 return pqStage2Result_({...p,...patch},session.id);
}

function pqStage2Request_(input){
 if(!pqStage2Enabled_()||pqProps_().getProperty('PQ_STAGE2_TEST_INDEX_READY')!=='true')pqFail_('CLOSED');
 if(input.action==='lookup')return pqStage2Lookup_(input);
 if(input.action==='issue'){
  if(typeof input.session!=='string'||!/^[a-f0-9]{64}$/.test(input.session)||typeof input.photoConsent!=='boolean')pqFail_('EXPIRED');
  const raw=CacheService.getScriptCache().get('pq-session-'+input.session);if(!raw)pqFail_('EXPIRED');const session=JSON.parse(raw);
  if(session.mode!=='stage2-test'||session.expires<Date.now())pqFail_('EXPIRED');
  return pqStage2Issue_(input,session);
 }
 pqFail_('NOT_UNIQUE');
}

// Production attendee QR path. No roster is read before the frozen-roster
// cutoff and a separate owner approval. Importing never edits the response tab.
const PQ_PROD_SHEET_ID_='YOUR_SPREADSHEET_ID';
const PQ_PROD_SHEET_NAME_='설문지 응답 시트1';
const PQ_PROD_CUTOFF_='2026-11-16T03:00:00.000Z';
const PQ_PROD_END_='2026-11-20T09:00:00.000Z';
const PQ_PROD_VERSION_='AX26-roster-2026-11-16T1200+09:00';
const PQ_PROD_INDEX_='stage2_qr_index';
const PQ_PROD_OUTBOX_='stage2_qr_outbox';

function pqProductionIndexKey_(name,last4){return pqHash_('production|'+pqNorm_(name)+'|'+pqNorm_(last4));}
function pqProductionDoc_(collection,id){return 'projects/'+PQ_PROJECT_+'/databases/(default)/documents/'+collection+'/'+id;}
function pqProductionResult_(p,id){if(p.photoConsent!==true)pqFail_('CONSENT_REQUIRED');return {ok:true,...pqSurveyState_(p),name:p.name,org:p.org,category:p.category,token:'AX26:'+id,photoConsent:p.photoConsent};}
function pqProductionRequest_(input){
 const props=pqProps_();
 if(Date.now()>Date.parse(PQ_PROD_END_)){props.setProperty('PQ_PRODUCTION_ENABLED','false');pqFail_('CLOSED');}
 if(props.getProperty('PQ_PRODUCTION_ENABLED')!=='true'||props.getProperty('PQ_PRODUCTION_INDEX_READY')!=='true'||props.getProperty('PQ_PRODUCTION_ROSTER_VERSION')!==PQ_PROD_VERSION_)pqFail_('CLOSED');
 if(input.action==='lookup')return pqProductionLookup_(input);
 if(input.action==='issue')return pqProductionIssue_(input);
 pqFail_('NOT_UNIQUE');
}
function pqProductionLookup_(input){
 if(typeof input.name!=='string'||input.name.length>80||typeof input.last4!=='string'||input.last4.length>12)pqFail_('NOT_UNIQUE');
 const name=pqNorm_(input.name),last4=pqNorm_(input.last4);if(!name||!/^[0-9]{4}$/.test(last4))pqFail_('NOT_UNIQUE');
 const key=pqProductionIndexKey_(name,last4);pqIdentityBudget_('production-v2|'+key);const index=pqFetch_('/'+PQ_PROD_INDEX_+'/'+key);
 if(!index)pqFail_('NOT_UNIQUE');const hit=pqData_(index);
 if(hit.count!==1||hit.testOnly!==false||!/^[a-f0-9]{32}$/.test(hit.personId||''))pqFail_('NOT_UNIQUE');
 const doc=pqStage2Get_(hit.personId);if(!doc)pqFail_('NOT_UNIQUE');const p=pqData_(doc);
 if(p.testOnly!==false||p.qrEligible!==true||p.qrRosterVersion!==PQ_PROD_VERSION_)pqFail_('NOT_UNIQUE');
 CacheService.getScriptCache().remove('pq-rate-production-v2|'+key);
 const session=pqRandom_()+pqRandom_();CacheService.getScriptCache().put('pq-session-'+session,JSON.stringify({id:hit.personId,mode:'production',rosterVersion:PQ_PROD_VERSION_,expires:Date.now()+600000}),600);
 return {ok:true,...pqSurveyState_(p),session,name:p.name,org:p.org,category:p.category,issued:p.photoConsent===true&&typeof p.qrIssuedAt==='string'?pqProductionResult_(p,hit.personId):null,consentLocked:typeof p.photoConsent==='boolean'&&!p.qrIssuedAt,savedConsent:typeof p.photoConsent==='boolean'?p.photoConsent:null};
}
function pqProductionIssue_(input){
 if(typeof input.session!=='string'||!/^[a-f0-9]{64}$/.test(input.session)||typeof input.photoConsent!=='boolean')pqFail_('EXPIRED');
 const raw=CacheService.getScriptCache().get('pq-session-'+input.session);if(!raw)pqFail_('EXPIRED');const session=JSON.parse(raw);
 if(session.mode!=='production'||session.rosterVersion!==PQ_PROD_VERSION_||session.expires<Date.now())pqFail_('EXPIRED');
 const doc=pqStage2Get_(session.id);if(!doc)pqFail_('EXPIRED');const p=pqData_(doc);
 if(p.testOnly!==false||p.qrEligible!==true||p.qrRosterVersion!==PQ_PROD_VERSION_)pqFail_('EXPIRED');
 if(typeof p.photoConsent==='boolean'&&p.photoConsent!==input.photoConsent)pqFail_('CONSENT_LOCKED');
 if(typeof p.qrIssuedAt==='string')return pqProductionResult_(p,session.id);
 const issuedAt=new Date().toISOString(),photoConsent=typeof p.photoConsent==='boolean'?p.photoConsent:input.photoConsent;
 const patch={photoConsent,qrIssuedAt:issuedAt,qrConsentVersion:PQ_VERSION_,...(p.sourceLinked?{sheetSyncPending:true}:{})};
 const outbox={state:'pending',personId:session.id,photoConsent,issuedAt,sourceFingerprint:p.qrSourceFingerprint,rosterVersion:PQ_PROD_VERSION_,testOnly:false};
 pqFetch_(':commit','post',{writes:[
  {update:{name:doc.name,fields:pqFields_(patch)},updateMask:{fieldPaths:Object.keys(patch)},currentDocument:{updateTime:doc.updateTime}},
  {update:{name:pqProductionDoc_(PQ_PROD_OUTBOX_,session.id),fields:pqFields_(outbox)},currentDocument:{exists:false}}
 ]});
 try{if(!p.sourceLinked)pqSyncProductionIssue_(session.id);}catch(e){console.error('QR issuance sheet sync remains pending: '+e.message);}
 return pqProductionResult_({...p,...patch},session.id);
}

function pqRequireOwner_(){if(String(Session.getEffectiveUser().getEmail()||'').toLowerCase()!=='master@example.org')throw new Error('master@example.org 계정으로 실행하세요.');}
function pqCellKey_(v){if(v instanceof Date)return Utilities.formatDate(v,'UTC',"yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");return String(v===null||v===undefined?'':v).normalize('NFKC').trim();}
function pqRosterSourceFingerprint_(values){return pqHash_('source|'+JSON.stringify(values.map(pqCellKey_)));}
function pqRosterIdentity_(timestamp,name,org){return pqHash_('attendee|'+timestamp+'|'+pqNorm_(name)+'|'+pqNorm_(org)).slice(0,32);}
function pqCellTimestamp_(v){if(v instanceof Date)return v.getTime();const n=Date.parse(String(v));return Number.isFinite(n)?n:NaN;}
function pqPhotoConsentValue_(v){const x=String(v===null||v===undefined?'':v).normalize('NFKC').trim().toLowerCase();if(!x)return null;if(['비동의','동의하지 않습니다','아니오','아니요','false','0'].includes(x))return false;if(['동의','동의합니다','예','네','true','1'].includes(x))return true;return null;}
function pqCategoryFromRoster_(program,classification){return String(classification||'').normalize('NFKC').trim();}

/** Run after the Nov 16 noon KST freeze. This action arms a separate one-time
 * import; neither deployment nor preview setup arms it. It reads only columns
 * needed for identity, lookup, category and existing K/L state, never email.
 */
function pqApproveFrozenRosterImport_(){
 pqRequireOwner_();if(Date.now()<Date.parse(PQ_PROD_CUTOFF_))throw new Error('확정 명단 수입은 2026-11-16 12:00 KST 이후에만 승인할 수 있습니다.');
 const p=pqProps_();if(p.getProperty('PQ_PRODUCTION_IMPORT_COMPLETE')==='true')throw new Error('이미 확정 명단을 수입했습니다. 재수입은 허용되지 않습니다.');
 p.setProperty('PQ_PRODUCTION_IMPORT_APPROVED','true');return '확정 명단 1회 수입 승인됨';
}
function pqImportFrozenRoster_(){if(pqProps_().getProperty('DB_FINALIZED_AT'))throw Error('최종명단은 잠겨 있습니다. 명시적 갱신 절차를 실행하세요.');
 pqRequireOwner_();const props=pqProps_();if(Date.now()<Date.parse(PQ_PROD_CUTOFF_))throw new Error('확정 명단 수입 전입니다.');
 if(props.getProperty('PQ_PRODUCTION_IMPORT_APPROVED')!=='true')throw new Error('관리자 1회 수입 승인을 먼저 실행하세요.');
 if(props.getProperty('PQ_PRODUCTION_IMPORT_COMPLETE')==='true')throw new Error('확정 명단 재수입은 허용되지 않습니다.');
 if(props.getProperty('PQ_PRODUCTION_ENABLED')==='true')throw new Error('수입 중에는 QR 발급을 켤 수 없습니다.');
 if(!props.getProperty('PQ_SECRET'))throw new Error('서버 비밀키가 없습니다.');
 const ss=SpreadsheetApp.openById(PQ_PROD_SHEET_ID_),sheet=ss.getSheetByName(PQ_PROD_SHEET_NAME_);if(!sheet)throw new Error('확정 대상 응답 시트를 찾지 못했습니다.');
 const headers=sheet.getRange(1,1,1,12).getDisplayValues()[0].map(x=>String(x||'').trim());
 if(!/타임스탬프|timestamp/i.test(headers[0])||!/사업/.test(headers[1])||!/기업|기관/.test(headers[2])||!/성명|이름/.test(headers[3])||!/전화/.test(headers[6])||!/구분/.test(headers[9])||!/촬영/.test(headers[10])||!/QR/.test(headers[11]))throw new Error('원본 응답 시트의 A:D, G, J:L 머리글이 예상과 다릅니다. 아무 자료도 수입하지 않았습니다.');
 const last=sheet.getLastRow();if(last<2)throw new Error('수입할 신청 행이 없습니다.');
 // Disjoint reads avoid pulling email, position or free-text inquiry fields.
 const a=sheet.getRange(2,1,last-1,4).getValues(),g=sheet.getRange(2,7,last-1,1).getValues(),j=sheet.getRange(2,10,last-1,1).getValues(),kl=sheet.getRange(2,11,last-1,2).getValues();
 const people=[],byLookup={},ids=new Set(),cutoff=Date.parse(PQ_PROD_CUTOFF_);
 for(let i=0;i<a.length;i++){
  const rowNumber=i+2,ts=pqCellTimestamp_(a[i][0]),program=a[i][1],org=String(a[i][2]||'').trim(),name=String(a[i][3]||'').trim(),phone=String(g[i][0]||'').replace(/\D/g,'');
  if(!Number.isFinite(ts)||ts>cutoff||!name||phone.length<4)continue;
  const id=pqRosterIdentity_(pqCellKey_(a[i][0]),name,org);if(ids.has(id))throw new Error('같은 시간·이름·소속의 신청이 있어 안정 ID를 만들 수 없습니다. 행 '+rowNumber+' 확인 필요.');ids.add(id);
  const consent=pqPhotoConsentValue_(kl[i][0]),rawConsent=String(kl[i][0]||'').trim();if(rawConsent&&consent===null)throw new Error('촬영동의 열에 판독할 수 없는 기존 값이 있습니다. 행 '+rowNumber+' 확인 필요.');
  const issued=String(kl[i][1]||'').trim();const sourceFingerprint=pqRosterSourceFingerprint_([a[i][0],a[i][1],a[i][2],a[i][3],g[i][0],j[i][0]]);
  const p={id,name,org,program:String(program||''),category:pqCategoryFromRoster_(program,j[i][0]),photoConsent:consent,eligible:true,qrEligible:!issued,testOnly:false,qrRosterVersion:PQ_PROD_VERSION_,qrSourceFingerprint:sourceFingerprint,status:'waiting'};
  if(!p.qrEligible)p.qrExistingIssue=true;
  people.push({id,person:p,key:pqProductionIndexKey_(name,phone.slice(-4))});
  if(!byLookup[p.key])byLookup[p.key]=[];byLookup[p.key].push(id);
 }
 if(!people.length)throw new Error('확정 시각 이내의 유효한 참석자를 찾지 못했습니다.');
 const writes=[];
 people.forEach(x=>{const d=pqStage2Get_(x.id);if(d){const old=pqData_(d);if(old.testOnly!==false||old.qrRosterVersion!==PQ_PROD_VERSION_||old.qrSourceFingerprint!==x.person.qrSourceFingerprint||old.name!==x.person.name)throw new Error('기존 체크인 문서와 ID 충돌이 있습니다.');}else writes.push({update:{name:pqProductionDoc_('stage2_people',x.id),fields:pqFields_(x.person)},currentDocument:{exists:false}});});
 Object.keys(byLookup).forEach(key=>{const idsForKey=byLookup[key],fields={count:idsForKey.length,testOnly:false,rosterVersion:PQ_PROD_VERSION_};if(idsForKey.length===1)fields.personId=idsForKey[0];const old=pqFetch_('/'+PQ_PROD_INDEX_+'/'+key);if(old){const got=pqData_(old);if(got.testOnly!==false||got.rosterVersion!==PQ_PROD_VERSION_||got.count!==fields.count||got.personId!==fields.personId)throw new Error('조회 색인 충돌이 있습니다.');}else writes.push({update:{name:pqProductionDoc_(PQ_PROD_INDEX_,key),fields:pqFields_(fields)},currentDocument:{exists:false}});});
 for(let i=0;i<writes.length;i+=400)pqFetch_(':commit','post',{writes:writes.slice(i,i+400)});
 props.setProperty('PQ_PRODUCTION_ROSTER_VERSION',PQ_PROD_VERSION_);props.setProperty('PQ_PRODUCTION_INDEX_READY','true');props.setProperty('PQ_PRODUCTION_IMPORT_COMPLETE','true');
 return '확정 명단 '+people.length+'명 수입 완료. 중복 조회키 '+Object.values(byLookup).filter(x=>x.length>1).length+'개는 자동 발급 차단 상태입니다.';
}

function pqEnableProductionQr_(){
 pqRequireOwner_();const p=pqProps_();if(Date.now()<Date.parse(PQ_PROD_CUTOFF_)||Date.now()>Date.parse(PQ_PROD_END_)||p.getProperty('PQ_PRODUCTION_IMPORT_COMPLETE')!=='true'||p.getProperty('PQ_PRODUCTION_INDEX_READY')!=='true'||p.getProperty('PQ_PRODUCTION_ROSTER_VERSION')!==PQ_PROD_VERSION_)throw new Error('확정 명단 수입 완료 전에는 운영 QR을 켤 수 없습니다.');
 p.setProperty('PQ_PRODUCTION_ENABLED','true');const found=ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='pqSyncProductionOutbox_');if(!found)ScriptApp.newTrigger('pqSyncProductionOutbox_').timeBased().everyMinutes(1).create();return '운영 QR 발급과 1분 단위 시트 동기화를 시작했습니다.';
}
function pqDisableProductionQr_(){pqRequireOwner_();pqProps_().setProperty('PQ_PRODUCTION_ENABLED','false');ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='pqSyncProductionOutbox_').forEach(t=>ScriptApp.deleteTrigger(t));return '운영 QR 발급과 동기화를 중단했습니다.';}

function pqSyncProductionIssue_(id){
 const out=pqFetch_('/'+PQ_PROD_OUTBOX_+'/'+id);if(!out)return;const task=pqData_(out);if(task.state==='synced')return;if(task.testOnly!==false||task.rosterVersion!==PQ_PROD_VERSION_||!task.sourceFingerprint)throw new Error('QR 기록 대기 항목 검증 실패');
 const sheet=SpreadsheetApp.openById(PQ_PROD_SHEET_ID_).getSheetByName(PQ_PROD_SHEET_NAME_);if(!sheet)throw new Error('원본 응답 시트를 찾지 못했습니다.');const count=Math.max(0,sheet.getLastRow()-1);if(!count)throw new Error('응답 행이 없습니다.');
 const a=sheet.getRange(2,1,count,4).getValues(),g=sheet.getRange(2,7,count,1).getValues(),j=sheet.getRange(2,10,count,1).getValues(),matches=[];
 for(let i=0;i<count;i++)if(pqRosterSourceFingerprint_([a[i][0],a[i][1],a[i][2],a[i][3],g[i][0],j[i][0]])===task.sourceFingerprint)matches.push(i+2);
 if(matches.length!==1)throw new Error('원본 신청 행을 하나로 확인할 수 없습니다.');
 const row=matches[0],range=sheet.getRange(row,11,1,2),current=range.getValues()[0],expected=task.photoConsent?'동의':'비동의';const formulas=range.getFormulas()[0];if(formulas.some(Boolean))throw new Error('시트 K/L에 수식이 있어 값을 덮어쓰지 않았습니다.');
 const existingConsent=pqPhotoConsentValue_(current[0]);if(String(current[0]||'').trim()&&existingConsent!==task.photoConsent)throw new Error('시트의 기존 촬영동의와 저장된 선택이 다릅니다.');
 let existingTime=null;if(current[1] instanceof Date)existingTime=current[1].getTime();else if(String(current[1]||'').trim())existingTime=Date.parse(String(current[1]));
 const issuedTime=Date.parse(task.issuedAt);if(Number.isFinite(existingTime)&&Math.abs(existingTime-issuedTime)>1000)throw new Error('시트에 다른 QR 발급 시각이 이미 기록되어 있습니다.');
 range.setValues([[expected,new Date(issuedTime)]]);SpreadsheetApp.flush();const saved=range.getValues()[0];
 if(pqPhotoConsentValue_(saved[0])!==task.photoConsent||!(saved[1] instanceof Date)||Math.abs(saved[1].getTime()-issuedTime)>1000)throw new Error('K/L 기록 재확인에 실패했습니다.');
 pqFetch_(':commit','post',{writes:[{update:{name:out.name,fields:pqFields_({state:'synced',syncedAt:new Date().toISOString()})},updateMask:{fieldPaths:['state','syncedAt']},currentDocument:{updateTime:out.updateTime}}]});
}
function pqSyncProductionOutbox_(){
 pqRequireOwner_();const props=pqProps_();if(props.getProperty('PQ_PRODUCTION_IMPORT_COMPLETE')!=='true')throw new Error('확정 명단이 없습니다.');
 if(Date.now()>Date.parse(PQ_PROD_END_)+86400000){props.setProperty('PQ_PRODUCTION_ENABLED','false');ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='pqSyncProductionOutbox_').forEach(t=>ScriptApp.deleteTrigger(t));return;}
 const lock=LockService.getScriptLock();if(!lock.tryLock(10000))return;try{const pending=pqFetch_(':runQuery','post',{structuredQuery:{from:[{collectionId:PQ_PROD_OUTBOX_}],where:{fieldFilter:{field:{fieldPath:'state'},op:'EQUAL',value:{stringValue:'pending'}}},limit:25}})||[];const errors=[];pending.filter(x=>x.document).forEach(x=>{const id=x.document.name.split('/').pop();try{pqSyncProductionIssue_(id);}catch(e){errors.push(id+': '+e.message);}});if(errors.length)console.error('QR 시트 동기화 대기: '+errors.join(' | '));}finally{lock.releaseLock();}
}

/** Staff-only QR generation test; reads only Staff rows and never writes to the source sheet. */
const PQ_STAFF_QR_TEST_VERSION_='staff-qr-test-2026-11-03';
const PQ_STAFF_QR_TEST_INDEX_='staff_qr_test_index';
function pqStaffQrTestIndexKey_(name,last4){return pqHash_('staff-test|'+pqNorm_(name)+'|'+pqNorm_(last4));}
function pqStaffQrTestResult_(p,id){if(p.photoConsent!==true)pqFail_('CONSENT_REQUIRED');return {ok:true,...pqSurveyState_(p),name:p.name,org:p.org,category:'staff',token:'AX26TEST:'+id,photoConsent:p.photoConsent};}
function pqImportStaffQrTest_(){
 pqRequireOwner_();const props=pqProps_();
 if(props.getProperty('PQ_STAFF_QR_TEST_IMPORT_COMPLETE')==='true')throw new Error('Staff 시험 명단은 이미 가져왔습니다.');
 if(props.getProperty('PQ_STAFF_QR_TEST_ENABLED')==='true')throw new Error('시험 QR을 먼저 닫아 주세요.');
 if(!props.getProperty('PQ_SECRET'))throw new Error('서버 비밀키가 없습니다.');
 const sheet=SpreadsheetApp.openById(PQ_PROD_SHEET_ID_).getSheetByName(PQ_PROD_SHEET_NAME_);
 if(!sheet)throw new Error('설문지 응답 시트를 찾지 못했습니다.');
 const hb=String(sheet.getRange(1,2).getDisplayValue()||'').trim(),hc=String(sheet.getRange(1,3).getDisplayValue()||'').trim(),hd=String(sheet.getRange(1,4).getDisplayValue()||'').trim(),hg=String(sheet.getRange(1,7).getDisplayValue()||'').trim(),hk=String(sheet.getRange(1,11).getDisplayValue()||'').trim();
 if(!/사업/.test(hb)||!/기업|기관/.test(hc)||!/성명|이름/.test(hd)||!/전화/.test(hg)||!/촬영/.test(hk))throw new Error('Staff 시험에 필요한 B,C,D,G,K 머리글을 확인할 수 없습니다.');
 const last=sheet.getLastRow();if(last<2)throw new Error('Staff 시험 행이 없습니다.');
 // Read only B for row selection. Read identity, phone and existing consent only on rows exactly marked Staff.
 const groups=sheet.getRange(2,2,last-1,1).getDisplayValues(),rows=[];
 for(let i=0;i<groups.length;i++)if(String(groups[i][0]||'').normalize('NFKC').trim()==='Staff')rows.push(i+2);
 if(!rows.length)throw new Error('사업 구분이 Staff인 행이 없습니다.');
 const people=[];
 for(let i=0;i<rows.length;){
  const start=rows[i];let end=start;i++;
  while(i<rows.length&&rows[i]===end+1){end=rows[i];i++;}
  const n=end-start+1,cd=sheet.getRange(start,3,n,2).getDisplayValues(),g=sheet.getRange(start,7,n,1).getDisplayValues(),k=sheet.getRange(start,11,n,1).getDisplayValues();
  for(let j=0;j<n;j++){
   const row=start+j,name=String(cd[j][1]||'').normalize('NFKC').trim(),org=String(cd[j][0]||'').normalize('NFKC').trim(),phone=String(g[j][0]||'').replace(/\D/g,'');
   if(!name||phone.length<4)throw new Error('Staff 행 '+row+'에서 QR 조회 정보를 확인할 수 없습니다.');
   const raw=String(k[j][0]||'').normalize('NFKC').trim(),consent=pqPhotoConsentValue_(raw);
   if(raw&&consent===null)throw new Error('Staff 행 '+row+'의 기존 촬영동의 값을 판독할 수 없습니다.');
   const last4=phone.slice(-4),id=pqHash_('staff-test-id|'+row+'|'+pqNorm_(name)+'|'+pqNorm_(org)+'|'+last4).slice(0,32);
   people.push({row,id,name,org,last4,consent,key:pqStaffQrTestIndexKey_(name,last4)});
  }
 }
 const byKey={};people.forEach(x=>{if(!byKey[x.key])byKey[x.key]=[];byKey[x.key].push(x.id);});
 const writes=[];
 people.forEach(x=>{
  const oldDoc=pqStage2Get_(x.id),fields={name:x.name,org:x.org,category:'staff',eligible:true,testOnly:true,staffQrTestOnly:true,staffTestVersion:PQ_STAFF_QR_TEST_VERSION_,photoConsent:x.consent,status:'waiting'};
  if(oldDoc){const d=pqData_(oldDoc);if(d.testOnly!==true||d.staffQrTestOnly!==true||d.staffTestVersion!==PQ_STAFF_QR_TEST_VERSION_||d.name!==x.name||d.org!==x.org)throw new Error('기존 시험 문서와 충돌했습니다. 원본 행 '+x.row+' 확인 필요.');}
  else writes.push({update:{name:pqStage2Doc_(x.id),fields:pqFields_(fields)},currentDocument:{exists:false}});
 });
 Object.keys(byKey).forEach(key=>{
  const ids=byKey[key],fields={count:ids.length,testOnly:true,staffQrTestOnly:true,staffTestVersion:PQ_STAFF_QR_TEST_VERSION_};if(ids.length===1)fields.personId=ids[0];
  const old=pqGet_(PQ_STAFF_QR_TEST_INDEX_,key);
  if(old){const d=pqData_(old);if(d.testOnly!==true||d.staffQrTestOnly!==true||d.staffTestVersion!==PQ_STAFF_QR_TEST_VERSION_||d.count!==fields.count||d.personId!==fields.personId)throw new Error('Staff 조회 색인 충돌입니다. 원본은 변경하지 않았습니다.');}
  else writes.push({update:{name:pqDoc_(PQ_STAFF_QR_TEST_INDEX_,key),fields:pqFields_(fields)},currentDocument:{exists:false}});
 });
 if(writes.length)pqFetch_(':commit','post',{writes});
 props.setProperty('PQ_STAFF_QR_TEST_VERSION',PQ_STAFF_QR_TEST_VERSION_);
 props.setProperty('PQ_STAFF_QR_TEST_INDEX_READY','true');
 props.setProperty('PQ_STAFF_QR_TEST_IMPORT_COMPLETE','true');
 props.setProperty('PQ_STAFF_QR_TEST_ENABLED','false');
 return 'Staff 시험 대상 '+people.length+'명 준비 완료. 동명이인 조회키 '+Object.values(byKey).filter(x=>x.length>1).length+'개는 자동 발급 차단 상태입니다. 원본 시트에는 기록하지 않았습니다.';
}
function pqEnableStaffQrTest_(){
 pqRequireOwner_();const p=pqProps_();
 if(p.getProperty('PQ_STAFF_QR_TEST_IMPORT_COMPLETE')!=='true'||p.getProperty('PQ_STAFF_QR_TEST_INDEX_READY')!=='true'||p.getProperty('PQ_STAFF_QR_TEST_VERSION')!==PQ_STAFF_QR_TEST_VERSION_)throw new Error('Staff 시험 명단을 먼저 가져와 주세요.');
 p.setProperty('PQ_STAFF_QR_TEST_ENABLED','true');return 'Staff 전용 시험 QR 발급을 시작했습니다.';
}
function pqDisableStaffQrTest_(){pqRequireOwner_();pqProps_().setProperty('PQ_STAFF_QR_TEST_ENABLED','false');return 'Staff 전용 시험 QR 발급을 중단했습니다.';}
function pqStaffQrTestLookup_(input){
 if(typeof input.name!=='string'||input.name.length>80||typeof input.last4!=='string'||input.last4.length>12)pqFail_('NOT_UNIQUE');
 const name=pqNorm_(input.name),last4=pqNorm_(input.last4);if(!name||!/^[0-9]{4}$/.test(last4))pqFail_('NOT_UNIQUE');
 const key=pqStaffQrTestIndexKey_(name,last4);pqIdentityBudget_(key);const index=pqGet_(PQ_STAFF_QR_TEST_INDEX_,key);if(!index)pqFail_('NOT_UNIQUE');
 const hit=pqData_(index);if(hit.count!==1||hit.testOnly!==true||hit.staffQrTestOnly!==true||hit.staffTestVersion!==PQ_STAFF_QR_TEST_VERSION_||!/^[a-f0-9]{32}$/.test(hit.personId||''))pqFail_('NOT_UNIQUE');
 const doc=pqStage2Get_(hit.personId);if(!doc)pqFail_('NOT_UNIQUE');const p=pqData_(doc);
 if(p.testOnly!==true||p.staffQrTestOnly!==true||p.staffTestVersion!==PQ_STAFF_QR_TEST_VERSION_)pqFail_('NOT_UNIQUE');
 const session=pqRandom_()+pqRandom_();CacheService.getScriptCache().put('pq-session-'+session,JSON.stringify({id:hit.personId,mode:'staff-qr-test',expires:Date.now()+600000}),600);
 return {ok:true,...pqSurveyState_(p),session,name:p.name,org:p.org,category:'staff',issued:p.photoConsent===true?pqStaffQrTestResult_(p,hit.personId):null};
}
function pqStaffQrTestIssue_(input,session){
 const doc=pqStage2Get_(session.id);if(!doc)pqFail_('EXPIRED');const p=pqData_(doc);
 if(p.testOnly!==true||p.staffQrTestOnly!==true||p.staffTestVersion!==PQ_STAFF_QR_TEST_VERSION_)pqFail_('EXPIRED');
 if(p.photoConsent===true)return pqStaffQrTestResult_(p,session.id);
 const issuedAt=new Date().toISOString(),patch={photoConsent:input.photoConsent,qrIssuedAt:issuedAt,qrConsentVersion:PQ_VERSION_};
 pqFetch_(':commit','post',{writes:[
  {update:{name:doc.name,fields:pqFields_(patch)},updateMask:{fieldPaths:Object.keys(patch)},currentDocument:{updateTime:doc.updateTime}},
  {update:{name:pqProductionDoc_('stage2_staff_test_outbox',session.id),fields:pqFields_({state:'test-only',personId:session.id,photoConsent:input.photoConsent,issuedAt,testOnly:true,staffQrTestOnly:true,staffTestVersion:PQ_STAFF_QR_TEST_VERSION_})}}
 ]});
 return pqStaffQrTestResult_({...p,...patch},session.id);
}
function pqStaffQrTestRequest_(input){
 const props=pqProps_();if(props.getProperty('PQ_STAFF_QR_TEST_ENABLED')!=='true'||props.getProperty('PQ_STAFF_QR_TEST_INDEX_READY')!=='true'||props.getProperty('PQ_STAFF_QR_TEST_VERSION')!==PQ_STAFF_QR_TEST_VERSION_)pqFail_('CLOSED');
 if(input.action==='lookup')return pqStaffQrTestLookup_(input);
 if(input.action==='issue'){
  if(typeof input.session!=='string'||!/^[a-f0-9]{64}$/.test(input.session)||typeof input.photoConsent!=='boolean')pqFail_('EXPIRED');
  const raw=CacheService.getScriptCache().get('pq-session-'+input.session);if(!raw)pqFail_('EXPIRED');const session=JSON.parse(raw);
  if(session.mode!=='staff-qr-test'||session.expires<Date.now())pqFail_('EXPIRED');
  return pqStaffQrTestIssue_(input,session);
 }
 pqFail_('NOT_UNIQUE');
}
