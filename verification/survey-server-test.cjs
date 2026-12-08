const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),crypto=require('crypto');
let now=Date.parse('2026-11-04T13:00:00+09:00');class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
const props=new Map([['PQ_STAGE2_TEST_ENABLED','true'],['PQ_STAFF_QR_TEST_ENABLED','true'],['PQ_PRODUCTION_ENABLED','true']]),cache=new Map(),docs=new Map();let revision=0,failAfterCommit=false;
const c=vm.createContext({Utilities:{Charset:{UTF_8:'utf8'}},Date:Clock,JSON,Error,String,Number,Array,Object,Set,console,PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null})},CacheService:{getScriptCache:()=>({get:k=>cache.get(k)||null})}});
for(const file of ['PublicQr.gs','Stage2QrIntegration.gs','Survey.gs'])vm.runInContext(fs.readFileSync('public-qr/apps-script/'+file,'utf8'),c);
const root='projects/YOUR_FIREBASE_PROJECT_ID/databases/(default)/documents/',id='a'.repeat(32),session='b'.repeat(64);
function stored(name,data){return {name:root+name,fields:c.pqFields_(data),updateTime:'v'+(++revision)};}
function seed(extra={}){docs.clear();docs.set('stage2_people/'+id,stored('stage2_people/'+id,{name:'가상 참석자',org:'가상 기관',category:'staff',photoConsent:true,testOnly:true,status:'complete',...extra}));cache.set('pq-session-'+session,JSON.stringify({id,mode:'stage2-test',expires:now+600000}));}
c.pqFetch_=(path,method,body)=>{if(path!==':commit')return docs.get(path.slice(1))||null;
 const next=new Map(docs);for(const w of body.writes){const key=w.update.name.slice(root.length),old=docs.get(key);if(w.currentDocument?.exists===false&&old)throw Error('exists');if(w.currentDocument?.updateTime&&old?.updateTime!==w.currentDocument.updateTime)throw Error('conflict');const values={...(old?c.pqData_(old):{}),...c.pqData_(w.update)},d=stored(key,values);for(const t of w.updateTransforms||[])d.fields[t.fieldPath]={timestampValue:new Clock().toISOString()};next.set(key,d);}docs.clear();next.forEach((v,k)=>docs.set(k,v));if(failAfterCommit){failAfterCommit=false;throw Error('response lost');}return {};};
