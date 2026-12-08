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
