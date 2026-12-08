// Bundle static assets into Apps Script HTML. No network, upload or deploy.
const fs=require('node:fs'),path=require('node:path');
const root=__dirname,read=p=>fs.readFileSync(path.join(root,p),'utf8');
let html=read('public/index.html');
const logo=fs.readFileSync(path.join(root,'public/seoulaihub-logo.png')).toString('base64');
const css=read('public/style.css').replace('url("card-base.svg")','url("data:image/svg+xml;base64,'+Buffer.from(read('public/card-base.svg')).toString('base64')+'")');
html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+css+'</style>').replaceAll('src="seoulaihub-logo.png"','src="data:image/png;base64,'+logo+'"');
for(const file of ['vendor/qrcode.js','pass-card.js','vendor/gifenc.js','card-export-engine.js','card-export.js','app.js','survey-form.js','survey.js'])html=html.replace('<script src="'+file+'"></script>',()=>'<script>'+read('public/'+file).replace(/<\/script/gi,'<\\/script')+'</script>');
fs.writeFileSync(path.join(root,'apps-script/PublicQrPage.html'),html);
console.log('Apps Script preview HTML built. No deployment performed.');
