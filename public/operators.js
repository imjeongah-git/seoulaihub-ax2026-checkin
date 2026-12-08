import {collection,doc,onSnapshot,getDocFromServer,setDoc,deleteDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js';
export const MASTER='master@example.org';
let role=null,dbRef=null,userRef=null,watch=null,accountsWatch=null,noticesWatch=null,names=new Map();
export const isMaster=()=>role==='master';
export const canViewAll=()=>['master','supervisor'].includes(role);
export const canCheckin=()=>['master','supervisor','operator'].includes(role);
export function deviceName(){return userRef?.email||'operator';}
export function actorName(email){return names.get(email)||email||'기록 없음';}
export function mine(p){return canViewAll()||p.arrivalActor===userRef?.email||p.giftScanActor===userRef?.email;}
export function cleanup(){watch?.();accountsWatch?.();noticesWatch?.();watch=null;accountsWatch=null;noticesWatch=null;role=null;names.clear();document.querySelector('#operatorRows')?.replaceChildren();}
function showRoles(){document.querySelectorAll('[data-view]').forEach(b=>{b.hidden=['operators','notices'].includes(b.dataset.view)?!isMaster():['checkin','samples'].includes(b.dataset.view)?!canCheckin():false;});document.querySelector('#scopeLabel').textContent=canViewAll()?'전체 참석자 · 전체 운영 최근 처리 순':'전체 참석자 · 내 계정 최근 처리 우선';document.querySelector('#deskSearch').value='';}
export async function connect(db,user,onRevoked){
 cleanup();dbRef=db;userRef=user;if(!user.emailVerified)return false;
 if(user.email===MASTER)role='master';else{const s=await getDocFromServer(doc(db,'staff_access',user.email));if(!s.exists()||!s.data().active||!['operator','gift','supervisor'].includes(s.data().role))return false;role=s.data().role;
 watch=onSnapshot(doc(db,'staff_access',user.email),snap=>{if(!snap.exists()||!snap.data().active||snap.data().role!==role)onRevoked();},onRevoked);}
 showRoles();
 if(canViewAll()){
  accountsWatch=onSnapshot(collection(db,'staff_access'),s=>{names=new Map(s.docs.map(d=>[d.id,d.data().name]));if(isMaster())renderAccounts(s.docs);});
 }
 if(isMaster()){
  let editing=null;const form=document.querySelector('#noticeForm'),text=document.querySelector('#noticeText'),cancel=document.querySelector('#noticeCancel'),feedback=document.querySelector('#noticeAdminStatus');
  const resetNotice=()=>{editing=null;form.reset();cancel.hidden=true;};cancel.onclick=resetNotice;
  form.onsubmit=async e=>{e.preventDefault();const value=text.value.trim();if(!value||value.length>2000)return;const btn=form.querySelector('[type=submit]');btn.disabled=true;try{const ref=editing?doc(db,'event_notices',editing):doc(collection(db,'event_notices'));await setDoc(ref,{text:value,updatedAt:serverTimestamp(),updatedBy:user.email});resetNotice();feedback.textContent='공지사항을 저장했습니다.';}catch{feedback.textContent='저장하지 못했습니다. 연결을 확인해 주세요.';}finally{btn.disabled=false;}};
  noticesWatch=onSnapshot(collection(db,'event_notices'),{includeMetadataChanges:true},snap=>{if(snap.metadata.hasPendingWrites)return;const list=document.querySelector('#noticeAdminList');list.replaceChildren();const items=snap.docs.sort((a,b)=>(b.data().updatedAt?.toMillis?.()||0)-(a.data().updatedAt?.toMillis?.()||0));for(const item of items){const box=document.createElement('article'),content=document.createElement('p'),edit=document.createElement('button'),del=document.createElement('button');content.textContent=item.data().text;content.style.whiteSpace='pre-wrap';edit.type=del.type='button';edit.textContent='수정';del.textContent='삭제';edit.onclick=()=>{editing=item.id;text.value=item.data().text;cancel.hidden=false;text.focus();};del.onclick=async()=>{if(!confirm('이 공지를 삭제할까요?'))return;try{await deleteDoc(doc(db,'event_notices',item.id));if(editing===item.id)resetNotice();feedback.textContent='공지사항을 삭제했습니다.';}catch{feedback.textContent='삭제하지 못했습니다.';}};box.append(content,edit,del);list.append(box);}},()=>{feedback.textContent='공지 목록을 불러오지 못했습니다.';});

  document.querySelector('#operatorForm').onsubmit=async e=>{e.preventDefault();const f=e.target,email=f.elements.email.value.trim().toLowerCase(),name=f.elements.name.value.trim();if(!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)||email===MASTER||!name){document.querySelector('#operatorAdminStatus').textContent='추가할 구글 계정과 이름을 확인해 주세요.';return;}const b=f.querySelector('button');b.disabled=true;try{await setDoc(doc(db,'staff_access',email),{name,role:f.elements.role.value,active:f.elements.active.checked,updatedAt:serverTimestamp(),updatedBy:user.email});document.querySelector('#operatorAdminStatus').textContent='운영 계정을 저장했습니다. 해당 직원이 자기 계정으로 로그인하면 적용됩니다.';f.reset();f.elements.active.checked=true;}catch{document.querySelector('#operatorAdminStatus').textContent='계정을 저장하지 못했습니다. 연결과 권한을 확인해 주세요.';}finally{b.disabled=false;}};
 }
 return true;
}
function renderAccounts(docs){const body=document.querySelector('#operatorRows');body.replaceChildren();for(const d of docs){const p=d.data(),tr=document.createElement('tr');for(const value of [p.name,d.id,p.role==='supervisor'?'운영총괄':p.role==='gift'?'기념품 전용':'체크인·기념품',p.active?'사용 중':'접근 중지']){const td=document.createElement('td');td.textContent=value;tr.append(td);}const td=document.createElement('td'),b=document.createElement('button');b.textContent='수정';b.onclick=()=>{const f=document.querySelector('#operatorForm');f.elements.email.value=d.id;f.elements.name.value=p.name;f.elements.role.value=p.role;f.elements.active.checked=p.active;f.scrollIntoView({behavior:'smooth'});};const remove=document.createElement('button');remove.textContent='삭제';remove.onclick=async()=>{if(!confirm(p.name+' ('+d.id+') 운영 계정을 삭제할까요? 기존 처리 이력은 유지됩니다.'))return;remove.disabled=true;try{await deleteDoc(doc(dbRef,'staff_access',d.id));document.querySelector('#operatorAdminStatus').textContent='운영 계정을 삭제했습니다. 기존 처리 이력은 유지됩니다.';}catch{document.querySelector('#operatorAdminStatus').textContent='삭제하지 못했습니다. 연결과 관리자 권한을 확인해 주세요.';remove.disabled=false;}};td.append(b,remove);tr.append(td);body.append(tr);}}
