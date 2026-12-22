import {useState} from 'react';
const colors=['#ff6889','#23cdfc','#ffc842','#a083fa'];
const symbols=['♥','◆','★','✦'];
function board(){return Array.from({length:48},()=>Math.floor(Math.random()*4))}
export function cluster(a:number[],i:number){
 const found=new Set<number>([i]);
 for(const n of found)for(const m of [n-6,n+6,n%6?n-1:-1,n%6<5?n+1:-1])if(a[m]===a[i])found.add(m);
 return found
}
export function BubbleOcean(){
 const [a,set]=useState(board),[score,points]=useState(0),[moves,spend]=useState(15);
 function pop(i:number){
  if(!moves)return;
  const group=cluster(a,i);
  if(group.size<2)return;
  const next=[...a];
  for(let x=0;x<6;x++){
   let bottom=42+x;
   for(let n=bottom;n>=0;n-=6)if(!group.has(n)){next[bottom]=a[n];bottom-=6}
   for(;bottom>=0;bottom-=6)next[bottom]=Math.floor(Math.random()*4);
  }
  if(!next.some((_,n)=>cluster(next,n).size>=2))next[1]=next[0];
  points(score+group.size**2);spend(moves-1);set(next);
 }
 return <section className="mx-auto max-w-xs"><p className="mb-3 text-sm">Pop groups of two or more matching bubbles. Bigger groups score more. Reach 250 in 15 moves.</p>
 <div className="flex justify-between py-2 font-bold text-amber-200" role="status"><span>{score} pts</span><span>{moves?moves+' moves':score>=250?'Reef cleared!':'Try again'}</span></div>
 <div className="grid grid-cols-6 gap-1 rounded-2xl bg-gradient-to-b from-cyan-800 to-blue-950 p-2">{a.map((v,i)=><button key={i+'-'+v} disabled={!moves} onClick={()=>pop(i)} aria-label={['Heart','Diamond','Star','Spark'][v]+' '+(i+1)} className="aspect-square rounded-full text-lg font-black text-indigo-950 shadow-lg active:scale-90" style={{background:'radial-gradient(circle at 32% 23%, white,'+colors[v]+' 37%, #18396e 130%)'}}>{symbols[v]}</button>)}</div></section>
}
