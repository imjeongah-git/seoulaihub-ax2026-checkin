import * as operators from './operators.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, setPersistence, browserLocalPersistence } from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js';
import { getFirestore, collection, doc, getDocFromServer, onSnapshot, runTransaction, serverTimestamp, Timestamp } from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js';
import { firebaseConfig } from './config.js';
const $ = id => document.getElementById(id);
const say = text => { const el=$('status');el.textContent=text;el.classList.toggle('is-error',/오류|실패|허용된.*아닙니다|읽을 수 없습니다|확인하지 못했습니다/.test(text));el.classList.toggle('is-success',/실시간 연결됨|등록되었습니다|서버에서 등록 완료/.test(text)); };
const time = value => value?.toDate ? value.toDate().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}) : '확인 중';
const create = (tag,text,cls='') => {const el=document.createElement(tag);el.textContent=text;el.className=cls;return el;};
let auth,db,unsubscribe,stream,scanFrame,giftStream,giftFrame,giftLastScan=0,giftQueue=new Map(),giftConfirmTimer=null,giftFacing='user',selected=null,token=null,activity=0,saving=false,hasInk=false,pen=false,last=null,view='checkin',submittedId=null,doneTimer=null,activeFilter='all',cameraFacing='user';
const session = Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
const canvas=$('signature'),ctx=canvas.getContext('2d');ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#103d46';
function cleanCanvas(){ctx.clearRect(0,0,canvas.width,canvas.height);hasInk=false;pen=false;last=null;document.querySelector('.signature-pad').classList.remove('has-ink');}
function point(e){const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};}
canvas.addEventListener('pointerdown',e=>{if(saving)return;activity=Date.now();pen=true;canvas.setPointerCapture(e.pointerId);last=point(e);ctx.beginPath();ctx.arc(last.x,last.y,2,0,Math.PI*2);ctx.fillStyle='#103d46';ctx.fill();hasInk=true;document.querySelector('.signature-pad').classList.add('has-ink');});
canvas.addEventListener('pointermove',e=>{if(!pen||saving)return;activity=Date.now();const p=point(e);ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);ctx.stroke();last=p;});
for(const event of ['pointerup','pointercancel'])canvas.addEventListener(event,()=>{pen=false;});
$('clear').onclick=()=>{if(!saving){cleanCanvas();activity=Date.now();}};
function controls(disabled){for(const id of ['submit','clear','cancel'])$(id).disabled=disabled;}
let selectionWatch=null;
function clearPerson(){selectionWatch?.();selectionWatch=null;selected=null;token=null;submittedId=null;cleanCanvas();$('person').hidden=true;$('donePanel').hidden=true;$('scanPanel').hidden=false;controls(false);}
function stopCamera(){if(scanFrame)cancelAnimationFrame(scanFrame);scanFrame=null;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('video').srcObject=null;}
function showView(name){if(['operators','notices'].includes(name)&&!operators.isMaster())return;if(['checkin','samples'].includes(name)&&!operators.canCheckin())name='gift';if(selected||saving){say('먼저 서명을 제출하거나 취소해 주세요.');return;}view=name;stopCamera();for(const id of ['checkin','desk','gift','operators','notices'])$(id).hidden=id!==name;document.querySelectorAll('[data-view]').forEach(b=>{const active=b.dataset.view===name;b.setAttribute('aria-current',active?'page':'false');});if(name==='gift')startGiftCamera();else stopGiftCamera();}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{showView(b.dataset.view);if(view==='checkin')startCamera();if(view==='gift')startGiftCamera();});
async function cancelSelection(){if(saving)return;const id=selected,own=token;clearPerson();if(id){try{await runTransaction(db,async tx=>{const ref=doc(db,'stage2_people',id),snap=await tx.get(ref);if(snap.exists()&&snap.data().status==='signing'&&snap.data().owner===own)tx.update(ref,{status:'waiting'});});say('다음 QR을 촬영하세요.');}catch(e){say('화면을 초기화했습니다. 연결 복구 후 잠금은 자동 해제됩니다.');}}}
$('cancel').onclick=async()=>{await cancelSelection();startCamera();};
async function selectCode(raw){
 if(selected||saving)return;if(!operators.deviceName()){say('먼저 태블릿 이름을 저장해 주세요.');return;}
  const match=/^AX26(?:TEST)?:([a-f0-9]{32})$/.exec(raw);if(!match){say('등록용 QR이 아닙니다.');return;}
 if(scanFrame)cancelAnimationFrame(scanFrame);scanFrame=null;const id=match[1],own=auth.currentUser.uid+'/'+session;let person;
 try{
 await runTransaction(db,async tx=>{const ref=doc(db,'stage2_people',id),s=await tx.get(ref);if(!s.exists())throw Error('등록 명단에 없는 QR입니다.');const p=s.data();if(p.photoConsent!==true)throw Error('촬영 동의가 확인되지 않아 참석이 제한됩니다. QR 발급 페이지에서 동의 여부를 확인해 주세요.');if(p.status==='complete')throw Error('이미 등록됨 · '+time(p.checkedInAt));person=p;tx.update(ref,{status:'signing',owner:own,leaseUntil:Timestamp.fromMillis(Date.now()+90000),arrivalAt:serverTimestamp(),arrivalActor:auth.currentUser.email,arrivalDevice:operators.deviceName()});});
 selected=id;token=own;activity=Date.now();selectionWatch?.();selectionWatch=onSnapshot(doc(db,'stage2_people',id),{includeMetadataChanges:true},snap=>{if(snap.metadata.fromCache||snap.metadata.hasPendingWrites||selected!==id||token!==own||saving)return;const p=snap.exists()?snap.data():null;if(!p||p.status!=='signing'||p.owner!==own){clearPerson();say(p?.status==='complete'?'다른 기기에서 체크인이 완료됐습니다.':'다른 운영자가 이어받아 이 서명 화면을 종료했습니다.');startCamera();}},()=>{});cleanCanvas();$('scanPanel').hidden=true;$('donePanel').hidden=true;$('greeting').textContent=`${person.org} ${person.name}님 안녕하세요 체크인 서명 부탁드립니다.`;$('greeting').style.fontSize=Math.max(15,Math.min(28,(window.innerWidth-96)/($('greeting').textContent.length*1.05)))+'px';$('greeting').append(categoryChip(person));$('person').hidden=false;say('서명을 작성해 주세요.');
 }catch(e){const message=e.message||'QR을 확인하지 못했습니다.';$('cameraError').textContent=message;$('cameraError').hidden=false;say(message);setTimeout(()=>{if(!$('scanPanel').hidden){$('cameraError').hidden=true;startCamera();}},2500);}
}
async function startCamera(){
 if(!auth?.currentUser||selected||view!=='checkin')return;if(scanFrame)cancelAnimationFrame(scanFrame);scanFrame=null;$('scanPanel').hidden=false;
 try{$('cameraError').hidden=true;if(!navigator.mediaDevices?.getUserMedia)throw Error('HTTPS에서 카메라를 허용해 주세요.');
 if(!stream?.getVideoTracks().some(t=>t.readyState==='live')){stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:cameraFacing},width:{ideal:1280},height:{ideal:720}}});const track=stream.getVideoTracks()[0];const caps=track.getCapabilities?.();if(caps?.focusMode?.includes('continuous'))try{await track.applyConstraints({advanced:[{focusMode:'continuous'}]});}catch(_){}}
 $('video').srcObject=stream;await $('video').play();
 $('cameraToggle').textContent=cameraFacing==='environment'?'전면 카메라로 전환':'후면 카메라로 전환';
 say('QR을 카메라에 보여 주세요.');let previous=0,scanCount=0;
 const scan=now=>{if(!stream||selected)return;const v=$('video');if(now-previous>90&&v.readyState>=2){previous=now;const f=$('frame');const limit=(scanCount++%4===3)?1280:800;const scale=Math.min(1,limit/v.videoWidth);f.width=Math.round(v.videoWidth*scale);f.height=Math.round(v.videoHeight*scale);const c=f.getContext('2d',{willReadFrequently:true});c.drawImage(v,0,0,f.width,f.height);const data=c.getImageData(0,0,f.width,f.height);const result=window.jsQR(data.data,f.width,f.height,{inversionAttempts:'dontInvert'});if(result){selectCode(result.data);return;}}scanFrame=requestAnimationFrame(scan);};scanFrame=requestAnimationFrame(scan);
 }catch(e){stopCamera();$('cameraError').textContent='카메라를 열지 못했습니다. 브라우저의 카메라 권한을 확인해 주세요.';$('cameraError').hidden=false;say('카메라를 열지 못했습니다: '+e.message);}
}
function syncFullscreen(){const active=document.body.classList.contains('kiosk-mode');$('fullscreenEnter').hidden=active;$('fullscreenExit').hidden=!active;if($('giftFullscreenEnter'))$('giftFullscreenEnter').hidden=active;if($('giftFullscreenExit'))$('giftFullscreenExit').hidden=!active;}
async function enterFullscreen(){document.body.classList.add('kiosk-mode');document.documentElement.classList.add('kiosk-mode');syncFullscreen();if(document.fullscreenElement)try{await document.exitFullscreen();}catch(_){}await startCamera();}
async function exitFullscreen(){document.body.classList.remove('kiosk-mode');document.documentElement.classList.remove('kiosk-mode');syncFullscreen();}
$('fullscreenEnter').onclick=enterFullscreen;$('fullscreenExit').onclick=exitFullscreen;$('giftFullscreenEnter').onclick=enterFullscreen;$('giftFullscreenExit').onclick=exitFullscreen;
document.addEventListener('touchmove',e=>{if(!document.body.classList.contains('kiosk-mode'))return;if(e.target.closest?.('#signature'))return;if(e.cancelable)e.preventDefault();},{passive:false});
$('cameraToggle').onclick=()=>{cameraFacing=cameraFacing==='environment'?'user':'environment';$('cameraToggle').textContent=cameraFacing==='environment'?'전면 카메라로 전환':'후면 카메라로 전환';stopCamera();startCamera();};
function returnToScan(){if(doneTimer){clearTimeout(doneTimer);doneTimer=null;}saving=false;clearPerson();say('다음 참석자 QR을 촬영해 주세요.');startCamera();}
$('returnHome').onclick=returnToScan;
$('submit').onclick=async()=>{
 if(!selected||saving)return;if(!hasInk){say('서명을 먼저 작성해 주세요.');return;}
 const signature=canvas.toDataURL('image/png');if(signature.length>=160000){say('서명 크기가 큽니다. 다시 써 주세요.');return;}
 const id=selected,own=token;saving=true;controls(true);say('서버에 저장 중입니다. 완료 표시를 기다려 주세요.');
 try{
 await runTransaction(db,async tx=>{const pRef=doc(db,'stage2_people',id),oRef=doc(db,'stage2_outbox',id);const p=await tx.get(pRef),o=await tx.get(oRef);
 if(p.data()?.status==='complete'&&o.exists()){submittedId=id;return;}
 if(p.data()?.status!=='signing'||p.data()?.owner!==own)throw Error('서명 기기 잠금이 만료되었습니다. 다시 촬영해 주세요.');
 if(p.data().leaseUntil.toMillis()<=Date.now())throw Error('서명 시간이 만료되었습니다. 취소 후 다시 촬영해 주세요.');
 tx.set(oRef,{state:'pending',signature,createdAt:serverTimestamp(),actor:auth.currentUser.email});
 tx.update(pRef,{status:'complete',checkedInAt:serverTimestamp(),actor:auth.currentUser.email,sheetSyncPending:true});});
 submittedId=id;cleanCanvas();$('person').hidden=true;$('donePanel').hidden=false;say('체크인되었습니다. 명찰을 수령하여 입장해 주세요.');
 doneTimer=setTimeout(returnToScan,2000);
 }catch(e){
 // 응답 유실 시 서버에서 확인하여 안전하게 재시도합니다.
 try{const p=await getDocFromServer(doc(db,'stage2_people',id));if(p.data()?.status==='complete'){cleanCanvas();saving=false;clearPerson();say('서버에서 등록 완료를 확인했습니다. 명찰을 받아 가세요.');return;}if(p.exists()&&(p.data().status!=='signing'||p.data().owner!==own)){saving=false;clearPerson();say('다른 운영자가 이어받아 이 서명 화면을 종료했습니다.');startCamera();return;}}catch(_){}
 saving=false;controls(false);activity=Date.now();say('저장을 확인하지 못했습니다. 서명은 화면에 남아 있습니다. 연결을 확인하고 다시 제출해 주세요. '+e.message);
 }
};
setInterval(async()=>{if(!selected||saving)return;const idle=Date.now()-activity;if(idle>=75000){await cancelSelection();startCamera();say('오랫동안 조작이 없어 초기 화면으로 돌아왔습니다.');return;}if(idle>=60000){say('15초 내 조작하지 않으면 개인정보 보호를 위해 초기화됩니다.');return;}
 const id=selected,own=token;try{await runTransaction(db,async tx=>{const ref=doc(db,'stage2_people',id),s=await tx.get(ref);if(s.data()?.status==='signing'&&s.data().owner===own)tx.update(ref,{leaseUntil:Timestamp.fromMillis(Date.now()+90000)});});}catch(_){}
},15000);
let giftSelected=null;
function showGiftResult(tone,title,person,detail,canFinish=false){
 $('giftConfirm').hidden=false;$('giftConfirm').dataset.tone=tone;$('giftResultTitle').textContent=title;$('giftResultPerson').textContent=person||'';$('giftResultDetail').textContent=detail||'';$('giftFinish').hidden=!canFinish;$('giftFinish').disabled=false;
 if(giftConfirmTimer)clearTimeout(giftConfirmTimer);
 $('giftDismiss').hidden=tone==='green';if(!canFinish)giftConfirmTimer=setTimeout(closeGiftResult,tone==='green'?1000:5000);
}
function closeGiftResult(){if(giftConfirmTimer)clearTimeout(giftConfirmTimer);$('giftConfirm').hidden=true;giftSelected=null;}
$('giftDismiss').onclick=closeGiftResult;
$('giftFinish').onclick=()=>{if(giftSelected)markGiftReceived(giftSelected,$('giftFinish'));};
function giftError(p){
 if(p.photoConsent!==true)return '촬영 동의가 확인되지 않아 참석이 제한됩니다.';
 if(p.status!=='complete')return '체크인 기록 없음';
 if(!p.surveyDoneAt)return '만족도 조사 미완료';
 if(p.giftReceivedAt)return '이미 수령 · '+time(p.giftReceivedAt)+' · '+operators.actorName(p.giftActor);
 return '';
}
async function markGiftReceived(id,button){
 if(!operators.deviceName()){say('먼저 태블릿 이름을 저장해 주세요.');return;}button.disabled=true;
 try{await runTransaction(db,async tx=>{const ref=doc(db,'stage2_people',id),snap=await tx.get(ref);if(!snap.exists())throw Error('참석자 정보를 찾을 수 없습니다.');const p=snap.data(),error=giftError(p);if(error)throw Error(error);
 if(!p.giftScannedAt)throw Error('기념품 QR 확인 후 수령 완료를 기록할 수 있습니다.');
 tx.update(ref,{giftReceivedAt:serverTimestamp(),giftActor:auth.currentUser.email,giftDevice:operators.deviceName(),sheetSyncPending:true});});giftQueue.delete(id);showGiftResult('green','수령완료','','기념품 지급을 기록했습니다.');say('기념품 수령을 기록했습니다.');}
 catch(e){showGiftResult('red','수령 처리 확인','',e.message||'기록하지 못했습니다. 연결 복구 후 다시 스캔해 주세요.');say(e.message);button.disabled=false;}
}
function stopGiftCamera(){if(giftFrame)cancelAnimationFrame(giftFrame);giftFrame=null;if(giftStream)giftStream.getTracks().forEach(t=>t.stop());giftStream=null;}
$('giftCameraToggle').onclick=()=>{giftFacing=giftFacing==='user'?'environment':'user';$('giftCameraToggle').textContent=giftFacing==='user'?'후면 카메라로 전환':'전면 카메라로 전환';stopGiftCamera();startGiftCamera();};
async function startGiftCamera(){if(!auth?.currentUser||view!=='gift')return;try{if(!giftStream?.getVideoTracks().some(t=>t.readyState==='live'))giftStream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:giftFacing},width:{ideal:1280}}});const v=$('giftVideo');v.srcObject=giftStream;await v.play();$('giftStatus').textContent='QR을 카메라에 보여 주세요';let prev=0;const scan=now=>{if(!giftStream||view!=='gift')return;if(now-prev>120&&v.readyState>=2){prev=now;const c=$('giftFrame'),scale=Math.min(1,960/v.videoWidth);c.width=Math.round(v.videoWidth*scale);c.height=Math.round(v.videoHeight*scale);const cx=c.getContext('2d',{willReadFrequently:true});cx.drawImage(v,0,0,c.width,c.height);const q=window.jsQR(cx.getImageData(0,0,c.width,c.height).data,c.width,c.height,{inversionAttempts:'dontInvert'});if(q&&!$('giftConfirm').hidden){}else if(q)giftScanned(q.data);}giftFrame=requestAnimationFrame(scan)};giftFrame=requestAnimationFrame(scan);}catch(e){$('giftStatus').textContent='카메라를 사용할 수 없습니다. 권한을 확인해 주세요.';}}
let giftScanBusy=false,giftLastRaw=null;
async function giftScanned(raw){
 if(giftScanBusy||(raw===giftLastRaw&&Date.now()-giftLastScan<2500))return;const m=/^AX26(?:TEST)?:([a-f0-9]{32})$/.exec(raw);
 if(!m){showGiftResult('red','등록 QR을 확인해 주세요.','','');return;}
 if(!operators.deviceName()){showGiftResult('red','태블릿 이름 필요','','상단에서 태블릿 이름을 저장해 주세요.');return;}
 giftScanBusy=true;giftLastScan=Date.now();giftLastRaw=raw;let person;
 try{await runTransaction(db,async tx=>{const ref=doc(db,'stage2_people',m[1]),fresh=await tx.get(ref);if(!fresh.exists())throw Error('사전등록 정보를 찾을 수 없습니다.');const d=fresh.data();person=d;const error=giftError(d);if(error)throw Error(error);
 
 tx.update(ref,{giftScannedAt:serverTimestamp(),giftScanActor:auth.currentUser.email,giftScanDevice:operators.deviceName(),giftScanLeaseUntil:Timestamp.fromMillis(Date.now()+90000)});});
 giftSelected=m[1];giftQueue.set(m[1],{id:m[1],name:person.name,org:person.org,scannedAt:Date.now()});showGiftResult('green',person.name+'님 감사합니다!','기념품 받아가세요!','');$('giftResultPerson').append(categoryChip(person));
 }catch(e){const incomplete=e.message==='만족도 조사 미완료';showGiftResult(incomplete?'orange':'red',incomplete?'설문 미완료':'지급 확인',person?person.name+' · '+person.org:'',incomplete?'안내 포스터 QR 또는 기존 발급 링크에서 직접 설문을 완료한 뒤 다시 보여주세요.':e.message);if(person)$('giftResultPerson').append(categoryChip(person));}
 finally{giftScanBusy=false;}
}
function categoryChip(p){const names={'스타트업':'스타트업','학계':'학계','일반':'일반','운영진':'운영진',startup:'스타트업',guest:'일반',staff:'운영진'};const label=names[p.category]||'구분 확인 필요',color=label==='학계'?'#0b3e4b':label==='스타트업'?'#e8d6ae':'#f45a22';const e=document.createElement('span');e.textContent=label;e.style.cssText='display:inline-block;margin-left:6px;padding:3px 7px;border-radius:12px;font-size:11px;white-space:nowrap;background:'+color+';color:'+(label==='스타트업'?'#083e4b':'white');return e;}
let deskSort=null,deskDirection=1;
function deskTime(value){const n=value?.toMillis?.()??(typeof value==='number'?value:Date.parse(value));return Number.isFinite(n)?n:0;}
function deskActivity(p,email){const events=[['qrIssuedAt',null],['arrivalAt',p.arrivalActor],['checkedInAt',p.actor],['surveyUpdatedAt',p.actor||p.arrivalActor],['surveyDoneAt',p.actor||p.arrivalActor],['giftScannedAt',p.giftScanActor],['giftReceivedAt',p.giftActor]];return Math.max(0,...events.map(([key,actor])=>!email||actor===email?deskTime(p[key]):0));}
function deskCompare(a,b){const name=()=>String(a.name||'').localeCompare(String(b.name||''),'ko');if(deskSort){const x=deskValue(a,deskSort),y=deskValue(b,deskSort);return deskDirection*(typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'ko'))||name();}if(!operators.canViewAll()){const own=deskActivity(b,auth.currentUser.email)-deskActivity(a,auth.currentUser.email);if(own)return own;}return deskActivity(b)-deskActivity(a)||name();}
function deskValue(p,key){switch(key){case 'name':return p.name||'';case 'org':return p.org||'';case 'registration':return p.onsiteRegistration===true?'현장등록':'사전등록';case 'category':return p.category||'구분 확인 필요';case 'consent':return p.photoConsent===true?'촬영 동의':p.photoConsent===false?'촬영 비동의':'QR 미발급';case 'checkin':return p.checkedInAt?.toMillis?.()||Date.parse(p.checkedInAt)||0;case 'survey':return deskTime(p.surveyUpdatedAt||p.surveyDoneAt);case 'gift':return p.giftReceivedAt?'수령완료':p.status!=='complete'?'미체크인':!p.surveyDoneAt?'설문 미완료':'QR 재확인 필요';case 'actor':return operators.actorName(p.giftActor||p.giftScanActor||p.arrivalActor||p.actor)||'';default:return '';}}
function renderPeople(snapshot){
 $('scopeLabel').textContent=deskSort?'전체 참석자 · 선택한 열 정렬':operators.canViewAll()?'전체 참석자 · 전체 운영 최근 처리 순':'전체 참석자 · 내 계정 최근 처리 우선';
 const people=snapshot.docs.map(s=>({id:s.id,...s.data()}));const arrived=people.filter(p=>p.arrivalAt).length;
 $('deskCount').textContent=`전체 ${people.length}명 · 체크인 ${people.filter(p=>p.status==='complete').length}명 · 설문 ${people.filter(p=>p.surveyDoneAt).length}명 · 수령 ${people.filter(p=>p.giftReceivedAt).length}명`;
 const term=$('deskSearch').value.trim().toLocaleLowerCase();
 const list=people.filter(p=>{if($('speakerOnly').checked&&p.isSpeaker!==true)return false;const isArrived=!!p.arrivalAt;if(activeFilter==='arrived'&&!isArrived)return false;if(activeFilter==='not-arrived'&&isArrived)return false;return !term||`${p.name||''} ${p.org||''}`.toLocaleLowerCase().includes(term);})
  .sort(deskCompare);
 const body=$('deskRows'),fragment=document.createDocumentFragment();$('emptyDesk').hidden=list.length>0;
 for(const p of list){
  const tr=document.createElement('tr');if(p.photoConsent===false)tr.className='needs-no-consent';
  const name=create('td',p.name||'','desk-name'),org=create('td',p.org||'','desk-org');
  if(p.isSpeaker===true)name.append(create('span','발표','desk-pill speaker-pill'));
  const categoryCell=document.createElement('td');categoryCell.append(categoryChip(p));
  const consentCell=document.createElement('td');consentCell.append(create('span',p.photoConsent===true?'촬영 동의':p.photoConsent===false?'촬영 비동의':'QR 미발급',p.photoConsent===true?'desk-pill':p.photoConsent===false?'desk-pill no-consent':'desk-pill pending'));
  const sigCell=document.createElement('td');const active=p.status==='signing'&&p.leaseUntil?.toMillis()>Date.now();const sigText=p.status==='complete'?'완료':active?'진행 중':p.arrivalAt?'대기':'미도착';sigCell.append(create('span',sigText,p.status==='complete'?'desk-pill':active?'desk-pill pending':'desk-pill pending'));
  const giftCell=document.createElement('td');
  if(p.status!=='complete')giftCell.append(create('span','미체크인','desk-pill pending'));
  else if(p.giftReceivedAt)giftCell.append(create('span','수령완료','desk-pill'));
  else if(!p.surveyDoneAt)giftCell.append(create('span','설문 미완료','desk-pill pending'));
  else if(p.giftScannedAt){const b=create('button','전달 · 수령완료','desk-gift-button');b.onclick=()=>markGiftReceived(p.id,b);giftCell.append(b);}
  else giftCell.append(create('span','QR 재확인 필요','desk-pill pending'));
  const surveyCell=document.createElement('td');surveyCell.append(create('span',p.surveyDoneAt?'완료':'미완료',p.surveyDoneAt?'desk-pill':'desk-pill pending'));
  const who=p.giftActor||p.giftScanActor||p.arrivalActor||p.actor;const actorCell=create('td',operators.actorName(who));
  tr.append(name,org,categoryCell,sigCell,surveyCell,giftCell,actorCell,consentCell,create('td',p.onsiteRegistration===true?'현장등록':'사전등록'));fragment.append(tr);
 }
 body.replaceChildren(fragment);

}
document.querySelectorAll('[data-sort]').forEach(b=>b.addEventListener('click',()=>{deskDirection=deskSort===b.dataset.sort?-deskDirection:1;deskSort=b.dataset.sort;document.querySelectorAll('[data-sort]').forEach(x=>{x.parentElement.removeAttribute('aria-sort');x.textContent=x.textContent.replace(/ [▲▼↕]+$/,'')+(x===b?(deskDirection===1?' ▲':' ▼'):' ▲▼');});b.parentElement.setAttribute('aria-sort',deskDirection===1?'ascending':'descending');if(window.latestPeople)renderPeople(window.latestPeople);}));
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{activeFilter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('is-active',x===b));if(window.latestPeople)renderPeople(window.latestPeople);});
$('deskSearch').addEventListener('input',()=>{if(window.latestPeople)renderPeople(window.latestPeople);});
$('speakerOnly').addEventListener('change',()=>{if(window.latestPeople)renderPeople(window.latestPeople);});
$('login').onclick=async()=>{try{const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,provider);}catch(e){say('로그인 실패: '+e.message);}};
$('logout').onclick=async()=>{await cancelSelection();stopCamera();await signOut(auth);};
window.addEventListener('pagehide',()=>{stopCamera();stopGiftCamera();});
if(!firebaseConfig.apiKey||!firebaseConfig.appId){say('Firebase 웹 앱 설정이 필요합니다. 설정 안내에 따라 public/config.js를 채워 주세요.');$('login').disabled=true;}
else{initializeApp(firebaseConfig);auth=getAuth();db=getFirestore();await setPersistence(auth,browserLocalPersistence);
 onAuthStateChanged(auth,async user=>{if(unsubscribe){unsubscribe();unsubscribe=null;}operators.cleanup();$('adminMenu').hidden=true;giftQueue.clear();clearPerson();stopCamera();stopGiftCamera();closeGiftResult();$('app').hidden=true;$('logout').hidden=!user;$('login').hidden=!!user;
 if(!user){$('deskRows').replaceChildren();$('deskCount').textContent='';window.latestPeople=null;say('등록된 운영자 회사 계정으로 로그인해 주세요.');return;}
 try{if(!await operators.connect(db,user,()=>{stopCamera();stopGiftCamera();$('app').hidden=true;signOut(auth);})) {say('허용된 운영 계정이 아닙니다. 마스터 관리자에게 계정 추가를 요청하세요.');return;}}catch{say('운영 권한을 확인하지 못했습니다. 연결을 확인하고 다시 로그인해 주세요.');return;}if(!operators.canCheckin())view='gift';
 $('app').hidden=false;showView(view);say('로그인 완료 · '+user.email);if(view==='checkin')startCamera();if(view==='gift')startGiftCamera();
 unsubscribe=onSnapshot(collection(db,'stage2_people'),{includeMetadataChanges:true},s=>{if(s.metadata.fromCache || s.metadata.hasPendingWrites){say('서버 연결 확인 중입니다. 저장 전 캐시 정보는 확정 출석이 아닙니다.');return;}const visible=s.docs;window.latestPeople={docs:visible};renderPeople(window.latestPeople);say('실시간 연결됨 · 등록 명단 '+visible.length+'명');},e=>say('실시간 연결 오류: '+e.message));
 });}
