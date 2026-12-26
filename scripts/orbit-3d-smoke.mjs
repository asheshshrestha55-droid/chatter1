import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const path=process.argv[2]??'public/games';
const html=fs.readFileSync(path+'/orbit-slots.html','utf8'),vendor=fs.readFileSync(path+'/three-r160.js','utf8');
const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
for(const mode of ['webgl','fallback']){
 const callbacks={},elements={},stored=new Map(),requests=[];
 const g={addColorStop(){}}, fakeCanvasContext=new Proxy({}, {get:(o,k)=>o[k]??(k==='createLinearGradient'||k==='createRadialGradient'?()=>g:()=>{}),set:(o,k,v)=>(o[k]=v,true)});
 const elem=()=>({value:'0',hidden:false,disabled:false,clientWidth:390,style:{},open:false,textContent:'',setAttribute(){},addEventListener(type,fn){this[type]=fn},getContext(){return fakeCanvasContext},append(){},showModal(){this.open=true},close(){this.open=false}});
 const document={hidden:false,getElementById:id=>elements[id]??=elem(),querySelector:id=>elements[id]??=elem(),addEventListener(){}};
 let balance=100,revision=1;const walletGrid=[[0,1,2],[0,1,2],[0,1,2]];
 const parent={postMessage(msg){requests.push(msg.request);let response={balance,revision};if(msg.request.bet){balance-=msg.request.bet;balance+=9;revision++;response={balance,revision,spin:{grid:walletGrid,win:9}}}callbacks.message({source:parent,origin:'https://test.invalid',data:{type:'wallet',nonce:msg.nonce,wallet:response}})}};
 const ctx={console:{warn(){},error(){},log(){}},Math,document,parent,window:null,location:{origin:'https://test.invalid',replace(){}},devicePixelRatio:1,localStorage:{getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)},crypto:{randomUUID:()=>'fake-request-id'},setTimeout:()=>0,clearTimeout(){},addEventListener:(type,fn)=>callbacks[type]=fn,requestAnimationFrame(){}};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(vendor,ctx);
 vm.runInContext(mode==='webgl'? `THREE.WebGLRenderer=class{constructor(){this.domElement={hidden:false,setAttribute(){},addEventListener(type,fn){this[type]=fn}}}setClearColor(){}setPixelRatio(){}setSize(){}setScissorTest(){}clear(){}setScissor(){}render(scene,camera){scene.updateMatrixWorld(true);camera.updateMatrixWorld(true)}}`:`THREE.WebGLRenderer=class{constructor(){throw Error('WebGL unavailable')}}`,ctx);
 vm.runInContext(script,ctx);const run=s=>vm.runInContext(s,ctx);await Promise.resolve();await Promise.resolve();
 assert.equal(run('balance'),100);assert.equal(run('graphicsEnabled'),mode==='webgl');
 if(mode==='webgl'){
  assert.equal(run('orbit3d.reels.length'),3);assert.equal(run('orbit3d.models.length'),6);assert.ok(run('orbit3d.reels.every(r=>r.drum.geometry.type==="CylinderGeometry")'));
  run('orbit3d.render(reels,wins,t,highlight)');assert.equal(run('orbit3d.reels[0].cells[2].index'),0);
  run('graphics.onclick()');assert.equal(run('graphicsEnabled'),false);assert.equal(run('orbit3d.canvas.hidden'),true);run('graphics.onclick()');assert.equal(run('graphicsEnabled'),true)
 }else assert.equal(run('graphicsFailed'),true);
 await run('spin()');assert.equal(run('rolling'),true);assert.equal(requests.at(-1).bet,1);assert.deepEqual(requests.at(-1).revision,1);
 run('draw(.4)');assert.ok(run('reels[0].pos>0&&reels[2].pos>0'));
 if(mode==='webgl'){run('orbit3d.render(reels,wins,t,highlight)');assert.ok(run('orbit3d.reels[0].drum.rotation.x<0'))}
 for(let i=0;i<60;i++)run('t+=.05;draw(.05)');
 assert.equal(run('rolling'),false);assert.equal(run('win'),9);assert.equal(run('balance'),108);assert.equal(run('revision'),2);assert.equal(run('wins.length'),3);
 assert.equal(run('JSON.stringify(reels.map(r=>r.strip.slice(r.end,r.end+3)))'),JSON.stringify(walletGrid));
 if(mode==='webgl'){
  run('orbit3d.render(reels,wins,t,highlight)');assert.equal(run('orbit3d.paylines.filter(g=>g.visible).length'),3);assert.equal(run('orbit3d.reels[0].cells[2].index'),1);
  run('orbit3d.canvas.webglcontextlost({preventDefault(){}})');assert.equal(run('graphicsEnabled'),false);assert.equal(run('orbit3d.canvas.hidden'),true);
 }
 // Practice must never request a server spin, and should not modify the wallet.
 run("bet.value='0'");const before=requests.length;await run('spin()');for(let i=0;i<60;i++)run('t+=.05;draw(.05)');assert.equal(requests.length,before);assert.equal(run('balance'),108);
 console.log(mode+': 3D/fallback initialization, spin timing, original wallet request and server grid, paylines, balance, practice and graphics fallback PASS');
}
