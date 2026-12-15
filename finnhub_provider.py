"""Finnhub REST adapter with an independent durable budget and shared ARM policy."""
import os, time, json, math, datetime, re
from contextlib import closing
import requests
from arm import lock, source, Blocked

US_EXCHANGES={'NASDAQ','NYSE','NYSE ARCA','AMEX','NYSE AMERICAN'}
def eligible(symbol, exchange):
    return exchange.strip().upper() in US_EXCHANGES and bool(re.fullmatch(r'[A-Z][A-Z0-9.-]{0,14}',symbol.upper()))

class Finnhub:
    def __init__(self,arm): self.arm=arm
    def init(self):
        with closing(self.arm.db()) as c,c:
            c.executescript('''CREATE TABLE IF NOT EXISTS finn_config(id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER, budget INTEGER, minute INTEGER);
CREATE TABLE IF NOT EXISTS finn_cache(key TEXT PRIMARY KEY, stamp REAL, payload TEXT);
CREATE TABLE IF NOT EXISTS finn_log(id INTEGER PRIMARY KEY, stamp REAL, feature TEXT, endpoint TEXT, symbol TEXT, result TEXT, calls INTEGER);
CREATE INDEX IF NOT EXISTS finn_log_stamp ON finn_log(stamp);
CREATE TABLE IF NOT EXISTS finn_pause(id INTEGER PRIMARY KEY CHECK(id=1), until REAL);
INSERT OR IGNORE INTO finn_config VALUES(1,1,300,30);''')
    def config(self):
        with closing(self.arm.db()) as c:return dict(c.execute('SELECT enabled,budget,minute FROM finn_config WHERE id=1').fetchone())
    def configured(self):return bool(os.getenv('FINNHUB_API_KEY')) and bool(self.config()['enabled'])
    def save(self,enabled,budget,minute):
        with lock,closing(self.arm.db()) as c,c:c.execute('UPDATE finn_config SET enabled=?,budget=?,minute=? WHERE id=1',(int(enabled),max(0,min(3000,int(budget))),max(1,min(50,int(minute)))))
    def summary(self):
        now=time.time();day=int(now//86400)*86400
        with closing(self.arm.db()) as c:
            used=c.execute('SELECT COALESCE(SUM(calls),0) FROM finn_log WHERE stamp>=?',(day,)).fetchone()[0]
            minute=c.execute('SELECT COALESCE(SUM(calls),0) FROM finn_log WHERE stamp>?',(now-60,)).fetchone()[0]
            pause=c.execute('SELECT until FROM finn_pause WHERE id=1').fetchone()
            recent=[dict(r) for r in c.execute('SELECT stamp,feature,endpoint,symbol,result,calls FROM finn_log ORDER BY id DESC LIMIT 20')]
            cached=c.execute('SELECT COUNT(*) FROM finn_cache').fetchone()[0]
        return dict(config=self.config(),key_present=bool(os.getenv('FINNHUB_API_KEY')),used=used,minute=minute,paused_until=pause[0] if pause else 0,recent=recent,cached=cached)
    def get(self,endpoint,symbol,exchange):
        symbol=symbol.upper();exchange=exchange.upper();kind=source.get()
        if endpoint not in ('quote','company-news') or not eligible(symbol,exchange):raise Blocked('Finnhub route requires an explicit supported US exchange')
        key=f'{endpoint}:{exchange}:{symbol}'
        with lock:
            now=time.time();day=int(now//86400)*86400;mode=self.arm.config();cfg=self.config()
            def log(c,result,calls=0):return c.execute('INSERT INTO finn_log(stamp,feature,endpoint,symbol,result,calls) VALUES(?,?,?,?,?,?)',(now,kind,endpoint,symbol,result,calls)).lastrowid
            with closing(self.arm.db()) as c,c:
                old=c.execute('SELECT stamp,payload FROM finn_cache WHERE key=?',(key,)).fetchone()
                ttl=14400 if endpoint=='company-news' else (120 if mode['mode']=='active' else 300)
                background=kind in ('scan','alerts','discover')
                reason=None
                if mode['mode']=='development':reason='offline'
                elif not self.configured():reason='provider disabled or key missing'
                elif kind=='simulator' and (mode['mode'] not in ('economy','active') or self.arm.market(symbol,exchange)!='open'):reason='simulator paused'
                elif kind=='startup' and mode['mode']=='manual':reason='manual startup'
                elif background and not self.arm.allowed(kind,symbol,exchange):reason='monitor paused'
                if old and now-old['stamp']<ttl and not reason:
                    log(c,'cache');return json.loads(old['payload'])
                if old and endpoint=='quote' and mode['closed'] and self.arm.market(symbol,exchange)=='closed' and kind!='refresh' and now-old['stamp']<86400:reason=reason or 'closed cache'
                c.execute('BEGIN IMMEDIATE')
                used=c.execute('SELECT COALESCE(SUM(calls),0) FROM finn_log WHERE stamp>=?',(day,)).fetchone()[0]
                minute=c.execute('SELECT COALESCE(SUM(calls),0) FROM finn_log WHERE stamp>?',(now-60,)).fetchone()[0]
                pause=c.execute('SELECT until FROM finn_pause WHERE id=1').fetchone()
                cap=min(cfg['budget'],{'development':0,'manual':100,'economy':300,'active':3000}[mode['mode']])
                if used>=cap:reason=reason or 'daily budget'
                if kind in ('scan','discover','simulator') and used>=int(cap*.8):reason=reason or 'background reserve'
                if minute>=cfg['minute']:reason=reason or 'minute budget'
                if pause and pause[0]>now:reason=reason or 'provider cooldown'
                if reason:
                    log(c,reason);c.commit()
                    if old and not background and kind not in ('nearby','simulator'):
                        data=json.loads(old['payload']);data['_arm_stale']=True;return data
                    raise Blocked('Finnhub blocked: '+reason)
                rid=log(c,'reserved',1)
            try:
                params={'symbol':symbol}
                if endpoint=='company-news':
                    today=datetime.datetime.now(datetime.timezone.utc).date();params.update({'from':str(today-datetime.timedelta(days=7)),'to':str(today)})
                r=requests.get('https://finnhub.io/api/v1/'+endpoint,params=params,headers={'X-Finnhub-Token':os.environ['FINNHUB_API_KEY']},timeout=15)
                if r.status_code==429:
                    with closing(self.arm.db()) as c,c:c.execute('INSERT OR REPLACE INTO finn_pause VALUES(1,?)',(time.time()+60,))
                    raise Blocked('Finnhub rate limited')
                r.raise_for_status();j=r.json()
                if endpoint=='quote':
                    p=float(j['c']);stamp=int(j['t']);prev=float(j['pc'])
                    if not math.isfinite(p) or p<=0 or not math.isfinite(prev) or prev<=0 or stamp<=0 or stamp>now+60:raise ValueError('Invalid quote')
                    data=dict(close=p,symbol=symbol,name=symbol,exchange=exchange,currency='USD',timestamp=stamp,datetime=datetime.datetime.fromtimestamp(stamp,datetime.timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC'),change=p-prev,percent_change=(p/prev-1)*100,is_market_open={'open':True,'closed':False}.get(self.arm.market(symbol,exchange)),_provider='Finnhub')
                else:
                    if not isinstance(j,list):raise ValueError('Invalid news')
                    items=[];seen=set()
                    for a in j:
                        if not isinstance(a,dict):continue
                        url=str(a.get('url',''));title=str(a.get('headline','')).strip()
                        if not title or not url.startswith(('https://','http://')) or url in seen:continue
                        try: stamp=int(a.get('datetime',0));published=datetime.datetime.fromtimestamp(stamp,datetime.timezone.utc).isoformat()
                        except (ValueError,TypeError,OverflowError,OSError):continue
                        if stamp<=0 or stamp>now+60:continue
                        seen.add(url);items.append(dict(title=title[:500],summary=str(a.get('summary',''))[:1500],source=str(a.get('source',''))[:120],url=url,published=published,stamp=stamp,image=str(a.get('image') or '')[:1000] if str(a.get('image') or '').startswith('https://') else None))
                    data={'items':sorted(items,key=lambda x:x['stamp'],reverse=True)[:20],'provider':'Finnhub'}
                data['_arm_received']=time.time()
                with closing(self.arm.db()) as c,c:
                    c.execute('INSERT OR REPLACE INTO finn_cache VALUES(?,?,?)',(key,time.time(),json.dumps(data)))
                    c.execute('UPDATE finn_log SET result=? WHERE id=?',('success',rid))
                return data
            except Exception:
                with closing(self.arm.db()) as c,c:c.execute('UPDATE finn_log SET result=? WHERE id=?',('failed',rid))
                raise Blocked('Finnhub request failed; see Resources. No automatic Twelve Data fallback.') from None
    def cached_news(self,symbol,exchange):
        key=f'company-news:{exchange.upper()}:{symbol.upper()}'
        with closing(self.arm.db()) as c:
            row=c.execute('SELECT payload FROM finn_cache WHERE key=?',(key,)).fetchone()
        return json.loads(row[0]) if row else None
