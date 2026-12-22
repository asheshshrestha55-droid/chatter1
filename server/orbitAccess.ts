import crypto from 'node:crypto';
import type {Pool} from 'pg';

const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes:Buffer){
  let bits='',out='';
  for(const b of bytes)bits+=b.toString(2).padStart(8,'0');
  for(let i=0;i<bits.length;i+=5)out+=alphabet[parseInt(bits.slice(i,i+5),2)];
  return out;
}
function key(){
  if(!process.env.SESSION_SECRET)throw Error('No persistent session secret');
  return crypto.createHmac('sha256',process.env.SESSION_SECRET).update('orbit-admin-totp-v1').digest();
}
function seal(seed:Buffer){
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key(),iv);
  return Buffer.concat([iv,cipher.update(seed),cipher.final(),cipher.getAuthTag()]).toString('base64');
}
function open(value:string){
  const raw=Buffer.from(value,'base64'),dec=crypto.createDecipheriv('aes-256-gcm',key(),raw.subarray(0,12));
  dec.setAuthTag(raw.subarray(-16));return Buffer.concat([dec.update(raw.subarray(12,-16)),dec.final()]);
}
export function otp(seed:Buffer,counter:number){
  const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(counter));
  const mac=crypto.createHmac('sha1',seed).update(buf).digest();
  return String((mac.readUInt32BE(mac[19]&15)&0x7fffffff)%1000000).padStart(6,'0');
}
function step(encrypted:string,code:unknown){
  if(typeof code!=='string'||!/^\d{6}$/.test(code))return -1;
  const seed=open(encrypted),now=Math.floor(Date.now()/30000);
  return [now,now-1,now+1].find(n=>crypto.timingSafeEqual(Buffer.from(otp(seed,n)),Buffer.from(code)))??-1;
}
const digest=(s:string)=>crypto.createHash('sha256').update(s).digest('hex');
export async function protect(pool:Pool,action:string,body:any,hash:(s:string)=>string,verify:(s:string,h:string)=>boolean){
  const a=(await pool.query('SELECT * FROM chatter_slots_admin WHERE singleton')).rows[0];
  if(!a)return null;
  if(action==='recover'){
    if(typeof body.recovery!=='string'||body.recovery.length>100||typeof body.email!=='string'||body.email.trim().toLowerCase()!==a.email||
       typeof body.password!=='string'||body.password.length<12||body.password.length>128||digest(body.recovery.trim())!==a.recovery_hash)return null;
    const ok=await pool.query(`UPDATE chatter_slots_admin SET password_hash=$1,recovery_hash=NULL,otp_secret=NULL,
      pending_otp=NULL,session_digest=NULL,expires_at=NULL,last_otp=NULL WHERE singleton AND recovery_hash=$2 RETURNING singleton`,[hash(body.password),a.recovery_hash]);
    return ok.rows.length?{ok:true}:null;
  }
  if(typeof body.password!=='string'||body.password.length>128||!verify(body.password,a.password_hash))return null;
  if(action==='begin'){
    if(a.otp_secret)return null;
    const seed=crypto.randomBytes(20);
    await pool.query("UPDATE chatter_slots_admin SET pending_otp=$1,pending_until=now()+interval '10 minutes' WHERE singleton AND otp_secret IS NULL",[seal(seed)]);
    return {secret:base32(seed)};
  }
  if(action==='finish'){
    if(!a.pending_otp||a.otp_secret)return null;
    const n=step(a.pending_otp,body.code);
    if(n<0)return null;
    const recovery=crypto.randomBytes(24).toString('hex');
    const result=await pool.query(`UPDATE chatter_slots_admin SET otp_secret=pending_otp,pending_otp=NULL,recovery_hash=$1,last_otp=NULL
      WHERE singleton AND pending_until>now() AND pending_otp=$2 AND otp_secret IS NULL RETURNING singleton`,[digest(recovery),a.pending_otp]);
    return result.rows.length?{recovery}:null;
  }
  if(action==='recoveryKey'){
    if(a.otp_secret&&step(a.otp_secret,body.code)<0)return null;
    const recovery=crypto.randomBytes(24).toString('hex');
    await pool.query('UPDATE chatter_slots_admin SET recovery_hash=$1 WHERE singleton AND password_hash=$2',[digest(recovery),a.password_hash]);
    return {recovery};
  }
  return null;
}
export async function loginSession(pool:Pool,passwordHash:string,code:unknown,session:string){
  const a=(await pool.query('SELECT otp_secret FROM chatter_slots_admin WHERE singleton AND password_hash=$1',[passwordHash])).rows[0];
  if(!a)return 401;
  if(a.otp_secret&&!code)return 428;
  const n=a.otp_secret?step(a.otp_secret,code):null;
  if(n===-1)return 401;
  const r=await pool.query(`UPDATE chatter_slots_admin SET session_digest=$1,expires_at=now()+interval '8 hours',last_otp=$2
    WHERE singleton AND password_hash=$3 AND otp_secret IS NOT DISTINCT FROM $4 AND ($2::bigint IS NULL OR last_otp IS NULL OR last_otp<$2) RETURNING singleton`,[session,n,passwordHash,a.otp_secret]);
  return r.rows.length?204:401;
}
