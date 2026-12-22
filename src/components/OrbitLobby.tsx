import {Club} from './OrbitClub';
import {FreeArcade} from './FreeArcade';
import {FishingTable,type Reply} from './FishingTable';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Coins,History,LogOut,Volume2,VolumeX,Play} from 'lucide-react';
const games=[
 ['orbit','Orbit Slots','Reels','🪐','#6543de','Five paylines · Auto spin'],
 ['reef','Reef Raiders','Fishing','🐠','#027f9b','Tap a moving fish to cast. Catch payouts are shown below each fish. Each cast costs one stake.'],
 ['link','Moon Link','Reels','🌙','#6049bb','Light up moons anywhere. 3 pays 1×, 4 pays 3×, 5 pays 7× and 6+ pays 18×.'],
 ['wheel','Solar Wheel','Wheels','☀️','#b44322','Spin eight sectors. The number under the pointer multiplies your stake.'],
 ['keno','Aurora Keno','Numbers','💎','#1658a6','Pick 3 numbers. Five are drawn. Two matches pay 3× and three pay 16×.'],
 ['fruit','Cherry Rush','Reels','🍒','#ad235b','A pair returns your stake. Three identical fruits pay 12×.'],
 ['cards','Crown Duel','Tables','👑','#86430f','Choose the higher card before the deal. Ace is high. Win 2× or get your stake back on a tie.'],
 ['dice','Lucky Summit','Tables','🎲','#087467','Predict the two dice total. Under or over 7 pays 2×. Exactly 7 pays 6×.'],
 ['roulette','Midnight Zero','Tables','🎯','#ac2648','One number from 0–36. Even or odd pays 2×. Zero only wins on the 36× selection.'] ,
 ['tiger','Tiger Vault','Reels','','#72460f','Three matching symbols across any horizontal row pay 12× per row.'],
 ['anubis','Anubis Gold','Reels','','#09665d','Three matching symbols along either diagonal pay 18× per diagonal.'],
 ['shark','Shark Trench','Fishing','','#042453','Tap a shark to launch your harpoon. The fastest target pays 12×. Each shot costs one stake.'],
 ['marlin','Marlin Bay','Fishing','','#195279','Tap a jumping marlin to cast. A catch pays the multiplier shown. Each cast costs one stake.'],
 ['koi','Lotus Pond','Fishing','','#075649','Tap a koi to cast your net. A catch pays the multiplier shown. Each cast costs one stake.'],
 ['lava','Lava Hoard','Reels','','#922813','Collect volcanoes anywhere on the reels. Three pay 4×, four pay 10× and five or more pay 24×.'],
 ['summit','Himalayan Gold','Reels','','#373980','Three matching symbols on any row or diagonal pay 7× per line.'],
 ['pearl','Pearl Cove','Arcade','','#005d8b','Choose one shell, then play. Finding the pearl pays 3× your stake.'],
 ['tide','Tide Race','Arcade','','#00767e','Back a dolphin or turtle. The first to win three of five heats pays 2×.']
];
const picture=(n:number)=>n>=16?{backgroundImage:'url(/orbit-sea.png)',backgroundSize:'200% 200%',backgroundPosition:n===16?'0% 0%':'100% 0%'}:({backgroundImage:'url(/orbit-art.jpg)',backgroundSize:'400% 400%',backgroundPosition:(n%4)*100/3+'% '+Math.floor(n/4)*100/3+'%'});
const order=[9,11,10,0,16,17,12,14,13,15,1,5,2,3,6,4,8,7];
const waters=['reef','shark','marlin','koi'];
const reels:Record<string,number[]>={tiger:[9,5,6,2,4,13],anubis:[10,6,2,4,3,0],lava:[14,10,4,6,5,3],summit:[15,9,4,0,2,12]};
function Machine({game,values,busy}:{game:string;values:number[];busy:boolean}){
 const [tick,advance]=useState(0);
 useEffect(()=>{if(!busy){advance(0);return}const timer=setInterval(()=>advance(t=>t+1),74);return ()=>clearInterval(timer)},[busy]);
 const lines=[[0,1,2],[3,4,5],[6,7,8],[0,4,8],[2,4,6]];
 const winners=lines.filter(([a,b,c],i)=>(game==='summit'||(game==='tiger'?i<3:game==='anubis'&&i>=3))&&values[a]===values[b]&&values[b]===values[c]).flat();
 return <div className="orb-machine">{Array.from({length:9},(_,i)=>{
   const moving=busy&&(!values.length||tick<7+i%3*3);
   const symbol=moving?(tick+i*5)%6:values[i]??i%6;
   const lit=!busy&&values.length&&(game==='lava'?symbol===0:winners.includes(i));
   return <div key={i} className={'orb-window '+(lit?'orb-lit':'')}><div className={moving?'orb-roll':''} style={picture(reels[game][symbol])}/></div>;
 })}</div>
}
function Water({game,disabled,cast,hook}:{game:string;disabled:boolean;cast:(n:number)=>void;hook:number}){
 const kind=waters.indexOf(game);
 const pays=[[2,4,8],[3,6,12],[2,5,10],[2,3,6]][kind];
 return <div className={'orb-water ocean'+kind}>
 {Array.from({length:15},(_,i)=><i key={i} style={{left:(i*47%100)+'%',animationDelay:-i*.7+'s',animationDuration:3+i%5+'s'}}/>)}
 {pays.map((pay,i)=><button key={i} aria-label={'Cast for '+pay+' times'} disabled={disabled} onClick={()=>cast(i)} className="orb-fish" style={{top:2+32*i+'%',animationDuration:(6.2-kind*.25-i*1.55)+'s',animationDelay:-i*1.3+'s'}}>
 <div className="orb-direction"><span className={hook===i?'hooked':''} style={{backgroundPosition:(kind%2)*100+'% '+Math.floor(kind/2)*100+'%',filter:'drop-shadow(0 6px 5px #001d36aa) brightness('+(1+i*.12)+')'}}/></div><b>{pay}×</b>
 </button>)}</div>
}
export const gameName=(id?:string)=>games.find(g=>g[0]===(id||'orbit'))?.[1]??'Orbit Slots';
type Wallet={balance:number;revision:number};
type Round=Wallet & {spin:null|{id:string;values:number[];win:number;bet:number}};
type Props={query:(body:object)=>Promise<any>;expires?:string;timer:(minutes:number)=>Promise<void>;profile:()=>Promise<Record<string,number>>;available:boolean;claimed:boolean;daily:()=>Promise<Wallet & {index:number;prize:number}>;table:(body:object)=>Promise<Reply>;user:string;wallet:Wallet;orbit:()=>void;history:()=>void;logout:()=>void;refresh:()=>void;send:(body:object)=>Promise<Round>;size:string};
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

