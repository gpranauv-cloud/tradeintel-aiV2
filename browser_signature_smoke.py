import os
import sys, math, time, json, sqlite3, tempfile
from pathlib import Path
from datetime import datetime,timezone
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parent))
import app
root=Path(__file__).resolve().parent;now=int(time.time()); minute=now//60*60
base=3.56

def history(frame):
    span={'1min':60,'5min':300,'15min':900,'30min':1800,'1h':3600,'4h':14400,'1day':86400,'1week':604800,'1month':2592000,'1year':31536000}.get(frame,86400)
    end=now//span*span-2*span
    rows=[]
    for i in range(100):
        ts=end-(99-i)*span;close=base+math.sin(i*.21)*.07+i*.0005+.018*math.sin(i*2.7)+.022*math.cos(i*1.12);op=close+.017*math.sin(i*1.7)
        rows.append(dict(time=datetime.fromtimestamp(ts,timezone.utc).isoformat(),open=op,high=max(op,close)+.012,low=min(op,close)-.011,close=close,volume=1000+i*10))
    a=app.timeframe_analysis(rows);return dict(rows=rows,chart_rows=app.chart_rows(rows,{'timezone':'UTC'},frame),analysis=a,plan=app.trade_plan(a),meta={'symbol':'LAES','exchange':'NASDAQ','currency':'USD','timezone':'UTC'})

