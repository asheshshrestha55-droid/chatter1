import { defaults, type Rules } from '../shared/ludoRules';

const switches = [
  ['sixBonus','Roll again after moving on six'],
  ['triple','Third consecutive six ends the turn'],
  ['captureBonus','Roll again after a capture'],
  ['homeBonus','Roll again for reaching home'],
  ['stars','Protect pieces on star squares'],
  ['blockade','Two pieces block opponents on unsafe squares'],
  ['exact','Require an exact roll to finish'],
] as const;

export function RulePanel({rules,onChange}:{rules:Rules;onChange?:(rules:Rules)=>void}){
  const changed=Object.keys(defaults).filter(k=>rules[k as keyof Rules]!==defaults[k as keyof Rules]).length;
  return <details className="my-3 w-full rounded-2xl border border-slate-200 bg-white text-left text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
    <summary className="cursor-pointer px-4 py-3 font-bold">House rules · {changed?changed+' changed':'Standard'}</summary>
    <div className="space-y-1 px-4 pb-3">
      <p className="text-xs text-slate-500 dark:text-slate-300">{onChange?'Choose before starting.':'The host sets these rules before play.'} Starting squares always stay safe. A roll with no legal move passes the turn.</p>
      <label className="flex min-h-12 items-center justify-between gap-2 font-semibold">Leave base
        <select disabled={!onChange} value={rules.entry} className="rounded-lg border bg-white p-2 text-slate-900" onChange={e=>onChange?.({...rules,entry:e.target.value as Rules['entry']})}>
          <option value="six">Six only</option><option value="oneSix">One or six</option><option value="any">Any roll</option>
        </select>
      </label>
      {switches.map(([key,title])=><label key={key} className="flex min-h-11 items-center justify-between gap-3 border-t border-slate-100 py-2 dark:border-slate-700">
        {title}<input className="h-5 w-5 shrink-0 accent-violet-600" type="checkbox" disabled={!onChange} checked={rules[key]} onChange={()=>onChange?.({...rules,[key]:!rules[key]})}/>
      </label>)}
      {onChange&&<button className="py-2 font-bold text-violet-600 dark:text-violet-300" onClick={()=>onChange({...defaults})}>Restore standard rules</button>}
    </div>
  </details>
}
