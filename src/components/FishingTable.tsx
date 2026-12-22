import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Volume2,VolumeX} from 'lucide-react';

type Seat={slot:number;name:string;mine:boolean};
type Shot={id:string;slot:number;when:number;name:string;index:number;win:number};
type Sea={seats:Seat[];now:number;version:number;shots:Shot[];fish:{life:number;hp:number;spawn:number}[]};
export type Reply={view:Sea;counts:number[];revision:number;balance:number;charged:boolean;win:number};
type Props={game:string;title:string;back:()=>void;solo:()=>void;balance:number;update:(r:Reply)=>void;request:(body:object)=>Promise<Reply>};
const colors=['#79fbff','#ffbd4b','#ffa0ee','#adfc7b'];
const names=['Reef Monarch','Megalodon','Storm Spear','Golden Emperor'];
const position=(slot:number,w:number,h:number)=>({x:w*(slot%2?.78:.22),y:h*(slot<2?.925:.075)});
function path(i:number,t:number,w:number,h:number){
 const boss=i===8,angle=t/(boss?5100:2200+i*160)+i*2.46;
 const size=Math.min(w*(boss?.46:.19),h*(boss?.36:.17));
 return {x:w*(boss?.50+.24*Math.sin(angle):.50+.37*Math.sin(angle)),
   y:h*(boss?.5+.036*Math.sin(angle*2):[.165,.245,.316,.376,.624,.69,.758,.835][i]+.023*Math.sin(angle*3+i)),
   size,face:Math.cos(angle)>0?1:-1,index:i};
}
export function FishingTable({game,title,back,solo,balance,update,request}:Props){
 const [number,select]=useState(0),[counts,list]=useState<number[]>([]),[note,say]=useState(''),[busy,wait]=useState(false);
 const [seats,show]=useState<Seat[]>([]),[sound,mute]=useState(true);
 const audio=useRef<AudioContext|null>(null),canvas=useRef<HTMLCanvasElement>(null),sea=useRef<Sea|null>(null),clock=useRef(0),lock=useRef(false);
 const latest=useRef({request,update});latest.current={request,update};
 const kind=['reef','shark','marlin','koi'].indexOf(game);
 const pending=useRef<Shot|null>(null),lastFire=useRef(0);
 function sync(view:Sea){
  if(!view||view.version<(sea.current?.version??0))return;
  sea.current=view;clock.current=view.now-Date.now();show(view.seats);
 }
 function soundFx(win=false){
  if(!sound)return;
  try{
   const ctx=audio.current??=new AudioContext();void ctx.resume();
   const t=ctx.currentTime;
   (win?[523,659,784,1046]:[155,75]).forEach((hz,i)=>{
    const osc=ctx.createOscillator(),gain=ctx.createGain(),when=t+i*(win?.08:.02);
    osc.type=win?'sine':'triangle';osc.frequency.setValueAtTime(hz,when);osc.frequency.exponentialRampToValueAtTime(win?hz:30,when+.19);
    gain.gain.setValueAtTime(win?.09:.28,when);gain.gain.exponentialRampToValueAtTime(.001,when+.24);
    osc.connect(gain);gain.connect(ctx.destination);osc.start(when);osc.stop(when+.26);
   });
  }catch{}
 }
 async function join(n:number){
  wait(true);say('');
  try{const result=await request({game,number:n,cmd:'join'});sea.current=null;sync(result.view);update(result);select(n)}
  catch(e){say((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>()=>{void audio.current?.close()},[]);
 useEffect(()=>{
   let live=true;
   const ask=latest.current.request;
   if(!number){
    const refresh=()=>void ask({cmd:'list',game}).then(r=>{if(live)list(r.counts)}).catch(e=>{if(live)say(e.message)});
    refresh();const timer=setInterval(refresh,12000);return ()=>{live=false;clearInterval(timer)};
   }
   const stream=new EventSource('/api/arcade/player/live/'+game+'-'+number);
   stream.onmessage=e=>{if(live){sync(JSON.parse(e.data));say(prev=>prev.startsWith('Reconnecting')?'':prev)}};
   stream.onerror=()=>{if(live)say('Reconnecting to the table…')};
   const pulse=async()=>{
    try{
     const r=await ask({game,number,cmd:'pulse'});
     if(live){sync(r.view);latest.current.update(r)}
    }catch(e){if(live){say((e as Error).message);select(0)}}
   };
   const timer=setInterval(pulse,8000);
   return ()=>{live=false;clearInterval(timer);stream.close();pending.current=null;void ask({game,number,cmd:'leave'}).catch(()=>{})};
 },[number,game]);
 useEffect(()=>{
  const surface=canvas.current;
  if(!surface||!number)return;
  const ctx=surface.getContext('2d');if(!ctx)return;
  const image=new Image();image.src='/orbit-fish.png';
  let frame=0;
  function draw(){
    const c=ctx!,el=surface!,state=sea.current;frame=requestAnimationFrame(draw);
    if(!state)return;
    const w=el.clientWidth,h=el.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
    if(el.width!==Math.round(w*dpr)||el.height!==Math.round(h*dpr)){el.width=Math.round(w*dpr);el.height=Math.round(h*dpr)}
    c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
    const t=Date.now()+clock.current;
    const label=(text:string,x:number,y:number,color:string,size=12)=>{
      c.font='bold '+size+'px system-ui';c.textAlign='center';c.lineWidth=3;c.strokeStyle='#001b37';c.strokeText(text,x,y);c.fillStyle=color;c.fillText(text,x,y);
    };
    for(let i=0;i<32;i++){
      c.strokeStyle='#aeffff70';c.lineWidth=1;c.beginPath();c.arc((i*137+Math.sin(t/890+i)*8)%w,h-((t*(.014+i%4*.007)+i*34)%h),1+i%3,0,Math.PI*2);c.stroke();
    }
    const shots=state.shots.slice();
    if(pending.current&&!shots.some(s=>s.id===pending.current?.id))shots.push(pending.current);
    const fish=state.fish.map((f,i)=>path(i,t,w,h));
    fish.forEach(({x,y,size,face},i)=>{
      const f=state.fish[i],boss=i===8;
      if(t<f.spawn){
        if(boss)label('Boss returns in '+Math.ceil((f.spawn-t)/1000)+'s',w/2,h/2,'#fff1b0',15);
        return;
      }
      const sprite=boss?kind:(i+kind)%4;
      c.save();c.translate(x,y);c.scale(face,1);c.rotate(.08*Math.sin(t/340+i));
      if(boss){c.shadowColor='#ffbd3e';c.shadowBlur=18}
      if(image.naturalWidth){
        const sw=image.naturalWidth/2,sh=image.naturalHeight/2;
        c.drawImage(image,sprite%2*sw,Math.floor(sprite/2)*sh,sw,sh,-size/2,-size/2,size,size);
      }
      c.restore();
      if(boss){
        label(names[kind]+' · '+f.hp+'/16',x,y-size*.32,'#ffec91',13);
        c.fillStyle='#351435';c.fillRect(x-size*.4,y-size*.30,size*.8,5);c.fillStyle='#ffbf32';c.fillRect(x-size*.4,y-size*.30,size*.8*f.hp/16,5);
      }
      label((boss?'16':[2,3,4,6][i%4])+'×',x,y+size*.3,boss?'#ffe678':'white',boss?14:11);
    });
    for(let slot=0;slot<4;slot++){
      const seat=state.seats.find(s=>s.slot===slot);
      const {x,y}=position(slot,w,h),color=seat?colors[slot]:'#a7bcc5';
      const last=shots.filter(s=>s.slot===slot).pop();
      const aim=last&&t-last.when<1800?fish[last.index]:{x:w/2,y:h*.5};
      c.save();c.translate(x,y);c.rotate(Math.atan2(aim.y-y,aim.x-x));
      const metal=c.createLinearGradient(0,-8,0,8);
      metal.addColorStop(0,'#173354');metal.addColorStop(.35,color);metal.addColorStop(.6,'#f3fdff');metal.addColorStop(1,'#162a4c');
      const recoil=last&&t-last.when<140?6:0;
      c.fillStyle='#040d22';c.fillRect(0,-8,41-recoil,16);c.fillRect(31-recoil,-11,11,22);
      c.fillStyle=metal;c.fillRect(0,-6,40-recoil,12);c.fillRect(32-recoil,-9,8,18);
      c.fillStyle='#102441';c.fillRect(26-recoil,-6,3,12);
      if(recoil){c.fillStyle='#fff894';c.beginPath();c.arc(40,0,7,0,Math.PI*2);c.fill()}
      c.fillStyle='#091930';c.beginPath();c.arc(0,0,15,0,Math.PI*2);c.fill();c.strokeStyle=color;c.lineWidth=3;c.stroke();
      c.fillStyle=metal;c.beginPath();c.arc(0,0,10,0,Math.PI*2);c.fill();c.restore();
      label(seat?.mine?'YOU':seat?.name.slice(0,12)??'Open',x,y+(slot<2?-19:27),color);
    }
    shots.forEach(s=>{
      const age=t-s.when;if(age<0||age>1350)return;
      const a=position(s.slot,w,h),f=fish[s.index],k=Math.min(1,age/220);
      const x=a.x+(f.x-a.x)*k,y=a.y+(f.y-a.y)*k;
      c.save();c.strokeStyle=colors[s.slot];c.shadowColor=colors[s.slot];c.shadowBlur=9;
      if(k<1){
        c.lineWidth=4;c.beginPath();c.moveTo(x-(f.x-a.x)*.14,y-(f.y-a.y)*.14);c.lineTo(x,y);c.stroke();
        c.fillStyle='white';c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill();
      }else if(age<560){
        c.globalAlpha=(560-age)/340;c.beginPath();c.arc(x,y,7+(age-220)*.14,0,2*Math.PI);c.stroke();
      }
      c.restore();
      if(s.win&&age>220)label(s.name.slice(0,9)+' +'+s.win,x,y-age*.035,'#ffdf66',16);
    });
  }
  draw();return ()=>cancelAnimationFrame(frame);
 },[number,kind]);
 async function fire(x:number,y:number){
   const el=canvas.current,state=sea.current;
   if(lock.current||!el||!state)return;
   if(balance<1){say('No coins left. Contact your store.');return;}
   const me=state.seats.find(s=>s.mine);if(!me)return;
   const now=Date.now()+clock.current;
   const target=state.fish.map((f,i)=>path(i,now,el.clientWidth,el.clientHeight)).filter(f=>state.fish[f.index].spawn<=now)
     .map(f=>({...f,dist:Math.hypot((x-f.x)/(f.size*.53),(y-f.y)/Math.max(23,f.size*.34))})).sort((a,b)=>a.dist-b.dist)[0];
   if(!target||target.dist>1.15){say('Tap a fish to fire. No coin used.');return;}
   if(performance.now()-lastFire.current<380)return;
   lastFire.current=performance.now();lock.current=true;const {index}=target,id=crypto.randomUUID();
   pending.current={id,slot:me.slot,when:now,name:me.name,index,win:0};soundFx();
   try{
    const r=await request({game,number,cmd:'fire',index,life:state.fish[index].life,id});
    sync(r.view);update(r);
    if(r.win)soundFx(true);
    say(!r.charged?'Shot cancelled · No coin used':r.win?'Catch! +'+r.win+' coins':index===8?'Boss hit · −1 coin':'Escaped · −1 coin');
   }catch{say('Shot unconfirmed. Check your balance before firing again.')}
   finally{pending.current=null;lock.current=false}
 }
 return <section className="mx-auto max-w-4xl py-3">
  <div className="flex items-center justify-between gap-2">
    <button className="flex gap-1 py-2" onClick={()=>{say('');number?select(0):back()}}><ArrowLeft size={18}/>{number?'Tables':'Lobby'}</button>
    <strong>{title}{number?' · '+number:''}</strong>
    <button aria-label="Toggle sound" onClick={()=>mute(!sound)}>{sound?<Volume2/>:<VolumeX/>}</button>
  </div>
  {number?<><canvas ref={canvas} aria-label="Tap fish to shoot" className="w-full rounded-2xl border border-cyan-300/50" style={{height:'clamp(370px,62dvh,650px)',background:'url(/reef27.jpg) center/cover',touchAction:'manipulation',cursor:'crosshair'}} onClick={e=>{const r=e.currentTarget.getBoundingClientRect();void fire(e.clientX-r.left,e.clientY-r.top)}}/>
  <div className="flex flex-wrap gap-3 py-2 text-xs">{seats.map(s=><span key={s.slot} style={{color:colors[s.slot]}}>● {s.name}{s.mine?' (you)':''}</span>)}</div></>:
  <><h2 className="my-4 text-2xl font-bold">Join a cannon table</h2>
  <div className="grid gap-3 sm:grid-cols-3">{[1,2,3].map(n=><button key={n} disabled={busy} onClick={()=>join(n)} style={{background:'linear-gradient(transparent,#00102c),url(/reef27.jpg) center/cover'}} className="rounded-2xl border border-sky-300/50 p-5 text-left">
  <strong className="block text-xl">Table {n}</strong><span>{counts[n-1]??'…'} / 4 players</span><span className="mt-4 block font-bold text-yellow-200">Join →</span></button>)}</div>
  <button className="orb-chip my-4" onClick={solo}>Play solo</button></>}
  <p role="status" className="text-sm text-yellow-200">{note}</p>
  <p className="py-2 text-sm text-slate-300">Tap a fish to aim and fire. Each shot costs 1 coin. A catch pays the amount shown. The boss takes 16 hits and the final shot earns 16 coins.</p>
 </section>
}
