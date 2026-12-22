'use strict';
(() => {
  const ws=window.workspace, root=document.createElement('div'), mode='Desk 5m';
  root.id='desk82';
  document.querySelector('.pearlHero').after(root);
  root.innerHTML=`
    <div class="row dtitle"><h1>Intraday desk</h1><button id="health82">Feed health ↗</button></div>
    <div id="strip82"></div>
    <div class="dgrid">
      <article class="panel">
        <div class="row"><div id="price82"></div><div class="dframes"><button data-frame="1min">1m</button><button data-frame="5min">5m</button><button data-frame="15min">15m</button></div></div>
        <div id="plot82"></div><div class="row"><small id="source82"></small><button class="link" id="full82">Full chart ↗</button></div>
      </article>
      <article class="panel" id="call82">
        <div class="row"><small id="label82"></small><small id="time82"></small></div>
        <h2 id="verdict82"></h2><div id="brief82"></div>
        <div id="levels82"></div><div id="checks82"></div>
        <div class="dactions"><button class="primary" id="run82"></button><button id="why82" class="link">Why this call? ↗</button></div>
        <small role="status" id="notice82"></small>
      </article>
    </div>`;
  const dialog=document.createElement('dialog');
  dialog.id='detail82'; dialog.setAttribute('aria-labelledby','heading82');
  dialog.innerHTML='<div class="row"><h2 id="heading82"></h2><button aria-label="Close">×</button></div><div id="more82"></div>';
  document.body.append(dialog);
  dialog.querySelector('button').onclick=()=>dialog.close();
  const scan=document.createElement('article');
  scan.className='panel'; scan.id='scan82';
  scan.innerHTML='<div class="row"><h2>Watchlist scan</h2><button class="primary" id="scanRun82">Scan</button></div><small id="scanNote82"></small><div id="rank82"></div>';
  $('discover').prepend(scan);
  const skip=document.createElement('article');
  skip.className='panel';skip.id='skip82';skip.dataset.simViews786='Session';
  $('simWorkspace783').after(skip);skip.hidden=true;
  const now=()=>Date.now()/1000, stamp=t=>t?new Date(t*1000).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour12:false,hour:'2-digit',minute:'2-digit'}):'—',
    money=p=>Number.isFinite(p)?'$'+p.toFixed(p<10?4:2).replace(/(\.\d\d)00$/,'$1'):'—',
    pairs={'BUY NOW':['Entry eligible','green'],'WATCH CLOSE':['Watch breakout','gold'],'BUY ON BREAKOUT':['Watch entry','gold'],'BUY ON DIP':['Watch pullback','gold'],'AVOID':['Skip entry','red']},
    match=(x,y)=>x.symbol===y.symbol&&x.exchange===y.exchange,
    set=(id,html)=>{if($(id).innerHTML!==html)$(id).innerHTML=html};
  const jump=document.createElement('button');
  jump.textContent='Open intraday desk →';jump.className='link';
  document.querySelector('.intro').append(jump);
  jump.onclick=()=>{
    const sel=$('precisionOverview786').querySelector('.precisionMode786');
    sel.value=mode;sel.onchange();
    root.scrollIntoView({block:'start'})
  };
  let rows=[],frame='5min',other=null,request=0,lastEpoch=-1,boardSeq=0,scanSeq=0,streams=[],watch=null,kind='',issues={},busy=false;
  function stocks(){
    const a=[selected,...(window.deskWatch82||[])];
    return a.filter((x,i)=>['NASDAQ','NYSE','NYSE ARCA','AMEX','NYSE AMERICAN'].includes(x.exchange)&&a.findIndex(y=>match(x,y))===i).slice(0,4).map(({symbol,exchange})=>({symbol,exchange}));
  }
  function svg(bars,d,r){
    const mobile=$('plot82').clientWidth<520, W=mobile?348:760,H=mobile?258:356,R=W-(mobile?66:82),B=H-66,
      a=bars.slice(mobile?-32:-66), step=R/a.length,x=i=>(i+.5)*step;
    let levels=r?[[r.target,'Target','#007958'],[r.entry_floor,'Entry','#976110'],[r.stop,'Stop','#bc4055']]:[];
    levels=levels.filter(v=>Number.isFinite(v[0]));
    const v=a.flatMap(b=>[b.high,b.low,b.vwap]).concat(levels.map(v=>v[0]),d.price,r?.entry_ceiling).filter(Number.isFinite),
      lo=Math.min(...v),span=Math.max(Math.max(...v)-lo,.0001),y=p=>B-12-(p-lo)/span*(B-29),max=Math.max(...a.map(b=>b.volume),1);
    let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Completed ${frame} candles and volume">`;
    for(let i=0;i<=5;i++)s+=`<path d="M0 ${i*B/5+4}h${R}" stroke="var(--line)" opacity=".6"/>`;
    if(r)for(const [top,bot,c] of [[r.target,r.entry_ceiling,'#e7f8f3'],[r.entry_ceiling,r.entry_floor,'#fff2cf'],[r.entry_floor,r.stop,'#feebee']]){
      if(top>bot&&bot>0)s+=`<rect width="${R}" y="${y(top)}" height="${y(bot)-y(top)}" fill="${c}" opacity=".75"/>`;
    }
    const line=a.map((b,i)=>Number.isFinite(b.vwap)?x(i)+','+y(b.vwap):'').join(' ');
    s+=`<polyline points="${line}" fill="none" stroke="#6578bd" stroke-width="1.4"/>`;
    a.forEach((b,i)=>{
      const c=b.close>=b.open?'#008c7d':'#d54d67',w=step*.62,h=32*b.volume/max;
      s+=`<g fill="${c}"><title>${stamp(b.time)} ET · O ${money(b.open)} H ${money(b.high)} L ${money(b.low)} C ${money(b.close)}</title><path d="M${x(i)} ${y(b.high)}V${y(b.low)}" stroke="${c}"/><rect x="${x(i)-w/2}" y="${y(Math.max(b.open,b.close))}" width="${w}" height="${Math.max(1,Math.abs(y(b.open)-y(b.close)))}"/><rect x="${x(i)-w/2}" width="${w}" y="${H-24-h}" height="${h}" opacity=".38"/></g>`;
    });
    if(d.price)levels.push([d.price,'Last','#162a4a']);
    if(!levels.length)levels.push([a.at(-1).close,'Close','#576984']);
    let prev=-10;
    for(const [p,label,c] of levels.sort((a,b)=>b[0]-a[0])){
      let yy=Math.max(prev+15,y(p));prev=yy;
      s+=`<path d="M0 ${y(p)}H${R}l4 ${yy-y(p)}" fill="none" stroke="${c}" stroke-dasharray="4 4" opacity=".75"/><text x="${R+6}" y="${yy+4}" fill="${c}">${money(p)}</text>`;
      if(label!=='Last'&&a.length>=8&&r&&y(p)<B/2&&!mobile&&yy===y(p))s+=`<text x="3" y="${yy-4}" fill="${c}">${label}</text>`;
    }
    for(let i of [0,Math.floor(a.length/2),a.length-1])s+=`<text x="${i===0?0:i===a.length-1?R-34:x(i)-15}" y="${H-5}" fill="var(--muted)">${stamp(a[i].time)}</text>`;
    return s+'</svg>';
  }
  function render(){
    const enabled=ws.mode===mode && ws.US();
    jump.hidden=enabled||!ws.US();root.hidden=!enabled;document.body.classList.toggle('deskOn',enabled);
    if(lastEpoch!==epoch||!enabled){
      lastEpoch=epoch;watch=null;other=null;frame='5min';request++;$('notice82').textContent='';
      if(dialog.open)dialog.close();
      if(enabled)board();
    }
    if(!enabled)return;
    if(window.tradePrecision786?.prepared)delete issues[selected.symbol];
    const d=window.tradePrecision786||{},active=d.prepared&&d.expires>now()&&d.fresh&&now()-d.quote_time<=30,
      r=active?d.selected:null,ok=r&&pairs[d.decision]&&d.decision!=='AVOID', plan=ok?r:null,
      [label,color]=active&&pairs[d.decision]||[ws.busy?'Analyzing…':d.prepared?(d.expires<=now()?'Setup expired':'Data stale'):d.decision==='AVOID'?'Market closed':'No setup','muted'];
    $('label82').textContent=selected.symbol+' · 5M · '+ws.profile;
    $('time82').textContent=d.closed_at?stamp(d.closed_at)+' ET close':'Paper signal';
    $('verdict82').textContent=label;$('verdict82').className=color;
    $('call82').style.borderTopColor='var(--'+color+')';
    $('brief82').textContent=active&&d.decision==='BUY NOW'?r.strategy+' · Check spread and fees':d.reason||'Analyze a completed five-minute candle.';
    set('price82','<b>'+esc(selected.symbol)+'</b> <small>'+esc(selected.exchange)+'</small><strong>'+money(active?d.price:d.reference)+'</strong><small>'+(active?esc(d.provider):d.reference?'Last candle':'No quote')+'</small>');
    set('levels82',plan?[['Entry',r.entry_floor,'gold'],['Stop',r.stop,'red'],['Target',r.target,'green']].map(([k,p,c])=>`<div><small>${k}</small><b class="${c}">${money(p)}</b></div>`).join(''):'');
    const checks=r?[['Above VWAP',d.price>=d.vwap?'Yes':'No'],['Relative volume',Number.isFinite(d.technical?.relative_volume)?d.technical.relative_volume.toFixed(2)+'×':'—'],['Confirmation',r.ready?'Confirmed':'Pending']]:[];
    set('checks82',(plan?'<small>Zone '+money(r.entry_floor)+' – '+money(r.entry_ceiling)+' · '+(r.target_basis?.startsWith('Modeled')?'Modeled target':'Swing high')+'</small>':'')+checks.map(([k,v])=>'<div class="row"><span>'+k+'</span><b>'+v+'</b></div>').join(''));
    $('why82').textContent=d.prepared?'Why this call? ↗':'Check feed ↗';
    $('run82').disabled=ws.busy;
    $('run82').textContent=watch?'Cancel close watch':ws.busy?'Analyzing…':ok?(r.ready?'Arm entry alert':'Watch 5m close'):'Analyze 5m';
    $('run82').onclick=async()=>{
      if(watch){watch=null;$('notice82').textContent='';render();return}
      if(!ok||now()>=d.expires||now()-d.quote_time>30){await ws.analyzePrecision();board();return}
      if(r.ready){await ws.armEntry();return}
      watch={at:d.expires+4,profile:ws.profile,trigger:r.trigger};
      $('notice82').textContent='One recheck here after '+stamp(d.expires)+' ET. Keep this page open.';render()
    };
    for(const b of root.querySelectorAll('[data-frame]'))b.classList.toggle('active',b.dataset.frame===frame);
    const bars=frame==='5min'?d.chart:other?.bars;
    set('plot82',bars?.length?svg(bars,frame==='5min'&&active?d:{},frame==='5min'?plan:null):'<div class="dempty">'+esc(frame==='5min'?(ws.busy?'Checking history…':'No completed bars loaded'):other?.error||'Loading chart…')+'</div>');
    $('source82').textContent=frame==='5min'?(bars?.length?'5m · VWAP · Volume · ET':'Regular session · ET'):frame+' · history only · ET';
    if(d.prepared&&root.dataset.plan!==selected.symbol+d.expires){root.dataset.plan=selected.symbol+d.expires;board()}
    strip();
    if(dialog.open&&kind==='why')why();
  }
  function modal(k,title,content){
    kind=k;$('heading82').textContent=title;set('more82',content);
    if(!dialog.open)dialog.showModal();
  }
  function why(){
    const d=window.tradePrecision786||{},r=d.selected;
    if(!d.prepared)return health();
    const rr=r?.current_rr;
    modal('why',selected.symbol+' · '+$('verdict82').textContent,
      '<p>'+esc(d.reason)+'</p><small>'+esc(d.history_source)+' · Expires '+stamp(d.expires)+' ET</small>'+
      (r?'<h3>'+esc(r.strategy)+'</h3>'+Object.entries(r.checklist).map(([k,v])=>'<div class="row"><span>'+esc(k)+'</span><b class="'+(v?'green':'red')+'">'+(v?'Pass':'Fail')+'</b></div>').join('')+
      '<p>'+esc(r.target_basis||'No usable target')+(Number.isFinite(rr)&&rr>0?' · '+rr.toFixed(2)+'× gross reward/risk':'')+'</p>':'')+'<small>Observed trades only. Spread, fees and fill prices can change the result.</small>');
  }
  $('why82').onclick=why;
  $('full82').onclick=()=>{show('charts');$('interval').value=frame;$('interval').onchange()};
  for(const b of root.querySelectorAll('[data-frame]'))b.onclick=async()=>{
    frame=b.dataset.frame;const n=++request;other=null;render();
    if(frame==='5min')return;
    try{
      const h=await api('/api/trade-plan','POST',query(frame));
      if(n!==request)return;
      const bars=(h.chart_rows||[]).map(x=>({...x,time:typeof x.time==='number'?x.time:Date.parse(x.time)/1000,volume:x.volume||0})).filter(x=>!x.provisional&&Number.isFinite(x.time)&&[x.high,x.open,x.close,x.low].every(Number.isFinite));
      other={bars,error:'No history available'};
    }catch(e){if(n===request)other={error:e.message}}
    if(n===request)render();
  };
  function spark(values){
    if(!values?.length)return '';
    const min=Math.min(...values),range=Math.max(.00001,Math.max(...values)-min);
    return '<svg viewBox="0 0 88 34" aria-label="Recent five minute closes"><polyline fill="none" stroke="currentColor" stroke-width="2" points="'+values.map((v,i)=>i*86/(values.length-1)+','+(31-28*(v-min)/range)).join(' ')+'"/></svg>';
  }
  function state(x){
    if(issues[x.symbol])return ['Scan blocked','red'];
    if(x.state!=='Fresh')return [x.state,'muted'];
    if(now()-x.quote_time>30)return ['Stale','muted'];
    if(!x.valid||now()>=x.expires)return [x.expires?'Expired':'Analyze','muted'];
    return pairs[x.decision]||['Pending trade','muted'];
  }
  function strip(){
    const fresh=rows.filter(x=>x.state==='Fresh'&&now()-x.quote_time<=30).length;
    $('health82').textContent=(rows.length?fresh+'/'+rows.length+' fresh · ':'')+'Feed health ↗';
    $('strip82').hidden=rows.length<2;
    const tile=(x,i,rank)=>{
      const [title,c]=state(x);
      return `<button class="${match(x,selected)?'current':''}" data-index="${i}"><span><b>${rank||''}${esc(x.symbol)}</b><small class="${c}">${esc(title)}</small></span>${spark(x.closes)}<b>${money(now()-x.quote_time<=30?x.price:null)}</b></button>`;
    };
    set('strip82',rows.map((x,i)=>tile(x,i)).join(''));
    const order=['Entry eligible','Watch breakout','Watch entry','Watch pullback','Skip entry'];
    const rank=x=>{const i=order.indexOf(state(x)[0]);return i===-1?6:i};
    const ranked=[...rows].sort((a,b)=>rank(a)-rank(b));
    set('rank82',ranked.map((x,i)=>tile(x,rows.indexOf(x),(i+1)+' · ')+(issues[x.symbol]?'<small>'+esc(issues[x.symbol])+'</small>':'')).join(''));
    if(dialog.open&&kind==='health')health();
  }
  function health(){
    modal('health','Feed health',rows.map(x=>`<div class="dfeed"><div class="row"><b>${esc(x.symbol)}</b><b>${esc(x.state)}</b></div><small>${esc(x.provider||'No active feed')} · ${x.age===null?'No timestamp':x.age+'s old'} · ${x.closed_at?'5m close '+stamp(x.closed_at)+' ET':'No 5m setup'}</small><div>${esc(issues[x.symbol]||(!x.valid?'Analyze to refresh history':x.reason||''))}</div></div>`).join('')+'<p>Fresh trades must be within 30 seconds. Desk 5m requires a streaming provider and complete regular-session history.</p><button id="res82">Resources →</button>');
    $('res82').onclick=()=>{dialog.close();show('resources')};
  }
  $('health82').onclick=health;
  for(const id of ['strip82','rank82'])$(id).onclick=e=>{
    const x=rows[e.target.closest('button')?.dataset.index];
    if(x){show('overview');selectStock(x.symbol,x.exchange);scrollTo(0,0)}
  };
  async function board(){
    if(document.hidden||!['overview','discover'].includes(tab))return;
    const n=++boardSeq,stocksNow=stocks();
    scan.hidden=ws.mode!==mode;
    if(scan.hidden)return;
    if(!busy)$('scanNote82').textContent='Selected stock + favorites · up to '+stocksNow.length+' history requests per scan · '+ws.profile;
    $('scanRun82').disabled=busy||!stocksNow.length;
    try{
      const out=await api('/api/desk/board','POST',{stocks:stocksNow,profile:ws.profile});
      if(n!==boardSeq)return;
      rows=out.rows||[];strip();
    }catch(e){
      if(n!==boardSeq)return;
      rows=[];strip();$('health82').textContent='Feed unavailable';$('scanNote82').textContent=e.message
    }
  }
  function stop(){
    for(const stream of streams)stream.close();
    streams=[];scanSeq++;busy=false;
    $('scanRun82').textContent='Scan';
  }
  $('scanRun82').onclick=async()=>{
    stop();busy=true;issues={};
    const n=scanSeq,targets=stocks(),profile=ws.profile;
    $('scanRun82').disabled=true;$('scanRun82').textContent='Scanning…';
    for(const x of targets){
      if(n!==scanSeq)return;
      $('scanNote82').textContent='Checking '+x.symbol+' · '+profile;
      try{
        const d=await api('/api/precision','POST',{...x,mode,profile});
        if(n!==scanSeq)return;
        if(d.prepared&&!match(x,selected)&&!d.fresh){
          const es=new EventSource('/api/live/quotes?'+new URLSearchParams({...x,interval:300}));
          streams.push(es);
          es.onerror=()=>es.close();
          es.onmessage=e=>{if(JSON.parse(e.data).state==='capacity')es.close()};
        }
      }catch(err){if(n===scanSeq)issues[x.symbol]=err.message}
    }
    if(n!==scanSeq)return;
    busy=false;$('scanRun82').textContent='Scan';board();ws.loadOpportunities();
  };
  function sim(d){
    const a=d.skips||[],total=a.reduce((v,x)=>v+x.count,0);
    skip.hidden=!d.session;
    if(skip.hidden)return;
    const palette=['#007974','#ca8532','#587abe','#a75b74','#467c95','#8375b5','#667583'];
    const missing=(d.universe||[]).filter(x=>x.live&&x.live.state!=='receiving');
    set('skip82','<div class="row"><h2>Why trades were skipped</h2><b>'+total+' skips</b></div>'+
      (missing.length?'<p class="gold">'+esc(missing.map(x=>x.symbol+' · '+x.live.state).join(' / '))+'</p>':'')+
      (total?'<div class="seg82">'+a.map((x,i)=>`<i style="background:${palette[i]};flex:${x.count}"></i>`).join('')+'</div>'+
      a.map((x,i)=>`<div class="row"><span><i style="background:${palette[i]}"></i>${esc(x.label)}</span><b>${x.count} · ${(100*x.count/total).toFixed(1)}%</b></div>`).join('')+'<small>Recorded WAIT decisions · Full reasons in Strategy Arena</small>':'<small>No recorded skips yet. Check the session and stream status above.</small>'));
  }
  function navigate(){stop();if(watch){watch=null;$('notice82').textContent='Close watch canceled on navigation.'}board();render()}
  let key='';
  window.desk82={render,navigate,sim,changed(){const k=JSON.stringify(stocks());if(key!==k){key=k;board()}}};
  window.addEventListener('resize',render);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else{render();board()}});
  setInterval(()=>{if(!document.hidden&&['overview','discover'].includes(tab))board()},10000);
  setInterval(async()=>{
    if(document.hidden)return;
    if(tab==='overview'&&rows.some(x=>x.state==='Fresh'&&now()-x.quote_time>30||x.valid&&now()>=x.expires))strip();
    if(tab==='discover'){strip();if(streams.length&&!rows.some(x=>x.expires>now())&&!busy)stop()}
    if(tab!=='overview'||root.hidden)return;
    const d=window.tradePrecision786;
    if(d?.fresh&&(d.expires<=now()||now()-d.quote_time>30))render();
    if(watch&&watch.profile!==ws.profile){watch=null;render()}
    if(watch&&now()>=watch.at&&!ws.busy){
      const task=watch;watch=null;
      if(now()-task.at>60){$('notice82').textContent='Recheck missed while inactive.';render();return}
      const ep=epoch;await ws.analyzePrecision();
      const result=window.tradePrecision786;
      if(epoch===ep&&task.profile===ws.profile&&ws.mode===mode){
        $('notice82').textContent=result?.closed_at===task.at-4?(result.reference>task.trigger?'Closed above ':'Did not close above ')+money(task.trigger)+' · '+stamp(result.closed_at)+' ET':'Close unavailable. Check feed health.';
        board()
      }
    }
  },1000);
  render();board();
})();
