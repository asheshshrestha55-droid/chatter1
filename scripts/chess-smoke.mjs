import assert from 'node:assert/strict';
import {initialPosition,fromFen,legalMoves,applyMove,resultFor,squareName,inCheck} from '../src/shared/chessRules.ts';
const sq=s=>(8-Number(s[1]))*8+'abcdefgh'.indexOf(s[0]);
const mv=(p,a,b,promotion)=>{const n=applyMove(p,{from:sq(a),to:sq(b),...(promotion?{promotion}:{})});assert.ok(n,a+' '+b);return n};
function perft(p,d){if(!d)return 1;return legalMoves(p).reduce((n,m)=>n+perft(applyMove(p,m),d-1),0)}
const start=initialPosition();assert.equal(legalMoves(start).length,20);assert.equal(perft(start,2),400);assert.equal(perft(start,3),8902);assert.equal(applyMove(start,{from:sq('e7'),to:sq('e5')}),null);
let p=start;for(const [a,b] of [['f2','f3'],['e7','e5'],['g2','g4'],['d8','h4']])p=mv(p,a,b);assert.deepEqual(resultFor(p),{winner:'b',reason:'checkmate'});
p=fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');p=mv(p,'e1','g1');assert.equal(p.board[sq('f1')],'R');assert.equal(p.board[sq('h1')],null);assert.equal(p.castling,'kq');
p=fromFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');p=mv(p,'e5','d6');assert.equal(p.board[sq('d5')],null);
p=fromFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');assert.equal(legalMoves(p,sq('a7')).length,4);p=mv(p,'a7','a8','n');assert.equal(p.board[sq('a8')],'N');
p=fromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');assert.deepEqual(resultFor(p),{winner:null,reason:'stalemate'});
p=start;for(let i=0;i<2;i++)for(const [a,b] of [['g1','f3'],['g8','f6'],['f3','g1'],['f6','g8']])p=mv(p,a,b);assert.equal(resultFor(p)?.reason,'repetition');
assert.equal(squareName(0),'a8');assert.equal(inCheck(start),false);
console.log('Chess legal move perft 20/400/8902, turn validation, mate, castle, en passant, promotion, stalemate and repetition PASS');
