import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=fs.readFileSync('public/games/chatter-strike.html','utf8');
const vendor=fs.readFileSync('public/games/three-r160.js','utf8');
const code=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
for (const mode of ['defense','range']) {
 const listeners={};
 const elem=()=>({hidden:false,textContent:'',style:{},clientWidth:390,clientHeight:720,children:[],classList:{toggle(){}},append(o){this.children.push(o)},setAttribute(){},addEventListener(k,f){listeners[k]=f}});
 const elements={};const ctx={console:{warn(){},error(){},log(){}},URLSearchParams,location:{search:'?mode='+mode},performance:{now:()=>0},devicePixelRatio:1,document:{getElementById:id=>elements[id]??=elem(),addEventListener(){}},localStorage:{getItem:()=>null,setItem(){}},addEventListener(){},requestAnimationFrame(){},Math,window:null};ctx.window=ctx;vm.createContext(ctx);vm.runInContext(vendor,ctx);
 vm.runInContext(`THREE.WebGLRenderer=class {constructor(){this.domElement={addEventListener(){},setAttribute(){},getBoundingClientRect(){return {left:0,top:0,width:390,height:720}}}} setPixelRatio(){} setSize(){} render(scene,camera){scene.updateMatrixWorld(true);camera.updateMatrixWorld(true)}}`,ctx);
 vm.runInContext(code,ctx);
 const run=s=>vm.runInContext(s,ctx);
 run('start();spawn();targets[0].g.position.set(0,2.7,-13);renderer.render(scene,camera);');
 run('let v=targets[0].g.position.clone().project(camera);shoot({clientX:(v.x+1)*390/2,clientY:(1-v.y)*720/2})');
 assert.equal(run('score'),100);assert.equal(run('ammo'),11);assert.equal(run('hits'),1);
 run('reload();for(let n=1;n<=20;n++)frame(n*50)');assert.equal(run('ammo'),12);
 run('pause()');assert.equal(run('state'),'paused');run('start()');assert.equal(run('state'),'running');
 if(mode==='range'){run('clock=.01;frame(1050)');assert.equal(run('state'),'over')}else{run('clear();spawn();health=15;targets[0].z=5.1;frame(1050)');assert.equal(run('state'),'over')}
 run('start()');assert.equal(run('score'),0);assert.equal(run('ammo'),12);assert.equal(run('health'),100);
 console.log(mode+': model raycast hit, scoring, reload, pause/resume, end and retry PASS');
}
