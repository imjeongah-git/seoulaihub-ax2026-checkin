/** Pure registration validation and idempotency core. Storage is injected. */
const OnsiteRegistration = (() => {
  const programs = Object.freeze(['AI Seoul Fellow 참여기업','AI Seoul Fellow 연구실','고성능 컴퓨팅 지원사업 참여기업','AX 지원사업 공급기업','AX 지원사업 수요기업','오픈이노베이션 참여 스타트업','오픈이노베이션 수요기관 및 기업','서울 AI 허브 소속기업(참여기업 외 허브 입주, 멤버십 기업)','기타']);
  function validate(input) {
    if (!input || typeof input !== 'object') throw Error('INVALID');
    const clean = key => { const v = input[key]; if (typeof v !== 'string') throw Error('INVALID'); return v.normalize('NFKC').trim(); };
    const name=clean('name'), org=clean('org'), position=clean('position'), email=clean('email'), phone=clean('phone').replace(/\D/g,''), other=typeof input.other==='string'?input.other.normalize('NFKC').trim():'';
    if (!Array.isArray(input.programs) || input.programs.length===0 || new Set(input.programs).size!==input.programs.length || input.programs.some(x=>!programs.includes(x)) || (input.programs.includes('기타') && (!other || other.length>100))) throw Error('INVALID_PROGRAM');
    if (!name || name.length>80 || !org || org.length>100 || !position || position.length>80 || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^010\d{8}$/.test(phone)) throw Error('INVALID');
    return {name,org,position,email,phone,programs:input.programs.slice(),other:input.programs.includes('기타')?other:''};
  }
  async function prepare(store, input) {
    const data=validate(input);
    if(await store.phoneExists(data.phone)) throw Error('DUPLICATE');
    return store.createDraft(data);
  }
  async function issue(store, session, consent) {
    if(consent!==true) throw Error('CONSENT_REQUIRED');
    return store.withLock(async()=>{
      const draft=await store.getDraft(session); if(!draft) throw Error('EXPIRED');
      const completed=await store.getCompleted(draft.requestId); if(completed) return completed;
      if(await store.phoneExistsExceptRequest(draft.data.phone,draft.requestId)) throw Error('DUPLICATE');
      return store.commitOrResume(draft);
    });
  }
  return {programs,validate,prepare,issue};
})();
if(typeof module!=='undefined') module.exports=OnsiteRegistration;
