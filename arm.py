"""Single-process market-data gateway. Durable reservations before outbound I/O."""
import json, time, threading, os, contextvars
from contextlib import closing
import sqlite3
import requests
source=contextvars.ContextVar('arm_source',default='manual')
lock=threading.RLock()
DEFAULT={'mode':'development','budget':0,'minute':7,'scan':False,'alerts':False,'discover':False,'closed':True}
class Blocked(ValueError): pass
class Gateway:
    def __init__(self,path,clock): self.path=path; self.clock=clock
    def db(self):
        c=sqlite3.connect(self.path,timeout=15);c.row_factory=sqlite3.Row;return c
    def init(self):
        with closing(self.db()) as c,c:
            c.executescript('''CREATE TABLE IF NOT EXISTS arm_config(id INTEGER PRIMARY KEY CHECK(id=1), data TEXT);
CREATE TABLE IF NOT EXISTS arm_cache(key TEXT PRIMARY KEY, stamp REAL, payload TEXT);
CREATE TABLE IF NOT EXISTS arm_log(id INTEGER PRIMARY KEY, stamp REAL, feature TEXT, endpoint TEXT, symbol TEXT, result TEXT, credits INTEGER);
CREATE INDEX IF NOT EXISTS arm_log_stamp ON arm_log(stamp);
CREATE TABLE IF NOT EXISTS arm_pause(id INTEGER PRIMARY KEY CHECK(id=1), until REAL);
''')
            c.execute('INSERT OR IGNORE INTO arm_config VALUES(1,?)',(json.dumps(DEFAULT),))
    def config(self):
        with closing(self.db()) as c:return {**DEFAULT,**json.loads(c.execute('SELECT data FROM arm_config WHERE id=1').fetchone()[0])}
    def save(self,d):
        if d['mode'] not in ('development','manual','economy','active'):raise ValueError('Invalid mode')
        ceiling={'development':0,'manual':100,'economy':250,'active':750}[d['mode']]
        d['budget']=max(0,min(ceiling,int(d['budget'])));d['minute']=max(1,min(7,int(d['minute'])))
        with lock,closing(self.db()) as c,c:c.execute('UPDATE arm_config SET data=? WHERE id=1',(json.dumps(d),))
        return d
    def market(self,s,e):
        if not e and s in ('BTC/USD','ETH/USD'):e='CRYPTO'
        return self.clock(e,s).get('state','unknown')
    def allowed(self,kind,s='',e=''):
        d=self.config()
        return d['mode'] in ('economy','active') and d.get(kind,False) and (not d['closed'] or self.market(s,e) in ('open','continuous'))
    def log(self,c,ep,s,result,credits=0):
        return c.execute('INSERT INTO arm_log(stamp,feature,endpoint,symbol,result,credits) VALUES(?,?,?,?,?,?)',(time.time(),source.get(),ep,s,result,credits)).lastrowid
    def summary(self):
        now=time.time();day=int(now//86400)*86400
        with closing(self.db()) as c:
            used=c.execute('SELECT COALESCE(SUM(credits),0) FROM arm_log WHERE stamp>=?',(day,)).fetchone()[0]
            minute=c.execute('SELECT COALESCE(SUM(credits),0) FROM arm_log WHERE stamp>?',(now-60,)).fetchone()[0]
            counts=dict(c.execute('SELECT result,COUNT(*) FROM arm_log WHERE stamp>=? GROUP BY result',(day,)).fetchall())
            groups=[dict(r) for r in c.execute('SELECT feature,SUM(credits) credits,COUNT(*) events FROM arm_log WHERE stamp>=? GROUP BY feature ORDER BY credits DESC',(day,))]
            recent=[dict(r) for r in c.execute('SELECT stamp,feature,endpoint,symbol,result,credits FROM arm_log ORDER BY id DESC LIMIT 30')]
            pause=c.execute('SELECT until FROM arm_pause WHERE id=1').fetchone()
            cached=c.execute('SELECT COUNT(*) FROM arm_cache').fetchone()[0]
        return dict(config=self.config(),used=used,minute=minute,counts=counts,groups=groups,recent=recent,cached=cached,paused_until=pause[0] if pause else 0,reset=day+86400)
    def get(self,ep,params):
        p={k:v for k,v in params.items() if k!='apikey'};s=str(p.get('symbol',''));e=str(p.get('exchange',''))
        if ep!='symbol_search' and (',' in s or not s):raise Blocked('Single symbol required')
        p['symbol']=s.upper() if ep!='symbol_search' else s.casefold()
        if e:p['exchange']=e.upper()
        key=ep+':'+json.dumps(p,sort_keys=True);now=time.time();kind=source.get()
        # All outbound calls serialized, including identical cache misses. No retry loops.
        with lock:
            now=time.time()
            d=self.config()
            with closing(self.db()) as c,c:
                old=c.execute('SELECT * FROM arm_cache WHERE key=?',(key,)).fetchone()
                ttl=86400 if ep=='symbol_search' else (300 if d['mode']!='active' else 120) if ep=='quote' else {'1min':60,'5min':300,'15min':900,'30min':1800,'1h':3600,'4h':14400,'1day':21600,'1week':86400,'1month':86400}.get(p.get('interval'),900)
                # Never promote a cached forming bar to a confirmed 5m close.
                if old and ep=='time_series' and p.get('interval')=='5min' and int(old['stamp']//300)!=int(now//300):
                    ttl=0
                if old and now-old['stamp']<ttl and not (kind=='simulator' and (d['mode'] not in ('economy','active') or self.market(s,e)!='open')) and not (kind in ('scan','alerts','discover') and not self.allowed(kind,s,e)):
                    self.log(c,ep,s,'cache');data=json.loads(old['payload'])
                    if d['mode']=='development' and ep=='quote':data['_arm_stale']=True
                    return data
                reason=None
                if d['mode']=='development':reason='offline'
                elif kind=='simulator' and (d['mode'] not in ('economy','active') or self.market(s,e)!='open'):reason='simulator paused'
                elif kind=='startup' and d['mode']=='manual':reason='manual mode; refresh explicitly'
                elif kind in ('scan','alerts','discover') and not self.allowed(kind,s,e):reason='monitor paused'
                elif old and ep=='quote' and d['closed'] and self.market(s,e)=='closed' and kind!='refresh' and now-old['stamp']<86400:reason='closed cache'
                pause=c.execute('SELECT until FROM arm_pause WHERE id=1').fetchone()
                if pause and pause[0]>now:reason=reason or 'provider cooldown'
                day=int(now//86400)*86400
                # BEGIN IMMEDIATE serializes reservations with other DB connections.
                c.execute('BEGIN IMMEDIATE')
                daily=c.execute('SELECT COALESCE(SUM(credits),0) FROM arm_log WHERE stamp>=?',(day,)).fetchone()[0]
                minute=c.execute('SELECT COALESCE(SUM(credits),0) FROM arm_log WHERE stamp>?',(now-60,)).fetchone()[0]
                if daily>=d['budget']:reason=reason or 'daily budget'
                # Reserve last 20% of the daily allowance for explicit user requests and price alerts.
                if kind in ('scan','discover','simulator') and daily>=int(d['budget']*.8):reason=reason or 'background reserve' 
                if minute>=d['minute']:reason=reason or 'minute budget'
                if reason:
                    self.log(c,ep,s,reason)
                    # Never feed stale quotes to live alerts or stale analyses to buy/sell logic.
                    if old and (ep=='symbol_search' or (ep=='quote' and kind not in ('alerts','scan','discover','nearby','simulator'))):
                        data=json.loads(old['payload']);data['_arm_stale']=True;return data
                    c.commit();raise Blocked('Market data blocked: '+reason)
                token=os.getenv('TWELVE_DATA_API_KEY')
                if not token:raise Blocked('Market data API key missing')
                rid=self.log(c,ep,s,'reserved',1)
            try:
                r=requests.get('https://api.twelvedata.com/'+ep,params={**p,'apikey':token},timeout=25)
                j={} if r.status_code==429 else r.json();code=j.get('code') if isinstance(j,dict) else None
                if r.status_code==429 or str(code)=='429':
                    # Ambiguous provider quota errors: conservative pause until UTC reset.
                    with closing(self.db()) as c,c:c.execute('INSERT OR REPLACE INTO arm_pause VALUES(1,?)',(day+86400,))
                    raise Blocked('Provider quota exceeded; paused until UTC reset')
                r.raise_for_status()
                # Provider headers report minute consumption; suspend if none remains.
                try:
                    left=int(r.headers.get('api-credits-left','999'))
                    if left<=0:
                        with closing(self.db()) as c,c:c.execute('INSERT OR REPLACE INTO arm_pause VALUES(1,?)',(time.time()+60,))
                except (ValueError,TypeError):pass
                expected={'quote':'close','time_series':'values','symbol_search':'data'}[ep]
                if not isinstance(j,dict) or expected not in j:raise Blocked('Market data unavailable')
                with closing(self.db()) as c,c:
                    j['_arm_received']=time.time()
                    c.execute('INSERT OR REPLACE INTO arm_cache VALUES(?,?,?)',(key,time.time(),json.dumps(j)))
                    c.execute('UPDATE arm_log SET result=? WHERE id=?',('success',rid))
                return j
            except Exception:
                with closing(self.db()) as c,c:c.execute('UPDATE arm_log SET result=? WHERE id=?',('failed',rid))
                raise Blocked('External request failed; check Resources audit') from None
