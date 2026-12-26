import assert from 'node:assert/strict';
import {mountChess} from '../server/chess.ts';
const rows=new Map();let handler;
const app={post(path,fn){assert.equal(path,'/api/games/chess');handler=fn}};
const db={async query(sql,args=[]){
 if(sql.startsWith('INSERT INTO chatter_chess_rooms'))rows.set(args[0],structuredClone(args[1]));
 if(sql.startsWith('SELECT state FROM chatter_chess_rooms'))return {rows:rows.has(args[0])?[{state:structuredClone(rows.get(args[0]))}]:[]};
 if(sql.startsWith('UPDATE chatter_chess_rooms'))rows.set(args[1],structuredClone(args[0]));
 return {rows:[]}
},release(){}};
const pool={query:db.query,connect:async()=>db};
const users=new Map(['alice','bob','eve'].map(id=>[id,{id,name:id,blockedUserIds:[]}]));
await mountChess(app,pool,req=>req.uid?{userId:req.uid}:null,id=>users.get(id),()=>true);
async function call(uid,body){let status=200,value;const req={uid,body,get:k=>k==='Authorization'&&uid?'Bearer token':undefined};const res={setHeader(){},status(n){status=n;return this},json(v){value=v;return this},sendStatus(n){status=n;return this}};await handler(req,res);return {status,value}}
const {value:room}=await call('alice',{cmd:'create'});const code=room.code;assert.equal(room.me,'w');assert.equal(room.players.length,1);assert.equal((await call(null,{cmd:'create'})).status,401);
const at=(uid,cmd,extra={})=>call(uid,{cmd,code,...extra});
assert.equal((await at('eve','pulse')).status,400);users.get('alice').blockedUserIds=['eve'];assert.equal((await at('eve','join')).status,400);
const joined=await at('bob','join');assert.equal(joined.value.me,'b');assert.equal(joined.value.players.length,2);
assert.equal((await at('eve','join')).status,400);assert.equal((await at('eve','chat',{text:'unauthorized'})).status,400);
assert.equal((await at('bob','move',{from:12,to:28,ply:0})).status,400);
let played=await at('alice','move',{from:52,to:36,ply:0});assert.equal(played.value.ply,1);assert.equal(played.value.position.board[36],'P');
assert.equal((await at('bob','move',{from:12,to:28,ply:0})).status,400);
played=await at('bob','move',{from:12,to:28,ply:1});assert.equal(played.value.position.board[28],'p');
assert.equal((await at('alice','chat',{text:'Good game!'})).status,200);assert.equal((await at('bob','pulse')).value.chat[0].text,'Good game!');
assert.equal((await at('alice','rtc',{to:'b',desc:{type:'offer',sdp:'test'}})).status,400);
await at('alice','voice',{enabled:true});await at('bob','voice',{enabled:true});
assert.equal((await at('alice','rtc',{to:'b',desc:{type:'offer',sdp:'test'}})).status,200);
const signal=(await at('bob','pulse')).value.signals;assert.equal(signal[0].from,'w');assert.equal(signal[0].desc.sdp,'test');assert.ok(!JSON.stringify(rows.get(code)).includes('"sdp"'));assert.equal((await at('bob','pulse')).value.signals.length,0);
assert.equal((await at('alice','draw')).value.draw,'w');assert.deepEqual((await at('bob','draw')).value.result,{winner:null,reason:'draw-agreed'});
assert.equal((await at('alice','move',{from:62,to:45,ply:2})).status,400);
console.log('Authenticated room, isolation, block enforcement, two players, authoritative moves, private chat, voice signaling, draw and finished-game lock PASS');
