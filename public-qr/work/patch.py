from pathlib import Path
p=Path('public-qr/work/connect.cjs');s=p.read_text(encoding='utf-8')
s=s.replace("for(const [name,type,file] of [['PublicQr','SERVER_JS','PublicQr.gs'],['PublicQrPage','HTML','PublicQrPage.html']]){if(files.some(f=>f.name===name))throw Error('New file already exists');files.push({name,type,source:fs.readFileSync(path.join(root,'apps-script',file),'utf8')});}","for(const [name,type,file] of [['PublicQr','SERVER_JS','PublicQr.gs'],['PublicQrPage','HTML','PublicQrPage.html']]){const source=fs.readFileSync(path.join(root,'apps-script',file),'utf8'),existing=files.find(f=>f.name===name);if(existing){if(existing.type!==type)throw Error('Remote file type mismatch: '+name);existing.source=source;}else files.push({name,type,source});}")
p.write_text(s,encoding='utf-8')
