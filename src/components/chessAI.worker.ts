import {chooseChessMove,type Difficulty} from '../shared/chessAI';
import type {Position} from '../shared/chessRules';
const worker=globalThis as unknown as {onmessage:((event:MessageEvent<{position:Position;difficulty:Difficulty}>)=>void)|null;postMessage:(message:unknown)=>void};
worker.onmessage=({data})=>{try{worker.postMessage({move:chooseChessMove(data.position,data.difficulty)})}catch{worker.postMessage({error:'Unable to calculate a move.'})}};
