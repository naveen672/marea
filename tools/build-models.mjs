// Turns source GLB files into compact, game-ready .bin models with shared textures.
// usage: node build-models.mjs <glbDir> <conceptDir> <outDir> [ids...]
import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptSimplifier as MS} from 'meshoptimizer';import sharp from 'sharp';import fs from 'fs';import crypto from 'crypto';
const [,,GLB,CON,OUT,...only]=process.argv;await MS.ready;MS.useExperimentalFeatures=true;
const IN=.0254;
// len: target length in metres (z). tex: max texture size. front: +1/-1 override along detected axis
export const CARS={
 muscle:{id:'955edc73',len:4.9,tex:1024},proto:{id:'3ab97705',len:4.52,tex:1024},wedge:{id:'669ba289',len:3.95,tex:512},classic:{id:'a6840c4f',len:4.54,tex:1024},
 concept:{id:'concept',len:4.45,tex:1024,pre:.42},
 sedan:{id:'892b2684',len:4.94,tex:512},midsize:{id:'e2678da9',len:4.98,tex:512},modern:{id:'7fd6e157',len:4.6,tex:512},compact:{id:'122a22d2',len:3.9,tex:512},wagon:{id:'aa0becb6',len:5.0,tex:512},
 van:{id:'09d718c9',len:4.95,tex:512},pickup:{id:'91c38147',len:4.95,tex:512},truck:{id:'cbc508a5',len:6.6,tex:512},taxi:{id:'9e8f92a2',len:5.2,tex:1024},police:{id:'61766c1e',len:5.05,tex:1024},bus:{id:'14fe03d7',len:11,tex:1024}};
export const PROPS={
 palmTall:{id:'24bc514a',h:15,tex:1024,lod:.3},palmDate:{id:'11acf710',h:8.5,tex:1024,lod:.35},palmCoco:{id:'08ccca74',h:11,tex:1024,pre:.35,lod:.25},
 hydrant:{id:'06917674',h:.95,tex:512},bin:{id:'576e6bca',h:1.15,tex:512},signal:{id:'bad8aa49',h:1.05,tex:512},
 lifeguard:{id:'2f147eeb',h:4.6,tex:1024},parasol:{id:'1014ad7c',h:2.5,tex:256},chair:{id:'57e94770',h:1.0,tex:512},yacht:{id:'0dd451f2',lenz:38,tex:1024},sail:{id:'76d0b1e2',h:19,tex:512},
 lamp:{id:'17e2bc2e',h:9,tex:256},lampOld:{id:'7664695f',h:4.4,tex:512},meter:{id:'d039718a',h:1.5,tex:256},news:{id:'29cca5a8',h:1.25,tex:512},shelter:{id:'367bdb5c',h:2.8,tex:512},heli:{id:'91366449',lenz:11,tex:1024},bench:{id:'01a5b644',h:.9,tex:512}};
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);const done=new Map();
async function tex(t,max,kind){if(!t)return null;const im=t.getImage();if(!im)return null;const h=crypto.createHash('md5').update(im).digest('hex').slice(0,10)+(kind=='n'?'n':'')+'_'+max;const f=h+'.webp';
 if(!done.has(f))done.set(f,(async()=>{const s=sharp(Buffer.from(im));const m=await s.metadata();const o=OUT+'/tex/'+f;const r={fit:'fill',width:Math.min(m.width,max),height:Math.min(m.height,max)};await s.resize(r).webp({quality:kind=='n'?90:84,alphaQuality:90}).toFile(o)})());
 await done.get(f);return f}
