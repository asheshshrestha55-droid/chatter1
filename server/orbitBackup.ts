import {PutObjectCommand,S3Client} from '@aws-sdk/client-s3';
import {gzip} from 'node:zlib';
import {promisify} from 'node:util';
import type {Pool} from 'pg';
let saved='',busy=false;

export async function backupIfEnabled(pool:Pool){
 const e=process.env,day=new Date().toISOString().slice(0,10);
 if(e.ORBIT_BACKUP_ENABLED!=='true'||busy||saved===day)return;
 const Bucket=e.ORBIT_BACKUP_BUCKET,region=e.ORBIT_BACKUP_REGION,accessKeyId=e.ORBIT_BACKUP_ACCESS_KEY_ID,secretAccessKey=e.ORBIT_BACKUP_SECRET_ACCESS_KEY;
 const endpoint=e.ORBIT_BACKUP_ENDPOINT?.trim()||undefined;
 if(!Bucket||!region||!accessKeyId||!secretAccessKey)throw Error('Missing backup configuration');
 const client=new S3Client({
  region,
  endpoint,
  forcePathStyle:Boolean(endpoint),
  credentials:{accessKeyId,secretAccessKey}
 });
 busy=true;
 try{
  const snap=(await pool.query('SELECT * FROM arcade_checkpoints WHERE day=$1',[day])).rows[0];
  if(!snap)return;
  const put=async(name:string,value:unknown)=>{
   const Body=await promisify(gzip)(JSON.stringify(value));
   try{
    // R2 encrypts objects at rest automatically; omitting the AWS-only SSE header
    // keeps this request compatible with Cloudflare R2 and other S3 endpoints.
    await client.send(new PutObjectCommand({Bucket,Key:'orbit/'+day+'/'+name+'.json.gz',Body,IfNoneMatch:'*'}));
   }catch(err){if((err as Error).name!=='PreconditionFailed')throw err}
  };
  let cursor='0';
  while(cursor!==String(snap.event_id)){
   const rows=(await pool.query('SELECT * FROM arcade_event_copy WHERE id>$1 AND id<=$2 ORDER BY id LIMIT 2000',[cursor,snap.event_id])).rows;
   if(!rows.length)throw Error('Incomplete event copy');
   await put('events-after-'+cursor,rows);cursor=String(rows.at(-1).id);
  }
  const clubs=(await pool.query('SELECT * FROM orbit_clubs')).rows;
  await put('checkpoint',{...snap,clubs});
  saved=day;
 }finally{busy=false;client.destroy()}
}
