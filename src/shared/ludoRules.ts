import type { LudoPlayer, LudoRoom } from './types.ts';

export const defaults = {
  entry: 'six' as 'six'|'oneSix'|'any',
  sixBonus: true, captureBonus: false, homeBonus: false, triple: false,
  stars: true, blockade: false, exact: true,
};
export type Rules = typeof defaults;
export function readRules(input?:Partial<Rules>):Rules {
  const result={...defaults};
  if(input?.entry==='oneSix'||input?.entry==='any') result.entry=input.entry;
  for(const key of Object.keys(defaults) as (keyof Rules)[]) {
    if(key!=='entry'&&typeof input?.[key]==='boolean') result[key]=input[key];
  }
  return result;
}
const offset={red:0,green:13,yellow:26,blue:39};
export function safe(square:number,rules?:Rules){
  return square>=0&&(square%13===0 || (square%13===8 && rules?.stars!==false));
}
const square=(p:LudoPlayer,t:number)=>(offset[p.color]+t)%52;
export function destination(step:number,roll:number){
  return step<0?0:Math.min(57,step+roll);
}
function canMove(room:LudoRoom,player:LudoPlayer,step:number,roll:number,r:Rules){
  if(step===57 || (r.exact&&step+roll>57))return false;
  if(step<0 && r.entry!=='any' && roll!==6 && !(r.entry==='oneSix'&&roll===1))return false;
  if(r.blockade){
    for(let i=step+1;i<=Math.min(50,destination(step,roll));i++){
      const cell=square(player,i);
      if(!safe(cell,r)&&room.players.some(p=>p!==player&&p.tokens.filter(t=>t>=0&&t<51&&square(p,t)===cell).length>=2))return false;
    }
  }
  return true;
}
function endTurn(room:LudoRoom,message:string,bonus=false){
  room.dice=null;
  room.movableTokenIndexes=[];
  if(!bonus){
    room.sixes=0;
    room.turnIndex=(room.turnIndex+1)%room.players.length;
  }
  room.statusMessage=message+' '+room.players[room.turnIndex].name+(bonus?' rolls again.':' is next.');
}
export function rollDice(room:LudoRoom,dice:number):LudoRoom {
  if(room.dice!==null||room.winnerId||room.status!=='playing')return room;
  const rules=readRules(room.rules),p=room.players[room.turnIndex];
  const next:LudoRoom={...room,lastRoll:dice,rollId:(room.rollId??0)+1,dice,
    sixes:dice===6?(room.sixes??0)+1:0,updatedAt:Date.now(),
    movableTokenIndexes:p.tokens.flatMap((step,i)=>canMove(room,p,step,dice,rules)?[i]:[]),
    statusMessage:p.name+' rolled '+dice+'. Choose a highlighted piece.'};
  if(rules.triple&&next.sixes===3)endTurn(next,p.name+' rolled three sixes. Third roll forfeited.');
  else if(!next.movableTokenIndexes.length)endTurn(next,p.name+' rolled '+dice+' but had no legal move.');
  return next;
}
export function movePiece(room:LudoRoom,index:number):LudoRoom {
  const roll=room.dice;
  if(!roll||room.winnerId||room.status!=='playing'||!room.movableTokenIndexes.includes(index))return room;
  const rules=readRules(room.rules);
  const players=room.players.map(p=>({...p,tokens:[...p.tokens]}));
  const player=players[room.turnIndex];
  const step=destination(player.tokens[index],roll);
  player.tokens[index]=step;
  const cell=square(player,step);
  let captures=0;
  if(step<51&&!safe(cell,rules)){
    for(const p of players)if(p!==player)p.tokens=p.tokens.map(t=>{
      if(t>=0&&t<51&&square(p,t)===cell){captures++;return -1;}
      return t;
    });
  }
  const next:LudoRoom={...room,players,dice:null,movableTokenIndexes:[],updatedAt:Date.now()};
  if(room.sprint?player.tokens.includes(57):player.tokens.every(t=>t===57)){
    next.winnerId=player.userId;next.statusMessage=player.name+' wins!';
  }else{
    const bonus=(rules.sixBonus&&roll===6)||(rules.captureBonus&&captures>0)||(rules.homeBonus&&step===57);
    endTurn(next,player.name+(captures?' captured '+captures+' piece(s).':step===57?' reached home.':' moved.'),bonus);
  }
  return next;
}
