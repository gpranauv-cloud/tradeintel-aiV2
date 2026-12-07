/* TradeIntel professional chart, independent display segments. */
(function(root){
'use strict';
const seconds={'1min':60,'5min':300,'15min':900,'30min':1800,'1h':3600};
function normalize(rows,live=false){const m=new Map();for(const r of rows||[]){const time=Number(live?r.start:r.time),o=Number(r.open),h=Number(r.high),l=Number(r.low),c=Number(r.close),v=Number(r.volume);if(Number.isInteger(time)&&[o,h,l,c,v].every(Number.isFinite)&&Math.min(o,h,l,c)>0&&l<=Math.min(o,c)&&h>=Math.max(o,c)&&v>=0)m.set(time,{time,open:o,high:h,low:l,close:c,volume:v,forming:!!r.forming,provisional:!!r.provisional});}return [...m.values()].sort((a,b)=>a.time-b.time)}
function compose(history,observed,frame,now){let h=normalize(history),l=seconds[frame]?normalize(observed,true):[],span=seconds[frame],omitted=false;if(h.length&&l.length){let last=h.at(-1);if((last.provisional||now<last.time+span)&&l.some(b=>b.time===last.time)){h=h.slice(0,-1);omitted=true}if(h.length)l=l.filter(b=>b.time>=h.at(-1).time+span)}return {history:h,live:l,omitted}}
function ema(rows,n){let v;return rows.map(b=>({time:b.time,value:v=v===undefined?b.close:v+2/(n+1)*(b.close-v)}))}
function rsi(rows,n=14){let g=0,l=0,out=[];for(let i=1;i<rows.length;i++){let d=rows[i].close-rows[i-1].close;if(i<=n){g+=Math.max(d,0)/n;l+=Math.max(-d,0)/n}else{g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n}if(i>=n)out.push({time:rows[i].time,value:l===0?(g===0?50:100):100-100/(1+g/l)})}return out}
function macd(rows){let a=ema(rows,12),b=ema(rows,26),s;return a.map((v,i)=>{let d=v.value-b[i].value;s=s===undefined?d:s+.2*(d-s);return {time:v.time,value:d-s,color:d>=s?'#32b9a4':'#e57b89'}}).slice(25)}
function sync(series,old,next){let equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);if(old.length&&next.length>=old.length&&old.slice(0,-1).every((v,i)=>equal(v,next[i]))&&old.at(-1).time===next[old.length-1].time){for(let i=old.length-1;i<next.length;i++)if(i>=old.length||!equal(old[i],next[i]))series.update(next[i]);}else if(old.length||next.length)series.setData(next);return next}
const api={seconds,normalize,compose,ema,rsi,macd,sync};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.TradeProChart=api;
})(typeof globalThis!=='undefined'?globalThis:this);
