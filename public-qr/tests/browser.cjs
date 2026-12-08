const {chromium}=require('C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'});const errors=[],report=[];
for(const width of [320,390,768,1440]){const page=await browser.newPage({viewport:{width,height:900}});page.on('pageerror',e=>errors.push(e.message));
await page.goto('file:///'+path.resolve(__dirname,'../public/index.html').replace(/\\/g,'/'));
await page.locator('#name').fill('시험- 참석자');await page.locator('#last4').fill('12-34');await page.locator('#lookupForm button').click();await page.locator('#consentPanel').waitFor({state:'visible'});
assert.equal(await page.locator('input[name=consent]:checked').count(),0);
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
await page.locator('[value=no]').check();assert.equal(await page.locator('#declineBefore').isVisible(),true);
if(width===390)await page.screenshot({path:path.resolve(__dirname,'../consent-preview.png'),fullPage:true});
await page.locator('#consentForm button').click();await page.locator('#cardPanel').waitFor({state:'visible'});
assert.equal(await page.locator('#cardConsent').textContent(),'촬영 비동의');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
await page.addScriptTag({path:path.resolve(__dirname,'../public/vendor/jsQR.js')});
const token=await page.evaluate(()=>{const c=document.querySelector('#qr canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height);return jsQR(d.data,d.width,d.height)?.data});assert.match(token,/^AX26PREVIEW:[a-f0-9]{32}$/);
if(width===390)await page.screenshot({path:path.resolve(__dirname,'../card-preview.png'),fullPage:true});
await page.locator('#cardPanel .reset').click();await page.locator('#name').fill('시험참석자');await page.locator('#last4').fill('1234');await page.locator('#lookupForm button').click();await page.locator('#cardPanel').waitFor({state:'visible'});
assert.equal(await page.locator('#cardConsent').textContent(),'촬영 비동의');
await page.locator('#cardPanel .reset').click();await page.locator('#name').fill('중복 시험');await page.locator('#last4').fill('1234');await page.locator('#lookupForm button').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('신청 정보를 확인할 수 없습니다'));
assert.equal(await page.locator('#cardPanel').isVisible(),false);assert.equal(await page.evaluate(()=>localStorage.length),0);
if(width===390){await page.reload();await page.screenshot({path:path.resolve(__dirname,'../lookup-preview.png'),fullPage:true});}
report.push({width,overflow:false,noPreselection:true,declineIssued:true,qrDecoded:token,relookupStable:true,collisionBlocked:true});await page.close();}
// Independent affirmative path.
const page=await browser.newPage();await page.goto('file:///'+path.resolve(__dirname,'../public/index.html').replace(/\\/g,'/'));await page.locator('#name').fill('시험 참석자');await page.locator('#last4').fill('1234');await page.locator('#lookupForm button').click();await page.locator('[value=yes]').check();await page.locator('#consentForm button').click();await page.locator('#cardPanel').waitFor({state:'visible'});assert.equal(await page.locator('#cardConsent').textContent(),'촬영 동의');assert.equal(await page.locator('#declineAfter').isVisible(),false);
assert.deepEqual(errors,[]);fs.writeFileSync(path.resolve(__dirname,'../verification.json'),JSON.stringify({mode:'local-fake-data-only',browser:'chromium',errors,report,affirmativePath:true,liveBackendTested:false,physicalPhonesTested:false},null,2));await browser.close();console.log('PASS 4 viewport sizes, both consent choices, QR decode, relookup, collision, no browser storage; zero page errors.');})().catch(e=>{console.error(e);process.exit(1)});
