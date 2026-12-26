import {useEffect,useRef} from 'react';
import type {Color,Position} from '../shared/chessRules';
import {colorOf} from '../shared/chessRules';
type Props={position:Position;side:Color;selected:number|null;legal:number[];onSquare:(i:number)=>void;onFallback:()=>void};
let engine:Promise<any>|null=null;
function loadThree(){
 const T=(window as Window&{THREE?:any}).THREE;if(T)return Promise.resolve(T);
 if(!engine)engine=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/games/three-r160.js';script.onload=()=>{const T=(window as Window&{THREE?:any}).THREE;T?resolve(T):reject(Error('3D unavailable'))};script.onerror=()=>reject(Error('3D unavailable'));document.head.append(script)}).catch(e=>{engine=null;throw e});
 return engine;
}
export function ChessBoard3D(props:Props){
 const host=useRef<HTMLDivElement>(null),latest=useRef(props),update=useRef<(()=>void)|null>(null);latest.current=props;
 useEffect(()=>{update.current?.()},[props.position,props.side,props.selected,props.legal]);
 useEffect(()=>{
  let active=true,cleanup=()=>{};
  void loadThree().then(T=>{
   if(!active||!host.current)return;
   const element=host.current,renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});
   renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;
   renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.domElement.style.width='100%';renderer.domElement.style.height='100%';renderer.domElement.style.touchAction='manipulation';renderer.domElement.setAttribute('aria-label','Interactive three-dimensional chessboard');element.append(renderer.domElement);
   const scene=new T.Scene();scene.background=new T.Color(0x101b25);const camera=new T.PerspectiveCamera(40,1,.1,80);
   scene.add(new T.HemisphereLight(0xf4f2e3,0x394253,2.6));const key=new T.DirectionalLight(0xffe7ba,3);key.position.set(-5,10,5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-6;key.shadow.camera.right=6;key.shadow.camera.top=6;key.shadow.camera.bottom=-6;key.shadow.bias=-.00025;scene.add(key);
   const fill=new T.DirectionalLight(0x93ddff,1.7);fill.position.set(6,8,-5);scene.add(fill);
   const mat=(color:number,metalness=.12,roughness=.48)=>new T.MeshStandardMaterial({color,metalness,roughness});
   const light=mat(0xd7b78c),dark=mat(0x513b32),selected=mat(0x38ba9c),last=mat(0xb78b43),wood=mat(0x3c271f,.2,.4),gold=mat(0xd5ae68,.55,.3),white=mat(0xf1dfb8,.12,.28),black=mat(0x263442,.32,.26),whiteTrim=mat(0xb68c52,.4,.26),blackTrim=mat(0x697b8a,.45,.28),mark=mat(0x6de9c5,.1,.5);
   const geometry=new Set<any>(),materials=new Set<any>([light,dark,selected,last,wood,gold,white,black,whiteTrim,blackTrim,mark]);
   const mesh=(parent:any,g:any,m:any,x=0,y=0,z=0)=>{geometry.add(g);let o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o};
   const world=(s:number)=>new T.Vector3(s%8-3.5,.04,Math.floor(s/8)-3.5);
   mesh(scene,new T.BoxGeometry(8.7,.27,8.7),wood,0,-.22,0);mesh(scene,new T.BoxGeometry(8.46,.05,8.46),gold,0,-.06,0);
   const tileGeo=new T.BoxGeometry(.995,.055,.995),ringGeo=new T.RingGeometry(.12,.19,24),tiles:any[]=[],markers:any[]=[];
   for(let i=0;i<64;i++){const v=world(i),o=mesh(scene,tileGeo,(Math.floor(i/8)+i%8)%2?dark:light,v.x,0,v.z);o.userData.square=i;o.castShadow=false;tiles.push(o);const m=mesh(scene,ringGeo,mark,v.x,.034,v.z);m.rotation.x=-Math.PI/2;m.visible=false;m.castShadow=false;markers.push(m)}
   const baseProfile=[[0,0],[.34,0],[.34,.055],[.28,.095],[.24,.14],[.22,.18],[.29,.22],[.23,.26],[.17,.33]];
   const lathe=(p:number[][])=>{const g=new T.LatheGeometry(p.map(a=>new T.Vector2(a[0],a[1])),32);geometry.add(g);return g};
   const sphere=new T.SphereGeometry(1,20,14),torus=new T.TorusGeometry(.265,.023,8,32);geometry.add(sphere);geometry.add(torus);
   const profiles:Record<string,number[][]>={
    p:[...baseProfile,[.13,.44],[.15,.54],[.22,.59],[.13,.64],[0,.67]],
    r:[...baseProfile,[.2,.42],[.2,.72],[.30,.76],[.30,.84],[0,.84]],
    n:[...baseProfile,[.21,.44],[.20,.49],[0,.49]],
    b:[...baseProfile,[.13,.48],[.125,.7],[.23,.75],[.16,.82],[0,.85]],
    q:[...baseProfile,[.13,.54],[.16,.83],[.29,.91],[.25,1.01],[0,1.01]],
    k:[...baseProfile,[.13,.58],[.17,.88],[.26,.94],[.20,1.04],[0,1.04]]
   };
   const templates:Record<string,any>={};
   for(const c of ['w','b'] as const)for(const type of ['p','r','n','b','q','k']){
    const g=new T.Group(),m=c==='w'?white:black,trim=c==='w'?whiteTrim:blackTrim;
    mesh(g,lathe(profiles[type]),m);const band=mesh(g,torus,trim,0,.106,0);band.rotation.x=-Math.PI/2;
    const ball=(y:number,sx:number,sy:number,sz:number,x=0,z=0)=>{const o=mesh(g,sphere,m,x,y,z);o.scale.set(sx,sy,sz);return o};
    if(type==='p')ball(.75,.19,.19,.19);
    if(type==='r'){const top=new T.BoxGeometry(.13,.16,.13);for(let i=0;i<6;i++){let a=i*Math.PI/3,o=mesh(g,top,m,.22*Math.cos(a),.9,.22*Math.sin(a));o.rotation.y=-a}}
    if(type==='n'){let shape=new T.Shape();shape.moveTo(-.22,.44);shape.lineTo(-.24,.74);shape.quadraticCurveTo(-.28,1.0,-.08,1.12);shape.lineTo(.04,1.22);shape.lineTo(.12,1.07);shape.lineTo(.26,.94);shape.lineTo(.34,.73);shape.lineTo(.21,.66);shape.lineTo(.04,.78);shape.lineTo(.16,.45);shape.closePath();let o=mesh(g,new T.ExtrudeGeometry(shape,{depth:.21,bevelEnabled:true,bevelSize:.025,bevelThickness:.025,bevelSegments:2,curveSegments:8}),m,0,0,-.105);o.rotation.y=c==='w'?Math.PI/2:-Math.PI/2}
    if(type==='b'){ball(.94,.17,.23,.17);ball(1.17,.08,.08,.08)}
    if(type==='q'){for(let i=0;i<7;i++){const a=i*2*Math.PI/7;ball(1.07,.06,.075,.06,.22*Math.cos(a),.22*Math.sin(a))}ball(1.13,.1,.13,.1)}
    if(type==='k'){mesh(g,new T.BoxGeometry(.12,.33,.12),m,0,1.17,0);mesh(g,new T.BoxGeometry(.32,.11,.12),m,0,1.21,0)}
    templates[c+type]=g;
   }
   const pieces=new T.Group();scene.add(pieces);let signature='',oldBoard:(string|null)[]=[],anim:{object:any;from:any;to:any}[]=[],start=0,raf=0;
   function render(now=performance.now()){
    if(!active)return;
    const time=Math.min(1,(now-start)/360),ease=1-(1-time)**3;
    for(const a of anim){a.object.position.lerpVectors(a.from,a.to,ease);a.object.position.y+=Math.sin(time*Math.PI)*.17}
    renderer.render(scene,camera);
    if(time<1&&anim.length)raf=requestAnimationFrame(render);else anim=[];
   }
   const draw=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(render)};
   function sync(){
    const p=latest.current;camera.position.set(0,11.5,p.side==='w'?10.1:-10.1);camera.lookAt(0,0,0);
    const next=p.position.board.join(',');if(next!==signature){pieces.clear();anim=[];const move=signature?p.position.lastMove:null;
     for(let i=0;i<64;i++){const v=p.position.board[i];if(!v)continue;const o=templates[colorOf(v)+v.toLowerCase()].clone(true);const to=world(i);o.position.copy(to);o.userData.square=i;pieces.add(o);
      if(move&&move.to===i&&oldBoard[move.from]&&(!matchMedia('(prefers-reduced-motion: reduce)').matches)){let from=world(move.from);o.position.copy(from);anim.push({object:o,from,to})}
     }
     oldBoard=p.position.board.slice();signature=next;start=performance.now();
    }
    tiles.forEach((t,i)=>{t.material=i===p.selected?selected:(i===p.position.lastMove?.from||i===p.position.lastMove?.to)?last:(Math.floor(i/8)+i%8)%2?dark:light;markers[i].visible=p.legal.includes(i)});
    draw();
   }
   update.current=sync;
   const resize=()=>{let w=element.clientWidth||320,h=element.clientHeight||w;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();draw()};
   const ro=new ResizeObserver(resize);ro.observe(element);resize();sync();
   const ray=new T.Raycaster(),pointer=new T.Vector2();
   let touchStart:{x:number;y:number}|null=null;
   const down=(e:PointerEvent)=>{touchStart={x:e.clientX,y:e.clientY}};
   const cancel=()=>{touchStart=null};
   function click(e:PointerEvent){if(!touchStart||Math.hypot(e.clientX-touchStart.x,e.clientY-touchStart.y)>9){touchStart=null;return}touchStart=null;const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);
    const hit=ray.intersectObjects([...tiles,pieces],true).find((h:any)=>{let x=h.object;while(x&&x!==scene){if(Number.isInteger(x.userData.square))return true;x=x.parent}return false});
    if(hit){let x=hit.object;while(x&&!Number.isInteger(x.userData.square))x=x.parent;if(x)latest.current.onSquare(x.userData.square)}
   }
   const lost=(e:Event)=>{e.preventDefault();latest.current.onFallback()};
   renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointerup',click);renderer.domElement.addEventListener('pointercancel',cancel);renderer.domElement.addEventListener('webglcontextlost',lost);
   cleanup=()=>{cancelAnimationFrame(raf);ro.disconnect();update.current=null;renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointerup',click);renderer.domElement.removeEventListener('pointercancel',cancel);renderer.domElement.removeEventListener('webglcontextlost',lost);renderer.domElement.remove();geometry.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());renderer.dispose()};
  }).catch(()=>{if(active)latest.current.onFallback()});
  return()=>{active=false;cleanup()};
 },[]);
 return <div ref={host} className="mx-auto aspect-square w-full max-w-[640px] overflow-hidden rounded-2xl border border-slate-500/40 bg-[#101b25] shadow-xl"/>;
}
