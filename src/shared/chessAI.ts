// Original bounded chess search. No cloud API, player data, wagers or network calls.
import {applyMove,colorOf,inCheck,legalMoves,resultFor,type Color,type Move,type Position} from './chessRules.ts';
export type Difficulty='easy'|'medium'|'hard';
const worth:Record<string,number>={p:100,n:320,b:335,r:500,q:950,k:0};
const MATE=100000;
const value=(p:string|null)=>p?worth[p.toLowerCase()]??0:0;
function evaluate(p:Position,side:Color){
 let score=0;
 for(let i=0;i<64;i++){
  const piece=p.board[i];if(!piece)continue;
  const c=colorOf(piece),type=piece.toLowerCase(),r=Math.floor(i/8),f=i%8,central=7-Math.abs(r-3.5)-Math.abs(f-3.5),advance=c==='w'?6-r:r-1;
  let n=value(piece);
  if(type==='p')n+=Math.max(0,advance)*9+central*4;
  if(type==='n'||type==='b')n+=central*8;
  if(type==='r')n+=central*2+Math.max(0,advance)*2;
  if(type==='q')n+=central*2;
  if(type==='k'){
   // Shelter the king while there is substantial material left.
   const heavy=p.board.filter(x=>x&&'rq'.includes(x.toLowerCase())).length;
   n+=heavy>=3?(central*-4+(f===6||f===2?18:0)):central*5;
  }
  score+=(c===side?1:-1)*n;
 }
 return score
}
function order(p:Position,m:Move){return value(p.board[m.to])*10-value(p.board[m.from])+(m.promotion?(worth[m.promotion]??0)*8:0)+(m.to===p.ep&&p.board[m.from]?.toLowerCase()==='p'?900:0)}
function ranked(p:Position){return legalMoves(p).sort((a,b)=>order(p,b)-order(p,a))}
const expired=Symbol('search budget');
export function chooseChessMove(p:Position,difficulty:Difficulty='medium',options:{budgetMs?:number;random?:()=>number}={}):Move|null{
 if(resultFor(p))return null;
 const root=ranked(p);if(!root.length)return null;
 const side=p.turn,depth=difficulty==='hard'?4:difficulty==='medium'?2:1;
 const end=performance.now()+(options.budgetMs??(difficulty==='hard'?850:difficulty==='medium'?320:120));
 const check=()=>{if(performance.now()>=end)throw expired};
 function search(pos:Position,d:number,alpha:number,beta:number,ply:number):number{
  check();
  const result=resultFor(pos);if(result)return result.winner===null?0:result.winner===side?MATE-ply:-MATE+ply;
  if(d<=0)return evaluate(pos,side)+(inCheck(pos)?pos.turn===side?-25:25:0);
  const maximizing=pos.turn===side;let best=maximizing?-Infinity:Infinity;
  for(const move of ranked(pos)){
   check();const next=applyMove(pos,move);if(!next)continue;
   const s=search(next,d-1,alpha,beta,ply+1);
   if(maximizing){best=Math.max(best,s);alpha=Math.max(alpha,best)}else {best=Math.min(best,s);beta=Math.min(beta,best)}
   if(beta<=alpha)break;
  }
  return Number.isFinite(best)?best:evaluate(pos,side)
 }
 let best=root[0],completed:{move:Move;score:number}[]=[];
 // Complete shallow depths first. A timed-out deeper pass never replaces a complete result.
 for(let d=1;d<=depth;d++){
  const pass:{move:Move;score:number}[]=[];
  try{
   for(const move of root){check();const next=applyMove(p,move);if(next)pass.push({move,score:search(next,d-1,-Infinity,Infinity,1)})}
   pass.sort((a,b)=>b.score-a.score);if(pass.length){completed=pass;best=pass[0].move;root.sort((a,b)=>a===best?-1:b===best?1:0)}
   if(pass[0]?.score>=MATE-10)break;
  }catch(e){if(e!==expired)throw e;break}
 }
 if(difficulty==='easy'&&completed.length&&completed[0].score<MATE-10){
  // Easy mode samples a few plausible moves rather than always playing the top evaluation.
  const pool=completed.filter(x=>x.score>=completed[0].score-130).slice(0,5);
  if(pool.length)best=pool[Math.min(pool.length-1,Math.floor((options.random??Math.random)()*pool.length))].move
 }
 return best
}
