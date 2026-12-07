const assert=require('node:assert/strict'),p=require('./pro-chart.js');
let b=(time,close=10,provisional=false)=>({time,open:10,high:Math.max(11,close),low:9,close,volume:10,provisional});let l=(start,close=10)=>({...b(start,close),start});
let tests=[
 ()=>assert.deepEqual(p.compose([b(60),b(120)],[l(120),l(180)],'1min',240).live.map(x=>x.time),[180]),
 ()=>{let d=p.compose([b(60),b(120,10,true)],[l(120,11),l(180)],'1min',240);assert.equal(d.omitted,true);assert.equal(d.history.length,1);assert.equal(d.live[0].close,11);assert.equal(d.live[0].volume,10)},
 ()=>assert.equal(p.compose([b(60)],[l(120)],'1day',240).live.length,0),
 ()=>assert.equal(p.compose([b(90)],[l(120),l(180)],'1min',240).live[0].time,180),
 ()=>assert.equal(p.normalize([b(120),b(60),b(60,11),{...b(180),low:99}]).length,2),
 ()=>assert.equal(p.ema([b(60),b(120,12)],3)[1].value,11),
 ()=>assert.equal(p.rsi(Array.from({length:15},(_,i)=>b(i*60,10+i/10))).at(-1).value,100),
 ()=>assert.equal(p.macd(Array.from({length:30},(_,i)=>b(i*60))).at(-1).value,0),
 ()=>{let calls=[],s={update:v=>calls.push(['update',v.time]),setData:v=>calls.push(['set',v.length])},old=[b(60),b(120)];p.sync(s,old,[b(60),b(120,11),b(180)]);assert.deepEqual(calls,[['update',120],['update',180]])},
 ()=>{let calls=[],s={update:v=>calls.push('update'),setData:v=>calls.push('set')};p.sync(s,[b(60),b(120)],[b(60,11),b(120)]);assert.deepEqual(calls,['set'])},
 ()=>{let calls=[],s={update:v=>calls.push('update'),setData:v=>calls.push('set')};p.sync(s,[b(60),b(120)],[b(60),b(120)]);assert.deepEqual(calls,[])},
];tests.forEach(t=>t());console.log(`${tests.length} chart-core JS tests passed`);
