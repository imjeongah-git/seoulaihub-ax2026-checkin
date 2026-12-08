const fs=require('fs'),os=require('os');
const scriptId='YOUR_SCRIPT_ID';
const allowed=new Set(['pqSetupStage2TestIndexes_','pqEnableStage2TestQr_','pqDisableStage2TestQr_','pqImportStaffQrTest_','pqEnableStaffQrTest_','pqDisableStaffQrTest_','pqSetupSurvey_','pqSyncSurveyOutbox_']);
(async()=>{
 const fn=process.argv[2];if(!allowed.has(fn))throw Error('Unsupported function name.');
 const saved=JSON.parse(fs.readFileSync(os.homedir()+'/.clasprc.json','utf8')).tokens.default;
 const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:saved.client_id,client_secret:saved.client_secret,refresh_token:saved.refresh_token,grant_type:'refresh_token'})}).then(r=>r.json());
 if(!token.access_token)throw Error('OAuth refresh failed');
 const deploymentsResponse=await fetch('https://script.googleapis.com/v1/projects/'+scriptId+'/deployments',{headers:{Authorization:'Bearer '+token.access_token}});
 const deployments=await deploymentsResponse.json();
 if(!deploymentsResponse.ok)throw Error('Apps Script deployment lookup '+deploymentsResponse.status+': '+(deployments.error?.message||'request failed'));
 const executable=(deployments.deployments||[]).find(d=>(d.entryPoints||[]).some(e=>e.entryPointType==='EXECUTION_API'&&e.executionApi?.entryPointConfig?.access==='MYSELF'));
 if(!executable)throw Error('No owner-only Apps Script API executable deployment found.');
 const response=await fetch('https://script.googleapis.com/v1/scripts/'+executable.deploymentId+':run',{method:'POST',headers:{Authorization:'Bearer '+token.access_token,'Content-Type':'application/json'},body:JSON.stringify({function:fn})});
 const result=await response.json();
 if(!response.ok)throw Error('Apps Script run '+response.status+': '+(result.error?.message||'request failed'));
 if(result.error)throw Error(result.error.details?.[0]?.errorMessage||result.error.message||'Apps Script function failed');
 console.log(JSON.stringify({function:fn,response:result.response||null,done:result.done||false},null,2));
})().catch(e=>{console.error(e.message);process.exit(1)});
