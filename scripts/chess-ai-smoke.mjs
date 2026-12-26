import assert from 'node:assert/strict';
import {chooseChessMove} from '../src/shared/chessAI.ts';
import {initialPosition,fromFen,legalMoves,applyMove,resultFor} from '../src/shared/chessRules.ts';
for(const difficulty of ['easy','medium','hard']){
 const p=initialPosition(),m=chooseChessMove(p,difficulty,{budgetMs:250,random:()=>.25});
 assert.ok(m&&legalMoves(p).some(x=>x.from===m.from&&x.to===m.to&&x.promotion===m.promotion));
}
const mate=fromFen('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1');
const best=chooseChessMove(mate,'medium',{budgetMs:800});
assert.deepEqual(resultFor(applyMove(mate,best)),{winner:'w',reason:'checkmate'});
const ended=fromFen('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1');
assert.equal(chooseChessMove(ended,'hard'),null);
assert.ok(chooseChessMove(initialPosition(),'hard',{budgetMs:0}),'timeout must return legal move');
let p=initialPosition();for(let ply=0;ply<24&&!resultFor(p);ply++){let move=chooseChessMove(p,'easy',{budgetMs:60,random:()=>.2});let next=applyMove(p,move);assert.ok(next);p=next;}
console.log('All 3 AI difficulties, immediate forced mate, completed game, zero-budget fallback and simulated AI moves PASS');
