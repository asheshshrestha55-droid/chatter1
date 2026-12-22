import {Capacitor} from '@capacitor/core';

export const installed=Capacitor.isNativePlatform();
let session='';
export function orbitHeaders():Record<string,string>{
  if(!installed)return {};
  return session?{'X-Orbit-Native':'1',Authorization:'Orbit '+session}:{'X-Orbit-Native':'1'};
}
export function rememberOrbit(value?:string){
  session=installed&&value&&/^[a-f0-9]{64}$/.test(value)?value:'';
}

// The WebView and API have different origins. Never put a session in the URL.
export function watchTable(room:string,receive:(json:string)=>void,failed:()=>void){
  const path='/api/arcade/player/live/'+encodeURIComponent(room);
  if(!installed){
    const stream=new EventSource(path);
    stream.onmessage=e=>receive(e.data);
    stream.onerror=failed;
    return stream;
  }
  const controller=new AbortController();
  void (async()=>{
    const response=await fetch(path,{headers:orbitHeaders(),signal:controller.signal});
    if(!response.ok||!response.body)throw Error('Stream unavailable');
    const reader=response.body.getReader(),decoder=new TextDecoder();
    let buffer='';
    while(!controller.signal.aborted){
      const {done,value}=await reader.read();
      if(done)break;
      buffer+=decoder.decode(value,{stream:true});
      const frames=buffer.split(/\r?\n\r?\n/);buffer=frames.pop()||'';
      for(const frame of frames)if(frame.startsWith('data: '))receive(frame.slice(6));
    }
  })().catch(()=>{}).finally(()=>{if(!controller.signal.aborted)failed()});
  return {close:()=>controller.abort()};
}