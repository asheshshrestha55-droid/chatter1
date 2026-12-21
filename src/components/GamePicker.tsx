import { ArrowLeft, ChevronRight, Dices, Zap, Fish, Orbit } from 'lucide-react';
import type { ReactNode } from 'react';

const games = [
  { id: 'lake', name: 'Drift Lake', description: 'Solo · Cast, hook and reel in five fish species', Icon: Fish, color: 'bg-teal-300 text-teal-950' },
  { id: 'orbit', name: 'Orbit Slots', description: 'Solo · Free spins for points only', Icon: Orbit, color: 'bg-fuchsia-300 text-purple-950' },
  { id: 'rush', name: 'Chatter Rush', description: 'Solo · Dodge traffic on the streets of Kathmandu', Icon: Zap, color: 'bg-lime-300 text-indigo-950' },
  { id: 'ludo', name: 'Ludo', description: 'Play solo or with friends', Icon: Dices, color: 'bg-indigo-600 text-white' },
] as const;
type Game = typeof games[number]['id'] | null;

export function GamePicker({ game, select, children }: {
  game: Game;
  select: (game: Game) => void;
  children: ReactNode;
}) {
  if (game) return (
    <div className="flex min-h-0 flex-1 flex-col bg-white dark:bg-[#18191A]">
      <div className="flex shrink-0 items-center gap-4 border-b border-slate-200 px-3 py-1 dark:border-white/10">
        <button type="button" onClick={() => select(null)} className="flex min-h-10 items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
          <ArrowLeft size={18} /> Games
        </button>
        <strong className="text-slate-900 dark:text-white">{games.find(g => g.id === game)?.name}</strong>
      </div>
      {game === 'ludo' ? children : (
        <iframe title={games.find(g => g.id === game)?.name} src={game === 'orbit' ? '/games/orbit-slots.html' : game === 'lake' ? '/games/drift-lake.html' : '/games/chatter-rush.html'} className="min-h-0 w-full flex-1 border-0 bg-slate-950"
          onLoad={event => event.currentTarget.contentWindow?.focus()} />
      )}
    </div>
  );
  return (
    <section aria-label="Games" className="min-h-0 flex-1 overflow-y-auto bg-slate-50 px-4 py-8 text-slate-900 dark:bg-[#18191A] dark:text-white">
      <div className="mx-auto max-w-xl">
        <h1 className="mb-5 text-3xl font-bold">Games</h1>
        {games.map(({ id, name, description, Icon, color }) => (
          <button key={id} type="button" onClick={() => select(id)}
            className="mb-3 flex w-full items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm hover:border-blue-400 dark:border-white/10 dark:bg-[#242526]">
            <span className={'grid size-14 shrink-0 place-items-center rounded-2xl ' + color}><Icon size={30} /></span>
            <span className="flex-1"><strong className="block text-lg">{name}</strong>
              <span className="text-sm text-slate-600 dark:text-slate-300">{description}</span>
            </span>
            <ChevronRight className="shrink-0 text-slate-400" />
          </button>
        ))}
      </div>
    </section>
  );
}
