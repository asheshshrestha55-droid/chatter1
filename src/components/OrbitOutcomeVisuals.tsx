import type {CSSProperties} from 'react';
import {dicePose,midnightAngle,midnightOrder,outcomeDuration,outcomeLabel,solarAngle,solarMultipliers,type OutcomeGame} from './orbitOutcomeGeometry';

type RoundVisual={id:string;values:number[]};
const vars=(v:Record<string,string|number>):CSSProperties=>v as CSSProperties;
const polar=(i:number,count:number,radius:number)=>({left:(50+radius*Math.sin(i*2*Math.PI/count))+'%',top:(50-radius*Math.cos(i*2*Math.PI/count))+'%'});
const pips:Record<number,number[]>={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
function Die({value,index,animate}:{value:number;index:number;animate:boolean}){
 const [rx,ry]=dicePose(value);
 return <div className={'out-die-well out-die-well-'+index}><div className="out-die-shadow"/><div className={'out-die '+(animate?'out-motion out-die-roll':'')} style={vars({'--rx':rx+'deg','--ry':ry+'deg','--roll-x':(720+rx+(index?360:0))+'deg','--roll-y':(720+ry)+'deg','--delay':index*110+'ms'})}>
 {Array.from({length:6},(_,i)=><div className={'out-die-face out-face-'+(i+1)} key={i}>{Array.from({length:9},(_,j)=><i key={j} className={pips[i+1].includes(j)?'out-pip':''}/>)}</div>)}
 </div></div>
}
function Solar({value,animate}:{value:number|undefined;animate:boolean}){
 const angle=value===undefined?0:solarAngle(value);
 return <div className="out-solar-wrap"><div className="out-solar-frame"><div className="out-solar-rim">
 {Array.from({length:24},(_,i)=><i className="out-rivet" key={i} style={polar(i,24,47)}/>)}
 <div className={'out-solar-disc '+(animate?'out-motion out-solar-spin':'')} style={vars({'--angle':angle+'deg'})}>
 {solarMultipliers.map((v,i)=><b className="out-solar-number" key={i} style={{...polar(i,8,35),transform:'translate(-50%,-50%) rotate('+i*45+'deg)'}}>{v}×</b>)}
 <div className="out-solar-hub"><div className="out-sun"/></div></div></div><div className="out-pointer"/></div></div>
}
const redNumbers=new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
const pocketColor=(v:number)=>v===0?'#176e57':redNumbers.has(v)?'#a32f43':'#242731';
const midnightGradient='conic-gradient(from '+(-180/37)+'deg,'+midnightOrder.map((n,i)=>pocketColor(n)+' '+(i*360/37)+'deg '+((i+1)*360/37)+'deg').join(',')+')';
function Midnight({value,animate}:{value:number|undefined;animate:boolean}){
 const angle=value===undefined?0:midnightAngle(value);
 return <div className="out-midnight-wrap"><div className="out-roulette-frame">
 <div className="out-roulette-track"><div className={'out-roulette-disc '+(animate?'out-motion out-roulette-spin':'')} style={vars({'--angle':angle+'deg',background:midnightGradient})}>
 {midnightOrder.map((n,i)=><b className="out-pocket-number" key={n} style={{...polar(i,37,43),transform:'translate(-50%,-50%) rotate('+i*360/37+'deg)'}}>{n}</b>)}
 <div className="out-roulette-inner"><div className="out-spindle"/></div></div>
 {value!==undefined&&<div className={'out-ball-track '+(animate?'out-motion out-ball-spin':'')}><i className="out-ball"/></div>}
 </div><div className="out-roulette-marker"/></div></div>
}
export function OrbitOutcomeVisuals({game,round,busy,low}:{game:OutcomeGame;round:RoundVisual|null;busy:boolean;low:boolean}){
 const animate=Boolean(round)&&!low;
 const values=round?.values??[];
 const confirmed=Boolean(round)&&!busy;
 const detail=confirmed?outcomeLabel(game,values):'';
 const title=game==='dice'?'Lucky Summit':game==='wheel'?'Solar Wheel':'Midnight Zero';
 return <div className={'out-visual out-theme-'+game} aria-label={title+' result animation'} style={vars({'--duration':outcomeDuration(game)+'ms'})}>
 <style>{visualCSS}</style>
 <div className="out-motion-area" key={round?.id??'waiting'} aria-hidden="true">
 {game==='dice'?<div className="out-dice-table"><div className="out-felt-circle"/><div className="out-dice-row"><Die value={values[0]??1} index={0} animate={animate}/><Die value={values[1]??2} index={1} animate={animate}/></div></div>:game==='wheel'?<Solar value={values[0]} animate={animate}/>:<Midnight value={values[0]} animate={animate}/>}
 </div>
 <div className={'out-resultplate '+(confirmed?'out-confirmed':'')} aria-live="polite" aria-atomic="true">
 <span>{confirmed?(game==='dice'?'DICE TOTAL':game==='wheel'?'SECTOR MULTIPLIER':'LANDED NUMBER'):busy?'ROUND IN PROGRESS':'READY FOR NEXT ROUND'}</span>
 <strong>{confirmed?detail:busy?'…':'—'}</strong>
 </div></div>
}
const visualCSS=`
.out-visual{position:relative;width:100%;min-width:0;padding:14px 14px 16px;overflow:hidden;isolation:isolate;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;color:#f6f2e7}
.out-theme-dice{background:radial-gradient(ellipse at 50% 45%,#267c65 0,#0b4137 55%,#061e24 100%)}
.out-theme-wheel{background:radial-gradient(ellipse at 50% 38%,#9c4c17 0,#412148 58%,#1b102e 100%)}
.out-theme-roulette{background:radial-gradient(ellipse at 50% 45%,#423446 0,#181321 60%,#090c19 100%)}
.out-motion-area{width:100%;min-height:250px;display:grid;place-items:center;position:relative}
.out-resultplate{width:min(100%,300px);min-height:65px;padding:7px 14px;border-radius:14px;border:1px solid #e8cf9d46;background:linear-gradient(#ffffff12,#0005);display:grid;place-items:center;gap:1px;box-shadow:0 6px 12px #0003}
.out-resultplate span{font-size:10px;letter-spacing:.12em;font-weight:750;color:#e3d7c5}
.out-resultplate strong{font-size:30px;line-height:1.1;font-variant-numeric:tabular-nums;color:#fff5d9}
.out-confirmed{border-color:#e8cf9d9c;animation:out-reveal .28s ease-out both}
@keyframes out-reveal{from{opacity:.5;transform:translateY(7px)}to{opacity:1;transform:none}}
/* Lucky Summit: physical-looking six-face cubes on a felt surface. */
.out-dice-table{width:min(100%,370px);aspect-ratio:1.48;position:relative;display:grid;place-items:center;perspective:620px}
.out-felt-circle{position:absolute;inset:4% 4% 8%;border-radius:50%;border:2px solid #dfc78885;box-shadow:inset 0 0 0 6px #12392f,inset 0 0 0 7px #d9c3874a,inset 0 0 38px #0003,0 8px 28px #061814;background:repeating-radial-gradient(circle at 50% 40%,#ffffff03 0 1px,transparent 1px 5px),radial-gradient(ellipse,#277a5a,#103d35);transform:rotateX(15deg)}
.out-dice-row{position:relative;display:flex;align-items:center;justify-content:center;gap:clamp(24px,8vw,50px);perspective:620px;padding-bottom:10%}
.out-die-well{--size:clamp(65px,20vw,88px);width:var(--size);height:var(--size);position:relative;perspective:550px}
.out-die-shadow{position:absolute;inset:auto -9% -31%;height:26%;background:#041b13;filter:blur(7px);border-radius:50%;opacity:.75}
.out-die{width:100%;height:100%;position:relative;transform-style:preserve-3d;transform:rotateX(var(--rx)) rotateY(var(--ry))}
.out-die-face{position:absolute;inset:0;border-radius:13%;border:1px solid #d3c8af;box-shadow:inset 0 0 0 2px #fff9,inset 0 -8px 13px #b8a78555;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);padding:10%;gap:6%;background:linear-gradient(135deg,#fffdf6,#ebe4d2 65%,#cfc3a5);backface-visibility:hidden}
.out-face-1{transform:translateZ(calc(var(--size)/2))}
.out-face-2{transform:rotateX(90deg) translateZ(calc(var(--size)/2))}
.out-face-3{transform:rotateY(90deg) translateZ(calc(var(--size)/2))}
.out-face-4{transform:rotateY(-90deg) translateZ(calc(var(--size)/2))}
.out-face-5{transform:rotateX(-90deg) translateZ(calc(var(--size)/2))}
.out-face-6{transform:rotateY(180deg) translateZ(calc(var(--size)/2))}
.out-die-face i{display:block;border-radius:50%}
.out-pip{background:radial-gradient(circle at 35% 35%,#3c5447,#0b241d 70%);box-shadow:inset 1px 2px 2px #0008,0 1px 1px #fff}
.out-face-1 .out-pip{background:radial-gradient(circle at 30% 30%,#b24035,#741b19 70%)}
.out-die-roll{animation:out-tumble calc(var(--duration) - 160ms) cubic-bezier(.17,.72,.37,1) var(--delay) both}
@keyframes out-tumble{0%{transform:translateY(-36px) rotateX(20deg) rotateY(0deg)}35%{transform:translateY(4px) rotateX(360deg) rotateY(245deg)}64%{transform:translateY(-13px) rotateX(530deg) rotateY(515deg)}82%{transform:translateY(1px) rotateX(660deg) rotateY(650deg)}100%{transform:translateY(0) rotateX(var(--roll-x)) rotateY(var(--roll-y))}}
/* Solar: machined brass rim, individual wedges, engraved hub and fixed pointer. */
.out-solar-wrap,.out-midnight-wrap{width:min(100%,300px);aspect-ratio:1;position:relative;display:grid;place-items:center}
.out-solar-frame{width:95%;height:95%;position:relative;border-radius:50%;background:linear-gradient(150deg,#fff3b0,#8c4319 28%,#eeba68 47%,#633419 73%,#e5a64d);box-shadow:0 8px 22px #0e0718,0 1px 0 2px #71472a,inset 0 0 0 3px #fdc86e}
.out-solar-rim{position:absolute;inset:3%;border:2px solid #ffc76b;border-radius:50%;background:radial-gradient(circle,#bd8647,#6d3517 65%,#e8b559 90%);box-shadow:inset 0 0 12px #34180e}
.out-rivet{position:absolute;width:3%;aspect-ratio:1;border-radius:50%;transform:translate(-50%,-50%);background:radial-gradient(circle at 30% 25%,#fff4bf,#c08b3c 45%,#54301b 90%);box-shadow:0 1px 1px #2e1509}
.out-solar-disc{position:absolute;inset:8%;border-radius:50%;border:2px solid #e5b05c;background:repeating-conic-gradient(from -22.5deg,#fff2a9 0 .8deg,transparent .8deg 44.2deg,#e7ac53 44.2deg 45deg),conic-gradient(from -22.5deg,#73354b 0deg 45deg,#247366 45deg 90deg,#73354b 90deg 135deg,#70428f 135deg 180deg,#73354b 180deg 225deg,#b36f28 225deg 270deg,#73354b 270deg 315deg,#70428f 315deg 360deg);box-shadow:inset 0 0 20px #170e28a6,0 0 0 2px #522a19;transform:rotate(var(--angle))}
.out-solar-number{position:absolute;color:#fff7d8;text-shadow:0 1px 4px #100818;font-size:clamp(13px,4vw,18px);font-variant-numeric:tabular-nums;font-weight:900;white-space:nowrap}
.out-solar-hub{position:absolute;inset:36%;display:grid;place-items:center;border:2px solid #ffdc83;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffefab,#c77923 50%,#673416 95%);box-shadow:0 3px 9px #1d1025,inset 0 0 0 2px #77421a}
.out-sun{width:73%;height:73%;background:radial-gradient(circle,#fff8c0 0 35%,#e99a39 36% 51%,transparent 52%),repeating-conic-gradient(#ffe18b 0 14deg,transparent 14deg 30deg);border-radius:50%}
.out-pointer{position:absolute;z-index:2;top:-3%;left:50%;width:12%;height:19%;transform:translateX(-50%);clip-path:polygon(9% 0,91% 0,84% 48%,50% 100%,16% 48%);background:linear-gradient(100deg,#a2591a,#fff1b5 46%,#d88d35 65%,#8e411a);filter:drop-shadow(0 3px 3px #1b0e18)}
.out-solar-spin{animation:out-wheel-spin var(--duration) cubic-bezier(.09,.68,.15,1) both}
@keyframes out-wheel-spin{from{transform:rotate(0deg)}to{transform:rotate(var(--angle))}}
/* Midnight Zero: numbered pockets, independent silver ball and a stepped wood/metal bowl. */
.out-roulette-frame{width:97%;height:97%;position:relative;border-radius:50%;background:repeating-conic-gradient(#3c2030 0 15deg,#432933 15deg 30deg);box-shadow:0 9px 24px #03030a,inset 0 0 0 3px #9d7453,inset 0 0 0 7px #38282e,inset 0 0 0 9px #d2af7d}
.out-roulette-track{position:absolute;inset:8%;border-radius:50%;background:radial-gradient(circle,#21171e 0 68%,#a3845d 69%,#2e2630 71%,#8b6e56 88%,#1c1723 90%);box-shadow:inset 0 0 0 2px #79634d}
.out-roulette-disc{position:absolute;inset:9%;border:2px solid #c4a479;border-radius:50%;box-shadow:0 0 0 2px #4d3437,inset 0 0 15px #0008;transform:rotate(var(--angle))}
.out-pocket-number{position:absolute;font-size:clamp(7px,2.2vw,11px);line-height:1;font-weight:800;color:#fff8e7;text-shadow:0 1px 2px #000;white-space:nowrap;font-variant-numeric:tabular-nums}
.out-roulette-inner{position:absolute;inset:23%;border:2px solid #bda175;border-radius:50%;background:repeating-conic-gradient(#6f4a3d 0 9.73deg,#553740 9.73deg 19.46deg);box-shadow:inset 0 0 16px #140d15,0 0 0 2px #33232e;display:grid;place-items:center}
.out-spindle{width:60%;height:60%;border-radius:50%;background:radial-gradient(circle at 35% 28%,#fff2c8,#b98f64 35%,#534039 60%,#d1a875 78%,#36252d 88%);box-shadow:0 3px 7px #161019}
.out-ball-track{position:absolute;inset:0;transform:rotate(1440deg);z-index:2;pointer-events:none}
.out-ball{position:absolute;top:9%;left:50%;width:6%;aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle at 30% 25%,white,#d9dce1 39%,#818491 70%,#474451 95%);box-shadow:0 2px 5px #000b}
.out-roulette-marker{position:absolute;top:-2%;left:50%;z-index:3;width:7%;height:12%;transform:translateX(-50%);clip-path:polygon(4% 0,96% 0,50% 100%);background:linear-gradient(90deg,#926b43,#f5dfa9,#a17d56)}
.out-roulette-spin{animation:out-wheel-spin var(--duration) cubic-bezier(.12,.66,.14,1) both}
.out-ball-spin{animation:out-ball-orbit var(--duration) cubic-bezier(.1,.65,.2,1) both}
@keyframes out-ball-orbit{0%{transform:rotate(0deg)}100%{transform:rotate(1440deg)}}
.out-ball-spin .out-ball{animation:out-ball-drop var(--duration) ease-out both}
@keyframes out-ball-drop{0%,65%{top:2%}88%{top:10%}100%{top:9%}}
@media(max-width:350px){.out-visual{padding:10px 8px}.out-motion-area{min-height:210px}.out-pocket-number{font-size:7px}}
@media(prefers-reduced-motion:reduce){.out-visual *{animation:none!important;transition:none!important}}
`;
