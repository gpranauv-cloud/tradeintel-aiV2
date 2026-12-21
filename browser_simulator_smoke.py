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
        ts=end-(99-i)*span;close=base+math.sin(i*.21)*.12+i*.0005;op=close+.017*math.sin(i*1.7)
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
    from browser_support import dashboard_html,navigate;html=dashboard_html(root)
    for name in ['lightweight-charts.js','pro-chart.js','native-chart.js']:
        f=root/name;html=html.replace(f'<script src="/assets/{name}"></script>', '<script>'+ (f.read_text() if f.exists() and name!='lightweight-charts.js' else '// unavailable')+'\n</script>')
    shim="""<script>const fixtures=FIXTURES;const simFixture=SIMFIXTURE;let simResponse=simFixture;let readyFixture={sessions:[],session:null};let store={'tradeintel.selection':JSON.stringify({symbol:'LAES',exchange:'NASDAQ'})};Object.defineProperty(window,'localStorage',{value:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]}});window.fetch=async(path,opts={})=>{let url=String(path).split('?')[0],data=null,status=200;if(url==='/api/simulator')data=simResponse;else if(url.startsWith('/api/simulator/')){simFixture.session.state=JSON.parse(opts.body).action==='pause'?'paused':'running';data=simFixture}else if(url==='/api/trade-plan'||url==='/api/data-engine/history'){let q=JSON.parse(opts.body);data=fixtures[q.interval]||fixtures['1day']}else if(url==='/api/quote')data={symbol:'LAES',exchange:'NASDAQ',currency:'USD',price:3.56,change:.05,percent_change:1.42,is_market_open:true,name:'SEALSQ',provider:'Finnhub',timestamp:Math.floor(Date.now()/1000)};else if(url==='/api/live/status')data={enabled:true};else if(url==='/api/watch')data=[];else if(url==='/api/realtime')data={config:{enabled:true,portfolio:true,discover:true,cap:5},mode:'active',rows:[{symbol:'LAES',exchange:'NASDAQ',providers:['Finnhub'],consumers:['Alerts','Portfolio','Discover'],state:'receiving',quote:{price:3.56,provider:'Finnhub',timestamp:Date.now()/1000}}],processed:4,dropped:0,notification_drops:0};else if(url==='/api/realtime/portfolio')data={totals:{USD:{cost:100,value:105,missing:0}},rows:[{symbol:'LAES',exchange:'NASDAQ',currency:'USD',state:'receiving',value:105,pnl:5,quote:{price:3.56,provider:'Finnhub',timestamp:Date.now()/1000}}]};else if(url==='/api/portfolio'||url==='/api/price-alerts'||url==='/api/events'||url==='/api/scan-status')data=[];else if(url==='/api/discovery')data={enabled:true,rows:[]};else if(url!=='/api/cached-news'){data={detail:'Not part of chart smoke test'};status=400}return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}})};window.EventSource=class {constructor(url){this.url=url;this.t=setInterval(()=>{if(!this.onmessage)return;let now=Math.floor(Date.now()/1000);let sym=new URL('https://tradeintel.test'+url).searchParams.get('symbol');let series={};for(let sec of [60,300,900,1800,3600]){let t=Math.floor(now/sec)*sec;series[sec]=[{start:t,open:3.55,high:3.59,low:3.54,close:3.57,volume:25,forming:true}]};this.onmessage({data:JSON.stringify({provider:'Finnhub',feed:'Finnhub trade feed',state:'receiving',tick:{symbol:sym,timestamp:now,price:3.57,sequence:now},series,diagnostics:{accepted:7,delay_seconds:.3},connection:{}})})},250)}close(){clearInterval(this.t)}};</script>""".replace('FIXTURES',fixtures).replace('SIMFIXTURE',json.dumps(report,allow_nan=False))
    html=html.replace('<head>','<head>'+shim,1)
    page.set_content(html,wait_until='domcontentloaded');navigate(page,'simulator');page.wait_for_timeout(800)
    assert 'Account equity' in page.locator('#simSummary').text_content(),page.locator('#simStatus').text_content()
    assert 'LAES' in page.locator('#simUniverse').text_content()
    assert 'LAES' in page.locator('#simPositions783').text_content()
    assert 'Daily loss limit' in page.locator('#simRisk783').text_content()
    page.locator('[data-sim-view786="Journal"]').click()
    assert 'BUY' in page.locator('#simJournal').text_content()
    page.locator('[data-sim-view786="Strategy Arena"]').click()
    assert page.locator('#simArenaCards785 .arenaCard785').count()==5
    assert 'Support Rebound' in page.locator('#simArenaCards785').text_content()
    page.locator('[data-sim-view786="Predictions"]').click()
    assert 'Directional accuracy' in page.locator('#simForecastSummary785').text_content()
    assert 'Pending' in page.locator('#simForecastJournal785').text_content()
    assert page.locator('#simArenaCurve785 polyline').count()>=5
    page.locator('[data-sim-view786="Strategy Arena"]').click()
    page.locator('#simArenaPanel785').screenshot(path=str(root/'arena_desktop.png'))
    page.locator('[data-sim-view786="Predictions"]').click()
    page.locator('#simForecastPanel785').screenshot(path=str(root/'predictions_desktop.png'))
    page.locator('[data-sim-view786="Session"]').click()
    page.locator('#simInspect783').select_option('SLNH');assert 'FAIL' in page.locator('#simChecks783').text_content()
    page.locator('#simInspect783').select_option('LAES');assert 'PASS' in page.locator('#simChecks783').text_content()
    page.locator('#simControls button',has_text='Pause').click();page.wait_for_timeout(400);assert 'paused' in page.locator('#simState783').text_content()
    page.locator('#simControls button',has_text='Start / resume').click();page.wait_for_timeout(400);assert 'running' in page.locator('#simState783').text_content()
    page.evaluate("window.scrollTo(0,0)");page.screenshot(path=str(root/'simulator_desktop.png'),full_page=True)
    page.set_viewport_size({'width':390,'height':844});page.evaluate("window.scrollTo(0,0)");page.wait_for_timeout(500)
    assert page.locator('#simWorkspace783').bounding_box()['width']<390
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    page.screenshot(path=str(root/'simulator_mobile.png'),full_page=True)
    page.locator('[data-sim-view786="Strategy Arena"]').click()
    page.locator('#simArenaPanel785').screenshot(path=str(root/'arena_mobile.png'))
    page.locator('[data-sim-view786="Session"]').click()
    page.evaluate('simResponse=readyFixture');page.locator('#simRefresh').click();page.wait_for_timeout(500);assert page.locator('#simSetup').is_visible();assert page.locator('#simCapital').input_value()=='1000'
    page.locator('#simCapital').fill('200');assert '$200.00' in page.locator('#simSummary').text_content()
    page.locator('#simExplore8').uncheck()
    page.locator('#simArena785').check();assert '5 virtual accounts' in page.locator('#simArenaEstimate785').text_content()
    assert '$1000.00 total virtual capital' in page.locator('#simArenaEstimate785').text_content()
    page.locator('#simProfile784').select_option('Aggressive');assert '5 minutes' in page.locator('#simProfileInfo784').text_content();assert page.locator('#simRisk').input_value()=='2'
    page.locator('#simStrategies784 input[value="Breakout"]').uncheck();assert page.locator('#simStrategies784 input:checked').count()==3
    page.locator('#simProfile784').select_option('Balanced');page.locator('#simStrategies784 input[value="Breakout"]').check()
    page.locator('[data-sim-view786="Strategy Arena"]').click()
    assert page.locator('#simStrategyStats784').is_visible();assert page.locator('#simRejections784').is_visible()
    page.evaluate("window.scrollTo(0,0)");page.screenshot(path=str(root/'simulator_mobile_setup.png'),full_page=True)
    print('Browser errors:',errors);assert not errors,errors
    print('Simulator UI smoke passed with synthetic API fixtures');browser.close()
