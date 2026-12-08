const fs=require('fs'),os=require('os');
const scriptId='YOUR_SCRIPT_ID';
const primary='YOUR_DEPLOYMENT_ID';
const checkin='YOUR_DEPLOYMENT_ID';
const targets=[
 {id:'YOUR_DEPLOYMENT_ID',reason:'older v5 temporary QR endpoint'},
 {id:'YOUR_DEPLOYMENT_ID',reason:'previous v6 URL returned 404'},
 {id:'YOUR_DEPLOYMENT_ID',reason:'one-time reset deployment'}
];
(async()=>{
 const saved=JSON.parse(fs.readFileSync(os.homedir()+'/.clasprc.json','utf8')).tokens.default;
 const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:saved.client_id,client_secret:saved.client_secret,refresh_token:saved.refresh_token,grant_type:'refresh_token'})}).then(r=>r.json());
 if(!token.access_token)throw Error('OAuth refresh failed');
 const api=async(route,method='GET')=>{const r=await fetch('https://script.googleapis.com/v1/projects/'+scriptId+route,{method,headers:{Authorization:'Bearer '+token.access_token}});const txt=await r.text();let j={};try{j=JSON.parse(txt)}catch{}if(!r.ok)throw Error('Apps Script API '+r.status+' '+route+': '+(j.error?.message||txt.slice(0,180)));return j;};
 const current=(await api('/deployments')).deployments||[],ids=new Set(current.map(d=>d.deploymentId));
 if(!ids.has(primary)||!ids.has(checkin))throw Error('Protected canonical QR/check-in deployment missing; nothing deleted.');
 if(targets.some(t=>t.id===primary||t.id===checkin))throw Error('Refusing to delete a protected deployment.');
 const stillPresent=targets.filter(t=>ids.has(t.id));
 for(const t of stillPresent)await api('/deployments/'+t.id,'DELETE');
 const after=(await api('/deployments')).deployments||[],afterIds=new Set(after.map(d=>d.deploymentId));
 const deleted=targets.filter(t=>!afterIds.has(t.id));if(deleted.length!==targets.length)throw Error('Deletion readback mismatch.');
 if(!afterIds.has(primary)||!afterIds.has(checkin))throw Error('A protected deployment is missing after cleanup.');
 const report={removedCount:deleted.length,removed:targets,verifiedAbsentCount:deleted.length,protectedDeploymentsStillPresent:[primary,checkin],remainingDeploymentCount:after.length,remainingQrDeploymentCount:after.filter(d=>/Public QR isolated fake roster preview/.test(d.deploymentConfig?.description||'')).length,verifiedAt:new Date().toISOString()};
 fs.writeFileSync('work/deployment-delete-report.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e.message);process.exit(1)});
