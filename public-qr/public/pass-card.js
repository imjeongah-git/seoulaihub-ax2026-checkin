
(()=>{
'use strict';
const card=document.getElementById('ticket'),building=document.getElementById('building-view'),trigger=document.getElementById('building-button'),qr=document.getElementById('qr-view'),qrReturn=document.getElementById('qr-return'),back=document.getElementById('back-button'),hint=document.getElementById('tap-hint'),canvas=document.getElementById('camera-canvas');
const artwork=document.getElementById('reference-art'),crops={startup:'46 50 573 765',partner:'640 49 558 766',staff:'1221 49 573 766'},reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
const demo=document.createElement('div');demo.className='tap-demo';demo.setAttribute('aria-hidden','true');demo.innerHTML='<span class="tap-ripple"></span><svg class="tap-hand" viewBox="0 0 32 40"><path d="M11 20V5a3 3 0 0 1 6 0v12l1-2a3 3 0 0 1 5 1l1 3a3 3 0 0 1 4 3l-1 9c-.5 4-3 6-7 6h-4c-3 0-5-2-7-5l-6-8a3 3 0 0 1 4-4l4 5" fill="#fff6e4" stroke="#083e4b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';card.appendChild(demo);
let demoStarted=false,demoFinished=false,demoTimer=null,demoStartTimer=null,cardInView=false,sessionActive=false,busy=false,targetQr=false,prepared=null,generation=0,raf=0,qrImage=null,ready=Promise.reject(Error('No active QR'));
ready.catch(()=>{});
function stopDemo(){demoFinished=true;clearTimeout(demoStartTimer);clearTimeout(demoTimer);card.classList.remove('demo-playing');}
function startDemo(){clearTimeout(demoStartTimer);if(!sessionActive||demoStarted||demoFinished||document.hidden||!cardInView||reduced.matches||!qr.hidden||busy)return;demoStartTimer=setTimeout(()=>{if(!sessionActive||demoStarted||demoFinished||document.hidden||!cardInView||reduced.matches||!qr.hidden||busy)return;demoStarted=true;card.classList.add('demo-playing');demoTimer=setTimeout(stopDemo,60000);},800);}
function setBusy(value){busy=value;card.setAttribute('aria-busy',String(value));trigger.disabled=value;back.disabled=value;qrReturn.disabled=value;}
function showCard(focus=false){document.getElementById('cardShare').textContent='카드다운/공유';document.getElementById('exportStatus').textContent='';card.classList.remove('is-qr');building.hidden=false;qr.hidden=true;back.hidden=true;hint.innerHTML='건물을 터치해 입장 QR 보기 <span class="arrow" aria-hidden="true">↗</span>';trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus();startDemo();}
function showQr(){document.getElementById('cardShare').textContent='QR코드 다운로드';document.getElementById('exportStatus').textContent='';card.classList.add('is-qr');building.hidden=true;qr.hidden=false;back.hidden=false;hint.textContent='';trigger.setAttribute('aria-expanded','true');qrReturn.focus();}
const sourceImage=new Image();sourceImage.src=artwork.querySelector('image').getAttribute('href');
const imageReady=image=>image.complete&&image.naturalWidth?Promise.resolve():image.decode();
function prepareQr(){const node=document.querySelector('#qr svg');if(!node)throw Error('Live QR is unavailable');const clone=node.cloneNode(true);clone.setAttribute('xmlns','http://www.w3.org/2000/svg');clone.setAttribute('width','512');clone.setAttribute('height','512');qrImage=new Image();qrImage.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(clone.outerHTML);ready=Promise.all([imageReady(sourceImage),imageReady(qrImage)]);ready.catch(()=>{});prepared=null;}
const clamp=n=>Math.max(0,Math.min(1,n));
const smooth=n=>{n=clamp(n);return n*n*(3-2*n);};
function makeCanvas(width,height){const c=document.createElement('canvas');c.width=width;c.height=height;return c;}


function prepare(){
 const [cx,cy,cw,ch]=crops[card.dataset.role].split(' ').map(Number),width=Math.round(cw*.914),height=Math.round(ch*.69),sx=cx+cw*.043,sy=cy+ch*.10,sw=cw*.914,sh=ch*.69;
 const source=makeCanvas(width,height),sc=source.getContext('2d',{willReadFrequently:true});if(!sc)throw Error('Canvas unavailable');sc.drawImage(sourceImage,sx,sy,sw,sh,0,0,width,height);
 const pixels=sc.getImageData(0,0,width,height).data,bg=makeCanvas(width,height),bc=bg.getContext('2d');
 for(let y=0;y<height;y++){const rgb=[0,0,0];for(let x=4;x<12;x++){const n=(y*width+x)*4;for(let k=0;k<3;k++)rgb[k]+=pixels[n+k]/8;}bc.fillStyle=`rgb(${rgb.map(Math.round).join(',')})`;bc.fillRect(0,y,width,1);}
 const geometry={startup:{roof:[[324,235],[464,276],[338,338],[198,290]],feet:[[464,465],[346,526],[198,470]],trees:[[125,390,188,480],[465,392,525,480]]},partner:{roof:[[907,234],[1046,275],[920,338],[784,291]],feet:[[1046,464],[928,526],[784,470]],trees:[[716,379,784,476],[1047,390,1108,476]]},staff:{roof:[[1494,235],[1635,276],[1508,338],[1371,291]],feet:[[1635,466],[1516,526],[1371,470]],trees:[[1285,370,1355,480],[1646,382,1717,480]]}}[card.dataset.role];
 const local=point=>({x:(point[0]-sx)*width/sw,y:(point[1]-sy)*height/sh}),roof=geometry.roof.map(local),feet=geometry.feet.map(local);
 const ux=roof[1].x-roof[0].x,uy=roof[1].y-roof[0].y,vx=roof[3].x-roof[0].x,vy=roof[3].y-roof[0].y;
 const sinElevation=Math.sqrt((uy/ux)*(vy/-vx)),initialElevation=Math.asin(sinElevation),initialAzimuth=Math.atan((uy/ux)/sinElevation),worldU=ux/Math.cos(initialAzimuth),worldV=-vx/Math.sin(initialAzimuth);
 const worldH=((feet[0].y-roof[1].y)+(feet[1].y-roof[2].y)+(feet[2].y-roof[3].y))/3/Math.cos(initialElevation),initialCenter={x:roof[0].x+(ux+vx)/2,y:roof[0].y+(uy+vy)/2};
 // Recover positions on a common ground plane from the initial camera view.
 function onPlane(point,z){const dx=point.x-initialCenter.x,forward=(point.y-initialCenter.y+Math.cos(initialElevation)*(z-worldH))/sinElevation;return {x:worldU/2+Math.cos(initialAzimuth)*dx+Math.sin(initialAzimuth)*forward,y:worldV/2-Math.sin(initialAzimuth)*dx+Math.cos(initialAzimuth)*forward,z};}
 const onGround=point=>onPlane(point,0);
 const ground=makeCanvas(width,height),gc=ground.getContext('2d');gc.drawImage(source,0,0);
 // Keep only the physical base and its shadow; card typography is not scenery.
 const floorOutline={startup:[[121,475],[330,396],[585,470],[400,552],[322,570],[121,490]],partner:[[716,474],[909,396],[1169,470],[984,552],[908,566],[716,488]],staff:[[1285,475],[1498,400],[1759,478],[1598,560],[1498,572],[1285,490]]}[card.dataset.role].map(local);
 gc.globalCompositeOperation='destination-in';gc.beginPath();floorOutline.forEach((point,i)=>{if(!i)gc.moveTo(point.x,point.y);else gc.lineTo(point.x,point.y);});gc.closePath();gc.fill();
 const floorSample=local({startup:[185,493],partner:[777,493],staff:[1345,493]}[card.dataset.role]),floorIndex=(Math.floor(floorSample.y)*width+Math.floor(floorSample.x))*4;
 gc.globalCompositeOperation='source-atop';gc.fillStyle=`rgb(${pixels[floorIndex]},${pixels[floorIndex+1]},${pixels[floorIndex+2]})`;
 gc.beginPath();[roof[0],roof[1],feet[0],feet[1],feet[2],roof[3]].forEach((point,i)=>{if(i===0)gc.moveTo(point.x,point.y);else gc.lineTo(point.x,point.y);});gc.closePath();gc.fill();
 const trees=geometry.trees.map(box=>{const tl=local([box[0],box[1]]),br=local([box[2],box[3]]),sq=[tl,{x:br.x,y:tl.y},br,{x:tl.x,y:br.y}],left=onGround(sq[3]),right=onGround(sq[2]),treeH=(br.y-tl.y)/Math.cos(initialElevation);gc.fillRect(tl.x,tl.y,br.x-tl.x,br.y-tl.y);return {source:sq,world:[{...left,z:treeH},{...right,z:treeH},right,left]};});
 const groundSource=[{x:0,y:0},{x:width,y:0},{x:width,y:height},{x:0,y:height}],groundWorld=groundSource.map(onGround);
 // Invert the SAME calibrated camera for every measured corner. Do not snap
 // contact points to an ideal box: the reference drawing is not a perfect box.
 const roofWorld=roof.map(point=>onPlane(point,worldH)),feetWorld=feet.map(onGround);
 const qrSide=Math.min(worldU,worldV),qx=(worldU-qrSide)/2,qwY=(worldV-qrSide)/2,qrWorld=[{x:qx,y:qwY,z:worldH},{x:qx+qrSide,y:qwY,z:worldH},{x:qx+qrSide,y:qwY+qrSide,z:worldH},{x:qx,y:qwY+qrSide,z:worldH}];
 const qy=(height-width)/2,target=makeCanvas(width,height),tc=target.getContext('2d');tc.drawImage(bg,0,0);tc.drawImage(qrImage,0,qy,width,width);
 return {role:card.dataset.role,width,height,source,bg,ground,target,roof,feet,trees,groundSource,groundWorld,roofWorld,feetWorld,qrWorld,qrSide,worldU,worldV,worldH,initialCenter,initialElevation,initialAzimuth};
}
function bilinear(quad,u,v){return {x:quad[0].x*(1-u)*(1-v)+quad[1].x*u*(1-v)+quad[2].x*u*v+quad[3].x*(1-u)*v,y:quad[0].y*(1-u)*(1-v)+quad[1].y*u*(1-v)+quad[2].y*u*v+quad[3].y*(1-u)*v};}
function textureTriangle(ctx,image,s,d){
 const [a,b,c]=s,[p,q,r]=d,den=a.x*(b.y-c.y)+b.x*(c.y-a.y)+c.x*(a.y-b.y);if(Math.abs(den)<.0001)return;
 const aa=(p.x*(b.y-c.y)+q.x*(c.y-a.y)+r.x*(a.y-b.y))/den,cc=(p.x*(c.x-b.x)+q.x*(a.x-c.x)+r.x*(b.x-a.x))/den,ee=(p.x*(b.x*c.y-c.x*b.y)+q.x*(c.x*a.y-a.x*c.y)+r.x*(a.x*b.y-b.x*a.y))/den;
 const bb=(p.y*(b.y-c.y)+q.y*(c.y-a.y)+r.y*(a.y-b.y))/den,dd=(p.y*(c.x-b.x)+q.y*(a.x-c.x)+r.y*(b.x-a.x))/den,ff=(p.y*(b.x*c.y-c.x*b.y)+q.y*(c.x*a.y-a.x*c.y)+r.y*(a.x*b.y-b.x*a.y))/den;
 ctx.save();ctx.beginPath();const mx=(p.x+q.x+r.x)/3,my=(p.y+q.y+r.y)/3;d.forEach((point,i)=>{const dx=point.x-mx,dy=point.y-my,length=Math.hypot(dx,dy)||1,x=point.x+dx/length*.55,y=point.y+dy/length*.55;if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.closePath();ctx.clip();ctx.transform(aa,bb,cc,dd,ee,ff);ctx.drawImage(image,0,0);ctx.restore();
}
function texturePlane(ctx,image,sourceQuad,destQuad,divisions=5){
 for(let y=0;y<divisions;y++)for(let x=0;x<divisions;x++){
  const u=x/divisions,v=y/divisions,un=(x+1)/divisions,vn=(y+1)/divisions,s=[bilinear(sourceQuad,u,v),bilinear(sourceQuad,un,v),bilinear(sourceQuad,un,vn),bilinear(sourceQuad,u,vn)],d=[bilinear(destQuad,u,v),bilinear(destQuad,un,v),bilinear(destQuad,un,vn),bilinear(destQuad,u,vn)];
  textureTriangle(ctx,image,[s[0],s[1],s[2]],[d[0],d[1],d[2]]);textureTriangle(ctx,image,[s[0],s[2],s[3]],[d[0],d[2],d[3]]);
 }
}

function drawFrame(ctx,data,p){
 const {width,height,source,bg,ground,target,roof,feet,trees,groundSource,groundWorld,roofWorld,feetWorld,qrWorld,qrSide,worldU,worldV,worldH,initialCenter,initialElevation,initialAzimuth}=data;
 ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.clearRect(0,0,width,height);ctx.drawImage(bg,0,0);
 const travel=smooth(p),elevation=initialElevation+(Math.PI/2-initialElevation)*travel,azimuth=initialAzimuth*(1-smooth((p-.15)/.85)),zoom=1+(width/qrSide-1)*smooth((p-.08)/.92),center={x:initialCenter.x+(width/2-initialCenter.x)*travel,y:initialCenter.y+(height/2-initialCenter.y)*travel};
 // Every object uses exactly the same camera. Building feet stay at z=0.
 function project(point){const x=point.x-worldU/2,y=point.y-worldV/2,z=point.z-worldH;return {x:center.x+zoom*(Math.cos(azimuth)*x-Math.sin(azimuth)*y),y:center.y+zoom*(Math.sin(elevation)*(Math.sin(azimuth)*x+Math.cos(azimuth)*y)-Math.cos(elevation)*z)};}
 texturePlane(ctx,ground,groundSource,groundWorld.map(project),5);
 for(const tree of trees)texturePlane(ctx,source,tree.source,tree.world.map(project),3);
 const current=roofWorld.map(project),footDest=feetWorld.map(project);
 if(p<.998){texturePlane(ctx,source,[roof[3],roof[2],feet[1],feet[2]],[current[3],current[2],footDest[1],footDest[2]],4);texturePlane(ctx,source,[roof[2],roof[1],feet[0],feet[1]],[current[2],current[1],footDest[0],footDest[1]],4);}
 texturePlane(ctx,source,roof,current,6);
 ctx.globalAlpha=smooth(p/.12);texturePlane(ctx,qrImage,[{x:0,y:0},{x:512,y:0},{x:512,y:512},{x:0,y:512}],qrWorld.map(project),6);ctx.globalAlpha=1;
 ctx.globalAlpha=1-smooth(p/.10);ctx.drawImage(source,0,0);ctx.globalAlpha=smooth((p-.94)/.06);ctx.drawImage(target,0,0);ctx.globalAlpha=1;
 canvas.dataset.progress=p.toFixed(3);
}
async function morph(toQr,run){
 await ready;if(run!==generation)throw Error('Cancelled');if(!prepared||prepared.role!==card.dataset.role)prepared=prepare();
 const data=prepared;canvas.width=data.width;canvas.height=data.height;const ctx=canvas.getContext('2d');if(!ctx)return;
 canvas.hidden=false;card.classList.add('is-camera-moving');drawFrame(ctx,data,toQr?0:1);
 await new Promise(resolve=>{let begin=null;function frame(time){if(run!==generation){resolve();return;}if(begin===null)begin=time;const raw=clamp((time-begin)/1500),p=toQr?smooth(raw):1-smooth(raw);drawFrame(ctx,data,p);if(raw<1)raf=requestAnimationFrame(frame);else resolve();}raf=requestAnimationFrame(frame);});
}
async function transition(toQr){
 if(busy)return;stopDemo();targetQr=toQr;const run=++generation;setBusy(true);
 try{if(!reduced.matches)await morph(toQr,run);}catch(error){console.warn('Camera transition unavailable; using static QR transition.',error.message);}
 // Swap the accessible DOM at the endpoint, then remove the temporary canvas.
 if(run!==generation)return;raf=0;setBusy(false);card.classList.remove('is-camera-moving');canvas.hidden=true;
 if(toQr)showQr();else showCard(true);
}
trigger.addEventListener('click',()=>transition(true));
back.addEventListener('click',()=>transition(false));qrReturn.addEventListener('click',()=>transition(false));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!qr.hidden&&!busy)transition(false);});
function resetTransition(){generation++;raf=0;prepared=null;qrImage=null;ready=Promise.reject(Error('No active QR'));ready.catch(()=>{});setBusy(false);card.classList.remove('is-camera-moving');canvas.hidden=true;}reduced.addEventListener('change',()=>{if(reduced.matches){stopDemo();if(busy){generation++;setBusy(false);card.classList.remove('is-camera-moving');canvas.hidden=true;if(targetQr)showQr();else showCard(true);}}});
document.addEventListener('visibilitychange',()=>{card.classList.toggle('is-background',document.hidden);if(document.hidden)clearTimeout(demoStartTimer);else startDemo();});
if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>{cardInView=entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>=.45);if(cardInView)startDemo();else clearTimeout(demoStartTimer);},{threshold:.45});observer.observe(card);}else cardInView=true;
window.passCard={openQr(){stopDemo();showQr();},reset(){sessionActive=false;stopDemo();resetTransition();showCard();},beginSession(){resetTransition();stopDemo();demoStarted=false;demoFinished=false;sessionActive=true;prepareQr();startDemo();},configure(role){resetTransition();showCard();card.dataset.role=role;artwork.setAttribute('viewBox',crops[role]||crops.startup);}};
})();
