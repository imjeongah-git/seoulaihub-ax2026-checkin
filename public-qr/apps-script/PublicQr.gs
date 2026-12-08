/** Deployed QR API with an isolated preview and a release-gated production mode.
 * Existing Code.gs, check-in records and staff transactions remain separate.
 * Public API is publicQrRequest only; helpers end with _. */
const PQ_PROJECT_='YOUR_FIREBASE_PROJECT_ID';
const PQ_ROOT_='qr_preview_';
const PQ_VERSION_='2026-10-29-review-1';
function pqNorm_(s){return String(s).normalize('NFKC').replace(/[\s\-‐‑‒–—―]/g,'').toLowerCase();}
function pqFail_(code){throw new Error(code);}
function pqProps_(){return PropertiesService.getScriptProperties();}
function pqRandom_(){return Utilities.getUuid().replace(/-/g,'');}
function pqHash_(value){const secret=pqProps_().getProperty('PQ_SECRET');if(!secret)pqFail_('CLOSED');return Utilities.computeHmacSha256Signature(value,secret,Utilities.Charset.UTF_8).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');}
function pqKey_(name,last4){return pqHash_(pqNorm_(name)+'|'+pqNorm_(last4));}
function pqBudget_(){
 // Persistent global limits cannot be bypassed by clearing browser storage or CacheService eviction.
 const p=pqProps_(),now=Date.now(),old=JSON.parse(p.getProperty('PQ_BUDGET')||'{}');
 for(const [key,span,max] of [['minute',60000,360],['hour',3600000,2000],['day',86400000,5000]]){
  const bucket=Math.floor(now/span);if(old[key]?.bucket!==bucket)old[key]={bucket,n:0};
  if(old[key].n>=max)pqFail_('LIMIT');old[key].n++;
 }
 p.setProperty('PQ_BUDGET',JSON.stringify(old));
}
function pqIdentityBudget_(key){
 // Best effort per-identity limit; global budget above is durable. No IP available from google.script.run.
 const c=CacheService.getScriptCache(),k='pq-rate-'+key,n=Number(c.get(k)||0);if(n>=8)pqFail_('LIMIT');c.put(k,String(n+1),900);
}
function pqBase_(){return 'https://firestore.googleapis.com/v1/projects/'+PQ_PROJECT_+'/databases/(default)/documents';}
function pqFetch_(path,method,body){const r=UrlFetchApp.fetch(pqBase_()+path,{method:method||'get',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},contentType:'application/json',payload:body===undefined?undefined:JSON.stringify(body),muteHttpExceptions:true});if(r.getResponseCode()===404)return null;if(r.getResponseCode()<200||r.getResponseCode()>=300){let detail;try{detail=JSON.parse(r.getContentText()).error;}catch(e){}console.error('Firestore '+r.getResponseCode()+' '+(detail?.status||''));const error=new Error('RETRY');error.serverDetail=detail?.message||'';throw error;}return JSON.parse(r.getContentText());}
function pqFields_(data){const f={};Object.keys(data).forEach(k=>{const v=data[k];f[k]=v===null?{nullValue:null}:typeof v==='boolean'?{booleanValue:v}:typeof v==='number'?{integerValue:String(v)}:{stringValue:String(v)};});return f;}
function pqData_(doc){const p={};Object.keys(doc.fields||{}).forEach(k=>{const v=doc.fields[k];p[k]=v.timestampValue!==undefined?v.timestampValue:v.stringValue!==undefined?v.stringValue:v.booleanValue!==undefined?v.booleanValue:v.integerValue!==undefined?Number(v.integerValue):null;});return p;}
function pqDoc_(collection,id){return 'projects/'+PQ_PROJECT_+'/databases/(default)/documents/'+PQ_ROOT_+collection+'/'+id;}
function pqGet_(collection,id){return pqFetch_('/'+PQ_ROOT_+collection+'/'+id);}
function pqResult_(p,id){if(p.photoConsent!==true)pqFail_('CONSENT_REQUIRED');return {ok:true,name:p.name,org:p.org,category:p.category,token:'AX26PREVIEW:'+id,photoConsent:p.photoConsent};}
function publicQrRequest(input){
 const lock=LockService.getScriptLock();if(!lock.tryLock(2000))return {ok:false,code:'RETRY'};
 try{
  if(input&&input.action==='issue'&&input.photoConsent!==true)pqFail_('CONSENT_REQUIRED');
  const stage2Mode=input&&input.mode==='stage2-test';
  const productionMode=input&&input.mode==='production';
  const staffTestMode=input&&input.mode==='staff-test';
  if(!stage2Mode&&!productionMode&&!staffTestMode&&pqProps_().getProperty('PQ_PREVIEW_ENABLED')!=='true')pqFail_('CLOSED');
  if(productionMode&&pqProps_().getProperty('PQ_PRODUCTION_ENABLED')!=='true')pqFail_('CLOSED');
  pqBudget_();lock.releaseLock();
  if(!input||typeof input!=='object')pqFail_('NOT_UNIQUE');
  if(input.action==='decline')return lrDeclineRequest_(input);
  if(['status','surveyGet','survey'].includes(input.action))return pqSurveyRequest_(input);
  if(stage2Mode){
   if(typeof pqStage2Request_!=='function')pqFail_('CLOSED');
   if(pqProps_().getProperty('PQ_STAGE2_TEST_INDEX_READY')!=='true'){
    pqSetupStage2TestIndexes_();pqProps_().setProperty('PQ_STAGE2_TEST_ENABLED','true');
   }
   return pqStage2Request_(input);
  }
  if(staffTestMode){
   if(typeof pqStaffQrTestRequest_!=='function')pqFail_('CLOSED');
   return pqStaffQrTestRequest_(input);
  }
  if(input&&input.mode==='production'){
   if(typeof pqProductionRequest_!=='function')pqFail_('CLOSED');
   return pqProductionRequest_(input);
  }
  if(input.action==='lookup')return pqLookup_(input);
  if(input.action==='issue')return pqIssue_(input);
  pqFail_('NOT_UNIQUE');
 }catch(e){return {ok:false,code:['CLOSED','LIMIT','EXPIRED','NOT_UNIQUE','CONSENT_REQUIRED','SURVEY_NOT_OPEN','SURVEY_CLOSED','CHECKIN_REQUIRED','INVALID_SURVEY'].includes(e.message)?e.message:'RETRY'};}
 finally{lock.releaseLock();}
}
function pqLookup_(input){
 if(typeof input.name!=='string'||input.name.length>80||typeof input.last4!=='string'||input.last4.length>12)pqFail_('NOT_UNIQUE');
 const name=pqNorm_(input.name),last4=pqNorm_(input.last4);if(!name||!/^\d{4}$/.test(last4))pqFail_('NOT_UNIQUE');
 const key=pqKey_(name,last4);pqIdentityBudget_(key);
 const index=pqGet_('index',key);if(!index)pqFail_('NOT_UNIQUE');const hit=pqData_(index);
 // Index built from frozen roster: every collision must have count > 1; never select first match.
 if(hit.count!==1||!/^[a-f0-9]{32}$/.test(hit.personId||''))pqFail_('NOT_UNIQUE');
 const doc=pqGet_('people',hit.personId);if(!doc)pqFail_('NOT_UNIQUE');const p=pqData_(doc);
 if(p.testOnly!==true||p.eligible!==true)pqFail_('NOT_UNIQUE');
 const session=pqRandom_()+pqRandom_();CacheService.getScriptCache().put('pq-session-'+session,JSON.stringify({id:hit.personId,expires:Date.now()+600000}),600);
 return {ok:true,session,name:p.name,org:p.org,category:p.category,issued:p.photoConsent===true?pqResult_(p,hit.personId):null};
}
function pqIssue_(input){
 if(typeof input.session!=='string'||!/^[a-f0-9]{64}$/.test(input.session)||typeof input.photoConsent!=='boolean')pqFail_('EXPIRED');
 const raw=CacheService.getScriptCache().get('pq-session-'+input.session);if(!raw)pqFail_('EXPIRED');const session=JSON.parse(raw);if(session.expires<Date.now())pqFail_('EXPIRED');
 const doc=pqGet_('people',session.id);if(!doc)pqFail_('EXPIRED');const p=pqData_(doc);if(p.testOnly!==true||p.eligible!==true)pqFail_('EXPIRED');
 // First durable choice wins; replay and response loss return the SAME QR and persisted choice.
 // Later consent changes go through staff verification; this public endpoint cannot overwrite them.
 if(typeof p.photoConsent==='boolean')return pqResult_(p,session.id);
 const issuedAt=new Date().toISOString(),patch={photoConsent:input.photoConsent,consentVersion:PQ_VERSION_,issuedAt};
 pqFetch_(':commit','post',{writes:[
  {update:{name:doc.name,fields:pqFields_(patch)},updateMask:{fieldPaths:Object.keys(patch)},currentDocument:{updateTime:doc.updateTime}},
  {update:{name:pqDoc_('issuanceOutbox',session.id),fields:pqFields_({state:'pending',personId:session.id,photoConsent:input.photoConsent,consentVersion:PQ_VERSION_,issuedAt,testOnly:true})},currentDocument:{exists:false}}
 ]});
 return pqResult_({...p,...patch},session.id);
}
function pqPreviewPage_(mode){
 const selected=pqProps_().getProperty('LR_ENABLED')==='true'?'production':mode===true?'checkin-test':String(mode||'');
 const html=HtmlService.createHtmlOutputFromFile('PublicQrPage').getContent().replace('__PQ_MODE__',selected);
 return HtmlService.createHtmlOutput(html).setTitle('서울 AI 허브 · QR 발급').addMetaTag('viewport','width=device-width, initial-scale=1');
}
function pqSetupFakeData_(){
 if(Session.getEffectiveUser().getEmail().toLowerCase()!=='master@example.org')throw Error('회사 관리자 계정만 실행할 수 있습니다.');
 const props=pqProps_();if(!props.getProperty('PQ_SECRET'))props.setProperty('PQ_SECRET',pqRandom_()+pqRandom_());props.setProperty('PQ_PREVIEW_ENABLED','true');
 // Fixed fake identity, random stable token generated once. No live sheet is read or written.
 let id=props.getProperty('PQ_FAKE_ID');if(!id){id=pqRandom_();props.setProperty('PQ_FAKE_ID',id);}
 if(pqGet_('people',id))return;
 pqFetch_(':commit','post',{writes:[
  {update:{name:pqDoc_('people',id),fields:pqFields_({name:'시험 참석자',org:'시험 소속',category:'startup',eligible:true,testOnly:true,photoConsent:null,status:'waiting'})},currentDocument:{exists:false}},
  {update:{name:pqDoc_('index',pqKey_('시험 참석자','1234')),fields:pqFields_({count:1,personId:id})},currentDocument:{exists:false}},
  {update:{name:pqDoc_('index',pqKey_('중복 시험','1234')),fields:pqFields_({count:2})},currentDocument:{exists:false}}
 ]});
 // Enable only after authorized preview deployment; this function deliberately leaves CLOSED.
}
