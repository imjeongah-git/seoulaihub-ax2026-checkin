const fs=require('fs');
const {chromium}=require('C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
(async()=>{
 const key='a'.repeat(64),html=fs.readFileSync('onsite-registration/apps-script/OnsiteRehearsalPage.html','utf8').replace('__REHEARSAL_KEY__',key);
 const browser=await chromium.launch({channel:'chrome',headless:true}),context=await browser.newContext({viewport:{width:390,height:844}});
 await context.addInitScript(()=>{
  window.sent=[];
  window.google={script:{run:{withSuccessHandler(ok){
   return {withFailureHandler(){return {
    onsiteRequest(input){window.sent.push(input);setTimeout(()=>ok(input.action==='prepare'?{ok:true,session:'b'.repeat(64)}:{ok:true,name:'가상 검증자',org:'가상 기관',category:'guest',photoConsent:true,token:'AX26TEST:'+'c'.repeat(32),checkedIn:false}),0)},
    onsiteSurveyRequest(){setTimeout(()=>ok({ok:true,checkedIn:false}),0)}
   };}};
  }}}};
 });
 await context.route('https://rehearsal.invalid/**',r=>r.fulfill({contentType:'text/html',body:html}));
 const p=await context.newPage();await p.goto('https://rehearsal.invalid/');await p.locator('input[name=program]').first().check();
 for(const [id,v] of [['company','가상 기관'],['fullName','가상 검증자'],['position','담당자'],['email','test@example.com'],['phone','01012345678']])await p.locator('#'+id).fill(v);
 await p.locator('#onsiteForm button').click();await p.locator('#consentPanel').waitFor({state:'visible'});await p.locator('input[name=consent][value=no]').check();await p.locator('#consentForm button[type=submit]').click();if(await p.evaluate(()=>sent.length)!==1)throw Error('refusal called API');
 await p.locator('input[name=consent][value=yes]').check();await p.locator('#consentForm button[type=submit]').click();await p.locator('#cardPanel').waitFor({state:'visible'});
 const result=await p.evaluate(()=>({count:sent.length,mode:sent.map(x=>x.mode),sameKey:sent.every(x=>x.rehearsalKey==='a'.repeat(64)),token:document.getElementById('qr').dataset.token,label:document.getElementById('category').textContent}));
 if(result.count!==2||!result.sameKey||result.mode.some(x=>x!=='rehearsal')||!result.token.startsWith('AX26TEST:')||result.label!=='GUEST')throw Error('incorrect request');
 console.log(JSON.stringify({rehearsalKeySentToApi:true,refusalDidNotIssue:true,testQrShown:true,guestCard:true}));await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
