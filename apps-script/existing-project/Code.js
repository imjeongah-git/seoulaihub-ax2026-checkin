/**
 * AX2026 2단계 연결 시험. 실제 명단은 사용하지 않습니다.
 * Apps Script 편집기에서 setupStage2_ 실행 후 syncPending_ 실행/트리거.
 * 끝에 _ 가 붙은 함수는 공개 웹앱의 google.script.run에서 호출할 수 없습니다.
 */
const STAGE2_PROJECT_ = 'YOUR_FIREBASE_PROJECT_ID';
const STAGE2_ADMIN_ = 'master@example.org';
function doGet(e) {
 if(e && e.parameter.page === 'demo-qr') return demoQrPage_();
 if(e && e.parameter.page === 'public-qr') return pqPreviewPage_(e.parameter.mode);
 return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width,initial-scale=1"><h1>서울 AI 허브</h1><p>체크인 시스템 외부 접속 시험 성공</p><p>2단계 기록 연결 준비</p>');
}
function requireOwner_() {
 if (Session.getEffectiveUser().getEmail().toLowerCase() !== STAGE2_ADMIN_) throw new Error('시험 관리자 계정으로 실행하세요.');
}
function base_(){return 'https://firestore.googleapis.com/v1/projects/'+STAGE2_PROJECT_+'/databases/(default)/documents';}
function request_(path,method,body){
 const response=UrlFetchApp.fetch(base_()+path,{method:method||'get',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},contentType:'application/json',payload:body===undefined?undefined:JSON.stringify(body),muteHttpExceptions:true});
 const code=response.getResponseCode(),text=response.getContentText();
 if(code<200||code>=300)throw new Error('Firestore '+code+': '+text.substring(0,700));
 return text?JSON.parse(text):{};
}
function value_(v){
 if(v===null)return {nullValue:null};
 if(typeof v==='boolean')return {booleanValue:v};
 if(typeof v==='number')return {integerValue:String(v)};
 return {stringValue:String(v)};
}
function fields_(data){const out={};Object.keys(data).forEach(k=>out[k]=value_(data[k]));return out;}
function data_(document){
 const out={};Object.keys(document.fields||{}).forEach(k=>{const v=document.fields[k];out[k]=v.stringValue!==undefined?v.stringValue:v.booleanValue!==undefined?v.booleanValue:v.timestampValue!==undefined?v.timestampValue:v.integerValue!==undefined?Number(v.integerValue):null;});return out;
}
function setupStage2_(){
 requireOwner_();
 // 권한/API 오류를 파일 생성보다 먼저 확인합니다.
 request_('/stage2_people?pageSize=1');
 const props=PropertiesService.getScriptProperties();
 let folderId=props.getProperty('STAGE2_FOLDER_ID'),sheetId=props.getProperty('STAGE2_SHEET_ID');
 if(!folderId){folderId=DriveApp.createFolder('AX2026_2단계_가짜서명_비공개').getId();props.setProperty('STAGE2_FOLDER_ID',folderId);}
 if(!sheetId){const book=SpreadsheetApp.create('AX2026_2단계_시험결과');sheetId=book.getId();props.setProperty('STAGE2_SHEET_ID',sheetId);book.getSheets()[0].setName('출석결과');}
 const sheet=SpreadsheetApp.openById(sheetId).getSheetByName('출석결과');
 SpreadsheetApp.openById(sheetId).setSpreadsheetTimeZone('Asia/Seoul');
 if(sheet.getLastRow()===0)sheet.appendRow(['처리번호','이름','소속','QR인식시각(KST)','출석시각(KST)','촬영동의','서명링크','처리담당자']);
 let seeds=JSON.parse(props.getProperty('STAGE2_SEEDS')||'null');
 if(!seeds){
 seeds=[
 {id:Utilities.getUuid().replace(/-/g,''),name:'시험참석자 가',org:'시험 스타트업',photoConsent:true,category:'startup'},
 {id:Utilities.getUuid().replace(/-/g,''),name:'시험참석자 나',org:'시험 공급기업',photoConsent:false,category:'partner'},
 {id:Utilities.getUuid().replace(/-/g,''),name:'시험참석자 다',org:'시험 관계기관',photoConsent:true,category:'partner'}];
 props.setProperty('STAGE2_SEEDS',JSON.stringify(seeds));
 }
 seeds.forEach(p=>{
 const docId='projects/'+STAGE2_PROJECT_+'/databases/(default)/documents/stage2_people/'+p.id;
 const seed={name:p.name,org:p.org,photoConsent:p.photoConsent,category:p.category,status:'waiting',testOnly:true};
 // exists:false 로 생성만. 재실행해도 기존 서명/출석을 덮어쓰지 않습니다.
 try{request_(':commit','post',{writes:[{update:{name:docId,fields:fields_(seed)},currentDocument:{exists:false}}]});}
 catch(e){if(!String(e).includes('ALREADY_EXISTS')&&!String(e).includes('already exists'))throw e;}
 });
 console.log('결과 시트: https://docs.google.com/spreadsheets/d/'+sheetId+'/edit');
 console.log('서명 폴더: https://drive.google.com/drive/folders/'+folderId);
 console.log('시험 QR 문서 '+seeds.length+'개 준비 완료');
}
function requireActiveAdmin(){
 const email=String(Session.getActiveUser().getEmail()||'').toLowerCase();
 if(email!==STAGE2_ADMIN_)throw new Error('master@example.org 계정으로 실행하세요.');
}
function runStage2Setup(){requireActiveAdmin();setupStage2_();}
function runStage2StartSync(){requireActiveAdmin();startStage2Sync_();}
function runStage2StopSync(){requireActiveAdmin();stopStage2Sync_();}
function startStage2Sync_(){
 requireOwner_();const props=PropertiesService.getScriptProperties();
 if(!props.getProperty('STAGE2_SHEET_ID'))throw new Error('setupStage2_ 먼저 실행');
 stopStage2Sync_();
 props.setProperty('STAGE2_SYNC_UNTIL',String(Date.now()+24*60*60*1000));
 ScriptApp.newTrigger('syncPending_').timeBased().everyMinutes(1).create();
 console.log('시험용 자동 기록 시작. 최대 24시간 후 중단합니다.');
}
function stopStage2Sync_(){requireOwner_();ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='syncPending_').forEach(t=>ScriptApp.deleteTrigger(t));}
function stamp_(value){return value?Utilities.formatDate(new Date(value),'Asia/Seoul','yyyy-MM-dd HH:mm:ss'):'';}
function syncPending_(force){
 requireOwner_();
 const props=PropertiesService.getScriptProperties(),until=Number(props.getProperty('STAGE2_SYNC_UNTIL')||0);
 // 편집기에서 수동 실행은 자동기록 시작 전에도 가능합니다.
 if(force!==true&&until&&Date.now()>until){stopStage2Sync_();return;}
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 try{
 const folderId=props.getProperty('STAGE2_FOLDER_ID'),sheetId=props.getProperty('STAGE2_SHEET_ID');
 if(!folderId||!sheetId)throw new Error('setupStage2_ 먼저 실행');
 const pending=request_(':runQuery','post',{structuredQuery:{from:[{collectionId:'stage2_outbox'}],where:{fieldFilter:{field:{fieldPath:'state'},op:'EQUAL',value:{stringValue:'pending'}}},limit:20}});
 const folder=DriveApp.getFolderById(folderId),sheet=SpreadsheetApp.openById(sheetId).getSheetByName('출석결과');
 const rows=sheet.getDataRange().getValues();const existing={};rows.slice(1).forEach(r=>existing[String(r[0])]=r);
 const failures=[];
 pending.filter(r=>r.document).forEach(r=>{
 const id=r.document.name.split('/').pop();
 try{
 if(!/^[a-f0-9]{32}$/.test(id))throw new Error('잘못된 시험 문서 ID');
 const task=data_(r.document),p=data_(request_('/stage2_people/'+id));
 if(p.testOnly!==true||p.status!=='complete'||!p.checkedInAt)throw new Error('유효한 시험 출석이 아닙니다.');
 if(task.actor!==STAGE2_ADMIN_)throw new Error('처리 담당자 불일치');
 if(typeof task.signature!=='string'||task.signature.length>=160000||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(task.signature))throw new Error('서명 형식 오류');
 const bytes=Utilities.base64Decode(task.signature.split(',')[1]);
 const hash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
 const fileName='stage2_'+id+'_'+hash+'.png';let file;
 const matches=folder.getFilesByName(fileName);if(matches.hasNext())file=matches.next();else file=folder.createFile(Utilities.newBlob(bytes,'image/png',fileName));
 const actual=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,file.getBlob().getBytes()).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
 if(hash!==actual)throw new Error('저장 서명 해시 불일치');
 const row=[id,p.name,p.org,stamp_(p.arrivalAt),stamp_(p.checkedInAt),p.photoConsent?'동의':'비동의',file.getUrl(),task.actor];
 if(!existing[id]){sheet.appendRow(row);SpreadsheetApp.flush();existing[id]=row;}else{const matchingRows=sheet.getDataRange().getValues().map((v,i)=>({v,i})).filter(x=>String(x.v[0])===id);if(matchingRows.length!==1)throw new Error('시험 시트의 중복 ID를 확인하세요.');sheet.getRange(matchingRows[0].i+1,1,1,row.length).setValues([row]);SpreadsheetApp.flush();existing[id]=row;}
 const found=sheet.getDataRange().getValues().filter(r=>String(r[0])===id);
 if(found.length!==1||String(found[0][6])!==file.getUrl())throw new Error('시트 기록 대조 실패');
 const patch={state:'synced',fileId:file.getId(),signatureSha256:hash,syncedAt:new Date().toISOString(),actor:task.actor};
 const mask=Object.keys(patch).concat(['signature']).map(k=>'updateMask.fieldPaths='+encodeURIComponent(k)).join('&');
 // 시트+파일 확인 후에만 임시 서명을 제거합니다. updateTime으로 충돌 방지.
 request_('/stage2_outbox/'+id+'?'+mask+'&currentDocument.updateTime='+encodeURIComponent(r.document.updateTime),'patch',{fields:fields_(patch)});
 }catch(e){failures.push(id+': '+e.message);}
 });
 if(failures.length)throw new Error('전송 대기 유지. '+failures.join('\n'));
 }finally{lock.releaseLock();}
}

