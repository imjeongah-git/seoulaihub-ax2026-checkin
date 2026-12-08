const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto'),zlib=require('zlib');
(async()=>{const project='YOUR_FIREBASE_PROJECT_ID',s=((c)=>c.tokens?.default||{client_id:c.oauth2ClientSettings.clientId,client_secret:c.oauth2ClientSettings.clientSecret,refresh_token:c.token.refresh_token})(JSON.parse(fs.readFileSync(path.join(os.homedir(),'.clasprc.json'),'utf8')));const t=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:s.client_id,client_secret:s.client_secret,refresh_token:s.refresh_token,grant_type:'refresh_token'})}).then(r=>r.json());if(!t.access_token)throw Error('OAuth refresh failed');
const headers={Authorization:'Bearer '+t.access_token,'x-goog-user-project':project,'Content-Type':'application/json'};
async function api(url,method='GET',body){const r=await fetch(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});const j=await r.json();if(!r.ok)throw Error('Deploy API '+r.status+': '+(j.error?.message||url));return j;}
// Save release identities so rollback can target the exact previous versions.
const ruleBase='https://firebaserules.googleapis.com/v1/projects/'+project;
const priorRules=await api(ruleBase+'/releases/cloud.firestore');const priorHosting=await api('https://firebasehosting.googleapis.com/v1beta1/sites/'+project+'/releases?pageSize=1');
fs.writeFileSync('verification/pre-survey-releases.json',JSON.stringify({rules:priorRules,hosting:priorHosting},null,2));
const rules=await api(ruleBase+'/rulesets','POST',{source:{files:[{name:'firestore.rules',content:fs.readFileSync('firestore.rules','utf8')}]}});
await api(ruleBase+'/releases/cloud.firestore?updateMask=rulesetName','PATCH',{release:{name:'projects/'+project+'/releases/cloud.firestore',rulesetName:rules.name},updateMask:'rulesetName'});
const verify=await api(ruleBase+'/releases/cloud.firestore');if(verify.rulesetName!==rules.name)throw Error('Rules release readback mismatch');console.log(JSON.stringify({ruleset:rules.name,previous:priorRules.rulesetName}));})().catch(e=>{console.error(e.message);process.exit(1)});
