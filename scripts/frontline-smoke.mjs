import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const root = process.argv[2] ?? 'public/games';
const html=fs.readFileSync(root+'/chatter-frontline.html','utf8');
const vendor=fs.readFileSync(root+'/three-r160.js','utf8');
const character=fs.readFileSync(root+'/frontline-character.js','utf8');
const code=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
for(const mode of ['assault','survival']){
 const fakeCanvasContext=new Proxy({}, {get:()=>()=>{}});
 const elem=()=>({hidden:false,textContent:'',style:{},clientWidth:390,clientHeight:720,classList:{toggle(){}},append(){},setAttribute(){},addEventListener(){},getContext(){return fakeCanvasContext}});
 const elements={};const ctx={atob,console:{warn(){},error(){},log(){}},URLSearchParams,location:{search:'?mode='+mode},performance:{now:()=>0},devicePixelRatio:1,document:{getElementById:id=>elements[id]??=elem(),addEventListener(){},exitPointerLock(){}},localStorage:{getItem:()=>null,setItem(){}},addEventListener(){},requestAnimationFrame(){},Math,window:null};ctx.window=ctx;vm.createContext(ctx);vm.runInContext(vendor,ctx);vm.runInContext(character,ctx);vm.runInContext(`THREE.WebGLRenderer=class {constructor(){this.domElement={addEventListener(){},setAttribute(){}}} setPixelRatio(){} setSize(){} render(scene,camera){scene.updateMatrixWorld(true);camera.updateMatrixWorld(true)}}`,ctx);vm.runInContext(code,ctx);
 const run=s=>vm.runInContext(s,ctx);
 run('start();renderer.render(scene,camera)');assert.equal(run('bots.length'),mode==='survival'?12:5);
 assert.equal(run('thirdPerson'),true);assert.equal(run('player.g.visible'),true);assert.ok(run('camera.position.z>pz+2'));
 run('toggleView()');assert.equal(run('gun.visible'),true);assert.equal(run('player.g.visible'),false);assert.ok(run('camera.position.distanceTo(playerEye())<.001'));run('toggleView()');
 run('toggleCrouch()');assert.equal(run('crouched'),true);assert.ok(run('playerEye().y<1.18'));assert.ok(run('player.body.scale.y<1'));run('toggleCrouch()');
 // Put the camera near the back face of an arena structure.
 run('px=-17;pz=-23.6;yaw=0;pitch=0;syncCamera()');assert.ok(run('camera.position.z<-23.0'));assert.ok(run('camera.position.distanceTo(playerEye())<2'));
 run('px=0;pz=31;yaw=0;syncCamera()');

 assert.equal(run('bots[0].meshes.length'),11); assert.ok(run('bots[0].meshes.reduce((n,x)=>n+x.m.geometry.index.count/3,0)')>20000);
 run('animateBot(bots[0],.05,50,0)'); assert.equal(run('bots[0].low'),true); assert.ok(run('bots[0].meshes.reduce((n,x)=>n+x.m.geometry.index.count/3,0)')<12000); run('animateBot(bots[0],.05,5,.1)');assert.equal(run('bots[0].low'),false);
 run('keys.add("KeyW");step(.05);keys.clear()');assert.ok(run('pz')<31);
 run('jump();step(.05)');assert.ok(run('py')>1.72);
 run('clear();px=0;pz=23;py=1.72;vY=0;yaw=0;pitch=0;addBot(0,17);renderer.render(scene,camera);shoot()');
 assert.equal(run('ammo'),23);assert.equal(run('bots[0].hp'),mode==='survival'?30:35);
 assert.equal(run('fx.filter(f=>f.blood).length'),9);
 run('toggleBlood()');assert.equal(run('fx.filter(f=>f.blood).length'),0);
 
 run('cooldown=0;shoot()');assert.equal(run('kills'),1);assert.equal(run('bots.length'),0);assert.equal(run('fallen.length'),1);assert.equal(run('fx.filter(f=>f.blood).length'),0);run('toggleBlood();bloodBurst(new T.Vector3(0,1,0));');assert.equal(run('fx.filter(f=>f.blood).length'),9);
 run('addBot(10,4);reload();for(let n=0;n<24;n++)step(.05)');assert.equal(run('ammo'),24);assert.equal(run('reserve'),94);
 run('pause()');assert.equal(run('state'),'paused');run('start()');assert.equal(run('state'),'running');
 if(mode==='survival'){run('elapsed=100;step(.05)');assert.ok(run('zoneRadius')<48)}else {run('clear();step(.05)');assert.equal(run('wave'),2)}
 run('hurt(500)');assert.equal(run('state'),'over');run('start()');assert.equal(run('kills'),0);assert.equal(run('health'),100);
 console.log(mode+': movement, jumping, articulated mesh/LOD, third-person camera, camera collision, crouch, blood toggle, collision proxy raycasting, elimination, reload, pause, '+(mode==='survival'?'shrinking zone':'wave progression')+', game over and restart PASS');
}
