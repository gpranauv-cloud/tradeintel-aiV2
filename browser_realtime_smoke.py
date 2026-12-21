import os
import sys, math, time, json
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

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(e.stack or str(e)))
    frame_data={f:history(f) for f in ['1min','5min','15min','30min','1h','4h','1day','1week','1month','1year']}
    fixtures=json.dumps(frame_data,allow_nan=False)
    from browser_support import dashboard_html,navigate;html=dashboard_html(root)
    for name in ['lightweight-charts.js','pro-chart.js','native-chart.js']:
        f=root/name;html=html.replace(f'<script src="/assets/{name}"></script>', '<script>'+ (f.read_text() if f.exists() and name!='lightweight-charts.js' else '// unavailable')+'\n</script>')
    shim="""<script>const fixtures=FIXTURES;let store={'tradeintel.selection':JSON.stringify({symbol:'LAES',exchange:'NASDAQ'})};Object.defineProperty(window,'localStorage',{value:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]}});window.fetch=async(path,opts={})=>{let url=String(path).split('?')[0],data=null,status=200;if(url==='/api/trade-plan'||url==='/api/data-engine/history'){let q=JSON.parse(opts.body);data=fixtures[q.interval]||fixtures['1day']}else if(url==='/api/quote')data={symbol:'LAES',exchange:'NASDAQ',currency:'USD',price:3.56,change:.05,percent_change:1.42,is_market_open:true,name:'SEALSQ',provider:'Finnhub',timestamp:Math.floor(Date.now()/1000)};else if(url==='/api/live/status')data={enabled:true};else if(url==='/api/watch')data=[];else if(url==='/api/realtime')data={config:{enabled:true,portfolio:true,discover:true,cap:5},mode:'active',rows:[{symbol:'LAES',exchange:'NASDAQ',providers:['Finnhub'],consumers:['Alerts','Portfolio','Discover'],state:'receiving',quote:{price:3.56,provider:'Finnhub',timestamp:Date.now()/1000}}],processed:4,dropped:0,notification_drops:0};else if(url==='/api/realtime/portfolio')data={totals:{USD:{cost:100,value:105,missing:0}},rows:[{symbol:'LAES',exchange:'NASDAQ',currency:'USD',state:'receiving',value:105,pnl:5,quote:{price:3.56,provider:'Finnhub',timestamp:Date.now()/1000}}]};else if(url==='/api/portfolio'||url==='/api/price-alerts'||url==='/api/events'||url==='/api/scan-status')data=[];else if(url==='/api/discovery')data={enabled:true,rows:[]};else if(url!=='/api/cached-news'){data={detail:'Not part of chart smoke test'};status=400}return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}})};window.EventSource=class {constructor(url){this.url=url;this.t=setInterval(()=>{if(!this.onmessage)return;let now=Math.floor(Date.now()/1000);let sym=new URL('https://tradeintel.test'+url).searchParams.get('symbol');let series={};for(let sec of [60,300,900,1800,3600]){let t=Math.floor(now/sec)*sec;series[sec]=[{start:t,open:3.55,high:3.59,low:3.54,close:3.57,volume:25,forming:true}]};this.onmessage({data:JSON.stringify({provider:'Finnhub',feed:'Finnhub trade feed',state:'receiving',tick:{symbol:sym,timestamp:now,price:3.57,sequence:now},series,diagnostics:{accepted:7,delay_seconds:.3},connection:{}})})},250)}close(){clearInterval(this.t)}};</script>""".replace('FIXTURES',fixtures)
    html=html.replace('<head>','<head>'+shim,1)
    page.set_content(html,wait_until='domcontentloaded');navigate(page,'resources');page.wait_for_timeout(750)
    assert 'LAES' in page.locator('#rtRows').text_content();assert page.locator('#rtEnabled').is_checked();assert 'Processed events' in page.locator('#rtMetrics').text_content()
    page.locator("#resources .subnav76 button",has_text="Configuration").click()
    page.locator('#rtPanel').scroll_into_view_if_needed();page.screenshot(path=str(root/'monitoring_mock.png'))
    navigate(page,'portfolio');page.wait_for_timeout(500);assert '105' in page.locator('#rtPortfolioRows').text_content();assert 'unrealised P/L' in page.locator('#rtPortfolioTotals').text_content()
    navigate(page,'discover');page.wait_for_timeout(500);assert 'LAES' in page.locator('#rtDiscoverRows').text_content()
    navigate(page,'alerts');page.wait_for_timeout(500);assert 'LAES' in page.locator('#rtAlertRows').text_content()
    page.set_viewport_size({'width':390,'height':844});navigate(page,'resources');page.wait_for_timeout(500);assert page.locator('#rtPanel').bounding_box()['width']<390
    print('Browser errors:',errors);assert not errors,errors
    print('Monitoring UI smoke passed with synthetic API fixtures');browser.close()
