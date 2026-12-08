/* Shared questionnaire. Identity comes from the verified attendee session. */
(function(root){
const version='AX26-survey-v4-required-ratings';
const sessions=['2026 서울 AI 허브 AX 전환 성과 브리프','사례발표① AX 지원사업','사례발표② AX 오픈이노베이션','[패널토크] AX 프로젝트 협업 실무 포인트','[강연①] 스타트업 GPU 비용 절감 실전법','사례발표③ 고성능 컴퓨팅 인프라 지원사업','[강연②] 산학협력 연구 성과 소개 및 데모','사례발표④ AI Seoul Fellow','네트워킹 — 성과 전시 관람·자유교류'];
const targets=['AI 도입 수요기업·기관','AI 솔루션 공급기업(스타트업)','대학·연구자(산학 공동연구)','오늘 발표한 특정 기업·연구팀','없음'];
const programs=['AI 전환(AX) 지원사업','AX 오픈이노베이션','고성능 컴퓨팅 인프라 지원사업','AI Seoul Fellow','아직 정하지 않음 / 해당 없음'];
function validate(a){
 if(!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).some(k=>!['q2','q3','q4','q5','q6','q6Other','q7','q8'].includes(k)))throw Error('응답 형식을 확인해 주세요.');
 const score=(v,min)=>{if(v==null||v==='')throw Error('필수 만족도 문항을 선택해 주세요.');if(!Number.isInteger(v)||v<min||v>5)throw Error('점수 형식을 확인해 주세요.');return v;};
 const scores=(v,n,min)=>{if(v==null)throw Error('필수 만족도 문항을 선택해 주세요.');if(!Array.isArray(v)||v.length!==n)throw Error('응답 형식을 확인해 주세요.');return v.map(x=>score(x,min));};
 const choices=(v,max)=>{if(v==null)return [];if(!Array.isArray(v)||v.some(x=>!Number.isInteger(x)||x<0||x>max))throw Error('선택 형식을 확인해 주세요.');return [...new Set(v)];};
 const text=(v,max)=>{if(v==null)return '';if(typeof v!=='string'||v.length>max)throw Error('입력한 의견의 길이를 확인해 주세요.');return v;};
 return {q2:score(a.q2,1),q3:scores(a.q3,3,0),q4:choices(a.q4,8),q5:scores(a.q5,2,1),q6:choices(a.q6,4),q6Other:text(a.q6Other,200),q7:choices(a.q7,4),q8:text(a.q8,2000)};
}
function render(form,answers){
 form.replaceChildren();
 const add=(tag,text,parent=form)=>{const e=document.createElement(tag);e.textContent=text;parent.append(e);return e;};
 function group(title,required=false){const f=document.createElement('fieldset'),legend=add('legend',title,f);if(required){const mark=add('span',' (*필수)',legend);mark.className='survey-required';mark.style.color='#c42b28';}form.append(f);return f;}
 function rating(parent,key,label,na){const l=add('label',label,parent),s=document.createElement('select');s.name=key;s.required=true;[['','선택해 주세요'],[5,'5 매우 만족'],[4,'4 만족'],[3,'3 보통'],[2,'2 불만족'],[1,'1 매우 불만족'],...(na?[[0,'참여 안 함 / 해당 없음']]:[])].forEach(([value,text])=>{const o=document.createElement('option');o.value=value;o.textContent=text;s.append(o);});l.append(s);}
 function checks(title,key,values){const g=group(title);values.forEach((text,i)=>{const l=add('label','',g),c=document.createElement('input');c.type='checkbox';c.name=key;c.value=i;l.className='choice';l.append(c,document.createTextNode(' '+text));});return g;}
 rating(group('Q1. 오늘 성과공유회에 전반적으로 얼마나 만족하셨습니까?',true),'q2','전반 만족도',false);
 const g3=group('Q2. 각 프로그램에 대한 만족도를 선택해 주세요.',true);['1부 — 실증','2부 — 인프라·연구','네트워킹'].forEach((x,i)=>rating(g3,'q3_'+i,x,true));
 checks('Q3. 가장 유익했던 세션을 골라주세요. (선택)','q4',sessions);
 const g5=group('Q4. 행사 운영에 대한 만족도를 선택해 주세요.',true);['행사 시간 구성 및 진행','등록·안내 및 장소(3·4층 동선 포함)'].forEach((x,i)=>rating(g5,'q5_'+i,x,false));
 const g6=checks('Q5. 향후 협업·교류를 희망하는 대상이 있으신가요?','q6',targets);const other=add('input','',g6);other.name='q6Other';other.maxLength=200;other.placeholder='특정 기업·연구팀 이름';other.setAttribute('aria-label','협업 희망 기업·연구팀');
 checks('Q6. 내년에 참여하고 싶은 서울 AI 허브 사업을 골라주세요.','q7',programs);
 const g8=group('Q7. 행사나 서울 AI 허브 지원사업에 바라는 점 (선택)'),t=add('textarea','',g8);t.name='q8';t.maxLength=2000;t.rows=4;t.setAttribute('aria-label','자유의견');
 const b=add('button','답변 저장');b.type='submit';b.disabled=false;
 if(answers){for(const e of form.elements){if(e.type==='checkbox')e.checked=(answers[e.name]||[]).includes(Number(e.value));else if(/^q[35]_/.test(e.name)){const [k,i]=e.name.split('_');e.value=answers[k]?.[i]??'';}else if(e.name)e.value=answers[e.name]??'';}}
}
function collect(form){const d=new FormData(form),a={q2:d.get('q2')===''||d.get('q2')===null?null:Number(d.get('q2')),q3:[0,1,2].map(i=>d.get('q3_'+i)===''||d.get('q3_'+i)===null?null:Number(d.get('q3_'+i))),q4:d.getAll('q4').map(Number),q5:[0,1].map(i=>d.get('q5_'+i)===''||d.get('q5_'+i)===null?null:Number(d.get('q5_'+i))),q6:d.getAll('q6').map(Number),q6Other:String(d.get('q6Other')||'').trim(),q7:d.getAll('q7').map(Number),q8:String(d.get('q8')||'').trim()};return validate(a);}
root.AXSurvey={version,validate,render,collect,sessions,targets,programs};
})(typeof window==='undefined'?globalThis:window);

