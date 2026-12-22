export type Entry = {game:string;player:string;week:string;score:number};
export function standings(rows:Entry[],week:string,viewer:string,users:Map<string,string>,historyLimit=6) {
  const rank = new Map<string,number>();
  const points=[100,50,25];
  let earned=0;
  const leaders=[];
  const history=[];
  for(const row of rows) {
    const key=row.week+row.game;
    const place=(rank.get(key)??0)+1;
    rank.set(key,place);
    const award=points[place-1]??0;
    const mine=row.player===viewer;
    if(row.week<week) {
      if(mine && award) {
        earned+=award;
        if(history.length<historyLimit) history.push({week:row.week,game:row.game,place,award});
      }
    } else if(row.week===week && (place<=10 || mine)) {
      leaders.push({game:row.game,score:row.score,place,award,mine,name:users.get(row.player)??'Former player'});
    }
  }
  return {week,earned,leaders,history};
}
export function startOfWeek(now:Date) {
  const d=new Date(now);
  d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  return d.toISOString().slice(0,10);
}
