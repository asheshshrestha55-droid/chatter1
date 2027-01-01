import type {Color,Position,Result} from '../shared/chessRules';
import {colorOf} from '../shared/chessRules';
type Props={result:Result|null;position:Position;side:Color;selected:number|null;legal:number[];onSquare:(i:number)=>void;onFallback:()=>void};

export function createTable(T:any,element:HTMLElement,latest:{current:Props}){
 let active=true,angle=0
 let audio:AudioContext|undefined,muted=false
 const unlock=()=>{try{audio??=new AudioContext();if(audio.state==='suspended')void audio.resume().catch(()=>{})}catch{}}
 const mute=()=>{muted=!muted;return muted}
 function tap(piece:string,take:boolean,castle:boolean){
  if(muted||!audio||audio.state!=='running')return
  const ctx=audio,f=({p:625,n:460,b:552,r:305,q:404,k:248} as Record<string,number>)[piece.toLowerCase()]
  function hit(at:number,pitch:number,strength:number){
   for(const [ratio,volume,duration] of [[1,.14,.109],[2.62,.057,.048],[4.35,.025,.028]]){
    const o=ctx.createOscillator(),g=ctx.createGain()
    o.frequency.setValueAtTime(pitch*ratio,at);o.frequency.exponentialRampToValueAtTime(pitch*ratio*.74,at+duration)
    g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(volume*strength,at+.002);g.gain.exponentialRampToValueAtTime(.0001,at+duration)
    o.connect(g);g.connect(ctx.destination);o.start(at);o.stop(at+duration+.005)
   }
  }
  const t=ctx.currentTime+.225
  if(take)hit(t-.082,198,1.2)
  hit(t,f,1);hit(t+.031,f*.91,.3)
  if(castle)hit(t+.14,305,.85)
 }
   const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});
   renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;
   renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.domElement.style.width='100%';renderer.domElement.style.height='100%';renderer.domElement.style.touchAction='manipulation';renderer.domElement.setAttribute('aria-label','Interactive three-dimensional chessboard');element.append(renderer.domElement);
   const scene=new T.Scene();scene.background=new T.Color(0x0b1b1a);const camera=new T.OrthographicCamera(-5,5,5,-5,.1,80);
   scene.add(new T.HemisphereLight(0xf4f2e3,0x394253,2.6));const key=new T.DirectionalLight(0xffe7ba,3);key.position.set(-5,10,5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-6;key.shadow.camera.right=6;key.shadow.camera.top=6;key.shadow.camera.bottom=-6;key.shadow.bias=-.00025;scene.add(key);
   const fill=new T.DirectionalLight(0x93ddff,1.7);fill.position.set(6,8,-5);scene.add(fill);
   const mat=(color:number,metalness=.12,roughness=.48)=>new T.MeshStandardMaterial({color,metalness,roughness});
   const light=mat(0xd7b78c),dark=mat(0x513b32),selected=mat(0x38ba9c),last=mat(0xb78b43),wood=mat(0x3c271f,.2,.4),gold=mat(0xd5ae68,.55,.3),white=mat(0xf1dfb8,.12,.28),black=mat(0x19232e,.26,.24),whiteTrim=mat(0xb68c52,.4,.26),blackTrim=mat(0xc49451,.45,.28),mark=mat(0x6de9c5,.1,.5);
   const mate=new T.MeshBasicMaterial({color:0xf51c38});const geometry=new Set<any>(),materials=new Set<any>([mate,light,dark,selected,last,wood,gold,white,black,whiteTrim,blackTrim,mark]);
   const mesh=(parent:any,g:any,m:any,x=0,y=0,z=0)=>{geometry.add(g);let o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o};
   const world=(s:number)=>new T.Vector3(s%8-3.5,.04,Math.floor(s/8)-3.5);
   const grain=(m:any,base:string,marble=false)=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=512
    const ctx=canvas.getContext('2d')!;ctx.fillStyle=base;ctx.fillRect(0,0,512,512)
    const pixels=ctx.getImageData(0,0,512,512),d=pixels.data
    for(let y=0;y<512;y++)for(let x=0;x<512;x++){
     const v=y+Math.sin(x*.014+y*.016)*7+Math.sin(.029*x+.083*y)*2
     let w=marble?Math.sin(.04*v+.03*x+1.7*Math.sin(.032*x+v*.01)+.14*Math.sin(x*.19+y*.09)):Math.sin(v*.32)
     const delta=(marble?10*w+21*Math.pow(Math.abs(w),24):w*9+6*Math.sin(v*.96)+Math.sin(v*.071)*16)+Math.random()*6-3
     for(let i=0;i<3;i++)d[4*(512*y+x)+i]+=delta
    }
    ctx.putImageData(pixels,0,0)
    m.color.set(0xffffff);m.map=new T.CanvasTexture(canvas);m.map.colorSpace=T.SRGBColorSpace;m.map.anisotropy=4;m.roughness=.34
   }
   grain(wood,'#452819');grain(light,'#d9c29d');grain(dark,'#144137',true)
   for(const [width,y,h,m] of [[8.96,-.41,.12,wood],[8.94,-.34,.035,gold],[8.87,-.23,.2,wood],[8.81,-.12,.036,gold],[8.76,-.065,.09,wood],[8.14,-.014,.022,gold],[8.05,.001,.022,wood]] as const)
    mesh(scene,new T.BoxGeometry(width,h,width),m,0,y,0)
   for(const a of [-1,1])for(const b of [-1,1]){
    mesh(scene,new T.BoxGeometry(.18,.018,.18),gold,a*4.22,-.013,b*4.22).rotation.y=Math.PI/4
   }
   const tileGeo=new T.BoxGeometry(.998,.055,.998),ringGeo=new T.RingGeometry(.114,.174,48),tiles:any[]=[],markers:any[]=[]
   for(let i=0;i<64;i++){
    const v=world(i),o=mesh(scene,tileGeo,(Math.floor(i/8)+i%8)%2?dark:light,v.x,0,v.z)
    o.rotation.y=Math.floor(i/8)*Math.PI;o.userData.square=i;o.castShadow=false;tiles.push(o)
    const m=mesh(scene,ringGeo,mark,v.x,.036,v.z);m.rotation.x=-Math.PI/2;m.visible=false;m.castShadow=false;markers.push(m)
   }
   const templates:Record<string,any>={}
   const orb=new T.SphereGeometry(1,28,18),unit=new T.BoxGeometry(1,1,1)
   const foot=[[0,0],[.318,0],[.351,.013],[.36,.037],[.354,.061],[.337,.08],[.31,.092],[.31,.107],[.325,.12],[.328,.142],[.321,.157],[.274,.176],[.23,.218],[.214,.245],[.22,.268],[.245,.281],[.244,.30],[.21,.319]]
   for(const c of ['w','b'])for(const type of 'pnbrqk'){
    const g=new T.Group(),m=c==='w'?white:black,trim=c==='w'?whiteTrim:blackTrim
    const turned=(rows:number[][],finish=m)=>mesh(g,new T.LatheGeometry(rows.map(([r,y])=>new T.Vector2(r,y)),48),finish)
    const dot=(x:number,y:number,z:number,w:number,h=w,d=w,finish=m)=>{
     const part=mesh(g,orb,finish,x,y,z);part.scale.set(w,h,d);return part
    }
    const band=(y:number,r:number,t:number,finish=trim)=>{const ring=mesh(g,new T.TorusGeometry(r,t,8,48),finish,0,y);ring.rotation.x=Math.PI/2}
    band(.102,.314,.013);band(.286,.24,.011)
    const h=({p:.54,n:.425,r:.74,b:.78,q:.91,k:.976} as Record<string,number>)[type]
    const neck=type==='r'?.199:type==='n'?.18:.121
    turned([...foot,[.193,.342],[neck+.024,.34+(h-.34)*.31],[neck,.34+(h-.34)*.69],[neck+.019,h-.035],[.21,h-.022],[.232,h],[.226,h+.029],[.168,h+.056],[0,h+.056]])
    band(h+.01,.226,.009)
    if(type==='p'){dot(0,h+.207,0,.205);g.scale.setScalar(.88)}
    if(type==='r'){
     turned([[.19,h],[.291,h+.04],[.3,h+.105],[.302,h+.16],[.21,h+.16],[.199,h+.112],[0,h+.112]])
     band(h+.078,.302,.012)
     for(let i=0;i<6;i++){
      const a=i*Math.PI/3
      mesh(g,new T.CylinderGeometry(.305,.301,.124,9,1,false,a,.66),m,0,h+.209)
      const block=mesh(g,unit,m,.245*Math.sin(a+.33),h+.209,.245*Math.cos(a+.33));block.rotation.y=a+.33;block.scale.set(.163,.125,.103)
     }
    }
    if(type==='n'){
     // Tapered, swept neck with a separate muzzle, jaw, ears and crest.
     const pts:number[]=[],faces:number[]=[]
     const rings=[[.445,0,.221,.213],[.54,.004,.214,.208],[.69,.075,.171,.176],[.858,.106,.13,.144],[1.012,.057,.132,.154],[1.101,-.008,.121,.15],[1.155,-.049,.079,.092]]
     rings.forEach(([y,z,w,d],i)=>{for(let j=0;j<24;j++){
      let t=j*Math.PI/12;pts.push(w*Math.sin(t),y,z+d*Math.cos(t))
      const a=24*i+j,b=24*i+(j+1)%24;if(i)faces.push(a-24,b-24,a,a,b-24,b)
     }})
     const horse=new T.BufferGeometry();horse.setAttribute('position',new T.Float32BufferAttribute(pts,3));horse.setIndex(faces);horse.computeVertexNormals();mesh(g,horse,m)
     dot(0,1.047,-.107,.143,.136,.188).rotation.x=-.39
     dot(0,.95,-.224,.115,.101,.199).rotation.x=-.57
     dot(0,.858,-.341,.107,.081,.088)
     dot(0,.891,-.301,.114,.019,.095,trim).rotation.x=-.57
     for(const a of [-1,1]){
      dot(.091*a,1.173,.009,.039,.112,.048).rotation.z=-a*.19
      dot(.124*a,1.063,-.16,.024,.023,.027,trim)
      dot(.079*a,.86,-.385,.019,.014,.018,trim)
     }
     for(let i=0;i<9;i++)dot(0,.6+i*.068,.198+.086*Math.sin(i*.42)-i*.009,.052,.079,.091,trim).rotation.x=.5
     g.rotation.y=c==='w'?.54:Math.PI+.54
    }
    if(type==='b'){
     turned([[0,h+.04],[.128,h+.04],[.187,h+.12],[.19,h+.196],[.162,h+.276],[.094,h+.37],[.042,h+.43],[0,h+.46]])
     dot(0,h+.47,0,.058,.061,.058,trim)
     for(const a of [-1,1])dot(0,h+.252,a*.152,.014,.128,.029,trim).rotation.z=.59
    }
    if(type==='q'){
     turned([[0,h+.04],[.154,h+.04],[.183,h+.107],[.235,h+.214],[.224,h+.243],[.166,h+.218],[0,h+.222]])
     for(let j=0;j<9;j++){const t=j*Math.PI*2/9
      dot(.233*Math.cos(t),h+.255,.233*Math.sin(t),.045,.073,.045,trim)}
     dot(0,h+.236,0,.154,.146,.154);dot(0,h+.397,0,.057,.062,.057,trim)
    }
    if(type==='k'){
     turned([[.125,h+.035],[.159,h+.065],[.208,h+.15],[.221,h+.202],[.193,h+.245],[.089,h+.278],[0,h+.28]])
     band(h+.182,.218,.012)
     mesh(g,unit,trim,0,h+.415).scale.set(.084,.338,.082)
     mesh(g,unit,trim,0,h+.467).scale.set(.265,.084,.082)
    }
    templates[c+type]=g
   }
   const pieces=new T.Group();scene.add(pieces);let signature='',oldBoard:(string|null)[]=[],anim:{object:any;from:any;to:any}[]=[],start=0,raf=0;
   function render(now=performance.now()){
    if(!active)return;
    const time=Math.min(1,(now-start)/285),ease=1-(1-time)**3;
    for(const a of anim){a.object.position.lerpVectors(a.from,a.to,ease);a.object.position.y+=Math.sin(time*Math.PI)*.17}
    renderer.render(scene,camera);
    if(time<1&&anim.length)raf=requestAnimationFrame(render);else anim=[];
   }
   const draw=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(render)};
   function sync(){
    const p=latest.current;const sign=p.side==='w'?1:-1
    camera.position.set(0,[15,11,25][angle],sign*[9,12,1][angle]);camera.lookAt(0,.32,0)
    const half=Math.max(4.7/camera.aspect,[4.53,4.04,4.72][angle])
    camera.top=half;camera.bottom=-half;camera.right=half*camera.aspect;camera.left=-camera.right;camera.updateProjectionMatrix()
    const next=p.position.board.join(',');if(next!==signature){pieces.clear();anim=[];const move=signature?p.position.lastMove:null;
     const moved=move&&oldBoard[move.from]
     const castle=!!(move&&moved?.toLowerCase()==='k'&&Math.abs(move.from-move.to)===2)
     if(move&&moved)tap(moved,!!oldBoard[move.to]||(moved.toLowerCase()==='p'&&move.from%8!==move.to%8),castle)
     for(let i=0;i<64;i++){const v=p.position.board[i];if(!v)continue;const o=templates[colorOf(v)+v.toLowerCase()].clone(true);const to=world(i);o.position.copy(to);o.userData.square=i;pieces.add(o);
      const rook=move&&castle&&i===(move.from+move.to)/2
      if(move&&(move.to===i||rook)&&oldBoard[move.from]&&(!matchMedia('(prefers-reduced-motion: reduce)').matches)){let from=world(rook?move.from+(move.to>move.from?3:-4):move.from);o.position.copy(from);anim.push({object:o,from,to})}
     }
     oldBoard=p.position.board.slice();signature=next;start=performance.now();
    }
    tiles.forEach((t,i)=>{t.material=p.result?.reason==="checkmate"&&p.position.board[i]===(p.position.turn==="w"?"K":"k")?mate:i===p.selected?selected:(i===p.position.lastMove?.from||i===p.position.lastMove?.to)?last:(Math.floor(i/8)+i%8)%2?dark:light;markers[i].visible=p.legal.includes(i)});
    draw();
   }
   
   const resize=()=>{let w=element.clientWidth||320,h=element.clientHeight||w;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();sync()};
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

   window.addEventListener('pointerdown',unlock,true);window.addEventListener('keydown',unlock,true)
   return {sync,mute,rotate(){angle=(angle+1)%3;sync()},dispose(){active=false;window.removeEventListener('pointerdown',unlock,true);window.removeEventListener('keydown',unlock,true);void audio?.close()
cancelAnimationFrame(raf);ro.disconnect();renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointerup',click);renderer.domElement.removeEventListener('pointercancel',cancel);renderer.domElement.removeEventListener('webglcontextlost',lost);renderer.domElement.remove();geometry.forEach(g=>g.dispose());materials.forEach(m=>{m.map?.dispose();m.dispose()});renderer.dispose()}
}
}