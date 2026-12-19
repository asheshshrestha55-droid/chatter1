import { useMemo, useState } from 'react';
import { Dices, MessageCircle, Mic, Users, Volume2 } from 'lucide-react';

type Player = { id: number; name: string; color: string; start: number };
type Token = { steps: number | null };
const PLAYERS: Player[] = [
  { id: 0, name: 'Red', color: '#ef4444', start: 0 },
  { id: 1, name: 'Green', color: '#22c55e', start: 13 },
  { id: 2, name: 'Yellow', color: '#eab308', start: 26 },
  { id: 3, name: 'Blue', color: '#3b82f6', start: 39 },
];
const TRACK = Array.from({ length: 52 }, (_, i) => {
  const angle = (i / 52) * Math.PI * 2 - Math.PI / 2;
  return { x: 300 + Math.cos(angle) * 190, y: 300 + Math.sin(angle) * 190 };
});

export function LudoGame() {
  const [playerCount, setPlayerCount] = useState(4);
  const [tokens, setTokens] = useState<Token[][]>(() => PLAYERS.map(() => Array.from({ length: 4 }, () => ({ steps: null }))));
  const [turn, setTurn] = useState(0);
  const [dice, setDice] = useState<number | null>(null);
  const [message, setMessage] = useState('Roll the dice to start playing.');
  const [winner, setWinner] = useState<number | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [chatText, setChatText] = useState('');
  const [chat, setChat] = useState<string[]>([]);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const activePlayers = PLAYERS.slice(0, playerCount);
  const movable = useMemo(() => dice === null ? [] : tokens[turn].map((token, index) =>
    (token.steps === null && dice === 6) || (token.steps !== null && token.steps + dice <= 57) ? index : -1
  ).filter(index => index >= 0), [dice, tokens, turn]);

  const reset = () => {
    setTokens(PLAYERS.map(() => Array.from({ length: 4 }, () => ({ steps: null }))));
    setTurn(0); setDice(null); setWinner(null); setMessage('New game started. Red goes first.');
  };
  const rollDice = () => {
    if (winner !== null || dice !== null) return;
    const value = Math.floor(Math.random() * 6) + 1;
    setDice(value);
    setMessage(value === 6 ? activePlayers[turn].name + ' rolled a 6! Choose a token.' : activePlayers[turn].name + ' rolled ' + value + '. Choose a token to move.');
    if (!tokens[turn].some(token => token.steps === null ? value === 6 : token.steps + value <= 57)) {
      setTimeout(() => { setDice(null); setTurn(current => (current + 1) % playerCount); setMessage('No valid move. Next player\'s turn.'); }, 700);
    }
  };
  const moveToken = (tokenIndex: number) => {
    if (dice === null || !movable.includes(tokenIndex) || winner !== null) return;
    const roll = dice;
    const next = tokens.map(row => row.map(token => ({ ...token })));
    const current = next[turn][tokenIndex];
    current.steps = current.steps === null ? 0 : current.steps + roll;
    if (current.steps < 57) {
      const landing = (activePlayers[turn].start + current.steps) % 52;
      next.forEach((row, playerIndex) => {
        if (playerIndex === turn) return;
        row.forEach(token => {
          if (token.steps !== null && token.steps < 51 && (activePlayers[playerIndex].start + token.steps) % 52 === landing) token.steps = null;
        });
      });
    }
    setTokens(next);
    setDice(null);
    if (next[turn].every(token => token.steps === 57)) {
      setWinner(turn); setMessage(activePlayers[turn].name + ' wins the game! 🎉'); return;
    }
    if (roll === 6) setMessage(activePlayers[turn].name + ' rolled a 6 and gets another turn.');
    else { setTurn((turn + 1) % playerCount); setMessage(activePlayers[(turn + 1) % playerCount].name + "'s turn."); }
  };
  const tokenPosition = (playerIndex: number, tokenIndex: number) => {
    const token = tokens[playerIndex][tokenIndex];
    if (token.steps === null) {
      const centers = [{x:105,y:105},{x:495,y:105},{x:495,y:495},{x:105,y:495}];
      const offsets = [{x:-22,y:-22},{x:22,y:-22},{x:-22,y:22},{x:22,y:22}];
      return { x: centers[playerIndex].x + offsets[tokenIndex].x, y: centers[playerIndex].y + offsets[tokenIndex].y };
    }
    if (token.steps >= 57) return { x:300 + (tokenIndex - 1.5) * 13, y:300 + (playerIndex - 1.5) * 13 };
    const p = TRACK[(activePlayers[playerIndex].start + token.steps) % 52];
    return { x:p.x, y:p.y };
  };

  return (
    <main className="h-full min-w-0 flex-1 overflow-y-auto bg-slate-50 p-3 dark:bg-[#18191A] sm:p-6">
      <div className="mx-auto max-w-6xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-500">Chatter Games</p><h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">Ludo 🎲</h1><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Play together, right inside Chatter.</p></div>
          <button onClick={reset} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 shadow-sm hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white">New game</button>
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section className="rounded-3xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-[#242526] sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-200"><Users size={17}/> Local game</div>
              <select value={playerCount} onChange={e => { setPlayerCount(Number(e.target.value)); reset(); }} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"><option value={2}>2 players</option><option value={3}>3 players</option><option value={4}>4 players</option></select>
            </div>
            <div className="mx-auto max-w-[620px] rounded-2xl bg-[#f1eadb] p-2 sm:p-4">
              <svg viewBox="0 0 600 600" role="img" aria-label="Ludo game board" className="w-full rounded-xl">
                <rect x="8" y="8" width="584" height="584" rx="28" fill="#fffaf0" stroke="#d6c9ad" strokeWidth="5"/>
                {([{x:28,y:28,c:'#ef4444'},{x:402,y:28,c:'#22c55e'},{x:402,y:402,c:'#eab308'},{x:28,y:402,c:'#3b82f6'}]).map((home,i)=><g key={i}><rect x={home.x} y={home.y} width="170" height="170" rx="22" fill={home.c} opacity=".18" stroke={home.c} strokeWidth="5"/><rect x={home.x+35} y={home.y+35} width="100" height="100" rx="18" fill="white" stroke={home.c} strokeWidth="4"/></g>)}
                <circle cx="300" cy="300" r="211" fill="none" stroke="#d8cbb2" strokeWidth="35"/>
                {TRACK.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r="8" fill={i%13===0?PLAYERS[Math.floor(i/13)].color:'#fff'} stroke="#9b8d76" strokeWidth="2"/>)}
                <path d="M300 255 L345 300 L300 345 L255 300 Z" fill="#8b5cf6" stroke="#fff" strokeWidth="5"/>
                {tokens.slice(0,playerCount).map((row,pi)=>row.map((_,ti)=>{const p=tokenPosition(pi,ti);const selectable=turn===pi&&movable.includes(ti);return <g key={pi+'-'+ti} onClick={()=>moveToken(ti)} className={selectable?'cursor-pointer':''}><circle cx={p.x} cy={p.y} r="17" fill={PLAYERS[pi].color} stroke="#fff" strokeWidth={selectable?7:4}/><circle cx={p.x} cy={p.y} r="5" fill="#fff"/>{selectable&&<circle cx={p.x} cy={p.y} r="24" fill="none" stroke={PLAYERS[pi].color} strokeWidth="3" strokeDasharray="5 4"/>}</g>}))}
              </svg>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button onClick={rollDice} disabled={dice!==null||winner!==null} className="flex min-w-36 items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 font-bold text-white shadow-lg shadow-violet-600/20 hover:bg-violet-700 disabled:opacity-40"><Dices size={20}/> Roll dice</button>
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-slate-200 bg-white text-2xl font-black text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-white">{dice??'–'}</div>
            </div>
            <p className="mt-3 text-center text-sm font-semibold text-slate-600 dark:text-slate-300">{message}</p>
            {dice!==null&&movable.length>0&&<p className="mt-1 text-center text-xs text-violet-600">Tap one of the highlighted tokens to move it.</p>}
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{activePlayers.map((player,i)=><div key={player.id} className={`rounded-xl border p-2 text-center ${turn===i?'border-violet-400 bg-violet-50 dark:bg-violet-950/30':'border-slate-200 dark:border-slate-700'}`}><span className="inline-block h-2.5 w-2.5 rounded-full" style={{background:player.color}}/><p className="text-xs font-bold text-slate-700 dark:text-slate-200">{player.name}{turn===i?' • Turn':''}</p><p className="text-[11px] text-slate-500">{tokens[i].filter(t=>t.steps===57).length}/4 home</p></div>)}</div>
          </section>
          <aside className="space-y-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#242526]">
              <h2 className="font-bold text-slate-900 dark:text-white">Play with friends</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Online rooms, friend invites and shared game sessions are the next multiplayer step.</p>
              <div className="mt-3 flex gap-2"><input value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase().slice(0,8))} placeholder="Enter room code" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"/><button onClick={()=>setMessage(roomCode.trim()?'Online rooms are being built next.':'Enter a room code first.')} className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-bold text-white dark:bg-slate-700">Join</button></div>
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#242526]">
              <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white"><MessageCircle size={17}/> Game chat</h2>
              <div className="mt-3 min-h-20 space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-900">{chat.length?chat.map((line,i)=><p key={i} className="text-sm text-slate-700 dark:text-slate-200">{line}</p>):<p className="text-xs text-slate-400">Chat will be shared with online players in multiplayer rooms.</p>}</div>
              <form onSubmit={e=>{e.preventDefault();if(chatText.trim()){setChat(old=>[...old,chatText.trim()]);setChatText('');}}} className="mt-2 flex gap-2"><input value={chatText} onChange={e=>setChatText(e.target.value)} placeholder="Try a local chat message" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"/><button className="rounded-xl bg-violet-600 px-3 text-sm font-bold text-white">Send</button></form>
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#242526]">
              <h2 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white"><Mic size={17}/> Voice chat</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Voice rooms will connect players together when online multiplayer is added.</p>
              <button onClick={()=>setVoiceEnabled(v=>!v)} className={`mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold ${voiceEnabled?'bg-emerald-100 text-emerald-700':'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}><Volume2 size={17}/>{voiceEnabled?'Voice preview on':'Voice preview'}</button>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