const PQ_SURVEY_OUTBOX_='stage2_survey_outbox';
function pqSurveyWindow_(){return {serverNow:new Date().toISOString(),surveyOpensAt:'2026-11-17T13:30:00+09:00'};}
function pqSurveyState_(p){return {...pqSurveyWindow_(),checkedIn:p.status==='complete',surveyDone:!!p.surveyDoneAt,surveyDoneAt:p.surveyDoneAt||null,giftReceived:!!p.giftReceivedAt};}
function pqSurveySession_(input){
 if(typeof input.session!=='string'||!/^[a-f0-9]{64}$/.test(input.session))pqFail_('EXPIRED');
 const raw=CacheService.getScriptCache().get('pq-session-'+input.session);if(!raw)pqFail_('EXPIRED');const s=JSON.parse(raw);
 const mode=input.mode==='stage2-test'?'stage2-test':input.mode==='staff-test'?'staff-qr-test':input.mode==='production'?'production':'';
 if(mode==='stage2-test'&&!pqStage2Enabled_())pqFail_('CLOSED');if(mode==='staff-qr-test'&&pqProps_().getProperty('PQ_STAFF_QR_TEST_ENABLED')!=='true')pqFail_('CLOSED');if(mode==='production'&&(pqProps_().getProperty('PQ_PRODUCTION_ENABLED')!=='true'))pqFail_('CLOSED');
 if(!mode||s.mode!==mode||s.expires<Date.now())pqFail_('EXPIRED');
 const d=pqStage2Get_(s.id);if(!d)pqFail_('EXPIRED');const p=pqData_(d);
 if(mode==='production'?(p.testOnly!==false||!p.qrEligible||p.qrRosterVersion!==PQ_PROD_VERSION_):(p.testOnly!==true))pqFail_('EXPIRED');
 if(mode==='staff-qr-test'&&(p.staffQrTestOnly!==true||p.staffTestVersion!==PQ_STAFF_QR_TEST_VERSION_))pqFail_('EXPIRED');
 return {s,d,p};
}
function pqSurveyRequest_(input){
 const {s,d,p}=pqSurveySession_(input),state=pqSurveyState_(p);
 if(input.action==='status')return {ok:true,...state};
 if((input.action==='surveyGet'||input.action==='survey')&&Date.now()<Date.parse(state.surveyOpensAt))pqFail_('SURVEY_NOT_OPEN');
 if(input.action==='surveyGet'){
  const out=pqFetch_('/'+PQ_SURVEY_OUTBOX_+'/'+s.id);return {ok:true,...state,answers:out?JSON.parse(pqData_(out).answersJson):null};
 }
 if(input.action!=='survey')pqFail_('NOT_UNIQUE');
 if(typeof input.requestId!=='string'||!/^[a-f0-9]{32}$/.test(input.requestId))pqFail_('INVALID_SURVEY');
 let answers;try{answers=AXSurvey.validate(input.answers);}catch(e){pqFail_('INVALID_SURVEY');}
 const old=pqFetch_('/'+PQ_SURVEY_OUTBOX_+'/'+s.id),previous=old?pqData_(old):{};
 if(previous.requestId===input.requestId)return {ok:true,...state};
 const patch={surveyVersion:AXSurvey.version,...(p.sourceLinked?{sheetSyncPending:true}:{})},first=!p.surveyDoneAt;
 const record={personId:s.id,name:p.name,org:p.org,category:p.category,program:p.program||'',answersJson:JSON.stringify(answers),surveyVersion:AXSurvey.version,surveyBy:'attendee',state:'pending',revision:(previous.revision||0)+1,requestId:input.requestId,testOnly:p.testOnly===true};
 const outWrite={update:{name:pqProductionDoc_(PQ_SURVEY_OUTBOX_,s.id),fields:pqFields_(record)},updateMask:{fieldPaths:Object.keys(record)},currentDocument:old?{updateTime:old.updateTime}:{exists:false},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'},...(!old?[{fieldPath:'submittedAt',setToServerValue:'REQUEST_TIME'}]:[])]};
 const personWrite={update:{name:d.name,fields:pqFields_(patch)},updateMask:{fieldPaths:Object.keys(patch)},currentDocument:{updateTime:d.updateTime},updateTransforms:[{fieldPath:'surveyUpdatedAt',setToServerValue:'REQUEST_TIME'},...(first?[{fieldPath:'surveyDoneAt',setToServerValue:'REQUEST_TIME'}]:[])]};
 pqFetch_(':commit','post',{writes:[personWrite,outWrite]});

 return {ok:true,...pqSurveyState_(pqData_(pqStage2Get_(s.id)))};
}
function pqSetupSurvey_(){
 pqRequireOwner_();const props=pqProps_();
 if(!props.getProperty('PQ_SURVEY_SHEET_ID')){const b=SpreadsheetApp.create('AX2026 만족도조사 응답');b.getSheets()[0].setName('응답');props.setProperty('PQ_SURVEY_SHEET_ID',b.getId());}
 if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='pqSyncSurveyOutbox_'))ScriptApp.newTrigger('pqSyncSurveyOutbox_').timeBased().everyMinutes(1).create();
 return '설문 일정·비공개 응답 시트·1분 동기화 설정 완료';
}
function pqSurveySafeCell_(v){const s=String(v==null?'':v);return /^[=+@\-\t\r\n]/.test(s)?"'"+s:s;}
function pqSyncSurveyOne_(id,sheet){
 const doc=pqFetch_('/'+PQ_SURVEY_OUTBOX_+'/'+id);if(!doc)return;const r=pqData_(doc);if(r.state!=='pending')return;
 const a=AXSurvey.validate(JSON.parse(r.answersJson)),labels=(values,options)=>values.map(i=>options[i]).join(' / ');
 const headers=['참석자ID','이름','소속','구분','참여사업','최초제출시각','수정시각','버전','회차','시험자료','전반만족도','1부','2부','네트워킹','유익한세션','시간진행','등록안내장소','협업대상','특정기업연구팀','내년사업','자유의견'];
 const row=[id,r.name,r.org,r.category,r.program,r.submittedAt,r.updatedAt,r.surveyVersion,r.revision,r.testOnly?'시험':'운영',a.q2,...a.q3,labels(a.q4,AXSurvey.sessions),...a.q5,labels(a.q6,AXSurvey.targets),a.q6Other,labels(a.q7,AXSurvey.programs),a.q8].map(pqSurveySafeCell_);
 if(sheet.getLastRow()===0)sheet.appendRow(headers);
 const actual=sheet.getRange(1,1,1,headers.length).getDisplayValues()[0];if(actual.join('|')!==headers.join('|'))throw Error('설문 시트 헤더가 다릅니다.');
 const ids=sheet.getLastRow()>1?sheet.getRange(2,1,sheet.getLastRow()-1,1).getValues().flat():[],matches=ids.map((x,i)=>x===id?i+2:0).filter(Boolean);if(matches.length>1)throw Error('설문 응답 중복 행을 확인해 주세요.');
 const target=matches[0]||sheet.getLastRow()+1,range=sheet.getRange(target,1,1,row.length);range.setNumberFormat('@');range.setValues([row]);SpreadsheetApp.flush();const saved=range.getDisplayValues()[0];
 if(saved.some((v,i)=>v!==String(row[i]).replace(/^'(?=[=+@\-\t\r\n])/,'')))throw Error('설문 시트 기록 재확인 실패');
 pqFetch_(':commit','post',{writes:[{update:{name:doc.name,fields:pqFields_({state:'synced'})},updateMask:{fieldPaths:['state']},currentDocument:{updateTime:doc.updateTime},updateTransforms:[{fieldPath:'syncedAt',setToServerValue:'REQUEST_TIME'}]}]});
}
function pqSyncSurveyOutbox_(){
 pqRequireOwner_();const lock=LockService.getScriptLock();if(!lock.tryLock(2000))return;
 const props=pqProps_(),leaseKey='PQ_SURVEY_SYNC_LEASE',leaseId=pqRandom_();
 try{const old=JSON.parse(props.getProperty(leaseKey)||'{}');if(old.until>Date.now())return;props.setProperty(leaseKey,JSON.stringify({id:leaseId,until:Date.now()+240000}));}finally{lock.releaseLock();}
 try{const id=props.getProperty('PQ_SURVEY_SHEET_ID');if(!id)throw Error('설문 시트 설정이 필요합니다.');const rows=pqFetch_(':runQuery','post',{structuredQuery:{from:[{collectionId:PQ_SURVEY_OUTBOX_}],where:{fieldFilter:{field:{fieldPath:'state'},op:'EQUAL',value:{stringValue:'pending'}}},limit:20}})||[];if(!rows.some(x=>x.document))return;const sheet=SpreadsheetApp.openById(id).getSheetByName('응답');rows.filter(x=>x.document).forEach(x=>{try{pqSyncSurveyOne_(x.document.name.split('/').pop(),sheet);}catch(e){console.error('설문 시트 동기화 대기: '+e.message);}});
 }finally{if(lock.tryLock(2000)){try{const current=JSON.parse(props.getProperty(leaseKey)||'{}');if(current.id===leaseId)props.deleteProperty(leaseKey);}finally{lock.releaseLock();}}}
}

// Same signed-in master check as the existing signature sync controls.
function runSurveySetup(){requireActiveAdmin();return {completed:true,message:pqSetupSurvey_()};}
function runSurveySyncOnce(){requireActiveAdmin();pqSyncSurveyOutbox_();return {completed:true};}

/** Master-only end-to-end diagnostic. Creates only a new random fabricated record and removes it. */
function runSurveyIntegrationCheck(){
 requireActiveAdmin();const id=pqRandom_(),session=pqRandom_()+pqRandom_(),personPath=pqProductionDoc_('stage2_people',id),outPath=pqProductionDoc_(PQ_SURVEY_OUTBOX_,id),props=pqProps_(),sheet=SpreadsheetApp.openById(props.getProperty('PQ_SURVEY_SHEET_ID')).getSheetByName('응답');
 const result={realAttendeesChanged:false};let created=false;
 function cleanupOne(personId){const rows=sheet.getDataRange().getDisplayValues();for(let i=rows.length-1;i>0;i--)if(rows[i][0]===personId)sheet.deleteRow(i+1);const out=pqFetch_('/'+PQ_SURVEY_OUTBOX_+'/'+personId);if(out)pqFetch_(':commit','post',{writes:[{delete:out.name,currentDocument:{updateTime:out.updateTime}}]});}
 try{
  // Recover only the exact fabricated response marker from this verification attempt.
  const stale=pqFetch_(':runQuery','post',{structuredQuery:{from:[{collectionId:PQ_SURVEY_OUTBOX_}],where:{fieldFilter:{field:{fieldPath:'name'},op:'EQUAL',value:{stringValue:'시험참석자 가'}}}}})||[];
  stale.filter(x=>x.document).forEach(x=>{const a=pqData_(x.document);if(a.testOnly===true&&JSON.parse(a.answersJson||'{}').q8==='자동검증 시험 응답')cleanupOne(a.personId);});
  pqFetch_(':commit','post',{writes:[{update:{name:personPath,fields:pqFields_({name:'자동검증 가상 참석자',org:'가상 기관',category:'staff',testOnly:true,eligible:true,status:'complete',photoConsent:true,surveyIntegrationTest:true})},currentDocument:{exists:false}}]});created=true;
  CacheService.getScriptCache().put('pq-session-'+session,JSON.stringify({id,mode:'stage2-test',expires:Date.now()+600000}),600);
  const answers={q2:5,q3:[4,0,0],q4:[0],q5:[5,5],q6:[4],q6Other:'',q7:[4],q8:'자동검증 시험 응답'},requestId=pqRandom_(),input={action:'survey',mode:'stage2-test',session,answers,requestId};
  const first=pqSurveyRequest_(input),retry=pqSurveyRequest_(input),second=pqSurveyRequest_({...input,requestId:pqRandom_(),answers:{...answers,q2:4}});
  pqSyncSurveyOne_(id,sheet);const out=pqData_(pqFetch_('/'+PQ_SURVEY_OUTBOX_+'/'+id));
  const rows=sheet.getDataRange().getDisplayValues().filter(r=>r[0]===id);
  Object.assign(result,{submitted:first.surveyDone,retryAccepted:retry.surveyDone,editAccepted:second.surveyDone,firstTimestampPreserved:first.surveyDoneAt===second.surveyDoneAt,outboxRevision:out.revision,synced:out.state==='synced',sheetSingleUpdatedRow:rows.length===1&&rows[0][10]==='4'});
  result.completed=result.submitted&&result.retryAccepted&&result.editAccepted&&result.firstTimestampPreserved&&result.outboxRevision===2&&result.synced&&result.sheetSingleUpdatedRow;
 }catch(e){result.completed=false;result.error=e.message;result.serverDetail=e.serverDetail||'';}
 finally{if(created){cleanupOne(id);const doc=pqStage2Get_(id);if(doc&&pqData_(doc).surveyIntegrationTest===true)pqFetch_(':commit','post',{writes:[{delete:doc.name,currentDocument:{updateTime:doc.updateTime}}]});result.testDataRemoved=true;}}
 return result;
}