from simulator import Simulator
from strategies import NAMES
from contextlib import closing
with tempfile.TemporaryDirectory() as tmp:
    def db():
        c=sqlite3.connect(tmp+'/sim.db');c.row_factory=sqlite3.Row;return c
    sim=Simulator(db,None,None,None,lambda:True);sim.init()
    stocks=[dict(symbol=x,exchange='NASDAQ') for x in ('LAES','NVDA','SLNH','SOFI','AAPL')]
    sid=sim.create(dict(capital=1000,stocks=stocks,interval=15,days=5,allocation_pct=20,risk_pct=1,daily_loss_pct=3,fee=.05,slippage_bps=10,execution_mode='live',profile='Balanced',strategies=list(NAMES),adaptive=True,arena=True,validation=True));sim.control(sid,'start')
    for i,(sym,price) in enumerate([('LAES',3.56),('NVDA',150.57),('SLNH',.351),('SOFI',13.1),('AAPL',230)]):
        plan=dict(bar='fixture-hour',buy_now='BUY WATCH' if i<2 else 'WAIT',sell_now='MONITOR',reason='Completed bullish breakout with volume' if i<2 else 'Volume or breakout confirmation missing',risk={'price':price*.975},buy={'price':price*1.08},entry_floor=price*.99,entry_ceiling=price*1.01,technical={'trend':'Bullish','atr':price*.04},roadmap={'bias':'Bullish' if i<2 else 'Neutral'},checklist={'Bullish trend':True,'RSI in range':True,'Volume confirmation':i<2,'Breakout confirmed':i<2,'Observed reward/risk ≥ 2':True,'Price near confirmation':True})
        plan['strategy']='Support Rebound' if i==0 else 'Trend Pullback' if i==1 else 'Breakout'
        plan['strategy_results']=[dict(strategy=n,eligible=i<2 and n==plan['strategy'],failed=[] if i<2 and n==plan['strategy'] else ['Volume confirmation'],checklist={'Volume confirmation':i<2 and n==plan['strategy']},risk=plan['risk'],buy=plan['buy'],entry_floor=plan['entry_floor'],entry_ceiling=plan['entry_ceiling'],score=100 if i<2 and n==plan['strategy'] else 50,current_rr=3.2) for n in NAMES]
        sim.observe_group(sid,sym,dict(price=price,timestamp=time.time()-2,currency='USD',provider='Finnhub'),plan,time.time()+7200)
    report=sim.report();report['live_health']={'dropped':0,'simulator_error':None,'simulator_errors':0}
    for x in report['universe']:
        x['live']=dict(state='receiving',quote=dict(price=x.get('last_price'),provider='Finnhub',timestamp=time.time()))
    with closing(db()) as c,c:c.execute("UPDATE sim_sessions SET note='Synthetic browser fixture — two virtual positions; no real orders' WHERE id=?",(sid,))
    report['session']['note']='Synthetic browser fixture — two virtual positions; no real orders'

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(e.stack or str(e)))
    frame_data={f:history(f) for f in ['1min','5min','15min','30min','1h','4h','1day','1week','1month','1year']}
    fixtures=json.dumps(frame_data,allow_nan=False)
    from test_precision import PrecisionTests
    import precision
    test=PrecisionTests();test.setUp();scale=3.56/10.02
    data={f:([{**r,**{k:r[k]*scale for k in ('open','high','low','close')}} for r in rows],{**meta,'symbol':'LAES'}) for f,(rows,meta) in test.data.items()}
    plan=precision.prepare(data,'Intraday',test.session,test.now,'LAES','NASDAQ')
    verdict=precision.decide(plan,{**test.q,'symbol':'LAES','price':3.56},test.now)
    assert verdict['decision']=='BUY NOW',verdict
    verdict.update(prepared=True,expires=time.time()+120,quote_time=time.time(),evaluated_at=time.time())
    # Provide an uneven price path in the rendered fixture while preserving each bar's OHLC range.
    for j,bar in enumerate(verdict.get('chart',[])[:-2]):
        shift=.010*math.sin(j*.4)+.004*math.sin(j*2.46)+.003*math.cos(j*1.19)
        for k in ('open','close','low','high'):bar[k]+=shift
    news=dict(_arm_received=time.time(),items=[dict(title='Example: Semiconductor demand and earnings outlook',summary='Synthetic browser fixture: review revenue, guidance and demand before assessing a setup.',source='Demo publisher',published=datetime.fromtimestamp(now-1800,timezone.utc).isoformat(),url='https://example.com/earnings'),dict(title='Example: New commercial partnership',summary='Synthetic example: verify contract value and delivery timing.',source='Demo publisher',published=datetime.fromtimestamp(now-3600,timezone.utc).isoformat(),url='https://example.com/partnership'),dict(title='Example: Financing and dilution risk',summary='Synthetic example: review financing terms.',source='Demo publisher',published=datetime.fromtimestamp(now-7200,timezone.utc).isoformat(),url='https://example.com/financing')])
    summary=dict(watch=[dict(symbol=s,exchange='NASDAQ',quote=dict(price=v,provider='Finnhub',timestamp=now)) for s,v in [('LAES',3.56),('NVDA',150.57),('SLNH',.351),('SOFI',13.1)]],simulator=dict(equity=1000,cash=600,capital=1000,pnl=0,positions=2,orders=2,state='running'))
    for i,row in enumerate(summary['watch']):
        row.update(name=['SEALSQ Corp','NVIDIA','Soluna Holdings','SoFi Technologies'][i],currency='USD',percent_change=[1.42,2.14,-1.22,0.92][i],
                   closes=[3+(.03 if i!=2 else -.02)*j+math.sin(j*.67+i)*.105+.065*math.cos(j*2.0+i) for j in range(30)])
    paper=dict(cash=1000,marked_equity=1000,realized=0,positions=[],orders=[])

    from browser_support import dashboard_html,navigate;html=dashboard_html(root)
    for name in ['lightweight-charts.js','pro-chart.js','native-chart.js']:
        f=root/name;html=html.replace(f'<script src="/assets/{name}"></script>', '<script>'+ (f.read_text() if f.exists() and name!='lightweight-charts.js' else '// unavailable')+'\n</script>')
    shim="""<script>const fixtures=FIXTURES;const precisionFixture=PRECISION_FIXTURE;const newsFixture=NEWS_FIXTURE;const summaryFixture=SUMMARY_FIXTURE;const paperFixture=PAPER_FIXTURE;const simFixture=SIMFIXTURE;let simResponse=simFixture;window.alertHotfixRequests=[];let alertFixture=[{id:1,symbol:'LAES',exchange:'NASDAQ',direction:'below',target:3,purpose:'Price watch',repeat:0,enabled:1,last_price:null,checked:null,error:null,fired:0,monitor_state:'Paused',monitor_reason:'Automatic price alerts disabled in Resources',delivery:null},{id:2,symbol:'LAES',exchange:'NASDAQ',direction:'at_below',target:3,purpose:'Stop loss',repeat:0,enabled:0,last_price:2.99,checked:'2026-12-16 15:30:00',error:null,fired:1,monitor_state:'Triggered / off',monitor_reason:'Not evaluating',delivery:{state:'Failed',detail:'0 accepted, 1 failed; device receipt not verified'}}];let readyFixture={sessions:[],session:null};let store={'tradeintel.selection':JSON.stringify({symbol:'LAES',exchange:'NASDAQ'})};Object.defineProperty(window,'localStorage',{value:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]}});window.fetch=async(path,opts={})=>{let url=String(path).split('?')[0],data=null,status=200;if(url==='/api/precision')data=precisionFixture;else if(url==='/api/precision/signals')data=[];else if(url==='/api/precision/opportunities')data={rows:[]};else if(url==='/api/company-news')data=newsFixture;else if(url==='/api/signature/summary')data=summaryFixture;else if(url==='/api/paper-ticket')data=paperFixture;else if(url==='/api/market-clock')data={exchange:'NASDAQ',state:'open',start:new Date(Date.now()-3600000).toISOString(),end:new Date(Date.now()+3600000).toISOString(),boundary:new Date(Date.now()+3600000).toISOString()};else if(url==='/api/simulator')data=simResponse;else if(url.startsWith('/api/simulator/')){simFixture.session.state=JSON.parse(opts.body).action==='pause'?'paused':'running';data=simFixture}else if(url==='/api/trade-plan'||url==='/api/data-engine/history'){let q=JSON.parse(opts.body);data=fixtures[q.interval]||fixtures['1day']}else if(url==='/api/quote')data={symbol:'LAES',exchange:'NASDAQ',currency:'USD',price:3.56,change:.05,percent_change:1.42,is_market_open:true,name:'SEALSQ',provider:'Finnhub',timestamp:Math.floor(Date.now()/1000)};else if(url==='/api/live/status')data={enabled:true};else if(url==='/api/watch')data=[];else if(url==='/api/realtime')data={config:{enabled:true,portfolio:true,discover:true,cap:5},mode:'active',rows:[{symbol:'LAES',exchange:'NASDAQ',providers:['Finnhub'],consumers:['Alerts','Portfolio','Discover'],state:'receiving',quote:{price:3.56,provider:'Finnhub',timestamp:Date.now()/1000}}],processed:4,dropped:0,notification_drops:0};else if(url==='/api/realtime/portfolio')data={totals:{USD:{cost:100,value:105,missing:0}},rows:[{symbol:'LAES',exchange:'NASDAQ',currency:'USD',state:'receiving',value:105,pnl:5,quote:{price:3.56,provider:'Finnhub',timestamp:Date.now()/1000}}]};else if(url==='/api/price-alerts/enable-live'){window.alertHotfixRequests.push({enable:true});alertFixture[0].monitor_state='Monitoring';alertFixture[0].monitor_reason='Fresh shared trade feed';data={ok:true}}else if(url==='/api/price-alerts'){if(opts.method==='POST'){window.alertHotfixRequests.push(JSON.parse(opts.body));data={id:3,live_requested:true}}else data=alertFixture}else if(url==='/api/portfolio'||url==='/api/events'||url==='/api/scan-status')data=[];else if(url==='/api/discovery')data={enabled:true,rows:[]};else if(url!=='/api/cached-news'){data={detail:'Not part of chart smoke test'};status=400}return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}})};window.EventSource=class {constructor(url){this.url=url;this.t=setInterval(()=>{if(!this.onmessage)return;let now=Math.floor(Date.now()/1000);let sym=new URL('https://tradeintel.test'+url).searchParams.get('symbol');let series={};for(let sec of [60,300,900,1800,3600]){let t=Math.floor(now/sec)*sec;series[sec]=[{start:t,open:3.55,high:3.59,low:3.54,close:3.57,volume:25,forming:true}]};this.onmessage({data:JSON.stringify({provider:'Finnhub',feed:'Finnhub trade feed',state:'receiving',tick:{symbol:sym,timestamp:now,price:3.57,sequence:now},series,diagnostics:{accepted:7,delay_seconds:.3},connection:{}})})},250)}close(){clearInterval(this.t)}};</script>""".replace('FIXTURES',fixtures).replace('SIMFIXTURE',json.dumps(report,allow_nan=False)).replace('PRECISION_FIXTURE',json.dumps(verdict,allow_nan=False)).replace('NEWS_FIXTURE',json.dumps(news)).replace('SUMMARY_FIXTURE',json.dumps(summary)).replace('PAPER_FIXTURE',json.dumps(paper))

    html=html.replace('<head>','<head>'+shim,1)
    page.set_default_timeout(4000)
    page.set_content(html,wait_until='domcontentloaded',timeout=12000)
    page.add_style_tag(content='#session:after{content:"Sample data";color:#61738a;font-weight:500}')
    page.wait_for_timeout(920)
    page.screenshot(path=str(root/'desktop.png'))
    print('Loaded',errors,flush=True)
    page.locator('#analyze').click()
    page.wait_for_function("!document.querySelector('#analyze').disabled")
    assert page.locator('#instrument').inner_text().startswith('LAES')
    page.locator('#sections button',has_text='Price action').click()
    assert page.locator('#priceChart786').is_visible()
    page.locator('#sections button',has_text='Paper trade').click()
    assert page.locator('#ticket8').is_visible()
    page.locator('#sections button',has_text='Analysis').click()
    page.evaluate('window.scrollTo(0,0)')
    for tab in ['overview','charts','news','alerts','portfolio','discover','settings','resources','simulator']:
        navigate(page,tab);page.wait_for_timeout(180)
        assert page.locator('#'+tab).is_visible(),tab
        print(tab,errors,flush=True)
        if tab in ('overview','charts','simulator','news'):page.screenshot(path=str(root/('signature_'+tab+'_desktop.png')),timeout=4000,full_page=True)
        if tab=='overview':assert page.locator('#overview .signal786').inner_text()=='BUY NOW'
        if tab=='alerts':
            page.locator('#alertRows').get_by_text('Automatic price alerts disabled in Resources').wait_for()
            assert 'Notification: Failed' in page.locator('#alertRows').inner_text()
            page.locator('#enableLiveAlerts').click()
            page.locator('#alertRows').get_by_text('Fresh shared trade feed').wait_for()
            assert page.locator('#alertEnableLive').is_checked()
            page.locator('#direction').select_option('at_below');page.locator('#target').fill('3')
            page.locator('#alertForm button[type=submit], #alertForm button.primary').first.click()
            page.wait_for_function("window.alertHotfixRequests.some(r=>r.direction==='at_below' && r.enable_live===true && r.target===3)")
            print('Alert hotfix controls and status passed',flush=True)
            page.screenshot(path=str(root/'alert_hotfix_desktop.png'),timeout=4000,full_page=True)
        if tab=='news':
            assert 'Example:' in page.locator('#finnNewsBody').inner_text()
            page.locator('#finnNewsBody [data-save-news8]').first.click()
            page.locator('[data-news8=Saved]').click()
            assert page.locator('#finnNewsBody [data-save-news8]').count()==1
            page.locator('[data-news8=All]').click()
    for view in ['Strategy Arena','Predictions','Journal','Session']:
        page.locator(f'#simViewNav786 button[data-sim-view786="{view}"]').click();page.wait_for_timeout(100)
    page.set_viewport_size({'width':390,'height':844});navigate(page,'overview');page.wait_for_timeout(250)
    page.wait_for_timeout(480)
    page.screenshot(path=str(root/'phone.png'))
    page.screenshot(path=str(root/'signature_overview_mobile.png'),timeout=4000,full_page=True)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    navigate(page,'news');page.wait_for_timeout(250)
    page.screenshot(path=str(root/'signature_news_mobile.png'),timeout=4000,full_page=True)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    navigate(page,'alerts');page.wait_for_timeout(250)
    assert page.locator('#enableLiveAlerts').is_visible()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    page.screenshot(path=str(root/'alert_hotfix_mobile.png'),timeout=4000,full_page=True)
    for tab in ('charts','portfolio','discover','simulator','settings','resources'):
        navigate(page,tab)
        page.wait_for_timeout(200)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), tab
    assert not errors,errors
    print('Nine-tab smoke passed (synthetic fixtures)',flush=True);browser.close()
