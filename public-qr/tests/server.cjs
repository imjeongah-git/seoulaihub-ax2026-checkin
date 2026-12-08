const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const props=new Map([['PQ_PREVIEW_ENABLED','true'],['PQ_SECRET','test-secret']]),cache=new Map(),docs=new Map();let commits=0,loseResponse=false;
const id='a'.repeat(32),person={name:'시험 참석자',org:'시험 소속',category:'startup',eligible:true,testOnly:true,photoConsent:null,status:'waiting'};
const ctx=vm.createContext({Date,JSON,Error,String,Number,Array,Object,PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty:(k,v)=>props.set(k,v)})},CacheService:{getScriptCache:()=>({get:k=>cache.get(k)||null,put:(k,v)=>cache.set(k,v)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{getUuid:()=>crypto.randomUUID(),computeHmacSha256Signature:(v,k)=>Array.from(crypto.createHmac('sha256',k).update(v).digest())}});
vm.runInContext(fs.readFileSync(__dirname+'/../apps-script/PublicQr.gs','utf8'),ctx);
function doc(p){return {name:'projects/test/databases/(default)/documents/qr_preview_people/'+id,fields:ctx.pqFields_(p),updateTime:'v1'};}
docs.set('people/'+id,doc(person));docs.set('index/'+ctx.pqKey_('시험 참석자','1234'),doc({count:1,personId:id}));docs.set('index/'+ctx.pqKey_('중복 시험','1234'),doc({count:2}));
ctx.pqGet_=(c,i)=>docs.get(c+'/'+i)||null;
ctx.pqFetch_=(p,m,body)=>{assert.equal(p,':commit');assert.equal(body.writes.length,2);assert.equal(body.writes[0].currentDocument.updateTime,'v1');assert.equal(body.writes[1].currentDocument.exists,false);const current=ctx.pqData_(docs.get('people/'+id)),patch=ctx.pqData_(body.writes[0].update);docs.set('people/'+id,doc({...current,...patch}));commits++;if(loseResponse)throw Error('response lost');return {};};
const req=x=>ctx.publicQrRequest(x);let passed=0;function test(name,fn){fn();console.log('PASS '+name);passed++;}
test('disabled by default without enable property',()=>{props.delete('PQ_PREVIEW_ENABLED');assert.equal(req({action:'lookup'}).code,'CLOSED');props.set('PQ_PREVIEW_ENABLED','true');});
test('normalization handles spaces, dashes, fullwidth, case',()=>assert.equal(ctx.pqNorm_(' A — Ｂ - C '),'abc'));
test('invalid last4 rejected',()=>assert.equal(req({action:'lookup',name:'시험 참석자',last4:'12345'}).code,'NOT_UNIQUE'));
test('collision and not found give same generic response',()=>{assert.equal(req({action:'lookup',name:'중복 시험',last4:'1234'}).code,'NOT_UNIQUE');assert.equal(req({action:'lookup',name:'없음',last4:'1234'}).code,'NOT_UNIQUE');});
let lookup;test('single lookup returns minimum fields and no token before consent',()=>{lookup=req({action:'lookup',name:'시험-참석자',last4:'12-34'});assert.equal(lookup.ok,true);assert.equal(lookup.issued,null);assert.equal(lookup.token,undefined);assert.equal(lookup.phone,undefined);assert.match(lookup.session,/^[a-f0-9]{64}$/);});
test('forged or expired session refused',()=>assert.equal(req({action:'issue',session:'0'.repeat(64),photoConsent:false}).code,'EXPIRED'));
test('string boolean and missing choice refused',()=>assert.equal(req({action:'issue',session:lookup.session,photoConsent:'false'}).code,'EXPIRED'));
test('decline stored atomically despite response loss',()=>{loseResponse=true;assert.equal(req({action:'issue',session:lookup.session,photoConsent:false}).code,'RETRY');assert.equal(commits,1);});
test('retry returns same token without extra write',()=>{loseResponse=false;const r=req({action:'issue',session:lookup.session,photoConsent:false});assert.equal(r.ok,true);assert.equal(r.token,'AX26PREVIEW:'+id);assert.equal(r.photoConsent,false);assert.equal(commits,1);});
test('public replay cannot overwrite saved consent',()=>{assert.equal(req({action:'issue',session:lookup.session,photoConsent:true}).photoConsent,false);assert.equal(commits,1);});
test('relookup preserves QR',()=>assert.equal(req({action:'lookup',name:'시험참석자',last4:'1234'}).issued.token,'AX26PREVIEW:'+id));
test('per-identity budget',()=>{for(let i=0;i<8;i++)req({action:'lookup',name:'시험참석자',last4:'1234'});assert.equal(req({action:'lookup',name:'시험참석자',last4:'1234'}).code,'LIMIT');});
test('persistent global budget survives identity changes',()=>{props.set('PQ_BUDGET',JSON.stringify({minute:{bucket:Math.floor(Date.now()/60000),n:120}}));assert.equal(req({action:'lookup',name:'새이름',last4:'4321'}).code,'LIMIT');});
console.log(passed+' server tests passed (mock services; not live Firestore).');
