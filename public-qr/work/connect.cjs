const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const scriptId='YOUR_SCRIPT_ID';
async function main(){
 const saved=JSON.parse(fs.readFileSync(path.join(os.homedir(),'.clasprc.json'),'utf8')).tokens.default;
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:saved.client_id,client_secret:saved.client_secret,refresh_token:saved.refresh_token,grant_type:'refresh_token'})});
 const auth=await response.json();if(!response.ok||!auth.access_token)throw Error('Stored Apps Script authorization could not refresh.');
 const api=async(route,method='GET',body)=>{const r=await fetch('https://script.googleapis.com/v1/projects/'+scriptId+route,{method,headers:{Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw Error('Apps Script API '+r.status+': '+(d.error?.message||'request failed'));return d;};
 if(process.argv[2]==='inspect'){
  const content=await api('/content'),deployments=await api('/deployments');fs.writeFileSync(path.join(__dirname,'remote-before.json'),JSON.stringify(content,null,2));fs.writeFileSync(path.join(__dirname,'deployments-before.json'),JSON.stringify(deployments,null,2));
  console.log(JSON.stringify({files:content.files.map(f=>({name:f.name,type:f.type,characters:f.source.length})),deployments:deployments.deployments?.map(d=>({id:d.deploymentId,version:d.deploymentConfig.versionNumber,description:d.deploymentConfig.description,entryPoints:d.entryPoints}))},null,2));
 }else if(process.argv[2]==='publish'){
  const before=JSON.parse(fs.readFileSync(path.join(__dirname,'remote-before.json'),'utf8'));
  const current=await api('/content');const canon=x=>JSON.stringify(x.files.map(f=>({name:f.name,type:f.type,source:f.source})).sort((a,b)=>a.name.localeCompare(b.name)));
  if(canon(before)!==canon(current))throw Error('Remote project changed since inspection. Refusing to overwrite.');
  const files=current.files.map(f=>({name:f.name,type:f.type,source:f.source}));
  const code=files.find(f=>f.name==='Code');if(!code||!code.source.includes("function doGet(e) {"))throw Error('Unexpected doGet source.');
  code.source=code.source.replace('function doGet() {',"function doGet(e) {\n if(e && e.parameter.page === 'public-qr') return pqPreviewPage_();");
  for(const [name,type,file] of [['PublicQr','SERVER_JS','PublicQr.gs'],['PublicQrPage','HTML','PublicQrPage.html']]){const source=fs.readFileSync(path.join(root,'apps-script',file),'utf8'),existing=files.find(f=>f.name===name);if(existing){if(existing.type!==type)throw Error('Remote file type mismatch: '+name);existing.source=source;}else files.push({name,type,source});}
  fs.writeFileSync(path.join(__dirname,'remote-proposed.json'),JSON.stringify({files},null,2));
  await api('/content','PUT',{files});
  const check=await api('/content');if(canon(check)!==canon({files}))throw Error('Remote source readback mismatch');
  fs.writeFileSync(path.join(__dirname,'remote-after.json'),JSON.stringify(check,null,2));
  const v=await api('/versions','POST',{description:'Public QR fake roster connection 2026-10-29'});
  const d=await api('/deployments','POST',{versionNumber:v.versionNumber,manifestFileName:'appsscript',description:'Public QR isolated fake roster preview'});
  fs.writeFileSync(path.join(root,'deployment.json'),JSON.stringify({scriptId,version:v.versionNumber,deploymentId:d.deploymentId,entryPoints:d.entryPoints,createdAt:new Date().toISOString(),realRosterConnected:false},null,2));
  console.log(JSON.stringify({version:v.versionNumber,deploymentId:d.deploymentId,entryPoints:d.entryPoints},null,2));
 }else throw Error('Use inspect or publish');
}
main().catch(e=>{console.error(e.message);process.exit(1)});
