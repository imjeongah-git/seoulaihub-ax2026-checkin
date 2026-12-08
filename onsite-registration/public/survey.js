/* Public survey uses the same verified session and the same QR token. */
let surveyPerson=null,surveyState=null,surveyOffset=0,surveyDraft=null,surveyRequestId=null,surveyStatusBusy=false;
function surveyAccept(r){surveyState={...(surveyState||{}),...r};if(r.serverNow)surveyOffset=Date.parse(r.serverNow)-Date.now();refreshSurveyButton();}
window.refreshSurveyButton=function(){
 const b=$('surveyOpen');if(!b||!surveyPerson)return;const s=surveyState||{},now=Date.now()+surveyOffset,opens=Date.parse(s.surveyOpensAt),closed=now>Date.parse(s.surveyClosesAt),opened=Number.isFinite(opens)&&now>=opens;
 b.disabled=busy||!s.checkedIn||!opened||closed;
 b.title=closed?'만족도 조사 종료':!opened?'만족도 조사 · '+(Number.isFinite(opens)?new Date(opens).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}):'15:00')+'부터 참여 가능':!s.checkedIn?'만족도 조사 · 체크인 후 참여 가능':s.surveyDone?'만족도 답변 수정':'만족도 조사 참여';
 b.textContent='만족도설문';$('giftBadge').hidden=!s.surveyDone;$('giftBadge').textContent=s.giftReceived?'기념품 수령완료':'설문 완료 · 행사 당일 기념품 수령 가능';$('ticket').classList.remove('survey-complete');
 $('surveyHint').textContent=s.surveyDone?'등록 QR은 그대로입니다. 기념품 데스크에서 같은 QR을 보여주세요. 지급은 행사 당일에만 가능합니다.':!s.checkedIn?'체크인을 완료하면 설문에 참여할 수 있습니다.':'설문 제출 후 행사 당일 기념품을 수령하실 수 있습니다.';
};
window.surveyCardReady=function(p){if(surveyPerson?.token!==p.token){surveyDraft=null;surveyRequestId=null;}surveyPerson=p;surveyAccept(p);};
window.surveyReset=function(){surveyPerson=null;surveyState=null;surveyDraft=null;surveyRequestId=null;$('giftBadge').hidden=true;$('surveyForm').replaceChildren();};
async function surveyRpc(action,args={}){if(!window.google?.script?.run)return {ok:false,code:'CLOSED'};return rpc(action,{session,...args});}
function surveyError(r){const msg={SURVEY_NOT_OPEN:'아직 설문 참여 시간이 아닙니다.',SURVEY_CLOSED:'설문 응답 기간이 종료되었습니다.',CHECKIN_REQUIRED:'체크인 완료 후 참여해 주세요.',INVALID_SURVEY:'필수 응답과 선택 개수를 확인해 주세요.'};if(r.code==='EXPIRED'){session=null;panel('lookupPanel',1);message('확인 시간이 지났습니다. 이름과 전화 끝 4자리로 다시 조회해 주세요.');}else message(msg[r.code]||errors[r.code]||errors.RETRY);}
$('surveyOpen').onclick=async()=>{if(busy||!surveyPerson)return;lock(true);message('설문 참여 상태를 확인하고 있습니다.');try{const r=await surveyRpc('surveyGet');if(!r.ok){surveyError(r);return;}surveyAccept(r);if(!r.checkedIn||Date.now()+surveyOffset<Date.parse(r.surveyOpensAt)||Date.now()+surveyOffset>Date.parse(r.surveyClosesAt)){message('현재 설문에 참여할 수 없습니다. 참여 시간과 체크인 상태를 확인해 주세요.');return;}AXSurvey.render($('surveyForm'),surveyDraft?.token===surveyPerson.token?surveyDraft.answers:r.answers);$('surveyIdentity').textContent=surveyPerson.name+' · '+surveyPerson.org;panel('surveyPanel',3);message('');$('surveyTitle').focus();$('surveyPanel').scrollIntoView({block:'start'});}catch{message('설문을 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.');}finally{lock(false);}};
$('surveyBack').onclick=()=>{panel('cardPanel',3);refreshSurveyButton();};
$('surveyForm').oninput=()=>{surveyRequestId=null;};
$('surveyForm').onsubmit=async e=>{e.preventDefault();if(busy)return;let answers;try{answers=AXSurvey.collect(e.target);}catch(err){message(err.message);return;}surveyDraft={token:surveyPerson.token,answers};surveyRequestId ||= crypto.randomUUID().replaceAll('-','');const current=epoch;lock(true);message('응답을 저장하고 있습니다.');try{const r=await surveyRpc('survey',{answers,requestId:surveyRequestId});if(current!==epoch)return;if(!r.ok){surveyError(r);return;}surveyAccept(r);surveyDraft=null;surveyRequestId=null;panel('cardPanel',3);message('설문 응답을 저장했습니다. 행사 당일 같은 등록 QR로 기념품을 수령해 주세요.');}catch{message('저장 결과를 확인하지 못했습니다. 같은 답변으로 다시 시도해 주세요.');}finally{lock(false);}};
// No continuous subscription. Refresh only on explicit opening, focus, or opening-time boundary.
async function refreshSurveyStatus(force=false){if(!surveyPerson||!session||busy||surveyStatusBusy||(document.hidden&&!force))return;surveyStatusBusy=true;try{const r=await surveyRpc('status');if(r.ok)surveyAccept(r);else if(r.code==='EXPIRED')surveyError(r);}catch{}finally{surveyStatusBusy=false;}}
setInterval(()=>{const before=$('surveyOpen').disabled;refreshSurveyButton();if(before&&!$('surveyOpen').disabled)refreshSurveyStatus();},1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSurveyStatus();});
window.addEventListener('focus',()=>refreshSurveyStatus());

$('surveyRefresh').onclick=()=>refreshSurveyStatus(true);

window.refreshSurveySubmit=()=>{const form=$('surveyForm'),button=form.querySelector('button[type=submit]');if(!button)return;let valid=false;try{AXSurvey.collect(form);valid=form.checkValidity();}catch{}button.disabled=busy||!valid;};
$('surveyForm').addEventListener('input',()=>refreshSurveySubmit());$('surveyForm').addEventListener('change',()=>refreshSurveySubmit());
