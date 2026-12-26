import assert from 'node:assert/strict';
import {solarAngle,solarMultipliers,midnightAngle,midnightOrder,dicePose,outcomeDuration,outcomeLabel} from '../src/components/orbitOutcomeGeometry.ts';
const mod=n=>((n%360)+360)%360;
const near=(a,b)=>Math.abs(a-b)<1e-7||Math.abs(a-b-360)<1e-7;
for(let i=0;i<8;i++){
 assert.ok(near(mod(solarAngle(i)+i*45),0),'solar sector must align with pointer');
 assert.equal(outcomeLabel('wheel',[i]),solarMultipliers[i]+'×');
}
assert.equal(new Set(midnightOrder).size,37);
for(let value=0;value<=36;value++){
 const index=midnightOrder.indexOf(value);
 assert.ok(index>=0);
 assert.ok(near(mod(midnightAngle(value)+index*360/37),0),'pocket must align with ball');
 assert.equal(outcomeLabel('roulette',[value]),String(value));
}
const normals=[[0,0,1],[0,-1,0],[1,0,0],[-1,0,0],[0,1,0],[0,0,-1]];
// CSS transforms apply rotateY, then rotateX; the desired face normal must point forward.
for(let i=1;i<=6;i++){
 const [rx,ry]=dicePose(i).map(d=>d*Math.PI/180);
 let [x,y,z]=normals[i-1]; // CSS screen axes: top face rotateX(90) points towards -Y.
 let x1=x*Math.cos(ry)+z*Math.sin(ry),z1=-x*Math.sin(ry)+z*Math.cos(ry);
 let y2=y*Math.cos(rx)-z1*Math.sin(rx),z2=y*Math.sin(rx)+z1*Math.cos(rx);
 assert.ok(Math.abs(x1)<1e-7&&Math.abs(y2)<1e-7&&Math.abs(z2-1)<1e-7,'die '+i+' must face camera');
 for(let j=1;j<=6;j++)assert.equal(outcomeLabel('dice',[i,j]),i+' + '+j+' = '+(i+j));
}
for(const game of ['dice','wheel','roulette'])assert.ok(outcomeDuration(game,true)<outcomeDuration(game));
console.log('All 8 solar sectors, 37 roulette numbers and 36 dice pairs align with the authoritative round; reduced-motion timing PASS');