.orb-shell{background:radial-gradient(ellipse at top,#35318b 0%,#170e46 34%,#080921 80%);background-attachment:fixed}
.orb-shell .overflow-x-auto{scrollbar-width:none}
@media(max-width:420px){.orb-shell .orb-chip{padding:8px 11px}.orb-caption svg{display:none}}
.orb-shell header{border-color:#fad58250}
.orb-shell .orb-chip[aria-pressed=true]{background:linear-gradient(#fff6bb,#ffbf44);color:#34183c;box-shadow:0 0 16px #ffa52a47}
.orb-tile{min-height:0;aspect-ratio:1/1.1;border-radius:18px;border:2px solid #ffc967;box-shadow:0 4px 0 #6b310e,0 9px 16px #030016b0;isolation:isolate}
.orb-illustration{position:absolute;inset:-2% -2% 3%;animation:orbreathe 5s ease-in-out infinite alternate}
.orb-tile:after{content:'';position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 16px #ffbb3540;pointer-events:none;background:linear-gradient(115deg,transparent 40%,#fff5 49%,transparent 58%) -100% 0/320% 100%;animation:orshine 8s infinite;animation-delay:inherit}
.orb-caption{position:absolute;inset:auto 0 0;display:flex;align-items:center;justify-content:space-between;text-shadow:0 2px 3px #000;padding:26% 7% 7%;background:linear-gradient(transparent,#090529ec 79%);font-size:clamp(13px,2.3vw,20px);line-height:1.12}
.orb-caption small{display:block;font-size:10px;letter-spacing:1.5px;text-transform:uppercase;color:#ffe096;margin-bottom:4px}
.orb-caption svg{color:#ffcf64;flex-shrink:0}
.orb-new{position:absolute;top:8px;left:0;font-weight:900;font-size:10px;letter-spacing:1px;background:linear-gradient(90deg,#d51e70,#fa3d4c);border-radius:0 8px 8px 0;padding:3px 9px}
@keyframes orbreathe{from{transform:scale(1.02)}to{transform:scale(1.13) translateY(-1%)}}
@keyframes orshine{0%,70%{background-position:110% 0}97%,100%{background-position:-10% 0}}
.orb-machine{width:min(95%,355px);padding:8px;margin:12px auto;display:grid;grid-template-columns:repeat(3,1fr);gap:5px;border:3px ridge #ffce73;border-radius:18px;background:#190c20;box-shadow:0 0 25px #ffd88577}
.orb-window{aspect-ratio:1;overflow:hidden;border-radius:10px;position:relative}
.orb-window>div{position:absolute;inset:-2%}
.orb-roll{animation:orroll .075s infinite linear;filter:blur(2px)}
.orb-lit{outline:3px solid #ffed73;box-shadow:0 0 16px orange;z-index:2;animation:orflash .65s infinite alternate}
@keyframes orroll{from{transform:translateY(-24%)}to{transform:translateY(24%)}}
@keyframes orflash{to{filter:brightness(1.55)}}
.orb-water{position:relative;width:100%;height:clamp(265px,42dvh,390px);overflow:hidden;background:radial-gradient(ellipse at 30% -10%,#98fff3,#006791 49%,#00133c)}
.ocean1{background:radial-gradient(ellipse at top,#3baacf,#073c68 45%,#020b22)}
.ocean2{background:linear-gradient(#ffd492,#ea8454 15%,#8fe7ea 16%,#126681 35%,#00384d)}
.ocean3{background:radial-gradient(ellipse at 10% 0,#b7e677,#207e72 44%,#003d38)}
.orb-water:before{content:'';position:absolute;inset:0;background:repeating-linear-gradient(112deg,transparent 10%,#ffffff17 14%,transparent 20%);animation:orbreathe 4s infinite alternate}
.orb-water i{position:absolute;border-radius:50%;border:1px solid #d7ffff8c;width:7px;height:7px;animation:orbubble 4s linear infinite}
@keyframes orbubble{from{bottom:-6%;transform:translateX(-10px)}to{bottom:105%;transform:translateX(22px)}}
.orb-water .orb-fish{position:absolute;height:31%;width:34%;animation:orswim linear infinite;opacity:1}
.orb-fish span{display:block;position:absolute;inset:0;margin:auto;width:100%;aspect-ratio:1;background:url(/orbit-fish.png) 0 0/200% 200%;animation:ordrift 1.7s infinite alternate ease-in-out}
.orb-direction{position:absolute;inset:0;animation:orlabel linear infinite;animation-delay:inherit;animation-duration:inherit}
.orb-fish b{position:absolute;bottom:0;left:42%;font-size:12px;padding:1px 6px;border-radius:8px;background:#081538d9;color:#ffe08b}
.ocean2 .orb-fish span{animation:orleap 2s ease-in-out infinite}
.ocean3 .orb-fish span{animation-duration:3s}
.orb-fish .hooked{outline:2px solid #ffe684;border-radius:50%;animation:orflash .2s infinite alternate}
@keyframes orswim{0%,100%{left:0}50%{left:66%}}
@keyframes ordrift{from{transform:translateY(-5%) rotate(-6deg)}to{transform:translateY(5%) rotate(4deg)}}
@keyframes orlabel{0%,49.9%,100%{scale:1 1}50.1%,99.9%{scale:-1 1}}
@keyframes orleap{50%{transform:translateY(-13%) rotate(-16deg)}}
@media(prefers-reduced-motion:reduce){.orb-shell *,.orb-shell *:after,.orb-shell *:before{animation:none!important;transition:none!important}.orb-fish{left:33%}}
`;
export function OrbitLobby(p:Props){
 const [profile,showProfile]=useState(false),[stats,setStats]=useState<Record<string,number>>({});
 const storage='orbit-'+p.user+'-';
 const readList=(k:string):string[]=>{try{return JSON.parse(localStorage.getItem(storage+k)||'[]')}catch{return []}};
 const [favorites,fav]=useState(()=>readList('favorites')),[recent,remember]=useState(()=>readList('recent'));
 const [low,quality]=useState(localStorage.getItem('orbit-graphics')==='low'),[muted,mute]=useState(localStorage.getItem('orbit-mute')==='yes');
 const [music,enableMusic]=useState(false);
 const player=useRef<AudioContext|null>(null);
 const [started]=useState(Date.now),[minutes,time]=useState(0);
 useEffect(()=>{const timer=setInterval(()=>time(Math.floor((Date.now()-started)/60000)),15000);return()=>{clearInterval(timer);void player.current?.close()}},[]);
 useEffect(()=>{
   if(!music)return;
   const ctx=player.current??=new AudioContext();void ctx.resume();
   let i=0;
   function beat(){
    if(document.hidden)return;
    const osc=ctx.createOscillator(),g=ctx.createGain();
    osc.frequency.value=[196,294,392,440,330,294,247,330][i++%8];
    osc.connect(g);g.connect(ctx.destination);g.gain.value=.023;g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.86);osc.start();osc.stop(ctx.currentTime+.9)
   }
   beat();const timer=setInterval(beat,570);return()=>clearInterval(timer)
 },[music]);
 function openGame(id:string){
  const list=[id,...recent.filter(x=>x!==id)].slice(0,8);remember(list);localStorage.setItem(storage+'recent',JSON.stringify(list));
  if(id==='orbit')p.orbit();else select(id)
 }
 function favorite(id:string){
   const list=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];
   fav(list);localStorage.setItem(storage+'favorites',JSON.stringify(list))
 }
 const [filter,choose]=useState('All'),[game,select]=useState('');
 const [wallet,setWallet]=useState(p.wallet);
 useEffect(()=>setWallet(old=>old.revision>p.wallet.revision?old:p.wallet),[p.wallet.revision,p.wallet.balance]);
 const [daily,openDaily]=useState(false),[rot,turn]=useState(0),[spinning,spin]=useState(false),[notice,say]=useState('');
 const [claimed,claim]=useState(p.claimed);
 useEffect(()=>claim(p.claimed),[p.claimed]);
 async function collect(){
   if(spinning||claimed||!p.available)return;
   spin(true);say('');
   try{
    const r=await p.daily();
    turn(1440-45*r.index);
    await new Promise(done=>setTimeout(done,2600));
    setWallet(old=>r.revision>=old.revision?r:old);claim(true);say('You won '+r.prize+' coins!');p.refresh();
   }catch(e){say((e as Error).message);p.refresh()}
   finally{spin(false)}
 }
 const [solo,setSolo]=useState(false);
 const [search,setSearch]=useState(''),[preview,setPreview]=useState('');
 const detail=games.find(g=>g[0]===preview);
 const visible=(filter==='Recent'?recent.map(id=>games.find(g=>g[0]===id)!).filter(Boolean):order.map(i=>games[i]).filter(g=>filter==='Favorites'?favorites.includes(g[0]):filter==='All'||g[2]===filter)).filter(g=>(g[1]+' '+g[2]).toLowerCase().includes(search.trim().toLowerCase()));
 const [panel,openPanel]=useState('');
 if(panel)return <div className={'orb-shell overflow-y-auto px-4 '+p.size}><style>{css}</style>{panel==='club'?<Club query={p.query} back={()=>openPanel('')}/>:<FreeArcade back={()=>openPanel('')}/>}</div>;
 const active=games.find(x=>x[0]===game);
 return <div className={'orb-shell overflow-y-auto '+p.size}><style>{css}</style>
 <div className="mx-auto max-w-6xl px-4 pb-8 sm:px-7">
 <header className="flex flex-wrap items-center gap-3 border-b border-white/10 py-4">
 <div className="mr-auto"><div className="font-black tracking-widest">ORBIT <span className="text-lime-300">SLOTS</span></div><div className="text-xs text-slate-300">@{p.user}</div></div>
 <button className="orb-chip flex items-center gap-2 text-amber-300" onClick={p.refresh} aria-label={'Refresh balance, '+wallet.balance+' coins'}><Coins size={17}/>{wallet.balance.toLocaleString()}</button>
 {!active&&<><button className="orb-chip" onClick={()=>{showProfile(true);void p.profile().then(setStats).catch(()=>setStats({error:1}))}}>Profile</button><button aria-label="History" className="p-2" onClick={p.history}><History size={20}/></button><button aria-label="Sign out" className="p-2" onClick={p.logout}><LogOut size={20}/></button></>}
 </header>
 {low&&<style>{'.orb-illustration,.orb-tile:after,.orb-roll{animation:none!important;filter:none!important}'}</style>}
 {profile&&<div role="dialog" aria-label="Player profile" className="fixed inset-0 z-50 grid place-items-center overflow-auto bg-black/80 p-4">
 <div className="w-full max-w-lg space-y-4 rounded-3xl bg-indigo-950 p-6">
 <div className="flex items-center justify-between"><h2 className="text-xl font-bold">@{p.user}</h2><button className="orb-chip" onClick={()=>showProfile(false)}>Close</button></div>
 <p>{minutes} min in lobby and games · {wallet.balance} coins</p>
 {stats.error?<p>Stats unavailable.</p>:stats.rounds===undefined?'Loading…':<>
 <p>Rounds {stats.rounds} · Bets {stats.bets} · Won {stats.wins} · Net {stats.wins-stats.bets}</p>
 <p>Today’s stakes {stats.spent} · Limit {stats.limit||'None'} · Resets 00:00 UTC</p>
 <p>Session ends {p.expires?new Date(p.expires).toLocaleTimeString():'when you sign out'}</p>
 <label>End this session sooner <select defaultValue="" className="rounded bg-slate-800 p-2" onChange={e=>{const n=Number(e.target.value);if(n&&window.confirm('Shorten your login to at most '+n+' minutes from now?'))void p.timer(n).catch(()=>window.alert('Could not set timer.'));e.target.value=''}}><option value="">Choose…</option>{[15,30,60,120].map(n=><option key={n} value={n}>{n} minutes</option>)}</select></label>
 <h3 className="font-bold text-amber-200">Daily missions</h3>
 <p>{+stats.today>0?'✓':'○'} Play one round · {+stats.today>=3?'✓':'○'} Finish three rounds</p>
 <h3 className="font-bold text-amber-200">Badges</h3><p>{+stats.variety>=3?'🏅':'○'} Explorer · 3 games<br/>{+stats.bosses?'🏆':'○'} Boss catcher · 1 finishing shot</p></>}
 <div className="flex flex-wrap gap-2">
 <button className="orb-chip" aria-pressed={music} onClick={()=>enableMusic(!music)}>Music {music?'on':'off'}</button>
 <button className="orb-chip" aria-pressed={!muted} onClick={()=>{localStorage.setItem('orbit-mute',muted?'no':'yes');mute(!muted)}}>Effects {muted?'off':'on'}</button>
 <button className="orb-chip" onClick={()=>{localStorage.setItem('orbit-graphics',low?'high':'low');quality(!low)}}>Graphics · {low?'Low':'High'}</button>
 </div><p className="text-xs">Music runs during this lobby session. Orbit Slots has its own audio switch. Prizes are game coins only.</p></div></div>}
 {active&&waters.includes(game)&&!solo?<FishingTable game={game} title={active[1]} balance={wallet.balance} back={()=>{select('');p.refresh()}} solo={()=>setSolo(true)} update={r=>setWallet(old=>r.revision>=old.revision?r:old)} request={body=>p.table({...body,revision:wallet.revision})}/>:active?<RoundGame info={active} wallet={wallet} send={p.send} update={setWallet} back={()=>{setSolo(false);select('');p.refresh()}}/>:<>
 <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/30 bg-gradient-to-r from-violet-900 to-indigo-950 px-4 py-3">
 <div><strong className="text-amber-200">Daily wheel</strong><p className="text-xs text-white/80">{claimed?'Claimed · Resets at 00:00 UTC':p.available?'One free spin · Win 1–10 coins':'Paused until your store funds the wheel'}</p></div>
 <button className="orb-chip" aria-pressed={daily} onClick={()=>{openDaily(!daily);if(!daily)p.refresh()}}>{daily?'Close':'View wheel'}</button></div>
 {daily&&<div role="dialog" aria-label="Daily wheel" className="fixed inset-0 z-50 grid place-items-center overflow-auto bg-black/80 p-4"><div className="rounded-3xl bg-indigo-950 p-6 text-center">
 <h2 className="text-xl font-bold">Daily wheel</h2>
 <div className="relative mx-auto my-4 w-56 pt-3"><span className="absolute top-0 left-1/2 z-10 -translate-x-1/2 text-2xl text-yellow-200">▼</span>
 <div className="relative h-56 w-56 rounded-full border-4 border-amber-300" style={{background:'repeating-conic-gradient(from -22.5deg,#a12764 0deg 45deg,#4f379a 45deg 90deg)',transform:'rotate('+rot+'deg)',transition:'transform 2.5s cubic-bezier(.16,.72,.18,1)'}}>{[1,5,2,10,1,3,2,4].map((v,i)=><b key={i} className="absolute inset-0 pt-4 text-xl" style={{transform:'rotate('+45*i+'deg)'}}>{v}</b>)}<span className="absolute inset-0 grid place-items-center text-amber-300"><Coins size={42}/></span></div></div>
 <p role="status" className="mb-4 max-w-64 text-sm">{notice||(claimed?'Claimed · Resets at 00:00 UTC':!p.available?'Waiting for store funding':'One free spin per UTC day')}</p>
 <button disabled={spinning||claimed||!p.available} className="orb-chip" aria-pressed="true" onClick={collect}>{spinning?'Spinning…':'Free spin'}</button> <button className="orb-chip" disabled={spinning} onClick={()=>openDaily(false)}>Close</button>
 </div></div>}
 <h1 className="mt-6 text-3xl font-bold tracking-tight">Game lobby <small className="text-sm font-medium text-amber-200">Orbit 2.0 preview</small></h1>
 <div className="mt-4 flex items-center gap-3"><input type="search" aria-label="Search games" placeholder="Search by game or category" className="min-w-0 flex-1 rounded-xl border border-white/20 bg-black/25 px-4 py-3" value={search} onChange={e=>setSearch(e.target.value)}/><span aria-live="polite">{visible.length} games</span></div>
 {detail&&<div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-5" onClick={()=>setPreview('')}><section role="dialog" aria-modal="true" aria-label={detail[1]} onClick={e=>e.stopPropagation()} className="w-full max-w-sm rounded-3xl border border-white/20 bg-indigo-950 p-6 shadow-xl">
 <div className="text-xs uppercase tracking-widest text-amber-200">{detail[2]}</div><h2 className="my-3 text-2xl font-bold">{detail[1]}</h2>
 <p className="mb-6 leading-relaxed">{detail[2]==='Fishing'?'Join a six-player cannon table or watch for free. Each shot costs the selected stake. Check the cannon amount before firing.':detail[5]}</p>
 <button className="orb-chip" onClick={()=>setPreview('')}>Close</button> <button className="orb-chip" aria-pressed="true" onClick={()=>{setPreview('');openGame(detail[0])}}>Open game</button></section></div>}
 <div className="my-3 flex flex-wrap gap-2"><button className="orb-chip" onClick={()=>openPanel('club')}>Clubs &amp; Reef Sprint</button><button className="orb-chip" onClick={()=>openPanel('free')}>Free arcade</button></div>
 <div className="flex gap-2 overflow-x-auto py-4">{['All','Favorites','Recent',...new Set(games.map(g=>g[2]))].map(c=><button className="orb-chip" aria-pressed={c===filter} key={c} onClick={()=>choose(c)}>{c}</button>)}</div>
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{visible.map(([id,title,category],i)=>
 <div key={id} className="relative"><button className="orb-tile w-full" onClick={()=>openGame(id)} style={{animationDelay:-i*.6+'s'}}>
 <span className="orb-illustration" aria-hidden style={{...picture(games.findIndex(g=>g[0]===id)),animationDelay:-i*.7+'s'}}/>
 {games.findIndex(g=>g[0]===id)>8&&<span className="orb-new">NEW</span>}
 <span className="orb-caption"><span><small>{category==='Fishing'?'Fishing · 6P':category}</small><strong>{title}</strong></span><Play size={14} fill="currentColor"/></span></button><button aria-label={'Preview '+title} onClick={()=>setPreview(id)} className="absolute left-2 bottom-14 rounded-full bg-black/80 px-3 py-2 text-xs">Info</button><button aria-label={'Favorite '+title} aria-pressed={favorites.includes(id)} onClick={()=>favorite(id)} className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-1 text-xl text-yellow-200">{favorites.includes(id)?'★':'☆'}</button></div>)}</div>
 {!visible.length&&search.trim()&&<button className="orb-chip" onClick={()=>{setSearch('');choose('All')}}>No matches · Show all games</button>}
 {filter==='Favorites'&&!favorites.length&&<p>Tap a star on any game to save it here.</p>}
 {filter==='Recent'&&!recent.length&&<p>Your last eight games will appear here.</p>}
 <p className="mt-5 text-xs text-slate-400">Game coins only · No cash value</p></>}
 </div></div>
}
function RoundGame({info,wallet,send,update,back}:{info:string[];wallet:Wallet;send:Props['send'];update:(w:Wallet)=>void;back:()=>void}){
 const [game,title,,art,tint,rules]=info;
 const [bet,stake]=useState(1),[pick,choose]=useState(0),[numbers,mark]=useState<number[]>([]),[busy,wait]=useState(false);
 const [values,reveal]=useState<number[]>([]),[msg,say]=useState(''),[sound,toggle]=useState(localStorage.getItem('orbit-mute')!=='yes'),[turn,rotate]=useState(0);
 const water=waters.includes(game),machine=Boolean(reels[game]);
 const [hook,setHook]=useState(-1);
 const lock=useRef(false),audio=useRef<AudioContext|null>(null);
 useEffect(()=>()=>{void audio.current?.close();audio.current=null},[]);
 function tone(hz:number){
   if(!sound)return;
   try{const ctx=audio.current??=new AudioContext();void ctx.resume();const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=hz;o.connect(g);g.connect(ctx.destination);g.gain.setValueAtTime(.06,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.22);o.start();o.stop(ctx.currentTime+.24)}catch{}
 }
 function effect(win?:boolean){
   if(!sound)return;
   try{
    const ctx=audio.current??=new AudioContext();void ctx.resume();
    const start=ctx.currentTime;
    const notes=win===true?[523,659,784,1046]:win===false?[280,196]:water?[430,700,940]:[170,185,205,220,230,240,255,275,290,340];
    notes.forEach((hz,i)=>{
      const t=start+i*(win!==undefined?.095:water?.07:.082);
      const o=ctx.createOscillator(),g=ctx.createGain();
      o.type=machine&&win===undefined?'triangle':'sine';o.frequency.value=hz;
      if(water)o.frequency.exponentialRampToValueAtTime(hz*1.4,t+.09);
      o.connect(g);g.connect(ctx.destination);g.gain.setValueAtTime(.001,t);
      g.gain.exponentialRampToValueAtTime(.075,t+.008);g.gain.exponentialRampToValueAtTime(.001,t+(win?.4:.095));
      o.start(t);o.stop(t+.42);
    });
    if(water&&win===undefined){
     const buffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.45),ctx.sampleRate);
     const samples=buffer.getChannelData(0);
     for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*.3*(1-i/samples.length)**2;
     const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
     source.buffer=buffer;filter.frequency.value=3400;filter.frequency.exponentialRampToValueAtTime(320,start+.4);
     source.connect(filter);filter.connect(ctx.destination);source.start();
    }
   }catch{}
 }
 const options:Record<string,string[]>={pearl:['Left','Center','Right'],tide:['Dolphin','Turtle'],cards:['Left','Right'],dice:['Under 7','Exactly 7','Over 7'],roulette:['Even','Odd','Zero']};
 async function play(choice=pick){
  if(lock.current||wallet.balance<bet)return;
  lock.current=true;wait(true);say(water?'Casting…':machine?'Spinning…':'Playing…');setHook(choice);if(water||machine)effect();else tone(320);
  try{
    const id=crypto.randomUUID();
    const r=await send({game,id,revision:wallet.revision,bet,pick:game==='keno'?numbers:choice});
    if(!r.spin||r.spin.id!==id){update(r);say('Balance updated. Check your stake.');return;}
    const s=r.spin;
    if(game==='wheel')rotate(prev=>Math.ceil(prev/360)*360+1080-s.values[0]*45);
    else if(machine)reveal(s.values);
    else reveal([]);
    await new Promise(resolve=>setTimeout(resolve,game==='wheel'?1550:machine?1150:water?850:550));
    reveal(s.values);update(r);if(water||machine)effect(s.win>0);else tone(s.win?780:190);
    say((water?(s.win?'Caught! ':'Escaped. '):'')+'Bet '+bet+' · Won '+s.win+' · Net '+(s.win>=bet?'+':'')+(s.win-bet));
  }catch{say('Could not confirm the result. Check history before playing again.');}
  finally{setHook(-1);lock.current=false;wait(false)}
 }
 return <section className="mx-auto max-w-xl space-y-4 pt-4">
 <div className="flex items-center justify-between"><button disabled={busy} className="flex items-center gap-1" onClick={back}><ArrowLeft size={18}/> Lobby</button><h2 className="text-lg font-bold">{title}</h2><button aria-label="Sound" onClick={()=>{if(sound){void audio.current?.close();audio.current=null}toggle(!sound)}}>{sound?<Volume2/>:<VolumeX/>}</button></div>
 <p className="text-sm leading-5 text-slate-300">{rules}</p>
 <div className="orb-stage" style={{backgroundColor:tint}}>
 {water?<Water game={game} cast={play} hook={hook} disabled={busy||wallet.balance<bet}/>:machine?<Machine game={game} busy={busy} values={values}/>:
 game==='wheel'?<><div className="absolute top-1 z-10 text-2xl text-lime-200">▼</div><div className="relative h-52 w-52 rounded-full border-4 border-amber-200" style={{background:'repeating-conic-gradient(from -22.5deg,#812d58 0deg 45deg,#301e5e 45deg 90deg)',transform:'rotate('+turn+'deg)',transition:'transform 1.5s cubic-bezier(.12,.72,.18,1)'}}>{[0,2,0,1,0,4,0,1].map((n,i)=><b key={i} className="absolute inset-0 pt-3 text-center" style={{transform:'rotate('+i*45+'deg)'}}>{n}×</b>)}<span className="absolute inset-0 grid place-items-center text-5xl">☀️</span></div></>:
 game==='pearl'?<div className="flex gap-4 text-5xl">{[0,1,2].map(i=><span className={pick===i?'rounded-xl bg-white/30 p-1':'p-1'} key={i}>{values[0]===i?'💎':'🐚'}</span>)}</div>:
 game==='tide'?<div className="space-y-4">{[0,1].map(i=><div key={i} className="flex gap-2 text-3xl">{i?'🐢':'🐬'}{[0,1,2,3,4].map(j=><span key={j} className="orb-result" style={{animationDelay:j*.12+'s',animationFillMode:'both'}}>{values[j]===i?'●':'·'}</span>)}</div>)}</div>:
 game==='keno'?<div className="grid grid-cols-4 gap-2">{Array.from({length:16},(_,i)=>i+1).map(n=><button disabled={busy} key={n} aria-pressed={numbers.includes(n)} className={'h-11 w-11 rounded-xl border-2 font-bold '+(numbers.includes(n)?'border-yellow-300 ':'border-transparent ')+(values.includes(n)?'bg-lime-300 text-black':'bg-slate-900/60')} onClick={()=>{reveal([]);mark(numbers.includes(n)?numbers.filter(v=>v!==n):numbers.length<3?[...numbers,n]:numbers)}}>{n}</button>)}</div>:
 game==='link'?<div className="grid grid-cols-3 gap-2">{Array.from({length:9},(_,i)=><div key={i} className="grid h-16 w-16 place-items-center rounded-xl bg-black/25 text-3xl">{values[i]?'🌙':'✧'}</div>)}</div>:
 !values.length?<span className={'text-7xl '+(busy?'animate-bounce':'')}>{art}</span>:
 values.map((v,i)=><span key={i} className="orb-result rounded-2xl bg-white px-4 py-6 text-4xl font-black text-slate-900">{game==='fruit'?['🍒','🍋','🍇','🍊','🍉'][v]:game==='cards'?['2','3','4','5','6','7','8','9','10','J','Q','K','A'][v%13]+['♣','♦','♥','♠'][Math.floor(v/13)]:game==='dice'?'⚀⚁⚂⚃⚄⚅'[v-1]:v}</span>)}
 </div>
 {options[game]&&<div className="flex justify-center gap-2">{options[game].map((v,i)=><button disabled={busy} className="orb-chip" aria-pressed={pick===i} key={v} onClick={()=>choose(i)}>{v}</button>)}</div>}
 <div className="flex flex-wrap items-center justify-center gap-2 text-sm">Bet {[1,2,5,10,25].map(n=><button key={n} disabled={busy} className="orb-chip" aria-pressed={bet===n} onClick={()=>stake(n)}>{n}</button>)}</div>
 <p className="text-center text-sm text-lime-200" role="status">{msg} {wallet.balance<bet?'Not enough coins. Lower the bet or contact your store.':''}</p>
 {!water&&<button className="mb-4 w-full rounded-2xl bg-lime-300 py-4 font-bold text-slate-950" disabled={busy||wallet.balance<bet||(game==='keno'&&numbers.length!==3)} onClick={()=>play()}>{busy?'Playing…':'Play · '+bet+' coins'}</button>}
 </section>
}
