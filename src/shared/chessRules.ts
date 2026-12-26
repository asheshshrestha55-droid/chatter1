export type Color='w'|'b';
export type Promotion='q'|'r'|'b'|'n';
export type Move={from:number;to:number;promotion?:Promotion};
export type Position={board:(string|null)[];turn:Color;castling:string;ep:number|null;halfmove:number;fullmove:number;history:Record<string,number>;lastMove:Move|null};
export type Result={winner:Color|null;reason:'checkmate'|'stalemate'|'repetition'|'fifty-move'|'insufficient'|'resigned'|'draw-agreed'|'abandoned'};
export const other=(c:Color):Color=>c==='w'?'b':'w';
export const colorOf=(p:string):Color=>p===p.toUpperCase()?'w':'b';
const valid=(r:number,c:number)=>r>=0&&r<8&&c>=0&&c<8;
const idx=(r:number,c:number)=>r*8+c;
const directions=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
const knights=[[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
export const squareName=(s:number)=>'abcdefgh'[s%8]+(8-Math.floor(s/8));
export function fromFen(fen:string):Position{
 const [layout,turn,castling,ep,half,full]=fen.split(' ');
 const board:(string|null)[]=[];
 for(const ch of layout){if(ch==='/')continue;if(/^[1-8]$/.test(ch))board.push(...Array(Number(ch)).fill(null));else board.push(ch)}
 if(board.length!==64)throw Error('Invalid board');
 const pos:Position={board,turn:turn==='b'?'b':'w',castling:castling==='-'?'':castling,ep:ep==='-'?null:idx(8-Number(ep[1]),'abcdefgh'.indexOf(ep[0])),halfmove:Number(half)||0,fullmove:Number(full)||1,history:{},lastMove:null};
 pos.history[positionKey(pos)]=1;return pos;
}
export const initialPosition=()=>fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
function attacked(p:Position,s:number,by:Color):boolean{
 const row=Math.floor(s/8),col=s%8,board=p.board;
 const pawnRow=row+(by==='w'?1:-1),pawn=by==='w'?'P':'p';
 for(const c of [col-1,col+1])if(valid(pawnRow,c)&&board[idx(pawnRow,c)]===pawn)return true;
 const knight=by==='w'?'N':'n';
 for(const [dr,dc] of knights)if(valid(row+dr,col+dc)&&board[idx(row+dr,col+dc)]===knight)return true;
 for(let i=0;i<directions.length;i++){
  const [dr,dc]=directions[i];for(let k=1;valid(row+dr*k,col+dc*k);k++){
   const piece=board[idx(row+dr*k,col+dc*k)];if(!piece)continue;
   if(colorOf(piece)===by){const t=piece.toLowerCase();if(t==='q'||(i<4?t==='r':t==='b')||(k===1&&t==='k'))return true;}break;
  }
 }
 return false
}
export function inCheck(p:Position,c:Color=p.turn){const k=p.board.indexOf(c==='w'?'K':'k');return k<0||attacked(p,k,other(c))}
function pseudo(p:Position,from:number):Move[]{
 const piece=p.board[from];if(!piece||colorOf(piece)!==p.turn)return [];
 const type=piece.toLowerCase(),c=p.turn,r=Math.floor(from/8),f=from%8,b=p.board,ret:Move[]=[];
 const add=(to:number)=>{if(type==='p'&&Math.floor(to/8)===(c==='w'?0:7))for(const promotion of ['q','r','b','n'] as const)ret.push({from,to,promotion});else ret.push({from,to})};
 const target=(row:number,col:number)=>{if(!valid(row,col))return false;const to=idx(row,col),v=b[to];if(v&&(colorOf(v)===c||v.toLowerCase()==='k'))return false;add(to);return !v};
 if(type==='p'){
  const d=c==='w'?-1:1;
  if(valid(r+d,f)&&!b[idx(r+d,f)]){add(idx(r+d,f));if(r===(c==='w'?6:1)&&!b[idx(r+2*d,f)])add(idx(r+2*d,f))}
  for(const dc of [-1,1])if(valid(r+d,f+dc)){const to=idx(r+d,f+dc),v=b[to];if(v&&colorOf(v)!==c&&v.toLowerCase()!=='k'||to===p.ep&&!v&&b[idx(r,f+dc)]===(c==='w'?'p':'P'))add(to)}
 }else if(type==='n'){for(const [dr,dc] of knights)target(r+dr,f+dc)}
 else if(type==='k'){
  for(const [dr,dc] of directions)target(r+dr,f+dc);
  const home=c==='w'?60:4,rook=c==='w'?'R':'r',k=c==='w'?'K':'k',q=c==='w'?'Q':'q';
  if(from===home&&!inCheck(p,c)){
   if(p.castling.includes(k)&&b[home+3]===rook&&!b[home+1]&&!b[home+2]&&!attacked(p,home+1,other(c))&&!attacked(p,home+2,other(c)))add(home+2);
   if(p.castling.includes(q)&&b[home-4]===rook&&!b[home-1]&&!b[home-2]&&!b[home-3]&&!attacked(p,home-1,other(c))&&!attacked(p,home-2,other(c)))add(home-2);
  }
 }else{
  const ds=type==='b'?directions.slice(4):type==='r'?directions.slice(0,4):directions;
  for(const [dr,dc] of ds)for(let k=1;valid(r+dr*k,f+dc*k);k++)if(!target(r+dr*k,f+dc*k))break;
 }
 return ret
}
function raw(p:Position,m:Move):Position{
 const board=p.board.slice(),piece=board[m.from]!,captured=board[m.to],type=piece.toLowerCase(),c=p.turn;let capture=Boolean(captured),castling=p.castling,ep:number|null=null;
 board[m.from]=null;board[m.to]=m.promotion?(c==='w'?m.promotion.toUpperCase():m.promotion):piece;
 if(type==='p'){
  if(m.to===p.ep&&!captured&&m.to%8!==m.from%8){board[m.to+(c==='w'?8:-8)]=null;capture=true}
  if(Math.abs(m.to-m.from)===16)ep=(m.to+m.from)/2;
 }
 if(type==='k'){
  castling=castling.replace(c==='w'?/[KQ]/g:/[kq]/g,'');
  if(Math.abs(m.to-m.from)===2){const side=m.to>m.from?1:-1,rf=m.from+(side===1?3:-4),rt=m.from+side;board[rt]=board[rf];board[rf]=null}
 }
 for(const [s,right] of [[0,'q'],[7,'k'],[56,'Q'],[63,'K']] as const)if(m.from===s||m.to===s)castling=castling.replace(right,'');
 return {...p,board,turn:other(c),castling,ep,halfmove:type==='p'||capture?0:p.halfmove+1,fullmove:p.fullmove+(c==='b'?1:0),lastMove:m}
}
export function legalMoves(p:Position,from?:number):Move[]{
 const list:Move[]=[];for(let i=0;i<64;i++)if(from===undefined||from===i)for(const m of pseudo(p,i))if(!inCheck(raw(p,m),p.turn))list.push(m);return list
}
export function positionKey(p:Position){
 const ep=p.ep!==null&&legalMoves(p).some(m=>m.to===p.ep&&p.board[m.from]?.toLowerCase()==='p'&&m.from%8!==m.to%8)?p.ep:'-';
 return p.board.map(v=>v??'.').join('')+' '+p.turn+' '+p.castling+' '+ep
}
export function applyMove(p:Position,move:Move):Position|null{
 const m=legalMoves(p,move.from).find(v=>v.to===move.to&&v.promotion===move.promotion);if(!m)return null;
 const next=raw(p,m),key=positionKey(next);next.history={...p.history,[key]:(p.history[key]??0)+1};return next
}
export function resultFor(p:Position):Result|null{
 if(!legalMoves(p).length)return inCheck(p)?{winner:other(p.turn),reason:'checkmate'}:{winner:null,reason:'stalemate'};
 if(p.halfmove>=100)return {winner:null,reason:'fifty-move'};
 if((p.history[positionKey(p)]??0)>=3)return {winner:null,reason:'repetition'};
 const nonKings=p.board.flatMap((v,i)=>v&&v.toLowerCase()!=='k'?[{v:v.toLowerCase(),i}]:[]);
 if(!nonKings.length||(nonKings.length===1&&['b','n'].includes(nonKings[0].v))||nonKings.every(x=>x.v==='b')&&nonKings.every(x=>(Math.floor(x.i/8)+x.i%8)%2===(Math.floor(nonKings[0].i/8)+nonKings[0].i%8)%2))return {winner:null,reason:'insufficient'};
 return null
}
