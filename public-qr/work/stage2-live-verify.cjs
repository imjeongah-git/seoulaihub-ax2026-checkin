const {chromium}=require('C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const url='https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec?page=public-qr&mode=checkin-test';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000});await page.waitForTimeout(1500);let frame=page.frames().find(f=>f.url().includes('userCodeAppPanel'))?.childFrames()[0];
 if(!frame){for(const f of page.frames()){if(await f.locator('#name').count()){frame=f;break;}}}if(!frame)throw Error('QR form not found in Apps Script page.');
 await frame.locator('#name').fill('시험참석자 가');await frame.locator('#last4').fill('0191');await frame.locator('#lookupForm button').click();
 await frame.locator('#cardPanel').waitFor({state:'visible',timeout:20000});
 const qr=await frame.locator('#qr').getAttribute('title');const name=await frame.locator('#cardName').innerText();
 if(!/^AX26TEST:[a-f0-9]{32}$/.test(qr||''))throw Error('QR token does not match the scanner contract.');
 const response={title:await page.title(),name,qrFormat:'AX26TEST:<32 lowercase hex>',qr,scannerPatternAccepted:/^AX26TEST:([a-f0-9]{32})$/.test(qr),errors};
 console.log(JSON.stringify(response,null,2));await browser.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
