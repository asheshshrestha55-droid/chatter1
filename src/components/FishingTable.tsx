import {useContext} from 'react';
import {ChatterGames,useTableVoice} from './orbitSocial';
import {watchTable} from './orbitNative';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Volume2,VolumeX} from 'lucide-react';

type Seat={voice?:boolean;slot:number;name:string;mine:boolean};
type Shot={id:string;slot:number;when:number;name:string;index:number;win:number};
type Sea={message?:{name:string;text:string;at:number};freezeUntil?:number;frozenMs?:number;seats:Seat[];now:number;version:number;shots:Shot[];fish:{life:number;hp:number;spawn:number;pot?:number}[]};
export type Reply={view:Sea;counts:number[];revision:number;balance:number;charged:boolean;win:number};
type Props={game:string;title:string;back:()=>void;solo:()=>void;balance:number;update:(r:Reply)=>void;request:(body:object)=>Promise<Reply>};
const colors=['#79fbff','#ffbd4b','#ffa0ee','#adfc7b','#ff7d85','#ddd4ff'];
const names=['Jade Dragon','Star Whale','Ruby Kraken','Deepfang'];
const position=(slot:number,w:number,h:number)=>({x:w*(slot>3?.5:slot%2?.82:.18),y:h*((slot<2||slot===5)?.925:.075)});
function path(i:number,t:number,w:number,h:number){
 const boss=i===8,angle=t/(boss?5100:2200+i*160)+i*2.46;
 const size=Math.min(w*(boss?.46:.19),h*(boss?.36:.17));
 return {x:w*(boss?.50+.24*Math.sin(angle):.50+.37*Math.sin(angle)),
   y:h*(boss?.5+.036*Math.sin(angle*2):[.165,.245,.316,.376,.624,.69,.758,.835][i]+.023*Math.sin(angle*3+i)),
   size,face:Math.cos(angle)>0?1:-1,index:i};
}
const seaTime=(s:Sea,t:number)=>t-(s.frozenMs??0)+Math.max(0,(s.freezeUntil??0)-t);
export function FishingTable({game,title,back,solo,balance,update,request}:Props){
 const [number,select]=useState<number|string>(0),[counts,list]=useState<number[]>([]),[note,say]=useState(''),[busy,wait]=useState(false);
 const [seats,show]=useState<Seat[]>([]),[sound,mute]=useState(localStorage.getItem('orbit-mute')!=='yes');
 const social=useContext(ChatterGames);
 const [watching,spectate]=useState(false),[code,enterCode]=useState(''),[shared,catchText]=useState('');
 const voice=useTableVoice(seats,body=>request({game,number,...body}),say);
 const receive=useRef(voice.signal);receive.current=voice.signal;
 const audio=useRef<AudioContext|null>(null),canvas=useRef<HTMLCanvasElement>(null),sea=useRef<Sea|null>(null),clock=useRef(0),lock=useRef(false);
 const latest=useRef({request,update});latest.current={request,update};
 const kind=['reef','shark','marlin','koi'].indexOf(game);
 const pending=useRef<Shot|null>(null),lastFire=useRef(0);
 const stage=useRef<HTMLElement>(null),targetRef=useRef<{index:number;life:number}|null>(null);
 const [reconnecting,offline]=useState(false),[cannon,skin]=useState('Classic');
 const cannonRef=useRef(cannon);cannonRef.current=cannon;
 const low=localStorage.getItem('orbit-graphics')==='low';
 const [bet,setBet]=useState(1),[locking,setLocking]=useState(false),[remaining,setRemaining]=useState(0);
 const shotsLeft=useRef(0),betRef=useRef(1),[expanded,expand]=useState(true);
 const [help,showHelp]=useState(false),[locked,markLocked]=useState(false);

 const [ledger,record]=useState({spent:0,won:0});
 function stop(){shotsLeft.current=0;setRemaining(0)}
 function clearTarget(){targetRef.current=null;markLocked(false)}
 function leave(){voice.end();spectate(false);stop();clearTarget();select(0);showHelp(false);setLocking(false);say('');void restore()}
 async function restore(){
   if(document.fullscreenElement===stage.current&&document.fullscreenElement)await document.exitFullscreen().catch(()=>{});
   try{screen.orientation.unlock()}catch{}
 }
 async function full(){
   expand(true);
   try{
     if(!document.fullscreenElement)await stage.current?.requestFullscreen({navigationUI:'hide'});
     const orientation=screen.orientation as ScreenOrientation&{lock?:(mode:string)=>Promise<void>};
     await orientation?.lock?.('landscape');
   }catch{}
 }
 useEffect(()=>{
  const pause=()=>{stop()};
  const visibility=()=>{if(document.hidden)pause()};
  const changed=()=>{if(!document.fullscreenElement){pause();expand(false)}};
  document.addEventListener('visibilitychange',visibility);window.addEventListener('blur',pause);
  document.addEventListener('fullscreenchange',changed);
  return ()=>{window.removeEventListener('blur',pause);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('fullscreenchange',changed);try{screen.orientation.unlock()}catch{}};
 },[]);
 const shootRef=useRef<()=>void>(()=>{});
 useEffect(()=>{
   if(!remaining)return;
   const timer=setInterval(()=>shootRef.current(),600);
   return ()=>clearInterval(timer);
 },[remaining>0]);
 function sync(view:Sea){
  if(!view||view.version<(sea.current?.version??0))return;
  const target=targetRef.current;
  if(target&&view.fish[target.index].life!==target.life){stop();clearTarget();say('Target gone. Pick another fish.')}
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
 async function join(n:number|string,observer=false){
  if(typeof n==='string'&&!/^[a-f0-9]{12}$/.test(n)){say('Enter the 12-character private code.');return}
  spectate(observer);catchText('');
  wait(true);offline(false);say('');void full();record({spent:0,won:0});betRef.current=1;setBet(1);
  try{const result=await request({game,number:n,cmd:observer?'watch':'join'});sea.current=null;sync(result.view);update(result);select(n)}
  catch(e){void restore();say((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>()=>{void audio.current?.close()},[]);
 useEffect(()=>{
   let live=true;
   const ask=latest.current.request;
   if(!number){
    const refresh=()=>void ask({cmd:'list',game}).then(r=>{if(live)list(r.counts)}).catch(e=>{if(live)say(e.message)});
    refresh();const timer=setInterval(refresh,12000);return ()=>{live=false;clearInterval(timer)};
   }
   let stream:{close:()=>void}|undefined,retrying=false,retries=0;
   let retry:ReturnType<typeof setTimeout>|undefined;
   function listen(){
    if(number===-1||watching)return;
    stream?.close();
    stream=watchTable(game+'-'+number,data=>{if(live){const item=JSON.parse(data);if(item.rtc)void receive.current(item.rtc);else sync(item)}},()=>{if(live)reconnect()});
   }
   function reconnect(){
    if(!live||retrying)return;
    stop();voice.end(false);clearTarget();offline(true);stream?.close();retrying=true;
    say('Reconnecting · Auto stopped');
    retry=setTimeout(()=>void pulse(true),Math.min(10000,700*2**retries));
   }
   async function pulse(rejoin=false){
    if(!live||(!rejoin&&retrying))return;
    try{
     const r=await ask({game,number,cmd:watching?'watch':rejoin?'join':'pulse'});
     if(!live)return;
     sync(r.view);latest.current.update(r);
     if(rejoin){retrying=false;retries=0;offline(false);listen();say('Connected · Tap to resume')}
    }catch(e){
     if(!live)return;
     if(rejoin)retrying=false;
     if((e as Error).message.includes('full')||++retries>6){leave();say('Could not restore your seat. Please rejoin.');return;}
     reconnect();
    }
   }
   function wake(){if(!document.hidden)void pulse()}
   listen();window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake);
   const timer=setInterval(()=>void pulse(),watching?1200:8000);
   return ()=>{live=false;clearInterval(timer);clearTimeout(retry);stream?.close();pending.current=null;window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake);void ask({game,number,cmd:'leave'}).catch(()=>{})};
 },[number,game]);
 useEffect(()=>{
  const surface=canvas.current;
  if(!surface||!number)return;
  const ctx=surface.getContext('2d');if(!ctx)return;
  const image=new Image();image.src='/orbit-fish.png';
  const giants=new Image();giants.src='/orbit-giants.png';
  const extra=new Image();extra.src='/orbit-sea.png';
  let frame=0,lastDraw=0;
  function draw(){
    const c=ctx!,el=surface!,state=sea.current;frame=requestAnimationFrame(draw);
    if(!state||low&&performance.now()-lastDraw<32)return;
    lastDraw=performance.now();
    const w=el.clientWidth,h=el.clientHeight,dpr=low?1:Math.min(devicePixelRatio||1,2);
    if(el.width!==Math.round(w*dpr)||el.height!==Math.round(h*dpr)){el.width=Math.round(w*dpr);el.height=Math.round(h*dpr)}
    c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
    const t=Date.now()+clock.current;
    const tint=['30,190,145','26,36,128','237,113,47','113,41,166'][kind];
    c.fillStyle='rgba('+tint+','+(.12+.08*Math.sin(t/16000))+')';c.fillRect(0,0,w,h);
    const label=(text:string,x:number,y:number,color:string,size=12)=>{
      c.font='bold '+size+'px system-ui';c.textAlign='center';c.lineWidth=3;c.strokeStyle='#001b37';c.strokeText(text,x,y);c.fillStyle=color;c.fillText(text,x,y);
    };
    for(let i=0;i<(low?7:32);i++){
      c.strokeStyle='#aeffff70';c.lineWidth=1;c.beginPath();c.arc((i*137+Math.sin(t/890+i)*8)%w,h-((t*(.014+i%4*.007)+i*34)%h),1+i%3,0,Math.PI*2);c.stroke();
    }
    const shots=state.shots.slice();
    if(pending.current&&!shots.some(s=>s.id===pending.current?.id))shots.push(pending.current);
    const fish=state.fish.map((f,i)=>path(i,seaTime(state,t),w,h));
    fish.forEach(({x,y,size,face},i)=>{
      const f=state.fish[i],boss=i===8;
      if(t<f.spawn){
        if(boss)label('Boss returns in '+Math.ceil((f.spawn-t)/1000)+'s',w/2,h/2,'#fff1b0',15);
        return;
      }
      const sprite=boss?kind:(i+kind)%4;
      c.save();c.translate(x,y);c.scale(face,1);c.rotate(.08*Math.sin(t/340+i));
      if(boss&&f.spawn&&t-f.spawn<1100){const zoom=.25+.75*Math.min(1,(t-f.spawn)/850);c.scale(zoom,zoom)}
      if(boss){c.shadowColor='#ffbd3e';c.shadowBlur=18}
      const source=boss&&giants.naturalWidth?giants:!boss&&i>=4&&extra.naturalWidth?extra:image;
      if(source.naturalWidth){
        const sw=source.naturalWidth/2,sh=source.naturalHeight/2;
        c.drawImage(source,sprite%2*sw,Math.floor(sprite/2)*sh,sw,sh,-size/2,-size/2,size,size);
      }
      c.restore();
      if(boss){
        label(names[kind]+' · '+f.hp+'/16',x,y-size*.32,'#ffec91',13);
        c.fillStyle='#351435';c.fillRect(x-size*.4,y-size*.30,size*.8,5);c.fillStyle='#ffbf32';c.fillRect(x-size*.4,y-size*.30,size*.8*f.hp/16,5);
      }
      if(targetRef.current?.index===i){c.beginPath();c.arc(x,y,size*.47,0,2*Math.PI);c.lineWidth=3;c.strokeStyle='#7affda';c.stroke()}
      label(boss?'Pot '+(f.pot??16-f.hp):[2,3,4,6][i%4]+'×',x,y+size*.3,boss?'#ffe678':'white',boss?14:11);
    });
    for(let slot=0;slot<6;slot++){
      const seat=state.seats.find(s=>s.slot===slot);
      const {x,y}=position(slot,w,h),color=seat?colors[slot]:'#a7bcc5';
      const style=seat?.mine?cannonRef.current:'Classic';
      const last=shots.filter(s=>s.slot===slot).pop();
      const aim=seat?.mine&&targetRef.current?fish[targetRef.current.index]:last&&t-last.when<1800?fish[last.index]:{x:w/2,y:h*.5};
      c.save();c.translate(x,y);c.rotate(Math.atan2(aim.y-y,aim.x-x));
      const metal=c.createLinearGradient(0,-8,0,8);
      metal.addColorStop(0,'#173354');metal.addColorStop(.35,color);metal.addColorStop(.6,'#f3fdff');metal.addColorStop(1,'#162a4c');
      const recoil=last&&t-last.when<140?6:0;
      c.fillStyle='#040d22';c.fillRect(0,-8,41-recoil,16);c.fillRect(31-recoil,-11,11,22);
      c.fillStyle=metal;c.fillRect(0,-6,40-recoil,12);c.fillRect(32-recoil,-9,8,18);
      c.fillStyle='#102441';c.fillRect(26-recoil,-6,3,12);
      if(recoil){c.fillStyle='#fff894';c.beginPath();c.arc(40,0,7,0,Math.PI*2);c.fill()}
      if(style==='Lightning'){c.fillStyle='#b48aff';c.fillRect(12,-11,20,4);c.fillRect(12,7,20,4)}
      if(style==='Laser'){c.fillStyle='#f04f81';c.fillRect(13,-3,33,6)}
      c.fillStyle='#091930';c.beginPath();c.arc(0,0,15,0,Math.PI*2);c.fill();c.strokeStyle=color;c.lineWidth=3;c.stroke();
      c.fillStyle=metal;c.beginPath();c.arc(0,0,10,0,Math.PI*2);c.fill();c.restore();
      label((seat?.voice?'♫ ':'')+(seat?.mine?'YOU':seat?.name.slice(0,12)??'Open'),x,Math.max(13,Math.min(h-3,y+((slot<2||slot===5)?-19:27))),color);
    }
    shots.forEach(s=>{
      const age=t-s.when;if(age<0||age>1350)return;
      const a=position(s.slot,w,h),f=fish[s.index],k=Math.min(1,age/220);
      const x=a.x+(f.x-a.x)*k,y=a.y+(f.y-a.y)*k;
      c.save();c.strokeStyle=colors[s.slot];c.shadowColor=colors[s.slot];c.shadowBlur=9;
      if(state.seats.some(seat=>seat.mine&&seat.slot===s.slot)&&age<300&&cannonRef.current!=='Classic'){
        const lightning=cannonRef.current==='Lightning';
        c.strokeStyle=lightning?'#dfa4ff':'#ff6593';c.lineWidth=3;c.beginPath();c.moveTo(a.x,a.y);
        for(let i=1;i<14;i++)c.lineTo(a.x+(f.x-a.x)*i/14,a.y+(f.y-a.y)*i/14+(lightning?Math.sin(i*42+t*.02)*12:0));
        c.lineTo(f.x,f.y);c.stroke();
      }
      if(s.index===8&&s.win&&age<1200){
        for(let n=0;n<26;n++){const radius=age*.13;c.fillStyle=n%2?'#ffcf52':'white';c.beginPath();c.arc(f.x+Math.cos(n)*radius,f.y+Math.sin(n)*radius,3,0,7);c.fill()}
      }
      if(k<1){
        c.lineWidth=4;c.beginPath();c.moveTo(x-(f.x-a.x)*.14,y-(f.y-a.y)*.14);c.lineTo(x,y);c.stroke();
        c.fillStyle='white';c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill();
      }else if(age<560){
        c.globalAlpha=(560-age)/340;c.beginPath();c.arc(x,y,7+(age-220)*.14,0,2*Math.PI);c.stroke();
      }
      c.restore();
      if(s.win&&age>220)label(s.name.slice(0,9)+' +'+s.win,x,y-age*.035,'#ffdf66',16);
    });
    if((state.freezeUntil??0)>t){c.fillStyle='#82edff35';c.fillRect(0,0,w,h);label('❄ FROZEN',w/2,22,'white',16)}
    if(state.message&&t-state.message.at<3500)label(state.message.name.slice(0,14)+' · '+state.message.text,w/2,43,'#fff5cb',15);
  }
  draw();return ()=>cancelAnimationFrame(frame);
 },[number,kind]);
 function aim(x:number,y:number){
   const el=canvas.current,state=sea.current;if(!el||!state||watching)return;
   const now=Date.now()+clock.current;
   const f=state.fish.map((_,i)=>path(i,seaTime(state,now),el.clientWidth,el.clientHeight)).filter(t=>state.fish[t.index].spawn<=now)
    .map(t=>({...t,dist:Math.hypot((x-t.x)/Math.max(23,t.size*.53),(y-t.y)/Math.max(22,t.size*.34))})).sort((a,b)=>a.dist-b.dist)[0];
   if(!f||f.dist>(cannon==='Laser'?1.55:1.15)){say('Tap a fish to aim. No coin used.');return}
   if(locking){
     targetRef.current={index:f.index,life:state.fish[f.index].life};markLocked(true);say('Locked · Tap Fire or Auto');return;
   }
   if(!shotsLeft.current)void shoot(f.index);
 }
 function auto(){
   if(reconnecting)return;
   if(shotsLeft.current){stop();return}
   if(locking&&!targetRef.current){say('Tap a fish to lock first.');return}
   shotsLeft.current=10;setRemaining(10);shootRef.current();
 }
 shootRef.current=()=>{
   if(!shotsLeft.current||lock.current)return;
   if(document.hidden||help||!number){stop();return}
   const state=sea.current;if(!state){stop();return}
   const index=targetRef.current?.index??(cannon==='Lightning'?state.fish.map((_,i)=>(i+10-shotsLeft.current)%9).find(i=>state.fish[i].spawn<=Date.now()+clock.current)??-1:state.fish.findIndex(f=>f.spawn<=Date.now()+clock.current));
   if(index<0||locking&&!targetRef.current){stop();return}
   void shoot(index,true);
 };
 async function shoot(index:number,automatic=false){
   const state=sea.current;
   if(watching||reconnecting||lock.current||!state||document.hidden||help||!number)return;
   const cost=betRef.current;
   if(balance<cost){stop();say('Insufficient coins. Lower the cannon bet.');return}
   const me=state.seats.find(s=>s.mine);if(!me){stop();return}
   const now=Date.now()+clock.current,fish=state.fish[index];
   if(fish.spawn>now||targetRef.current&&targetRef.current.life!==fish.life){
     stop();clearTarget();say('Target gone. Pick another fish.');return
   }
   if(performance.now()-lastFire.current<380)return;
   lastFire.current=performance.now();lock.current=true;const id=crypto.randomUUID();
   pending.current={id,slot:me.slot,when:now,name:me.name,index,win:0};soundFx();
   try{
    const r=await request({game,number,cmd:'fire',index,life:fish.life,id,bet:cost});
    sync(r.view);update(r);
    if(!r.charged){stop();say('Shot cancelled · No coin used');return}
    record(prev=>({spent:prev.spent+cost,won:prev.won+r.win}));
    if(automatic&&shotsLeft.current>0)setRemaining(--shotsLeft.current);
    if(r.win){catchText('I caught '+(index===8?names[kind]:'a fish')+' in '+title+' and won '+r.win+' game coins!');if(navigator.vibrate)navigator.vibrate(35);soundFx(true);if(targetRef.current?.index===index){stop();clearTarget()}}
    if(r.balance<cost)stop();
    say(r.win?'Catch! +'+r.win+' · Bet '+cost:index===8?'Boss hit · −'+cost:'Escaped · −'+cost);
   }catch(e){stop();say((e as Error).message||'Check balance before firing again.')}
   finally{pending.current=null;lock.current=false}
 }
 async function special(text:string){
   stop();
   if(text==='voice'){await voice.begin();return}
   if(text==='silent'){voice.end();say('Voice off');return}
   if(text==='mic'){voice.toggle();return}
   if(text==='resume'){voice.resume();return}
   if(text.startsWith('report:')){
    if(confirm('Report this player for table conduct?'))try{await request({game,number,cmd:'report',to:text.slice(7)});say('Report saved')}catch{say('Could not send report')}return
   }
   const invite='Join my '+title+' table '+number+' at https://chatter-133o.onrender.com/slots/play';
   if(text==='copy'||text.startsWith('friend:')||text==='post'){
    try{
      if(text==='copy'){await navigator.clipboard.writeText(invite);say('Invite copied')}
      else if(text==='post'&&social&&shared&&confirm('Post to your Chatter contacts? '+shared)){await social.post(shared);say('Shared to feed')}
      else if(social&&text.startsWith('friend:')&&confirm('Send this table invitation? '+invite)){await social.invite(text.slice(7),invite);say('Invitation sent')}
    }catch{say('Sharing unavailable. Try again.')}return;
   }
   stop();
   try{const result=await request({game,number,cmd:text==='freeze'?'freeze':'signal',text});sync(result.view);update(result)}
   catch(e){say((e as Error).message)}
 }
 return <section ref={stage} className={number?'ft-stage '+(expanded?'ft-full':'ft-window'):'mx-auto max-w-4xl py-3'}>
  <style>{`
  .ft-stage{background:#041527;color:white;display:flex;flex-direction:column;isolation:isolate;overflow:hidden}
  .ft-full{position:fixed;inset:0;z-index:9999;width:100dvw;height:100dvh}
  .ft-window{height:68dvh;min-height:350px;border-radius:16px}
  .ft-stage .ft-inner{display:flex;flex-direction:column;flex:1;min-height:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
  @media(orientation:portrait){.ft-full .ft-inner{position:absolute;left:100%;top:0;width:100dvh;height:100dvw;transform-origin:0 0;transform:rotate(90deg);padding:0 env(safe-area-inset-bottom) 0 env(safe-area-inset-top)}}
  .ft-bar{display:flex;align-items:center;gap:6px;justify-content:space-between;padding:4px 8px;background:linear-gradient(#102c42,#031325);font-size:13px}
  .ft-bar button,.ft-bar select,.ft-help button{padding:6px 10px;border-radius:10px;background:#183c54;color:#fff;border:1px solid #427497;min-height:36px;font-weight:700}
  .ft-bar button[aria-pressed=true]{background:#0e7584;border-color:#73fff1}
  .ft-bar .ft-fire{background:#ffd060;color:#231404}
  .ft-bar .ft-stop{background:#b22646}
  .ft-stage button:disabled{opacity:.48}
  .ft-help{position:absolute;inset:0;background:#011122df;z-index:3;display:grid;place-items:center;padding:15px;overflow:auto}
  .ft-help>div{max-width:540px;line-height:1.5;font-size:14px}
  .ft-field{position:relative;min-height:0;flex:1;background:url(/reef27.jpg) center/cover}
  .ft-field canvas{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;touch-action:none}
  .ft-note{position:absolute;bottom:3px;left:50%;transform:translateX(-50%);pointer-events:none;text-align:center;font-size:12px;color:#ffe999;background:#00142bcc;padding:3px 10px;border-radius:12px}
  @media(max-width:600px){.ft-window .ft-bar{flex-wrap:wrap;font-size:11px}.ft-window .ft-bar button,.ft-window .ft-bar select{padding:4px 6px}}
  `}</style>
 {number?<div className="ft-inner">
  <div className="ft-bar">
   <button onClick={leave}>‹ Tables</button>
   <strong>{reconnecting?'Connecting…':title} · {watching?'Watching':number===-1?'Solo':typeof number==='string'?number:'T'+number+' · '+seats.length+'/6'}</strong>
   <strong className="text-amber-300">{balance} coins</strong>
   <button aria-label="Toggle sound" onClick={()=>mute(!sound)}>{sound?<Volume2 size={18}/>:<VolumeX size={18}/>}</button>
   <select aria-label="Table tools" value="" onChange={e=>{const v=e.target.value;if(['Classic','Laser','Lightning'].includes(v)){skin(v);say(v+' cannon')}else if(v)void special(v)}}>
   <option value="" disabled>{voice.enabled?(voice.muted?'Muted':'Mic on'):'Tools'}</option>
   {!watching&&number!==-1&&<>
    <option value="copy">Copy invite</option>
    {social?.friends.map(f=><option value={'friend:'+f.id} key={f.id}>Invite {f.name}{f.online?' · Online':''}</option>)}
    {voice.enabled?<><option value="mic">{voice.muted?'Unmute':'Mute'}</option><option value="resume">Resume audio</option><option value="silent">Leave voice</option></>:<option value="voice">Join voice chat</option>}
    {seats.filter(s=>!s.mine).map(s=><option key={s.name} value={'report:'+s.name}>Report {s.name}</option>)}
   </>}
   {shared&&social&&<option value="post">Share catch to feed</option>}<optgroup label="Cannon style"><option>Classic</option><option>Laser</option><option>Lightning</option></optgroup>{!watching&&<option value="freeze">Freeze · 3s</option>}
   {number!==-1&&!watching&&<optgroup label="Quick chat">{['Nice catch!','Hello!','Boss!','Help!','Thanks!','👍','🔥','🎉'].map(t=><option key={t}>{t}</option>)}</optgroup>}</select>
   <button onClick={()=>{stop();showHelp(true)}}>Help</button>
   <button onClick={()=>{stop();if(expanded){expand(false);void restore()}else void full()}}>{expanded?'Window':'Fullscreen'}</button>
  </div>
  <div className="ft-field">
   <canvas ref={canvas} aria-label="Tap a fish to aim the cannon" onClick={e=>{
     const el=e.currentTarget,r=el.getBoundingClientRect();
     const rotated=expanded&&window.matchMedia('(orientation:portrait)').matches;
     aim(rotated?e.clientY-r.top:e.clientX-r.left,rotated?r.right-e.clientX:e.clientY-r.top)
   }}/>
   {note&&<div role="status" className="ft-note">{note}</div>}
  </div>
  {watching?<div className="ft-bar">Spectator · No shots or coin charges</div>:<div className="ft-bar">
    <label>Bet <select value={bet} disabled={remaining>0} onChange={e=>{const n=Number(e.target.value);betRef.current=n;setBet(n)}}>{[1,2,5,10,25].map(n=><option key={n}>{n}</option>)}</select></label>
    <button aria-pressed={locking} onClick={()=>{stop();clearTarget();setLocking(!locking);say(locking?'Tap to fire':'Tap a fish to lock')}}>{locking?locked?'Unlock':'Pick fish':'Lock fish'}</button>
    <button className="ft-fire" disabled={!locked||remaining>0||balance<bet} onClick={()=>{if(targetRef.current)void shoot(targetRef.current.index)}}>Fire</button>
    <button className={remaining?'ft-stop':''} disabled={!remaining&&balance<bet} onClick={auto}>{remaining?'Stop · '+remaining:'Auto ×10'}</button>
    <span>Net {ledger.won-ledger.spent}</span>
  </div>}
  {help&&<div className="ft-help"><div><strong>Cannon controls</strong>
   <p>Tap a fish to fire once. Lock fish, tap a target, then use Fire or Auto. Auto fires up to 10 shots at the selected bet. Without a lock it picks available fish. Stop cancels future shots.</p>
   <p>Each catch pays its multiplier × your bet. The boss takes 16 hits. The finishing shot wins all bets spent on that boss.</p>
   <p>Tools changes cannon appearance, sends quick messages or freezes all fish for three seconds. Freeze recharges after 30 seconds. Laser widens the targeting area. Lightning cycles through available fish during unlocked Auto. Payouts are unchanged.</p>
   <p>Spent {ledger.spent} · Won {ledger.won} · Net {ledger.won-ledger.spent}</p>
   <button onClick={()=>showHelp(false)}>Resume</button></div></div>}
 </div>:<>
  <button className="flex gap-1 py-2" onClick={back}><ArrowLeft size={18}/> Lobby</button>
  <h2 className="my-4 text-2xl font-bold">{title} · Cannon tables</h2>
  <div className="grid gap-3 sm:grid-cols-3">{[1,2,3].map(n=><button key={n} disabled={busy} onClick={()=>join(n)} style={{background:'linear-gradient(transparent,#00102c),url(/reef27.jpg) center/cover'}} className="rounded-2xl border border-sky-300/50 p-5 text-left">
  <strong className="block text-xl">Table {n}</strong><span>{counts[n-1]??'…'} / 6 players</span><span className="mt-4 block font-bold text-yellow-200">Join →</span></button>)}</div>
  <div className="my-3 flex flex-wrap gap-2">{[1,2,3].map(n=><button className="orb-chip" key={n} disabled={busy} onClick={()=>join(n,true)}>Watch {n}</button>)}</div>
  <div className="flex flex-wrap gap-2"><button className="orb-chip" disabled={busy} onClick={()=>join(crypto.randomUUID().replaceAll('-','').slice(0,12))}>Create private table</button>
  <input className="w-44 rounded-lg bg-slate-800 px-3" placeholder="Private code" aria-label="Private table code" value={code} onChange={e=>enterCode(e.target.value.trim().toLowerCase())}/>
  <button className="orb-chip" disabled={busy} onClick={()=>join(code)}>Join code</button></div>
  <button className="orb-chip my-4" disabled={busy} onClick={()=>join(-1)}>Solo cannon</button> <button disabled={busy} className="orb-chip" onClick={solo}>Classic solo</button>
  <p role="status" className="text-yellow-200">{note}</p>
  <p className="text-sm text-slate-300">Open in landscape. Choose 1–25 coins per shot. Tap a fish to fire or use Lock fish to track it.</p>
 </>}
 </section>
}
