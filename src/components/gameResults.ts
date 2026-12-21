export type RankedGame = 'rush'|'lake'|'ludo';

export function beginRun(game:RankedGame, token:string) {
  const submit = (data:object) => fetch('/api/games/run',{
    method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({game,...data}),keepalive:true,
  });
  const run = submit({action:'start'}).then(async res=>res.ok?(await res.json()).id:null).catch(()=>null);
  let done=false;
  return async (score:number) => {
    if (done) return;
    done=true;
    const id=await run;
    try {
      if (id && (await submit({action:'finish',id,score})).ok) return;
    } catch { /* The game remains playable offline. */ }
    window.dispatchEvent(new Event('chatter-score-failed'));
  };
}
