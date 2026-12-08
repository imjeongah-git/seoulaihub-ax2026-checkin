from pathlib import Path
import json
p=Path('public-qr/apps-script/PublicQr.gs');s=p.read_text(encoding='utf-8');a=s.index('function pqPreviewPage_(){');b=s.index('\nfunction pqSetupFakeData_(){',a)
s=s[:a]+"function pqPreviewPage_(){\n return HtmlService.createHtmlOutputFromFile('PublicQrPage').setTitle('서울 AI 허브 · QR 발급').addMetaTag('viewport','width=device-width, initial-scale=1');\n}"+s[b:]
s=s.replace("const props=pqProps_();if(!props.getProperty('PQ_SECRET'))props.setProperty('PQ_SECRET',pqRandom_()+pqRandom_());props.setProperty('PQ_PREVIEW_ENABLED','true');", "const props=pqProps_();if(!props.getProperty('PQ_SECRET'))props.setProperty('PQ_SECRET',pqRandom_()+pqRandom_());props.setProperty('PQ_PREVIEW_ENABLED','true');")
p.write_text(s,encoding='utf-8')
