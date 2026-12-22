import {BubbleOcean} from './BubbleOcean';
import {useState,useEffect,useRef} from 'react';
const games=['Reef treasure','Himalayan pairs','Valley race','Rescue convoy','Carrom','Pool','Bubble Ocean'];
export function FreeArcade({back}:{back:()=>void}){
 const [mode,set]=useState(0),[id,reset]=useState(0);
 return <section className="mx-auto max-w-lg space-y-4 py-5"><button className="orb-chip" onClick={back}>← Lobby</button>
 <h2 className="text-2xl font-bold">Free arcade</h2><p>No coins used. Two-player games share this screen.</p>
 <div className="flex flex-wrap gap-2">{games.map((g,i)=><button className="orb-chip" key={g} aria-pressed={i===mode} onClick={()=>set(i)}>{g}</button>)}</div>
 <div key={mode+'-'+id}>{mode===6?<BubbleOcean/>:mode<2?<Memory pairs={!!mode}/>:<Board mode={mode}/>}</div>
 <button className="orb-chip" onClick={()=>reset(id+1)}>Play again</button></section>
}
function Memory({pairs}:{pairs:boolean}){
 const [deck]=useState(()=>{const d=Array.from({length:16},(_,i)=>i%8);for(let i=15;i;i--){const j=Math.floor(Math.random()*(i+1));[d[i],d[j]]=[d[j],d[i]]}return d});
 const [open,set]=useState<number[]>([]),[preview,show]=useState(!pairs),[moves,count]=useState(0);
 const miss=pairs&&open.length%2===0&&open.length>0&&deck[open.at(-1)!]!==deck[open.at(-2)!];
 useEffect(()=>{if(!preview&&!miss)return;const t=setTimeout(()=>{show(false);if(miss)set(a=>a.slice(0,-2))},preview?3000:750);return()=>clearTimeout(t)},[preview,miss]);
 const won=open.length===(pairs?16:4)&&!miss;
 return <><p className="mb-3">{won?'Complete in '+moves+' taps':pairs?'Match the eight pairs':preview?'Remember the four gems':'Find all four gems · '+open.length+'/4'}</p>
 <div className="grid grid-cols-4 gap-2">{deck.map((v,i)=><button className="aspect-square rounded-xl bg-gradient-to-br from-cyan-700 to-indigo-900 text-3xl" key={i} disabled={preview||miss||won||open.includes(i)} onClick={()=>{count(moves+1);if(!pairs&&v>=2){set([]);show(true)}else set([...open,i])}}>{preview||open.includes(i)?pairs?['🇳🇵','🏔️','🛕','🥟','🐘','🦏','🌺','🥁'][v]:v<2?'💎':'🪸':'?'}</button>)}</div></>
}
function Board({mode}:{mode:number}){
 const ref=useRef<HTMLCanvasElement>(null),[message,say]=useState('');
 useEffect(()=>{
 const canvas=ref.current!,ctx=canvas.getContext('2d')!,race=mode<4,coop=mode===3,pool=mode===5;
 let end=false,t=0,turn=0,moving=false,frame=0,last=performance.now(),steps=0;
 const lanes=[0,0],score=[0,0],rocks=Array.from({length:24},()=>Math.random()<.5?0:1);
 const balls=Array.from({length:7},(_,i)=>({x:i?150+30*((i-1)%3):180,y:i?120+30*Math.floor((i-1)/3):290,u:0,v:0,out:false}));
 function info(){say('P1 '+score[0]+' · P2 '+score[1]+' · '+(end?score[0]===score[1]?'Draw':'Player '+(score[0]>score[1]?1:2)+' wins':'Player '+(turn+1)+' shoots'))}
 if(race)say(coop?'Survive 24 gates together':'First through 24 gates wins');else info();
 let start:number[]=[];
 function xy(e:PointerEvent){const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*360/r.width,(e.clientY-r.top)*360/r.height]}
 canvas.onpointerdown=e=>{if(end||moving)return;canvas.setPointerCapture(e.pointerId);start=xy(e);if(race){if(!t)t=1;const i=Number(start[0]>=180);lanes[i]=1-lanes[i]}};
 canvas.onpointerup=e=>{if(race||moving||end||!start.length)return;const [x,y]=xy(e),dx=start[0]-x,dy=start[1]-y;start=[];const scale=Math.max(14,Math.hypot(dx,dy)/9);if(Math.hypot(dx,dy)<6)return;balls[0].u=dx/scale;balls[0].v=dy/scale;moving=true};
 function tick(){
 if(race){
 if(!t)return;
 t+=2.4+steps*.05;
 if(t>=298){const hit=lanes.map(l=>l===rocks[steps]);steps++;t=1;
 if(hit.some(Boolean)||steps===24){end=true;say(coop?(hit.some(Boolean)?'Convoy stopped':'Both safe!'):hit[0]===hit[1]?'Draw':hit[0]?'Player 2 wins':'Player 1 wins')}}
 return}
 if(!moving)return;
 for(const [i,b] of balls.entries()){
 if(b.out)continue;b.x+=b.u;b.y+=b.v;b.u*=.982;b.v*=.982;
 if(Math.hypot(Math.min(b.x,360-b.x)-15,Math.min(b.y,360-b.y)-15)<20){b.out=true;if(i)score[turn]++;continue}
 if(b.x<20||b.x>340)b.u*=-1;if(b.y<20||b.y>340)b.v*=-1;
 b.x=Math.max(20,Math.min(340,b.x));b.y=Math.max(20,Math.min(340,b.y));
 for(const a of balls.slice(i+1)){
 if(a.out)continue;const dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy);if(d>=24||!d)continue;
 const f=((b.u-a.u)*dx+(b.v-a.v)*dy)/(d*d);
 if(f>0){b.u-=f*dx;b.v-=f*dy;a.u+=f*dx;a.v+=f*dy}
 }}
 if(balls.every(b=>b.out||Math.hypot(b.u,b.v)<.05)){
 moving=false;end=balls.slice(1).every(b=>b.out);turn=1-turn;
 if(!pool||balls[0].out){const x=Array.from({length:11},(_,i)=>30+i*30).find(x=>balls.slice(1).every(b=>b.out||Math.hypot(b.x-x,b.y-290)>24))!;Object.assign(balls[0],{x,y:290,out:false,u:0,v:0})}info()}
 }
 function dot(x:number,y:number,r:number,color:string){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}
 let balance=0;
 function draw(now:number){
 balance+=Math.min(64,now-last);last=now;while(balance>=16&&!end){tick();balance-=16}
 ctx.fillStyle=race?'#243350':pool?'#097963':'#e8b374';ctx.fillRect(0,0,360,360);
 if(race){ctx.font='26px sans-serif';ctx.fillStyle='#fff';ctx.fillRect(179,0,2,360);
 for(let i=0;i<2;i++){ctx.fillText(i?'🚙':'🚗',180*i+26+90*lanes[i],320);if(!end)ctx.fillText('🪨',180*i+26+90*rocks[steps],t+16)}
 ctx.fillText(steps+'/24',10,35)}
 else{for(const x of [15,345])for(const y of [15,345])dot(x,y,19,'#15101d');
 balls.forEach((b,i)=>{if(!b.out){dot(b.x,b.y,12,i?i%2?'#be304e':'#1e2248':'white');dot(b.x-3,b.y-4,3,'#ffffff77')}})}
 if(!end)frame=requestAnimationFrame(draw)}
 frame=requestAnimationFrame(draw);return()=>{cancelAnimationFrame(frame);canvas.onpointerdown=canvas.onpointerup=null}
 },[mode]);
 return <><b>{message}</b><canvas ref={ref} width={360} height={360} className="mx-auto my-3 w-full max-w-sm touch-none rounded-xl"/><p>{mode<4?'Tap your half to switch lanes and dodge rocks. Tap to start.':'Drag back anywhere and release to launch white. Take turns pocketing colored pieces.'}</p></>
}