// 가짜 QR은 유지하고, Firestore의 시험 체크인 상태와 임시 서명 데이터만 초기화합니다.
function resetStage2FakeRecords_(){
 requireOwner_();
 const lock=LockService.getScriptLock();if(!lock.tryLock(10000))throw new Error('자동 기록 작업 중입니다. 잠시 뒤 다시 시도하세요.');
 try{
  const result=request_(':runQuery','post',{structuredQuery:{from:[{collectionId:'stage2_people'}],where:{fieldFilter:{field:{fieldPath:'testOnly'},op:'EQUAL',value:{booleanValue:true}}}}});
  const docs=result.filter(r=>r.document).map(r=>r.document).filter(d=>data_(d).testOnly===true);
  if(!docs.length){console.log('초기화할 가짜 참석자 기록이 없습니다.');return '초기화 대상 없음';}
  let reset=0;
  for(const d of docs){
   const id=d.name.split('/').pop();if(!/^[a-f0-9]{32}$/.test(id))throw new Error('가짜 QR ID 형식이 예상과 다릅니다.');
   const clearFields=['owner','leaseUntil','arrivalAt','checkedInAt','actor','giftReceivedAt','giftActor'];
   const masks=['status'].concat(clearFields).map(k=>'updateMask.fieldPaths='+encodeURIComponent(k)).join('&');
   request_('/stage2_people/'+id+'?'+masks+'&currentDocument.updateTime='+encodeURIComponent(d.updateTime),'patch',{fields:{status:value_('waiting')}});
   try{const out=request_('/stage2_outbox/'+id);request_('/stage2_outbox/'+id+'?currentDocument.updateTime='+encodeURIComponent(out.updateTime),'delete');}catch(e){if(!String(e).includes('Firestore 404'))throw e;}
   reset++;
  }
  const message='가짜 참석자 '+reset+'명의 체크인·서명·기념품 Firebase 기록을 초기화했습니다. QR ID와 참석자 정보는 유지했습니다.';
  console.log(message);return message;
 }finally{lock.releaseLock();}
}
function runStage2ResetFakeRecords(){requireActiveAdmin();return resetStage2FakeRecords_();}

function runStage2SyncOnce(){requireActiveAdmin();syncPending_(true);return {completed:true};}
