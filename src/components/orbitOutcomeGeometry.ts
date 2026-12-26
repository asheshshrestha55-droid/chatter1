// Pure visual mappings only. The backend owns every round outcome and payout.
export type OutcomeGame='dice'|'wheel'|'roulette';
export const solarMultipliers=[0,2,0,1,0,4,0,1] as const;
// Numbered pockets in a fixed single-zero wheel order; no colour wager is introduced.
export const midnightOrder=[0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26] as const;
export const isOutcomeGame=(game:string):game is OutcomeGame=>game==='dice'||game==='wheel'||game==='roulette';
export function solarAngle(index:number){return 1440-index*45}
export function midnightAngle(value:number){const index=midnightOrder.indexOf(value as typeof midnightOrder[number]);return -1080-index*360/37}
export function dicePose(value:number):[number,number]{
 return ({1:[0,0],2:[-90,0],3:[0,-90],4:[0,90],5:[90,0],6:[0,180]} as Record<number,[number,number]>)[value]??[0,0]
}
export const outcomeDuration=(game:OutcomeGame,reduceMotion=false)=>reduceMotion?180:game==='dice'?1450:game==='wheel'?1800:2150;
export function outcomeLabel(game:OutcomeGame,values:number[]){
 if(game==='dice')return values.length===2?values[0]+' + '+values[1]+' = '+(values[0]+values[1]):'';
 if(game==='wheel')return values.length&&solarMultipliers[values[0]]!==undefined?solarMultipliers[values[0]]+'×':'';
 return values.length?String(values[0]):'';
}
