import crypto from 'node:crypto';
import type {Express,Request,Response} from 'express';
import type {Pool} from 'pg';
import {applyMove,initialPosition,other,resultFor,type Color,type Position,type Result,type Move} from '../src/shared/chessRules.ts';
type User={id:string;name:string;isSuspended?:boolean;blockedUserIds?:string[]};
type Player={id:string;name:string;color:Color};
type Chat={id:string;color:Color;text:string;at:number};
type Room={players:Player[];position:Position;result:Result|null;version:number;ply:number;draw:Color|null;chat:Chat[]};
type Presence={seen:number;voice:boolean};
type Signal={from:Color;desc:{type:'offer'|'answer';sdp:string};expires:number};
class ChessError extends Error{}
const roomCode=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{12}$/.test(v.toLowerCase())?v.toLowerCase():null;
const fresh=(u:User):Room=>({players:[{id:u.id,name:u.name,color:'w'}],position:initialPosition(),result:null,version:1,ply:0,draw:null,chat:[]});
export async function mountChess(app:Express,pool:Pool,auth:(req:Request)=>{userId:string}|null,user:(id:string)=>User|undefined,limit:(req:Request,res:Response,key:string,n:number,ms:number)=>boolean){
 await pool.query('CREATE TABLE IF NOT EXISTS chatter_chess_rooms(code text PRIMARY KEY,state jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now())');
 const presence=new Map<string,Presence>(),signals=new Map<string,Signal[]>();
 const key=(code:string,color:Color)=>code+':'+color;
 const clean=()=>{const now=Date.now();for(const [k,p] of presence)if(now-p.seen>45000)presence.delete(k);for(const [k,v] of signals){const live=v.filter(x=>x.expires>now);if(live.length)signals.set(k,live);else signals.delete(k)}};
 function allowed(a:User,b:User){return !a.isSuspended&&!b.isSuspended&&!(a.blockedUserIds??[]).includes(b.id)&&!(b.blockedUserIds??[]).includes(a.id)}
 app.post('/api/games/chess',async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  const claims=auth(req),me=claims?user(claims.userId):undefined;
  if(!me||!/^Bearer /i.test(req.get('Authorization')??''))return res.sendStatus(401);
  const b=req.body??{},cmd=b.cmd;
  if(!['create','join','pulse','move','chat','voice','rtc','resign','draw','leave'].includes(cmd))return res.status(400).json({error:'Invalid chess action.'});
  if(!limit(req,res,'chess:'+me.id,240,60000))return;
  if(cmd==='create'&&!limit(req,res,'chess-create:'+me.id,5,600000))return;
  clean();let code=roomCode(b.code);const db=await pool.connect().catch(()=>null);if(!db)return res.sendStatus(503);
  try{
   await db.query('BEGIN');
   let room:Room,changed=false;
   if(cmd==='create'){
    await db.query("DELETE FROM chatter_chess_rooms WHERE updated_at<now()-interval '7 days'");
    code=crypto.randomBytes(6).toString('hex');room=fresh(me);
    await db.query('INSERT INTO chatter_chess_rooms(code,state) VALUES($1,$2)',[code,room]);
   }else{
    if(!code)throw new ChessError('Enter a valid 12-character room code.');
    const row=(await db.query("SELECT state FROM chatter_chess_rooms WHERE code=$1 AND updated_at>=now()-interval '7 days' FOR UPDATE",[code])).rows[0];
    if(!row)throw new ChessError('Room not found or expired.');
    room=row.state as Room;
   }
   if(!code)throw new ChessError('Room unavailable.');
   const matchCode=code;
   let seat=room.players.find(p=>p.id===me.id);
   const candidate=room.players.find(p=>p.id!==me.id);
   if(candidate){const opponent=user(candidate.id);if(!opponent||!allowed(me,opponent))throw new ChessError('This match is unavailable.')}
   if(cmd==='join'&&!seat){
    if(room.players.length!==1||room.result)throw new ChessError('Room is full or finished.');
    seat={id:me.id,name:me.name,color:'b'};room.players.push(seat);changed=true;
   }
   if(!seat)throw new ChessError('You are not a player in this match.');
   const color=seat.color,k=key(code,color),opp=key(code,other(color)),now=Date.now();
   const current=presence.get(k)??{seen:now,voice:false};
   const peer=presence.get(opp);
   current.seen=now;
   if(cmd==='join'||cmd==='leave')current.voice=false;
   if(cmd==='voice'){if(typeof b.enabled!=='boolean')throw new ChessError('Invalid voice setting.');current.voice=b.enabled;}
   if(cmd==='pulse'&&b.voice===false)current.voice=false;
   if(cmd==='rtc'){
    const desc=b.desc;
    if(room.players.length!==2||!current.voice||!peer?.voice||now-peer.seen>18000||b.to!==other(color)||!['offer','answer'].includes(desc?.type)||typeof desc.sdp!=='string'||desc.sdp.length>32000)throw new ChessError('Voice is unavailable.');
    const queue=signals.get(opp)??[];signals.set(opp,[...queue,{from:color,desc:{type:desc.type,sdp:desc.sdp},expires:now+25000}].slice(-8));
   }
   if(cmd==='move'){
    if(room.players.length!==2||room.result||room.position.turn!==color||b.ply!==room.ply)throw new ChessError('Wait for your turn or refresh the board.');
    if(!Number.isInteger(b.from)||!Number.isInteger(b.to)||b.from<0||b.from>=64||b.to<0||b.to>=64||b.promotion!==undefined&&!['q','r','b','n'].includes(b.promotion))throw new ChessError('Invalid move.');
    const move:Move={from:b.from,to:b.to,...(b.promotion?{promotion:b.promotion}:{})};const next=applyMove(room.position,move);
    if(!next)throw new ChessError('That move is not legal.');
    room.position=next;room.ply++;room.result=resultFor(next);room.draw=null;changed=true;
   }
   if(cmd==='resign'){if(room.players.length!==2||room.result)throw new ChessError('No active game.');room.result={winner:other(color),reason:'resigned'};room.draw=null;changed=true;}
   if(cmd==='draw'){if(room.players.length!==2||room.result)throw new ChessError('No active game.');if(room.draw===other(color)){room.result={winner:null,reason:'draw-agreed'};room.draw=null;}else room.draw=color;changed=true;}
   if(cmd==='chat'){
    if(room.players.length!==2)throw new ChessError('Wait for your opponent.');
    const text:string=typeof b.text==='string'?b.text.trim():'';
    if(!text||text.length>240||Array.from(text).some(ch=>ch.charCodeAt(0)<32&&ch.charCodeAt(0)!==10))throw new ChessError('Enter up to 240 characters.');
    const last=room.chat.slice().reverse().find(m=>m.color===color);
    if(last&&now-last.at<900)throw new ChessError('Wait before sending another message.');
    room.chat=[...room.chat,{id:crypto.randomUUID(),color,text,at:now}].slice(-60);changed=true;
   }
   if(changed){room.version++;await db.query('UPDATE chatter_chess_rooms SET state=$1,updated_at=now() WHERE code=$2',[room,code])}
   // Presence and signaling are ephemeral, never persisted with the match.
   await db.query('COMMIT');
   presence.set(k,current);
   if(!current.voice)signals.delete(k);
   const incoming=cmd==='leave'?[]:(signals.get(k)??[]).filter(s=>s.expires>now).map(({from,desc})=>({from,desc}));signals.delete(k);
   return res.json({code,me:color,version:room.version,ply:room.ply,position:{...room.position,history:{}},result:room.result,draw:room.draw,chat:room.chat,signals:incoming,players:room.players.map(p=>{const pr=presence.get(key(matchCode,p.color));return {name:p.name,color:p.color,online:Boolean(pr&&now-pr.seen<18000),voice:Boolean(pr?.voice&&now-pr.seen<18000)}})});
  }catch(e){await db.query('ROLLBACK').catch(()=>{});return res.status(e instanceof ChessError?400:503).json({error:e instanceof ChessError?e.message:'Chess unavailable. Try again.'});}
  finally{db.release();}
 });
}
