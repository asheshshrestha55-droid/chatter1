// Local synthesized effects. No microphone or voice tracks share this graph.
let audio:AudioContext|undefined;
let master:GainNode|undefined;
let enabled=true;
try{enabled=localStorage.getItem('chatter.ludo.fx')!=='off'}catch{}
export const soundEnabled=()=>enabled;
export function unlockSound(){
  if(!enabled||!window.AudioContext)return;
  try{
    if(!audio){
      audio=new AudioContext();
      master=audio.createGain();master.gain.value=.56;master.connect(audio.destination);
    }
    if(audio.state==='suspended')void audio.resume().catch(()=>{});
  }catch{/* The game remains playable without sound. */}
}
export function toggleSound(){
  enabled=!enabled;
  try{localStorage.setItem('chatter.ludo.fx',enabled?'on':'off')}catch{}
  if(master)master.gain.value=enabled?.56:0;
  if(enabled){unlockSound();stepSound(0,0)}
  return enabled;
}
function impact(delay:number,hz:number,volume:number,duration:number,noise=false){
  if(!enabled||!audio||!master||audio.state!=='running')return;
  const ctx=audio, time=ctx.currentTime+delay;
  const gain=ctx.createGain();
  gain.gain.setValueAtTime(.0001,time);
  gain.gain.exponentialRampToValueAtTime(volume,time+.002);
  gain.gain.exponentialRampToValueAtTime(.0001,time+duration);
  gain.connect(master);
  if(noise){
    const source=ctx.createBufferSource();
    const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate);
    const samples=buffer.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    source.buffer=buffer;
    const filter=ctx.createBiquadFilter();filter.type='bandpass';filter.frequency.value=hz;
    source.connect(filter).connect(gain);source.start(time);
  }else{
    const osc=ctx.createOscillator();osc.frequency.setValueAtTime(hz,time);
    osc.frequency.exponentialRampToValueAtTime(hz*.86,time+duration);
    osc.connect(gain);osc.start(time);osc.stop(time+duration);
  }
}
export function diceSound(short:boolean){
  (short?[0,.1,.19]:[0,.055,.129,.447,.48,.718,.884,.988,1.04]).forEach((t,i)=>{
    const v=[.45,.29,.23,.65,.22,.49,.33,.21,.14][i];
    impact(t,1700+Math.random()*2200,v,.052,true);
    impact(t,380+Math.random()*230,v*.56,.067);
  });
}
export function stepSound(delay:number,index:number){
  impact(delay,800+index*50,.25,.066);
  impact(delay,2700,.31,.03,true);
  impact(delay,1720+index*65,.07,.094);
}
export function finishSound(delay:number,home:boolean){
  (home?[660,830,990]:[490,310]).forEach((hz,i)=>impact(delay+i*.083,hz,.17,.18));
}
