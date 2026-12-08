const fs=require('fs'),path=require('path'),os=require('os');
(async()=>{const saved=((c)=>c.tokens?.default||{client_id:c.oauth2ClientSettings.clientId,client_secret:c.oauth2ClientSettings.clientSecret,refresh_token:c.token.refresh_token})(JSON.parse(fs.readFileSync(path.join(os.homedir(),'.clasprc.json'),'utf8')));const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:saved.client_id,client_secret:saved.client_secret,refresh_token:saved.refresh_token,grant_type:'refresh_token'})}).then(r=>r.json());if(!token.access_token)throw Error('OAuth refresh failed');
const cases=[];function read(name,email,verified,collection,method,expected,mocks=[]){cases.push({name,expectation:expected,request:{path:'/databases/(default)/documents/'+collection,method,auth:email?{uid:email.split('@')[0],token:{email,email_verified:verified}}:null},functionMocks:mocks});}
const mock=(fn,val)=>({function:fn,args:[{anyValue:{}}],result:{value:val}});
read('anonymous denied',null,false,'stage2_people/test','get','DENY');
read('master reads attendees','master@example.org',true,'stage2_people/test','get','ALLOW');
read('unverified master denied','master@example.org',false,'stage2_people/test','get','DENY');
read('unregistered denied','unknown@seoulaihub.kr',true,'stage2_people/test','get','DENY',[mock('exists',false)]);
for(const role of ['operator','gift','supervisor'])read(role+' reads attendees','worker@seoulaihub.kr',true,'stage2_people/test','get','ALLOW',[mock('exists',true),mock('get',{data:{active:true,role}})]);
read('disabled account denied','worker@seoulaihub.kr',true,'stage2_people/test','get','DENY',[mock('exists',true),mock('get',{data:{active:false,role:'operator'}})]);
read('worker cannot list accounts','worker@seoulaihub.kr',true,'staff_access/test','list','DENY');
read('master lists accounts','master@example.org',true,'staff_access/test','list','ALLOW');
read('supervisor lists accounts','worker@seoulaihub.kr',true,'staff_access/test','list','ALLOW',[mock('exists',true),mock('get',{data:{active:true,role:'supervisor'}})]);
read('supervisor cannot delete accounts','worker@seoulaihub.kr',true,'staff_access/other@gmail.com','delete','DENY',[mock('exists',true),mock('get',{data:{active:true,role:'supervisor'}})]);
read('supervisor can read signatures','worker@seoulaihub.kr',true,'stage2_outbox/test','get','ALLOW',[mock('exists',true),mock('get',{data:{active:true,role:'supervisor'}})]);
read('worker can read own access','worker@seoulaihub.kr',true,'staff_access/worker@seoulaihub.kr','get','ALLOW');
read('worker cannot read other access','worker@seoulaihub.kr',true,'staff_access/other@seoulaihub.kr','get','DENY');
read('survey responses private even to master','master@example.org',true,'stage2_survey_outbox/test','get','DENY');
read('gift role cannot read signatures','worker@seoulaihub.kr',true,'stage2_outbox/test','get','DENY',[mock('exists',true),mock('get',{data:{active:true,role:'gift'}})]);

const email='worker@seoulaihub.kr',roleMocks=[mock('exists',true),mock('get',{data:{active:true,role:'gift'}})];
function denyWrite(name,old,patch,mocks=roleMocks){cases.push({name,expectation:'DENY',request:{path:'/databases/(default)/documents/stage2_people/test',method:'update',auth:{uid:'worker',token:{email,email_verified:true}},resource:{data:{...old,...patch}}},resource:{data:old},functionMocks:mocks});}
denyWrite('gift worker cannot check in',{status:'waiting',photoConsent:true,testOnly:true},{status:'signing',owner:'worker/'+'a'.repeat(32)});
denyWrite('cannot forge survey completion',{status:'complete',photoConsent:true,testOnly:true},{surveyDoneAt:'forged'});
denyWrite('gift cannot be paid without survey',{status:'complete',photoConsent:true,testOnly:true},{giftReceivedAt:'forged',giftActor:email,giftDevice:'test'});
denyWrite('gift cannot be paid twice',{status:'complete',photoConsent:true,testOnly:true,giftReceivedAt:'already'},{giftReceivedAt:'new'});
cases.push({name:'worker cannot grant own access',expectation:'DENY',request:{path:'/databases/(default)/documents/staff_access/'+email,method:'create',auth:{uid:'worker',token:{email,email_verified:true}},resource:{data:{name:'fake',role:'operator',active:true}}}});

read('master can remove operator','master@example.org',true,'staff_access/worker@gmail.com','delete','ALLOW');
read('master cannot remove master','master@example.org',true,'staff_access/master@example.org','delete','DENY');
read('operator cannot remove account','worker@gmail.com',true,'staff_access/other@gmail.com','delete','DENY');
read('anonymous cannot read contact',null,false,'stage2_contacts/test','get','DENY');
read('master can read one contact','master@example.org',true,'stage2_contacts/test','get','ALLOW');
read('operator can read one contact','worker@seoulaihub.kr',true,'stage2_contacts/test','get','ALLOW',[mock('exists',true),mock('get',{data:{active:true,role:'operator'}})]);
read('disabled worker cannot read contact','worker@seoulaihub.kr',true,'stage2_contacts/test','get','DENY',[mock('exists',true),mock('get',{data:{active:false,role:'operator'}})]);
read('master cannot list contacts','master@example.org',true,'stage2_contacts/test','list','DENY');
const clean=cases.map(({name,...x})=>x);const r=await fetch('https://firebaserules.googleapis.com/v1/projects/YOUR_FIREBASE_PROJECT_ID:test',{method:'POST',headers:{Authorization:'Bearer '+token.access_token,'Content-Type':'application/json','x-goog-user-project':'YOUR_FIREBASE_PROJECT_ID'},body:JSON.stringify({source:{files:[{name:'firestore.rules',content:fs.readFileSync('firestore.rules','utf8')}]},testSuite:{testCases:clean}})});const j=await r.json();if(!r.ok)throw Error('Rules test '+r.status+': '+(j.error?.message||''));const report={issues:j.issues||[],results:(j.testResults||[]).map((v,i)=>({name:cases[i].name,state:v.state,messages:v.debugMessages||[]}))};fs.writeFileSync('verification/survey-rules-test.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(report.issues.some(x=>x.severity==='ERROR')||report.results.length!==cases.length||report.results.some(x=>x.state!=='SUCCESS'))process.exit(1);})().catch(e=>{console.error(e.message);process.exit(1)});