const mul=(m,x,y,z,w)=>[m[0]*x+m[4]*y+m[8]*z+m[12]*w,m[1]*x+m[5]*y+m[9]*z+m[13]*w,m[2]*x+m[6]*y+m[10]*z+m[14]*w];
async function build(name,cfg,isCar){
 const file=cfg.id=='concept'?CON+'/CarConcept.gltf':`${GLB}/${cfg.id}.glb`;if(!fs.existsSync(file)){console.log('skip',name);return}
 const doc=await io.read(file);const root=doc.getRoot();const tris=[];const scene=root.getDefaultScene()||root.listScenes()[0];
 const nodes=[];const walk=n=>{nodes.push(n);n.listChildren().forEach(walk)};scene.listChildren().forEach(walk);
 const prims=[];
 for(const n of nodes){const me=n.getMesh();if(!me)continue;const m=n.getWorldMatrix();const a=[m[0],m[1],m[2]],b=[m[4],m[5],m[6]],c=[m[8],m[9],m[10]];
  const cr=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];const c0=cr(b,c),c1=cr(c,a),c2=cr(a,b);const det=a[0]*c0[0]+a[1]*c0[1]+a[2]*c0[2];const sg=Math.sign(det)||1;
  let full=n.getName()+' '+(me.getName()||'');for(let p=n.getParentNode?.();p;p=p.getParentNode?.())full+=' '+p.getName();
  for(const p of me.listPrimitives()){if(p.getMode()!=4)continue;const P=p.getAttribute('POSITION'),N=p.getAttribute('NORMAL'),U=p.getAttribute('TEXCOORD_0');if(!P)continue;const k=P.getCount();const pos=new Float32Array(k*3),nor=new Float32Array(k*3),uv=new Float32Array(k*2);const e=[];
   for(let i=0;i<k;i++){P.getElement(i,e);const q=mul(m,e[0],e[1],e[2],1);pos.set(q,i*3);if(N){N.getElement(i,e);let x=(c0[0]*e[0]+c1[0]*e[1]+c2[0]*e[2])*sg,y=(c0[1]*e[0]+c1[1]*e[1]+c2[1]*e[2])*sg,z=(c0[2]*e[0]+c1[2]*e[1]+c2[2]*e[2])*sg;const l=Math.hypot(x,y,z)||1;nor.set([x/l,y/l,z/l],i*3)}if(U){U.getElement(i,e);uv[i*2]=e[0];uv[i*2+1]=e[1]}}
   const I=p.getIndices();const ix=new Uint32Array(I?I.getCount():k);for(let i=0;i<ix.length;i++)ix[i]=I?I.getScalar(i):i;if(det<0)for(let i=0;i<ix.length;i+=3){const t=ix[i+1];ix[i+1]=ix[i+2];ix[i+2]=t}
   prims.push({name:n.getName()||'',full,mat:p.getMaterial(),pos,nor,uv,ix})}}
 const bb=(ps)=>{const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const p of ps)for(let i=0;i<p.pos.length;i++){const a=i%3,v=p.pos[i];if(v<lo[a])lo[a]=v;if(v>hi[a])hi[a]=v}return[lo,hi]};
 const cen=ps=>{const[l,h]=bb(ps);return l.map((v,i)=>(v+h[i])/2)};
 const xf=f=>{for(const p of prims)for(let i=0;i<p.pos.length;i+=3){const q=f(p.pos[i],p.pos[i+1],p.pos[i+2]),r=f(p.nor[i],p.nor[i+1],p.nor[i+2],1);p.pos.set(q,i);p.nor.set(r,i)}};
 let[lo,hi]=bb(prims);
 if(isCar){// length along z
  if(hi[0]-lo[0]>hi[2]-lo[2])xf((x,y,z)=>[-z,y,x]);
  const mid=cen(prims)[2];const F=prims.filter(p=>/headl|front|hood|_f[lr]_|windshield/i.test(p.full)&&!/rear/i.test(p.name)),R=prims.filter(p=>/tail|rear|trunk|exhaust|_r[lr]_|spoiler|backl|stopl|brakel/i.test(p.full)&&!/front/i.test(p.name));
  let dir=(F.length?cen(F)[2]-mid:0)-(R.length?cen(R)[2]-mid:0);if(cfg.flip)dir=-dir;if(dir<0)xf((x,y,z)=>[-x,y,-z]);
  cfg._d=dir}
 [lo,hi]=bb(prims);const sc=isCar?cfg.len/(hi[2]-lo[2]):cfg.lenz?cfg.lenz/Math.max(hi[2]-lo[2],hi[0]-lo[0]):cfg.h/(hi[1]-lo[1]);const cx=cfg.keepx?0:(lo[0]+hi[0])/2,cz=(lo[2]+hi[2])/2;
 for(const p of prims)for(let i=0;i<p.pos.length;i+=3){p.pos[i]=(p.pos[i]-cx)*sc;p.pos[i+1]=(p.pos[i+1]-lo[1])*sc;p.pos[i+2]=(p.pos[i+2]-cz)*sc}
 [lo,hi]=bb(prims);
 // wheels: split wheel triangles by quadrant
 const isW=p=>name=='concept'?/^(tire|rim|disc)/i.test(p.mat?.getName()||''):isCar&&/wheel|tire|tyre|tier|\brim/i.test(p.name.replace(/rimcolour|glass_rim|trim/ig,m=>/rimcolour/i.test(m)?'rim ':''))&&!/steer|trim|arch|well/i.test(p.name);
 let wheels=null,wprims=[];
 if(isCar){let W=prims.filter(isW);if(name=='bus')W=prims.filter(p=>false);
  if(W.length){const q=[[],[],[],[]];for(const p of W){const parts=[[],[],[],[]];for(let i=0;i<p.ix.length;i+=3){let x=0,z=0;for(let k=0;k<3;k++){x+=p.pos[p.ix[i+k]*3];z+=p.pos[p.ix[i+k]*3+2]}const w=(z<0?2:0)+(x<0?1:0);parts[w].push(p.ix[i],p.ix[i+1],p.ix[i+2])}parts.forEach((ix,w)=>{if(ix.length)q[w].push(sub(p,ix))})}
   wheels=q.map(ps=>{const[l,h]=bb(ps);return{x:(l[0]+h[0])/2,y:(l[1]+h[1])/2,z:(l[2]+h[2])/2,r:(h[1]-l[1])/2,w:h[0]-l[0]}});
   // front-left wheel geometry, centred
   const w0=wheels[0];for(const p of q[0]){for(let i=0;i<p.pos.length;i+=3){p.pos[i]-=w0.x;p.pos[i+1]-=w0.y;p.pos[i+2]-=w0.z}wprims.push(p)}
   for(const p of W)prims.splice(prims.indexOf(p),1)}}
 function sub(p,ix){const map=new Map(),o=[];for(const i of ix){if(!map.has(i))map.set(i,map.size);o.push(map.get(i))}const n=map.size,q={...p,pos:new Float32Array(n*3),nor:new Float32Array(n*3),uv:new Float32Array(n*2),ix:new Uint32Array(o)};for(const[a,b]of map){q.pos.set(p.pos.subarray(a*3,a*3+3),b*3);q.nor.set(p.nor.subarray(a*3,a*3+3),b*3);q.uv.set(p.uv.subarray(a*2,a*2+2),b*2)}return q}
 // roles
 const mats=[],mid=new Map();const role=(p)=>{const m=p.mat,n=(m?.getName()||''),f=p.name;const a=m?m.getBaseColorFactor()[3]:1;const blend=m&&m.getAlphaMode()=='BLEND';const tr=m?.getExtension?.('KHR_materials_transmission');
  if(!isCar)return blend?'glass':m&&m.getAlphaMode()=='MASK'?'mask':'std';
  if(name=='concept'){if(/^(head|brake|signal)light/i.test(n))return'light';if(/^glass/i.test(n)||tr&&tr.getTransmissionFactor()>.3)return'glass';if(/^paint 1/i.test(n))return'paint';return'std'}
  if(/light/i.test(n)&&!/ucb_bottom/i.test(n))return'light';if(/lights?_|light/i.test(f)&&/UCB_BOTTOM|bottom/i.test(n))return'reflector';if(blend||/glass/i.test(n))return'glass';
  if(/body|bodycolou?r|krm_lgtbdy_body$/i.test(n)&&!/interior/i.test(n)&&!(m.getBaseColorTexture()&&!/taxi|bodycolor|body__0/i.test(n)))return'paint';if(name=='bus'&&n=='material')return'paint';return/interior|seat/i.test(n)?'interior':'std'};
 const groups=new Map();
 const add=(p,w)=>{const m=p.mat;let r=role(p);if(r=='light'||r=='reflector'){// front / rear by triangle
   const f=[],b=[];for(let i=0;i<p.ix.length;i+=3){let z=0;for(let k=0;k<3;k++)z+=p.pos[p.ix[i+k]*3+2];(z>0?f:b).push(p.ix[i],p.ix[i+1],p.ix[i+2])}
   if(f.length)push(sub(p,f),r+'F',w);if(b.length)push(sub(p,b),r+'R',w)}else push(p,r,w)};
 const push=(p,r,w)=>{const m=p.mat;const tx=m?.getBaseColorTexture()||m?.getNormalTexture()||m?.getMetallicRoughnessTexture();
  const plain=!tx&&r!='paint'&&r!='glass'&&!/^light/.test(r);const key=(w?'w':'b')+'|'+r+'|'+(plain?'plain':(m?.getName()||'')+root.listMaterials().indexOf(m));if(!groups.has(key))groups.set(key,{w,r,plain,mat:m,ps:[]});groups.get(key).ps.push(p)};
 prims.forEach(p=>add(p,0));wprims.forEach(p=>push(p,'std',1));
 // write
 const bufs=[];let off=0;const put=t=>{const b=Buffer.from(t.buffer,t.byteOffset,t.byteLength);const o=off;bufs.push(b);off+=b.length;const pad=(4-off%4)%4;if(pad){bufs.push(Buffer.alloc(pad));off+=pad}return o};
 const parts=[];let T=0,T1=0;
 for(const g of groups.values()){let nv=0,ni=0;for(const p of g.ps){nv+=p.pos.length/3;ni+=p.ix.length}
  const pos=new Float32Array(nv*3),nor=new Int8Array(nv*4),uv=new Float32Array(nv*2),col=g.plain?new Uint8Array(nv*4):null;let ix=new Uint32Array(ni);let v=0,q=0;
  for(const p of g.ps){pos.set(p.pos,v*3);uv.set(p.uv,v*2);const m=p.mat,c=m?m.getBaseColorFactor():[.6,.6,.6,1],mt=m?m.getMetallicFactor():0,ro=m?m.getRoughnessFactor():.6;for(let i=0;i<p.pos.length/3;i++){for(let k=0;k<3;k++)nor[(v+i)*4+k]=Math.round(p.nor[i*3+k]*127);if(col){for(let k=0;k<3;k++)col[(v+i)*4+k]=Math.round(Math.sqrt(Math.min(1,c[k]))*255);col[(v+i)*4+3]=(Math.round(mt)<<7)|Math.round(ro*127)}}for(let i=0;i<p.ix.length;i++)ix[q++]=p.ix[i]+v;v+=p.pos.length/3}
  // weld exact duplicates
  const key=new Map(),re=new Uint32Array(nv);const keep=[];for(let i=0;i<nv;i++){const k=[pos[i*3].toFixed(4),pos[i*3+1].toFixed(4),pos[i*3+2].toFixed(4),nor[i*4]>>2,nor[i*4+1]>>2,nor[i*4+2]>>2,uv[i*2].toFixed(4),uv[i*2+1].toFixed(4),col?col[i*4]+','+col[i*4+1]+','+col[i*4+2]+','+col[i*4+3]:''].join();let j=key.get(k);if(j===undefined){j=keep.length;key.set(k,j);keep.push(i)}re[i]=j}
  const n2=keep.length,P=new Float32Array(n2*3),N=new Int8Array(n2*4),U=new Float32Array(n2*2),C=col?new Uint8Array(n2*4):null;keep.forEach((i,j)=>{P.set(pos.subarray(i*3,i*3+3),j*3);N.set(nor.subarray(i*4,i*4+4),j*4);U.set(uv.subarray(i*2,i*2+2),j*2);if(C)C.set(col.subarray(i*4,i*4+4),j*4)});ix=ix.map(i=>re[i]);
  const simp=(ix,ratio,err)=>{const t=Math.max(12,Math.floor(ix.length*ratio/3)*3);if(t>=ix.length)return ix;let[r]=MS.simplify(ix,P,3,t,err);if(r.length>t*2.2)[r]=MS.simplifySloppy(ix,P,3,null,t,err*3);return r};
  if(cfg.pre&&ix.length>9000)ix=simp(ix,cfg.pre,.02);
  const l1=simp(ix,cfg.lod||(g.w?.3:.24),isCar?.02:.05);T+=ix.length/3;T1+=l1.length/3;const ty=n2<65536?Uint16Array:Uint32Array;
  const m=g.mat;parts.push({w:g.w,role:g.r,plain:g.plain?1:0,n:n2,i32:n2>=65536?1:0,pos:put(P),nor:put(N),uv:put(U),col:C?put(C):-1,ix:[[put(ty.from(ix)),ix.length],[put(ty.from(l1)),l1.length]],
   m:m&&{name:m.getName(),color:m.getBaseColorFactor(),metal:m.getMetallicFactor(),rough:m.getRoughnessFactor(),mode:m.getAlphaMode(),em:m.getEmissiveFactor(),two:m.getDoubleSided()?1:0,map:await tex(m.getBaseColorTexture(),cfg.tex,'c'),nmap:await tex(m.getNormalTexture(),cfg.tex,'n'),rmap:await tex(m.getMetallicRoughnessTexture(),cfg.tex,'r')}})}
 const info={name,size:[hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2]],parts,wheels};
 if(isCar){const pt=(re,front)=>{const o={};for(const s of[1,-1]){let sx=0,sy=0,sz=0,c=0;for(const p of prims)if(re.test(p.name+(p.mat?.getName()||'')))for(let i=0;i<p.pos.length;i+=3){const x=p.pos[i],z=p.pos[i+2];if(x*s>.2&&(front?z>info.size[2]*.3:z<-info.size[2]*.3)){sx+=x;sy+=p.pos[i+1];sz=front?Math.max(sz,z):Math.min(sz,z);c++}}o[s]=c?[sx/c,sy/c,sz]:[s*info.size[0]*.36,info.size[1]*.45,(front?.49:-.49)*info.size[2]]}return[o[1],o[-1]]};info.hl=pt(/headl|light/i,true);info.tl=pt(/tail|stopl|brakel|light/i,false)}
 let js=Buffer.from(JSON.stringify(info));js=Buffer.concat([js,Buffer.alloc((4-js.length%4)%4,32)]);const head=Buffer.alloc(4);head.writeUInt32LE(js.length);fs.writeFileSync(`${OUT}/models/${name}.bin`,Buffer.concat([head,js,...bufs]));
 console.log(name.padEnd(9),'tris',T,'lod',T1,'parts',parts.length,'size',info.size.map(v=>v.toFixed(2)).join('x'),'wheels',wheels?wheels.map(w=>`${w.x.toFixed(2)},${w.y.toFixed(2)},${w.z.toFixed(2)} r${w.r.toFixed(2)}`).join(' | '):'-',isCar?'dir '+cfg._d.toFixed(2):'',[...groups.values()].map(g=>g.r).join(','))}
const jobs=[...Object.entries(CARS).map(e=>[...e,true]),...Object.entries(PROPS).map(e=>[...e,false])].filter(([n])=>!only.length||only.includes(n));
await Promise.all(jobs.map(j=>build(...j).catch(e=>console.log('FAIL',j[0],e.stack.split('\n').slice(0,3).join(' ')))));
