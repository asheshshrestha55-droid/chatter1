import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Coins,History,LogOut,Volume2,VolumeX,Play} from 'lucide-react';
const games=[
 ['orbit','Orbit Slots','Reels','🪐','#6543de','Five paylines · Auto spin'],
 ['reef','Reef Raiders','Fishing','🐠','#027f9b','Tap a moving fish to cast. Blue pays 2×, orange 4× and gold 8×. Each cast costs one stake.'],
 ['link','Moon Link','Reels','🌙','#6049bb','Light up moons anywhere. 3 pays 1×, 4 pays 3×, 5 pays 7× and 6+ pays 18×.'],
 ['wheel','Solar Wheel','Wheels','☀️','#b44322','Spin eight sectors. The number under the pointer multiplies your stake.'],
 ['keno','Aurora Keno','Numbers','💎','#1658a6','Pick 3 numbers. Five are drawn. Two matches pay 3× and three pay 16×.'],
 ['fruit','Cherry Rush','Reels','🍒','#ad235b','A pair returns your stake. Three identical fruits pay 12×.'],
 ['cards','Crown Duel','Tables','👑','#86430f','Choose the higher card before the deal. Ace is high. Win 2× or get your stake back on a tie.'],
 ['dice','Lucky Summit','Tables','🎲','#087467','Predict the two dice total. Under or over 7 pays 2×. Exactly 7 pays 6×.'],
 ['roulette','Midnight Zero','Tables','🎯','#ac2648','One number from 0–36. Even or odd pays 2×. Zero only wins on the 36× selection.']
];
export const gameName=(id?:string)=>games.find(g=>g[0]===(id||'orbit'))?.[1]??'Orbit Slots';
type Wallet={balance:number;revision:number};
type Round=Wallet & {spin:null|{id:string;values:number[];win:number;bet:number}};
type Props={user:string;wallet:Wallet;orbit:()=>void;history:()=>void;logout:()=>void;refresh:()=>void;send:(body:object)=>Promise<Round>;size:string};
const css=`
.orb-shell{background:radial-gradient(ellipse at top left,#24214d,transparent 50%),#090c1d;color:white;color-scheme:dark;isolation:isolate}
.orb-shell button{cursor:pointer;transition:transform .18s,background-color .2s}
.orb-shell button:active{transform:scale(.97)}
.orb-shell button:disabled{opacity:.55;cursor:default}
.orb-chip{border:1px solid #ffffff26;padding:9px 15px;border-radius:22px;background:#ffffff0b;font-size:14px;font-weight:600}
.orb-chip[aria-pressed=true]{background:#c2f86c;color:#121730}
.orb-tile{position:relative;overflow:hidden;border-radius:22px;min-height:175px;box-shadow:inset 0 0 0 1px #ffffff24;text-align:left}
.orb-tile:hover{transform:translateY(-3px)}
.orb-art{position:absolute;inset:0;display:grid;place-items:center;padding-bottom:48px;font-size:70px;filter:drop-shadow(0 10px 9px #0005)}
.orb-art:before,.orb-art:after{content:"";position:absolute;width:132px;height:90px;border:1px solid #ffffff54;border-radius:50%;transform:rotate(-26deg);z-index:-1}
.orb-art:after{transform:rotate(-26deg) scale(1.42);opacity:.5}
.orb-stage{position:relative;display:flex;align-items:center;justify-content:center;gap:9px;border-radius:26px;min-height:250px;overflow:hidden;border:1px solid #ffffff26;background:linear-gradient(135deg,#ffffff14,#100d29aa)}
@keyframes orbitfish{from{left:2%}to{left:calc(100% - 80px)}}
@keyframes orbitdeal{from{opacity:.3;transform:translateY(-25px) rotate(-10deg)}to{opacity:1;transform:none}}
.orb-result{animation:orbitdeal .35s ease-out}
@media(prefers-reduced-motion:reduce){.orb-result{animation:none}.orb-fish{animation:none!important;left:40%}}
`;
export function OrbitLobby(p:Props){
 const [filter,choose]=useState('All'),[game,select]=useState('');
 const [wallet,setWallet]=useState(p.wallet);
 useEffect(()=>setWallet(p.wallet),[p.wallet.revision,p.wallet.balance]);
 const active=games.find(x=>x[0]===game);
 return <div className={'orb-shell overflow-y-auto '+p.size}><style>{css}</style>
 <div className="mx-auto max-w-6xl px-4 pb-8 sm:px-7">
 <header className="flex flex-wrap items-center gap-3 border-b border-white/10 py-4">
 <div className="mr-auto"><div className="font-black tracking-widest">ORBIT <span className="text-lime-300">SLOTS</span></div><div className="text-xs text-slate-300">@{p.user}</div></div>
 <button className="orb-chip flex items-center gap-2 text-amber-300" onClick={p.refresh} aria-label={'Refresh balance, '+wallet.balance+' coins'}><Coins size={17}/>{wallet.balance.toLocaleString()}</button>
 {!active&&<><button aria-label="History" className="p-2" onClick={p.history}><History size={20}/></button><button aria-label="Sign out" className="p-2" onClick={p.logout}><LogOut size={20}/></button></>}
 </header>
 {active?<RoundGame info={active} wallet={wallet} send={p.send} update={setWallet} back={()=>{select('');p.refresh()}}/>:<>
 <h1 className="mt-6 text-3xl font-bold tracking-tight">Game lobby</h1>
 <div className="flex gap-2 overflow-x-auto py-4">{['All',...new Set(games.map(g=>g[2]))].map(c=><button className="orb-chip" aria-pressed={c===filter} key={c} onClick={()=>choose(c)}>{c}</button>)}</div>
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{games.filter(g=>filter==='All'||g[2]===filter).map(([id,title,category,art,tint])=>
 <button key={id} className="orb-tile" onClick={()=>id==='orbit'?p.orbit():select(id)} style={{background:'radial-gradient(circle at 50% 27%,#ffffff4a,transparent 52%),linear-gradient(160deg,'+tint+',#121127)'}}>
 <span className="orb-art" aria-hidden>{art}</span>
 <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/60 px-3 pb-3 pt-6"><span><small className="block text-xs text-white/75">{category}</small><strong>{title}</strong></span><Play size={16} fill="currentColor"/></span></button>)}</div>
 <p className="mt-5 text-xs text-slate-400">Game coins only · No cash value</p></>}
 </div></div>
}
function RoundGame({info,wallet,send,update,back}:{info:string[];wallet:Wallet;send:Props['send'];update:(w:Wallet)=>void;back:()=>void}){
 const [game,title,,art,tint,rules]=info;
 const [bet,stake]=useState(1),[pick,choose]=useState(0),[numbers,mark]=useState<number[]>([]),[busy,wait]=useState(false);
 const [values,reveal]=useState<number[]>([]),[msg,say]=useState(''),[sound,toggle]=useState(true),[turn,rotate]=useState(0);
 const lock=useRef(false),audio=useRef<AudioContext|null>(null);
 useEffect(()=>()=>{void audio.current?.close();audio.current=null},[]);
 function tone(hz:number){
   if(!sound)return;
   try{const ctx=audio.current??=new AudioContext();void ctx.resume();const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=hz;o.connect(g);g.connect(ctx.destination);g.gain.setValueAtTime(.06,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.22);o.start();o.stop(ctx.currentTime+.24)}catch{}
 }
 const options:Record<string,string[]>={cards:['Left','Right'],dice:['Under 7','Exactly 7','Over 7'],roulette:['Even','Odd','Zero']};
 async function play(choice=pick){
  if(lock.current||wallet.balance<bet)return;
  lock.current=true;wait(true);say('Playing…');tone(320);
  try{
    const id=crypto.randomUUID();
    const r=await send({game,id,revision:wallet.revision,bet,pick:game==='keno'?numbers:choice});
    if(!r.spin||r.spin.id!==id){update(r);say('Balance updated. Check your stake.');return;}
    const s=r.spin;
    if(game==='wheel')rotate(prev=>Math.ceil(prev/360)*360+1080-s.values[0]*45);
    else reveal([]);
    await new Promise(resolve=>setTimeout(resolve,game==='wheel'?1550:550));
    reveal(s.values);update(r);tone(s.win?780:190);
    say((game==='reef'?(s.win?'Caught! ':'Escaped. '):'')+'Bet '+bet+' · Won '+s.win+' · Net '+(s.win>=bet?'+':'')+(s.win-bet));
  }catch{say('Could not confirm the result. Check history before playing again.');}
  finally{lock.current=false;wait(false)}
 }
 return <section className="mx-auto max-w-xl space-y-4 pt-4">
 <div className="flex items-center justify-between"><button disabled={busy} className="flex items-center gap-1" onClick={back}><ArrowLeft size={18}/> Lobby</button><h2 className="text-lg font-bold">{title}</h2><button aria-label="Sound" onClick={()=>toggle(!sound)}>{sound?<Volume2/>:<VolumeX/>}</button></div>
 <p className="text-sm leading-5 text-slate-300">{rules}</p>
 <div className="orb-stage" style={{backgroundColor:tint}}>
 {game==='reef'?['🐟','🐠','🐡'].map((fish,i)=><button aria-label={'Cast for '+[2,4,8][i]+' times'} disabled={busy||wallet.balance<bet} key={i} className="orb-fish absolute text-5xl" style={{top:6+31*i+'%',animation:'orbitfish '+[4.6,3.3,2.4][i]+'s ease-in-out infinite alternate',animationDirection:i===1?'alternate-reverse':'alternate'}} onClick={()=>play(i)}>{fish}<span className="block text-sm">{[2,4,8][i]}×</span></button>):
 game==='wheel'?<><div className="absolute top-1 z-10 text-2xl text-lime-200">▼</div><div className="relative h-52 w-52 rounded-full border-4 border-amber-200" style={{background:'repeating-conic-gradient(from -22.5deg,#812d58 0deg 45deg,#301e5e 45deg 90deg)',transform:'rotate('+turn+'deg)',transition:'transform 1.5s cubic-bezier(.12,.72,.18,1)'}}>{[0,2,0,1,0,4,0,1].map((n,i)=><b key={i} className="absolute inset-0 pt-3 text-center" style={{transform:'rotate('+i*45+'deg)'}}>{n}×</b>)}<span className="absolute inset-0 grid place-items-center text-5xl">☀️</span></div></>:
 game==='keno'?<div className="grid grid-cols-4 gap-2">{Array.from({length:16},(_,i)=>i+1).map(n=><button disabled={busy} key={n} aria-pressed={numbers.includes(n)} className={'h-11 w-11 rounded-xl border-2 font-bold '+(numbers.includes(n)?'border-yellow-300 ':'border-transparent ')+(values.includes(n)?'bg-lime-300 text-black':'bg-slate-900/60')} onClick={()=>{reveal([]);mark(numbers.includes(n)?numbers.filter(v=>v!==n):numbers.length<3?[...numbers,n]:numbers)}}>{n}</button>)}</div>:
 game==='link'?<div className="grid grid-cols-3 gap-2">{Array.from({length:9},(_,i)=><div key={i} className="grid h-16 w-16 place-items-center rounded-xl bg-black/25 text-3xl">{values[i]?'🌙':'✧'}</div>)}</div>:
 !values.length?<span className={'text-7xl '+(busy?'animate-bounce':'')}>{art}</span>:
 values.map((v,i)=><span key={i} className="orb-result rounded-2xl bg-white px-4 py-6 text-4xl font-black text-slate-900">{game==='fruit'?['🍒','🍋','🍇','🍊','🍉'][v]:game==='cards'?['2','3','4','5','6','7','8','9','10','J','Q','K','A'][v%13]+['♣','♦','♥','♠'][Math.floor(v/13)]:game==='dice'?'⚀⚁⚂⚃⚄⚅'[v-1]:v}</span>)}
 </div>
 {options[game]&&<div className="flex justify-center gap-2">{options[game].map((v,i)=><button disabled={busy} className="orb-chip" aria-pressed={pick===i} key={v} onClick={()=>choose(i)}>{v}</button>)}</div>}
 <div className="flex flex-wrap items-center justify-center gap-2 text-sm">Bet {[1,2,5,10,25].map(n=><button key={n} disabled={busy} className="orb-chip" aria-pressed={bet===n} onClick={()=>stake(n)}>{n}</button>)}</div>
 <p className="text-center text-sm text-lime-200" role="status">{msg} {wallet.balance<bet?'Not enough coins. Lower the bet or contact your store.':''}</p>
 {game!=='reef'&&<button className="mb-4 w-full rounded-2xl bg-lime-300 py-4 font-bold text-slate-950" disabled={busy||wallet.balance<bet||(game==='keno'&&numbers.length!==3)} onClick={()=>play()}>{busy?'Playing…':'Play · '+bet+' coins'}</button>}
 </section>
}
