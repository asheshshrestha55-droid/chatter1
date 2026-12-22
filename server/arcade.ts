import type {Pool} from 'pg';
import type {Express,Request,Response} from 'express';
import crypto from 'node:crypto';

export async function initArcade(pool:Pool){
  await pool.query(`CREATE TABLE IF NOT EXISTS arcade_accounts(
    id serial PRIMARY KEY, parent int REFERENCES arcade_accounts(id), username text UNIQUE NOT NULL,
    role text NOT NULL CHECK(role IN ('super','store','player')), password_hash text,
    enabled boolean NOT NULL DEFAULT true, balance int NOT NULL DEFAULT 0 CHECK(balance>=0),
    revision int NOT NULL DEFAULT 0, session_digest text, expires timestamptz,
    created timestamptz DEFAULT now(), last_spin jsonb);
    INSERT INTO arcade_accounts(id,username,role) VALUES(0,'super','super') ON CONFLICT DO NOTHING;
    CREATE INDEX IF NOT EXISTS arcade_parent ON arcade_accounts(parent);
    CREATE TABLE IF NOT EXISTS arcade_events(
      id bigserial PRIMARY KEY, actor int REFERENCES arcade_accounts(id), target int REFERENCES arcade_accounts(id),
      kind text NOT NULL, amount int NOT NULL, balance int NOT NULL, actor_balance int NOT NULL,
      created timestamptz DEFAULT now(), spin jsonb);
    CREATE INDEX IF NOT EXISTS arcade_target ON arcade_events(target,id DESC);
    ALTER TABLE arcade_accounts ADD COLUMN IF NOT EXISTS prize_pool int NOT NULL DEFAULT 0 CHECK(prize_pool>=0);
    ALTER TABLE arcade_accounts ADD COLUMN IF NOT EXISTS last_wheel date;
    ALTER TABLE arcade_accounts ADD COLUMN IF NOT EXISTS daily_limit int NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS seen_at timestamptz, ADD COLUMN IF NOT EXISTS preferences jsonb DEFAULT '{}';
    CREATE INDEX IF NOT EXISTS arcade_event_date ON arcade_events(created,target);
    CREATE TABLE IF NOT EXISTS arcade_checkpoints(day date PRIMARY KEY, saved timestamptz DEFAULT now(), accounts jsonb, rooms jsonb, event_id bigint);
    CREATE TABLE IF NOT EXISTS arcade_event_copy (LIKE arcade_events INCLUDING INDEXES);
    CREATE TABLE IF NOT EXISTS orbit_reports(id bigserial PRIMARY KEY,created timestamptz DEFAULT now(),reporter int,subject int,room text,reason text);
    CREATE TABLE IF NOT EXISTS orbit_scores(player int REFERENCES arcade_accounts(id), week date, game text, score int, PRIMARY KEY(player,week,game));
    CREATE TABLE IF NOT EXISTS orbit_clubs(code text PRIMARY KEY,name text,owner int REFERENCES arcade_accounts(id));
    ALTER TABLE arcade_accounts ADD COLUMN IF NOT EXISTS club text REFERENCES orbit_clubs(code);
    CREATE TABLE IF NOT EXISTS arcade_tables(room text PRIMARY KEY,state jsonb NOT NULL);
    CREATE INDEX IF NOT EXISTS arcade_actor ON arcade_events(actor,id DESC)`);
}
export async function checkpoint(pool:Pool){
  await pool.query(`WITH saved AS (
    INSERT INTO arcade_checkpoints(day,accounts,rooms,event_id)
    SELECT (now() AT TIME ZONE 'UTC')::date,
      (SELECT jsonb_agg(to_jsonb(a)-'session_digest'-'expires') FROM arcade_accounts a),
      (SELECT jsonb_agg(jsonb_build_object('room',room,'state',state||'{"seats":[],"shots":[]}'::jsonb)) FROM arcade_tables),
      COALESCE((SELECT max(id) FROM arcade_events),0)
    ON CONFLICT DO NOTHING RETURNING event_id)
    INSERT INTO arcade_event_copy SELECT e.* FROM arcade_events e JOIN saved ON e.id<=saved.event_id
      WHERE NOT EXISTS (SELECT 1 FROM arcade_event_copy c WHERE c.id=e.id) ON CONFLICT DO NOTHING`);
  await pool.query("DELETE FROM arcade_checkpoints WHERE day<(now() AT TIME ZONE 'UTC')::date-13");
}
const digest=(s:string)=>crypto.createHash('sha256').update(s).digest('hex');
const fields='id,username,role,parent,balance,revision,enabled,created';
class Invalid extends Error {}
export function mountArcade(app:Express,pool:Pool,hash:(s:string)=>string,verify:(s:string,h:string)=>boolean,limit:(req:Request,res:Response,key:string,n:number)=>boolean){
  const native=(req:Request)=>req.get('X-Orbit-Native')==='1'&&['https://localhost','capacitor://localhost'].includes(req.get('Origin')??'');
  const bearer=(req:Request)=>req.get('Authorization')?.match(/^Orbit ([0-9a-f]{64})$/)?.[1];
  const tables=['reef','shark','marlin','koi'];
  const peers=new Map<string,Map<number,Response>>();
  type Seat={voice?:boolean;id:number;name:string;slot:number;seen:number;last:number};
  type Sea={message?:{name:string;text:string;at:number};freezeUntil?:number;frozenMs?:number;seats:Seat[];version:number;fish:{life:number;hp:number;spawn:number;pot?:number}[];shots:{id:string;name:string;slot:number;when:number;index:number;win:number}[]};
  const life=()=>({life:0,hp:1,spawn:0});
  const fresh=():Sea=>({version:0,seats:[],fish:Array.from({length:9},(_,i)=>({...life(),hp:i===8?16:1})),shots:[]});
  const viewers=new Map<string,Set<(sea:Sea)=>void>>();
  const snapshot=(sea:Sea,id:number)=>({now:Date.now(),message:sea.message,freezeUntil:sea.freezeUntil,frozenMs:sea.frozenMs,version:sea.version,fish:sea.fish,shots:sea.shots,
    seats:sea.seats.filter(s=>Date.now()-s.seen<24000).map(s=>({voice:s.voice,slot:s.slot,name:s.name,mine:s.id===id}))});
  app.get('/api/arcade/player/live/:room',async(req,res)=>{
    const room=req.params.room;
    const secret=native(req)?bearer(req):req.headers.cookie?.match(/(?:^|;\s*)__Secure-orbit_player=([a-f0-9]{64})(?:;|$)/)?.[1];
    if(!secret||!/^(reef|shark|marlin|koi)-(?:[123]|[a-f0-9]{12})$/.test(room))return res.sendStatus(403);
    let id=-1,checking=false,closed=false;
    const watchers=viewers.get(room)??new Set<(sea:Sea)=>void>();
    viewers.set(room,watchers);
    const push=(state:Sea)=>{
      if(closed)return;
      const view=snapshot(state,id);
      if(!view.seats.some(s=>s.mine)){res.end();return;}
      res.write('data: '+JSON.stringify(view)+'\n\n');
    };
    async function check(){
      if(checking||closed)return;
      checking=true;
      try{
        const result=await pool.query(`SELECT p.id,t.state FROM arcade_accounts p JOIN arcade_accounts s ON p.parent=s.id
          JOIN arcade_tables t ON t.room=$1 WHERE p.enabled AND s.enabled AND p.role='player' AND p.session_digest=$2 AND p.expires>now()`,[room,digest(secret!)]);
        const row=result.rows[0];
        if(closed)return;
        if(!row||!snapshot(row.state,row.id).seats.some(s=>s.mine)){res.status(403).end();return;}
        if(id<0){
          id=row.id;
          if(!peers.has(room))peers.set(room,new Map());
          peers.get(room)?.set(id,res);
          res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});
          res.flushHeaders();watchers.add(push);
        }
        push(row.state);
      }catch{res.end()}finally{checking=false}
    }
    const timer=setInterval(check,7000);
    res.on('close',()=>{closed=true;clearInterval(timer);watchers.delete(push);if(peers.get(room)?.get(id)===res)peers.get(room)?.delete(id);if(!watchers.size){viewers.delete(room);peers.delete(room)}});
    await check();
  });
  // The existing /api/slots-admin middleware authenticates the owner before this route.
  app.post('/api/slots-admin/console',(req,res)=>run(req,res,'super','console'));
  app.post('/api/arcade/:role/:op',(req,res)=>{
    const {role,op}=req.params;
    if(role!=='store'&&role!=='player')return res.sendStatus(403);
    return run(req,res,role,op);
  });
  async function run(req:Request,res:Response,role:string,op:string){
    res.setHeader('Cache-Control','no-store');
    if(req.get('X-Slots-Admin')!=='1')return res.sendStatus(403);
    const b=req.body??{};
    const name='__Secure-orbit_'+role;
    const opts={secure:true,httpOnly:true,sameSite:'strict' as const,path:'/api/arcade/'+role};
    const key=role==='player'&&native(req)?bearer(req):req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);
    const session=digest(key||'');
    const user=typeof b.username==='string'?b.username.trim().toLowerCase():'';
    const validPassword=typeof b.password==='string'&&b.password.length>=8&&b.password.length<=128;
    const db=await pool.connect().catch(()=>null);
    if(!db)return res.sendStatus(503);
    try{
      const one=async(sql:string,args:unknown[]=[])=>(await db.query(sql,args)).rows[0];
      if(op==='login'){
        if(!limit(req,res,'arcade-login',12))return;
        const row=await one('SELECT * FROM arcade_accounts WHERE username=$1 AND role=$2 AND enabled',[user,role]);
        if(!validPassword||!row||!verify(b.password,row.password_hash))return res.sendStatus(401);
        const secret=crypto.randomBytes(32).toString('hex');
        const ok=await one(`UPDATE arcade_accounts SET session_digest=$1,expires=now()+interval '8 hours'
          WHERE id=$2 AND enabled AND password_hash=$3 AND EXISTS(SELECT 1 FROM arcade_accounts WHERE id=$4 AND enabled) RETURNING id`,[digest(secret),row.id,row.password_hash,row.parent]);
        if(!ok)return res.sendStatus(401);
        if(role==='player'&&native(req))return res.json({session:secret});
        res.cookie(name,secret,{...opts,maxAge:28800000});
        return res.sendStatus(204);
      }
      if(op==='logout'){
        await db.query('UPDATE arcade_accounts SET session_digest=NULL WHERE session_digest=$1 AND role=$2',[session,role]);
        res.clearCookie(name,opts);return res.sendStatus(204);
      }
      if(op!=='console'&&!(['spin','table'].includes(op)&&role==='player'))return res.sendStatus(403);
      const action=op==='table'?'table':op==='spin'?'spin':b.action;
      if(action==='table'&&!limit(req,res,'table',900))return;
      if(action!=='read'&&action!=='table'&&!limit(req,res,'arcade-'+role,role==='player'?120:60))return;
      await db.query('BEGIN');
      const candidate=role==='super'?{id:0}:await one('SELECT id,parent FROM arcade_accounts WHERE role=$1 AND session_digest=$2 AND expires>now()',[role,session]);
      if(!candidate)throw new Invalid('Sign in again');
      const storeRow=role==='player'?await one('SELECT id,prize_pool FROM arcade_accounts WHERE id=$1 AND enabled FOR '+(action==='daily'?'UPDATE':'SHARE'),[candidate.parent]):null;
      if(role==='player'&&!storeRow)throw new Invalid('Sign in again');
      const me=await one('SELECT *,COALESCE(last_wheel=(now() AT TIME ZONE \'UTC\')::date,false) AS claimed FROM arcade_accounts WHERE id=$1 AND enabled AND (id=0 OR (session_digest=$2 AND expires>now())) FOR UPDATE',[candidate.id,session]);
      if(!me)throw new Invalid('Sign in again');
      const done=async(data:unknown)=>{await db.query('COMMIT');return res.json(data);};
      if(role!=='super'&&(!me.seen_at||Date.now()-new Date(me.seen_at).getTime()>20000))await db.query('UPDATE arcade_accounts SET seen_at=now() WHERE id=$1',[me.id]);
      const spent=async()=>Number((await one(`SELECT coalesce(sum(CASE WHEN $2='player' THEN (spin->>'bet')::int ELSE amount END),0) AS total FROM arcade_events
        WHERE created>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AND
        (($2='player' AND target=$1 AND kind='spin') OR ($2='store' AND actor=$1 AND kind='recharge'))`,[me.id,role])).total);
      const checkLimit=async(n:number)=>{
        if(me.daily_limit&&n+await spent()>me.daily_limit)throw new Invalid('Daily limit reached. Resets at 00:00 UTC.');
      };
      if(action==='monitor'&&role==='super'){
        const recent=" FROM arcade_events WHERE created>now()-interval '24 hours' ";
        const alerts=(await db.query("SELECT actor,date_trunc('minute',created) AS minute,count(*) AS changes"+recent+"AND kind IN ('password','enable','disable','create','generate','redeem','recharge') GROUP BY 1,2 HAVING count(*)>=5 ORDER BY 2 DESC LIMIT 40")).rows;
        const activity=(await db.query("SELECT kind,count(*) AS events"+recent+"GROUP BY 1")).rows;
        const reports=(await db.query('SELECT * FROM orbit_reports ORDER BY id DESC LIMIT 60')).rows;
        return await done({alerts,activity,reports});
      }
      if(action==='community'&&role==='player'){
        const week="date_trunc('week',now() AT TIME ZONE 'UTC')::date";
        if(b.cmd==='start'||b.cmd==='hit'){
          const now=Date.now();
          const round=b.cmd==='start'?{turn:0,points:0,start:now,last:now}:me.preferences?.sprint;
          if(!round||round.turn>=15||now-round.start>45000)throw new Invalid('Sprint ended. Start again.');
          if(b.cmd==='hit'){
            if(b.turn!==round.turn||![0,1,2].includes(b.lane))throw new Invalid('Try again.');
            if(round.lane===b.lane)round.points+=Math.max(10,100-Math.floor((now-round.last)/25));
            round.turn++;
          }
          round.last=now;round.lane=crypto.randomInt(3);
          await db.query("UPDATE arcade_accounts SET preferences=$1 WHERE id=$2",[{...me.preferences,sprint:round},me.id]);
          if(round.turn===15)await db.query("INSERT INTO orbit_scores VALUES($1,"+week+",'sprint',$2) ON CONFLICT(player,week,game) DO UPDATE SET score=greatest(orbit_scores.score,excluded.score)",[me.id,round.points]);
          return await done({round});
        }
        if(b.cmd==='leave')me.club=null;
        if(!me.club&&b.cmd==='create'){
          if(typeof b.name!=='string'||!/^[-\p{L}\p{N} ]{3,24}$/u.test(b.name.trim()))throw new Invalid('Use 3–24 letters, spaces or numbers.');
          me.club=crypto.randomBytes(6).toString('hex');
          await db.query("INSERT INTO orbit_clubs VALUES($1,$2,$3)",[me.club,b.name.trim(),me.id]);
        }
        if(!me.club&&b.cmd==='join'){
          if(typeof b.code!=='string'||!await one("SELECT code FROM orbit_clubs WHERE code=$1",[b.code]))throw new Invalid('Check the invitation code.');
          me.club=b.code;
        }
        if(b.cmd)await db.query('UPDATE arcade_accounts SET club=$1 WHERE id=$2',[me.club,me.id]);
        const base=" FROM arcade_accounts a LEFT JOIN orbit_scores s ON s.player=a.id AND s.week="+week+" AND s.game='sprint' ";
        const club=await one("SELECT name,code FROM orbit_clubs WHERE code=$1",[me.club]);
        const members=club?(await db.query("SELECT username,coalesce(score,0) score,(seen_at>now()-interval '90 seconds' AND session_digest IS NOT NULL AND expires>now()) AS online"+base+"WHERE enabled AND club=$1 ORDER BY 2 DESC",[me.club])).rows:[];
        const teams=(await db.query("SELECT c.name,sum(score) score"+base+"JOIN orbit_clubs c ON a.club=c.code WHERE enabled AND score IS NOT NULL GROUP BY c.code,c.name ORDER BY 2 DESC LIMIT 10")).rows;
        const leaders=(await db.query("SELECT username,score"+base+"WHERE enabled AND score IS NOT NULL ORDER BY score DESC,a.id LIMIT 10")).rows;
        const awards=await one("SELECT coalesce(sum(score),0) xp FROM orbit_scores WHERE player=$1",[me.id]);
        const catches=(await db.query("SELECT DISTINCT spin->>'game' game,(spin->>'index')::int species FROM arcade_events WHERE target=$1 AND kind='spin' AND spin ? 'index' AND (spin->>'win')::int>0",[me.id])).rows;
        return await done({members,club,teams,leaders,awards,catches});
      }
      if(action==='timer'){
        if(role!=='player'||![15,30,60,120].includes(b.minutes))throw new Invalid('Choose a session duration.');
        const row=await one("UPDATE arcade_accounts SET expires=least(expires,now()+$1::int*interval '1 minute') WHERE id=$2 RETURNING expires",[b.minutes,me.id]);
        return await done({expires:row.expires});
      }
      if(action==='presence'){
        const people=role==='player'?[]:(await db.query(`SELECT id,username,role,parent,daily_limit,seen_at,enabled,
          (enabled AND session_digest IS NOT NULL AND expires>now() AND seen_at>now()-interval '90 seconds') AS online
          FROM arcade_accounts WHERE id>0 AND ($1=0 OR parent=$1) ORDER BY seen_at DESC NULLS LAST`,[me.id])).rows;
        return await done({people});
      }
      if(action==='profile'){
        const stats=await one(`SELECT count(*) AS rounds,coalesce(sum((spin->>'win')::bigint),0) AS wins,
          coalesce(sum((spin->>'bet')::bigint),0) AS bets,
          count(*) FILTER(WHERE (spin->>'win')::int>0 AND spin->>'boss'='true') AS bosses,
          count(DISTINCT coalesce(spin->>'game','orbit')) AS variety,
          count(*) FILTER(WHERE created>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS today
          FROM arcade_events WHERE target=$1 AND kind='spin'`,[me.id]);
        return await done({...stats,limit:me.daily_limit,spent:await spent()});
      }
      if(action==='report'){
        const {from,to,username='',before='9223372036854775807'}=b;
        if(![from,to].every(d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d))||typeof username!=='string'||username.length>32||!/^\d{1,19}$/.test(before))throw new Invalid('Check your report dates.');
        const args=[me.id,from,to,username.toLowerCase()];
        const scope=` FROM arcade_events e JOIN arcade_accounts a ON a.id=e.target JOIN arcade_accounts m ON m.id=e.actor
        WHERE ($1=0 OR e.actor=$1 OR e.target=$1 OR a.parent=$1)
          AND e.created>=($2::date::timestamp AT TIME ZONE 'UTC') AND e.created<(($3::date+1)::timestamp AT TIME ZONE 'UTC')
          AND ($4='' OR a.username=$4 OR m.username=$4)`;
        const entries=(await db.query(`SELECT e.id,e.created,m.username AS operator,a.username AS account,e.kind,e.amount,e.balance,
          e.spin->>'game' AS game,e.spin->>'bet' AS bet,e.spin->>'win' AS win`+scope+' AND e.id<$5 ORDER BY e.id DESC LIMIT 501',[...args,before])).rows;
        const totals=before==='9223372036854775807'?(await db.query(`SELECT to_char(e.created AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,
          count(*) AS records,coalesce(sum(e.amount) FILTER(WHERE e.kind='recharge' AND ($1=0 OR e.actor=$1 OR a.role='player')),0) AS credits,
          coalesce(-sum(e.amount) FILTER(WHERE e.kind='redeem' AND ($1=0 OR e.actor=$1 OR a.role='player')),0) AS debits,
          coalesce(sum((e.spin->>'bet')::bigint),0) AS bets,coalesce(sum((e.spin->>'win')::bigint),0) AS wins,
          coalesce(sum(e.amount) FILTER(WHERE e.kind='daily'),0) AS daily`+scope+' GROUP BY 1 ORDER BY 1 DESC',args)).rows:[];
        return await done({entries:entries.slice(0,500),more:entries.length>500,totals});
      }
      if(action==='read'){
        const accounts=role==='player'?[]:(await db.query('SELECT '+fields+' FROM arcade_accounts WHERE parent=$1 ORDER BY id DESC',[me.id])).rows;
        const before=typeof b.before==='string'&&/^\d{1,18}$/.test(b.before)?b.before:'9223372036854775807';
        const events=(await db.query(`SELECT e.id,e.actor,e.kind,e.created,e.amount,e.balance,e.spin,a.username AS account,m.username AS operator FROM arcade_events e
          JOIN arcade_accounts a ON a.id=e.target JOIN arcade_accounts m ON m.id=e.actor
          WHERE ($1=0 OR e.actor=$1 OR e.target=$1 OR a.parent=$1) AND e.id<$2
          ORDER BY e.id DESC LIMIT 51`,[me.id,before])).rows;
        return await done({expires:me.expires,checkpoint:role==='super'?(await one('SELECT max(saved) AS saved FROM arcade_checkpoints')).saved:null,pool:me.prize_pool,claimed:me.claimed,available:storeRow?.prize_pool>=10,id:me.id,username:me.username,balance:me.balance,revision:me.revision,accounts,events:events.slice(0,50),more:events.length>50});
      }
      if(action==='fund'||action==='returnPool'){
        const amount=b.amount;
        if(role!=='store'||op!=='console'||!Number.isSafeInteger(amount)||amount<=0||amount>2147483647||b.revision!==me.revision)throw new Invalid('Check amount and refresh.');
        const change=action==='fund'?-amount:amount;
        if(me.balance+change<0||me.prize_pool-change<0)throw new Invalid('Insufficient coins.');
        await db.query('UPDATE arcade_accounts SET balance=balance+$1,prize_pool=prize_pool-$1,revision=revision+1 WHERE id=$2',[change,me.id]);
        await db.query('INSERT INTO arcade_events(actor,target,kind,amount,balance,actor_balance) VALUES($1,$1,$2,$3,$4,$4)',[me.id,action,change,me.balance+change]);
        return await done({ok:true});
      }
      if(action==='daily'){
        if(role!=='player'||op!=='console')throw new Invalid('Player access required');
        if(me.claimed)throw new Invalid('Already claimed today. Resets at 00:00 UTC.');
        if(storeRow.prize_pool<10)throw new Invalid('Daily wheel paused until your store funds it.');
        const index=crypto.randomInt(8),prize=[1,5,2,10,1,3,2,4][index];
        await db.query('UPDATE arcade_accounts SET prize_pool=prize_pool-$1 WHERE id=$2',[prize,me.parent]);
        await db.query("UPDATE arcade_accounts SET balance=balance+$1,revision=revision+1,last_wheel=(now() AT TIME ZONE 'UTC')::date WHERE id=$2",[prize,me.id]);
        await db.query("INSERT INTO arcade_events(actor,target,kind,amount,balance,actor_balance) VALUES($1,$2,'daily',$3,$4,$5)",[me.parent,me.id,prize,me.balance+prize,storeRow.prize_pool-prize]);
        return await done({index,prize,balance:me.balance+prize,revision:me.revision+1});
      }
      let target=me,amount=0,spin=null;
      if(action==='table'){
        if(role!=='player'||op!=='table'||!tables.includes(b.game))throw new Invalid('Access denied');
        const {game,number,cmd}=b;
        if(cmd==='list'){
          const rows=(await db.query('SELECT room,state FROM arcade_tables WHERE room IN ($1,$2,$3)',[game+'-1',game+'-2',game+'-3'])).rows;
          return await done({counts:[1,2,3].map(n=>{
            const row=rows.find(r=>r.room===game+'-'+n);
            return row?snapshot(row.state,me.id).seats.length:0;
          })});
        }
        const privateRoom=typeof number==='string'&&/^[a-f0-9]{12}$/.test(number);
        if(!privateRoom&&![-1,1,2,3].includes(number)||!['join','leave','pulse','fire','signal','freeze','voice','rtc','report','watch'].includes(cmd))throw new Invalid('Invalid table');
        const room=number===-1?game+'-solo-'+me.id:game+'-'+number;
        if(cmd==='watch'){
          if(privateRoom||number===-1)throw new Invalid('Choose a public table.');
          const row=await one('SELECT state FROM arcade_tables WHERE room=$1',[room]);
          return await done({view:snapshot(row?.state??fresh(),me.id),balance:me.balance,revision:me.revision});
        }
        await db.query('INSERT INTO arcade_tables(room,state) VALUES($1,$2) ON CONFLICT DO NOTHING',[room,fresh()]);
        const sea:Sea=(await one('SELECT state FROM arcade_tables WHERE room=$1 FOR UPDATE',[room])).state;
        const now=Date.now();
        sea.seats=sea.seats.filter(s=>now-s.seen<24000);
        let seat=sea.seats.find(s=>s.id===me.id);
        if(cmd==='join'&&!seat){
          const slot=[0,1,2,3,4,5].find(i=>!sea.seats.some(s=>s.slot===i));
          if(slot===undefined)throw new Invalid('Table full. Choose another table.');
          seat={slot,name:me.username,id:me.id,last:0,seen:now};sea.seats.push(seat);
        }
        if(cmd==='leave')sea.seats=sea.seats.filter(s=>s.id!==me.id);
        else if(!seat)throw new Invalid('Seat expired. Rejoin the table.');
        else seat.seen=now;
        if(seat&&cmd==='voice')seat.voice=b.enabled===true;
        if(seat&&(cmd==='rtc'||cmd==='report')){
          const other=sea.seats.find(s=>s.name===b.to&&s.id!==me.id);
          if(!other)throw new Invalid('Player has left.');
          if(cmd==='report'){
            if(!limit(req,res,'orbit:report',6)){await db.query('ROLLBACK');return}
            await db.query("INSERT INTO orbit_reports(reporter,subject,room,reason) VALUES($1,$2,$3,'Table conduct')",[me.id,other.id,game]);
          }else{
            const desc=b.desc;
            if(!seat.voice||!other.voice||!['offer','answer'].includes(desc?.type)||typeof desc.sdp!=='string'||desc.sdp.length>32000)throw new Invalid('Voice unavailable.');
            peers.get(room)?.get(other.id)?.write('data: '+JSON.stringify({rtc:{from:me.username,desc:{type:desc.type,sdp:desc.sdp}}})+'\n\n');
          }
          return await done({ok:true});
        }
        if(cmd==='signal'&&seat){
          if(!['Nice catch!','Hello!','Boss!','Help!','Thanks!','👍','🔥','🎉'].includes(b.text))throw new Invalid('Choose a quick message.');
          if(now-(sea.message?.at??0)<1200)throw new Invalid('Wait a moment.');
          sea.message={name:me.username,text:b.text,at:now};
        }
        if(cmd==='freeze'&&seat){
          if(now-(sea.freezeUntil??0)<30000)throw new Invalid('Freeze is recharging.');
          sea.frozenMs=(sea.frozenMs??0)+3000;sea.freezeUntil=now+3000;
        }
        if(cmd==='fire'&&seat){
          const {index,id,revision,bet=1}=b;
          if(![1,2,5,10,25].includes(bet))throw new Invalid('Invalid cannon stake');
          if(!Number.isInteger(index)||index<0||index>8||typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id))throw new Invalid('Invalid target');
          const fish=sea.fish[index];
          if(me.last_spin?.id===id||me.revision!==revision||me.balance<bet||fish.life!==b.life||fish.spawn>now||now-seat.last<360)
            return await done({view:snapshot(sea,me.id),balance:me.balance,revision:me.revision,charged:false});
          await checkLimit(bet);seat.last=now;
          const boss=index===8,pay=boss?16:[2,3,4,6][index%4];
          if(boss)fish.pot=(fish.pot??(16-fish.hp))+bet;
          const caught=boss?--fish.hp===0:crypto.randomInt(pay)===0;
          const win=caught?(boss?fish.pot!:pay*bet):0;
          if(caught){fish.pot=0;fish.life++;fish.spawn=now+(boss?30000:2200);fish.hp=boss?16:1}
          sea.shots=sea.shots.filter(s=>now-s.when<3500).slice(-39);
          sea.shots.push({id,name:seat.name,slot:seat.slot,index,win,when:now});
          spin={game,id,bet,revision,win,room:number===-1?game+' solo':room,index,boss};
          me.balance+=win-bet;me.revision++;
          await db.query('UPDATE arcade_accounts SET balance=$1,revision=revision+1,last_spin=$2 WHERE id=$3',[me.balance,spin,me.id]);
          await db.query("INSERT INTO arcade_events(actor,target,kind,amount,balance,actor_balance,spin) VALUES($1,$1,'spin',$2,$3,$3,$4)",[me.id,win-bet,me.balance,spin]);
        }
        sea.version++;
        await db.query('UPDATE arcade_tables SET state=$1 WHERE room=$2',[sea,room]);
        await db.query('COMMIT');
        viewers.get(room)?.forEach(push=>push(sea));
        return res.json({view:snapshot(sea,me.id),balance:me.balance,revision:me.revision,charged:cmd==='fire',win:spin?.win});
      }
      if(action==='spin'){
        if(role!=='player'||op!=='spin')throw new Invalid('Access denied');
        const {id,bet,revision}=b;
        const wallet=()=>({balance:me.balance,revision:me.revision,spin:id&&me.last_spin?.id===id?me.last_spin:null});
        if(id===undefined)return await done(wallet());
        if(typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id)||![1,2,5,10,25].includes(bet))throw new Invalid('Invalid spin');
        if(me.last_spin?.id===id||me.revision!==revision||me.balance<bet)return await done(wallet());
        await checkLimit(bet);
        const game=b.game??'orbit';
        if(game!=='orbit'){
          const roll=(n:number)=>crypto.randomInt(n);
          const pick=b.pick;
          let values:number[]=[],mult=0;
          const valid=(n:number)=>Number.isInteger(pick)&&pick>=0&&pick<n;
          if(['reef','shark','marlin','koi'].includes(game)&&valid(3)){
            const payout=(game==='shark'?[3,6,12]:game==='marlin'?[2,5,10]:game==='koi'?[2,3,6]:[2,4,8])[pick];
            values=[roll(payout)];mult=values[0]===0?payout:0;
          }else if(['tiger','anubis','lava','summit'].includes(game)){
            values=Array.from({length:9},()=>roll(6));
            const rows=[[0,1,2],[3,4,5],[6,7,8]],diagonals=[[0,4,8],[2,4,6]];
            if(game==='lava'){
              const count=values.filter(v=>v===0).length;
              mult=count>=5?24:count===4?10:count===3?4:0;
            }else{
              const lines=game==='tiger'?rows:game==='anubis'?diagonals:rows.concat(diagonals);
              mult=lines.filter(([a,b,c])=>values[a]===values[b]&&values[b]===values[c]).length*(game==='tiger'?12:game==='anubis'?18:7);
            }
          }else if(game==='wheel'){
            values=[roll(8)];mult=[0,2,0,1,0,4,0,1][values[0]];
          }else if(game==='dice'&&valid(3)){
            values=[1+roll(6),1+roll(6)];
            const sum=values[0]+values[1];
            if(pick===(sum<7?0:sum===7?1:2))mult=pick===1?6:2;
          }else if(game==='roulette'&&valid(3)){
            values=[roll(37)];
            if(pick===(values[0]===0?2:values[0]%2))mult=pick===2?36:2;
          }else if(game==='keno'&&Array.isArray(pick)&&pick.length===3&&new Set(pick).size===3&&pick.every(v=>Number.isInteger(v)&&v>0&&v<=16)){
            const pool=Array.from({length:16},(_,i)=>i+1);
            while(values.length<5)values.push(pool.splice(roll(pool.length),1)[0]);
            mult=[0,0,3,16][values.filter(v=>pick.includes(v)).length];
          }else if(game==='link'){
            values=Array.from({length:9},()=>roll(4)===0?1:0);
            const count=values.filter(Boolean).length;
            mult=count>=6?18:count===5?7:count===4?3:count===3?1:0;
          }else if(game==='pearl'&&valid(3)){
            values=[roll(3)];mult=values[0]===pick?3:0;
          }else if(game==='tide'&&valid(2)){
            values=Array.from({length:5},()=>roll(2));mult=values.filter(x=>x===pick).length>=3?2:0;
          }else if(game==='fruit'){
            values=[roll(5),roll(5),roll(5)];
            mult=new Set(values).size===1?12:new Set(values).size===2?1:0;
          }else if(game==='cards'&&valid(2)){
            values=[roll(52),roll(52)];
            while(values[1]===values[0])values[1]=roll(52);
            const diff=values[0]%13-values[1]%13;
            mult=diff===0?1:(diff>0?0:1)===pick?2:0;
          }else throw new Invalid('Invalid game or selection');
          spin={id,bet,revision,game,values,pick:game==='keno'||valid(3)?pick:null,win:bet*mult};
          amount=spin.win-bet;
        }else{
        const grid=Array.from({length:3},()=>Array.from({length:3},()=>crypto.randomInt(6)));
        let win=0;
        for(const [a,c,d] of [[0,0,0],[1,1,1],[2,2,2],[0,1,2],[2,1,0]]){
          const symbol=grid[0][a];
          if(grid[1][c]===symbol&&grid[2][d]===symbol)win+=bet*[2,3,5,7,10,14][symbol];
        }
        spin={id,bet,revision,grid,win};amount=win-bet;
        }
      }else{
        if(role==='player')throw new Invalid('Access denied');
        if(action==='create'){
          if(!/^[a-z0-9_]{3,32}$/.test(user)||!validPassword)throw new Invalid('Use 3–32 letters, numbers or underscores and an 8–128 character password.');
          target=await one('INSERT INTO arcade_accounts(parent,username,role,password_hash) VALUES($1,$2,$3,$4) RETURNING *',[me.id,user,role==='super'?'store':'player',hash(b.password)]);
        }else if(action==='generate'){
          if(role!=='super')throw new Invalid('Access denied');
        }else{
          if(!Number.isSafeInteger(b.id))throw new Invalid('Select an account');
          target=await one('SELECT * FROM arcade_accounts WHERE id=$1 AND parent=$2 FOR UPDATE',[b.id,me.id]);
          if(!target)throw new Invalid('Access denied');
          if(action==='limit'){
            if(!Number.isSafeInteger(b.amount)||b.amount<0||b.amount>2147483647)throw new Invalid('Invalid daily limit.');
            await db.query('UPDATE arcade_accounts SET daily_limit=$1 WHERE id=$2',[b.amount,target.id]);
          }else if(action==='password'||action==='enable'||action==='disable'){
            if(action==='password'&&!validPassword)throw new Invalid('Use 8–128 characters.');
            await db.query('UPDATE arcade_accounts SET enabled=$1,password_hash=$2,session_digest=NULL WHERE id=$3',[action==='password'?target.enabled:action==='enable',action==='password'?hash(b.password):target.password_hash,target.id]);
            if(action==='disable')await db.query('UPDATE arcade_accounts SET session_digest=NULL WHERE parent=$1',[target.id]);
          }else if(action!=='recharge'&&action!=='redeem')throw new Invalid('Invalid action');
        }
        if(['generate','recharge','redeem'].includes(action)){
          if(!Number.isSafeInteger(b.amount)||b.amount<=0||b.amount>2147483647)throw new Invalid('Enter whole positive coins.');
          if(b.revision!==me.revision||b.targetRevision!==target.revision)throw new Invalid('Balance changed. Refresh before retrying.');
          if(action==='recharge'&&role==='store')await checkLimit(b.amount);
          amount=action==='redeem'?-b.amount:b.amount;
          if(me.id!==target.id){
            if(me.balance<amount||target.balance+amount<0)throw new Invalid('Insufficient coins');
            me.balance-=amount;
            await db.query('UPDATE arcade_accounts SET balance=$1,revision=revision+1 WHERE id=$2',[me.balance,me.id]);
          }
        }
      }
      if(amount||spin){
        target.balance+=amount;target.revision++;
        await db.query('UPDATE arcade_accounts SET balance=$1,revision=revision+1,last_spin=$2 WHERE id=$3',[target.balance,spin,target.id]);
      }
      await db.query('INSERT INTO arcade_events(actor,target,kind,amount,balance,actor_balance,spin) VALUES($1,$2,$3,$4,$5,$6,$7)',[me.id,target.id,action,amount,target.balance,me.balance,spin]);
      return await done({balance:target.balance,revision:target.revision,spin});
    }catch(error){
      await db.query('ROLLBACK').catch(()=>{});
      if(error instanceof Invalid)return res.status(error.message==='Sign in again'?401:400).json({error:error.message});
      return res.status(409).json({error:(error as {code?:string}).code==='23505'?'Username already taken':'Check the balance and refresh before retrying.'});
    }finally{db.release();}
  }
}