const req=(action,extra={})=>c.pqSurveyRequest_({action,mode:'stage2-test',session,...extra});
const answers={q2:5,q3:[5,0,0],q4:[0,2],q5:[4,5],q6:[4],q6Other:'',q7:[0],q8:'좋았습니다.'};let count=0;function test(name,fn){fn();console.log('PASS '+name);count++;}
seed();test('test attendees can answer now',()=>assert.equal(req('status').surveyOpensAt,'2026-11-04T00:00:00+09:00'));
test('production opening remains November 17',()=>assert.equal(c.pqSurveyState_({testOnly:false}).surveyOpensAt,'2026-11-17T15:00:00+09:00'));
test('un-checked-in attendee denied',()=>{seed({status:'waiting'});assert.throws(()=>req('survey',{answers,requestId:'1'.repeat(32)}),/CHECKIN_REQUIRED/);});
test('non-consent denied',()=>{seed({photoConsent:false});assert.throws(()=>req('status'),/CONSENT_REQUIRED/);});
test('opening enforced on every submission',()=>{seed();props.set('PQ_SURVEY_TEST_OPENS_AT','2026-11-17T15:00:00+09:00');assert.throws(()=>req('survey',{answers,requestId:'1'.repeat(32)}),/SURVEY_NOT_OPEN/);props.delete('PQ_SURVEY_TEST_OPENS_AT');});
test('invalid checkbox choices denied',()=>assert.throws(()=>req('survey',{answers:{...answers,q4:[0,1,2]},requestId:'1'.repeat(32)}),/INVALID_SURVEY/));
test('exclusive none enforced',()=>assert.throws(()=>req('survey',{answers:{...answers,q6:[0,4]},requestId:'1'.repeat(32)}),/INVALID_SURVEY/));
let first;test('completion and outbox saved atomically',()=>{const r=req('survey',{answers,requestId:'1'.repeat(32)});assert.equal(r.surveyDone,true);first=r.surveyDoneAt;assert.equal(c.pqData_(docs.get('stage2_survey_outbox/'+id)).state,'pending');});
test('retry with same request ID is idempotent',()=>{req('survey',{answers,requestId:'1'.repeat(32)});assert.equal(c.pqData_(docs.get('stage2_survey_outbox/'+id)).revision,1);});
test('revision keeps original completion timestamp and one outbox',()=>{now+=1000;const r=req('survey',{answers:{...answers,q2:4},requestId:'2'.repeat(32)});assert.equal(r.surveyDoneAt,first);assert.equal(c.pqData_(docs.get('stage2_survey_outbox/'+id)).revision,2);assert.equal(docs.size,2);});
test('response loss retry does not create extra revision',()=>{failAfterCommit=true;assert.throws(()=>req('survey',{answers,requestId:'3'.repeat(32)}),/response lost/);req('survey',{answers,requestId:'3'.repeat(32)});assert.equal(c.pqData_(docs.get('stage2_survey_outbox/'+id)).revision,3);});
test('reopen returns own latest answers only',()=>{const r=req('surveyGet');assert.equal(r.answers.q2,5);assert.equal(r.surveyDone,true);assert.equal(r.name,undefined);});
test('expired session denied',()=>{cache.set('pq-session-'+session,JSON.stringify({id,mode:'stage2-test',expires:now-1}));assert.throws(()=>req('status'),/EXPIRED/);});
test('closing enforced',()=>{now=Date.parse('2026-11-20T18:00:01+09:00');seed();assert.throws(()=>req('survey',{answers,requestId:'4'.repeat(32)}),/SURVEY_CLOSED/);});
test('disabled path denied with valid session',()=>{seed();props.set('PQ_STAGE2_TEST_ENABLED','false');assert.throws(()=>req('status'),/CLOSED/);});

props.set('PQ_STAGE2_TEST_ENABLED','true');now=Date.parse('2026-11-04T13:00:00+09:00');seed();req('survey',{answers,requestId:'5'.repeat(32)});
let sheetRows=[];const sheet={getLastRow:()=>sheetRows.length,appendRow:r=>sheetRows.push(r.map(String)),getRange:(row,col,n,width)=>({getDisplayValues:()=>Array.from({length:n},(_,i)=>Array.from({length:width},(_,k)=>String(sheetRows[row-1+i]?.[col-1+k]??''))),getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:width},(_,k)=>sheetRows[row-1+i]?.[col-1+k]??'')),setNumberFormat(){return this;},setValues(v){v.forEach((r,i)=>sheetRows[row-1+i]=r.map(x=>String(x).replace(/^'(?=[=+@\-\t\r\n])/,'')));return this;}})};
c.SpreadsheetApp={flush(){}};
test('sheet sync marks synced only after readback',()=>{c.pqSyncSurveyOne_(id,sheet);assert.equal(sheetRows.length,2);assert.equal(c.pqData_(docs.get('stage2_survey_outbox/'+id)).state,'synced');});
test('edited answer updates same sheet row',()=>{req('survey',{answers:{...answers,q2:3,q8:'=TEST'},requestId:'6'.repeat(32)});c.pqSyncSurveyOne_(id,sheet);assert.equal(sheetRows.length,2);assert.equal(sheetRows[1][10],'3');assert.equal(sheetRows[1][20],'=TEST');});
test('failed readback keeps pending for retry',()=>{req('survey',{answers,requestId:'7'.repeat(32)});const original=sheet.getRange;sheet.getRange=(...args)=>{const r=original(...args),get=r.getDisplayValues;r.getDisplayValues=()=>args[0]===2?[['wrong']]:get();return r;};assert.throws(()=>c.pqSyncSurveyOne_(id,sheet),/재확인/);assert.equal(c.pqData_(docs.get('stage2_survey_outbox/'+id)).state,'pending');sheet.getRange=original;c.pqSyncSurveyOne_(id,sheet);assert.equal(sheetRows.length,2);});

console.log(JSON.stringify({passed:count,liveDatabaseChanged:false}));
