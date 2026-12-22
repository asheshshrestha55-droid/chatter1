import {useSyncExternalStore} from 'react';

let busy=false;
let deferred=false;
const listeners=new Set<()=>void>();
const subscribe=(fn:()=>void)=>{ listeners.add(fn); return ()=>{listeners.delete(fn);}; };
export const callBusy=()=>busy;
export function useCallBusy(){return useSyncExternalStore(subscribe,callBusy,()=>false);}
export function requestAppReload(){
  if(busy){deferred=true;return;}
  window.location.reload();
}
export function setCallBusy(value:boolean){
  if(value===busy)return;
  busy=value;
  for(const notify of listeners)notify();
  if(!busy&&deferred){
    deferred=false;
    window.setTimeout(requestAppReload,250);
  }
}
