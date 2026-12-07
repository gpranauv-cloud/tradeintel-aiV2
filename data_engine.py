"""Opt-in US IEX adapter and shared provider routing. No brokerage endpoints."""
import os, time, json, threading, math
from datetime import datetime, timezone, timedelta
from contextlib import closing
from urllib.parse import quote
import requests, websocket
from live_stream import LiveStream
from finnhub_provider import eligible
from arm import source, Blocked

DEFAULT=dict(enabled=False, preference='Finnhub', fallback=False, historical=False, cap=10, daily=100, minute=20)
class AlpacaStream(LiveStream):
    def __init__(self,policy,cap,connect=websocket.create_connection):
        super().__init__(policy, key=lambda:os.getenv('ALPACA_API_KEY'), connect=connect)
        self.cap=cap;self.acks=set();self.corrections=0
    def acquire(self,symbol,exchange):
        with self.lock:
            if symbol not in self.refs and len(self.refs)>=self.cap():raise ValueError('Alpaca capacity reached')
            super().acquire(symbol,exchange)
    def error(self,message):
        msg=str(message)
        for k in ('ALPACA_API_KEY','ALPACA_API_SECRET'):
            v=os.getenv(k)
            if v:msg=msg.replace(v,'[redacted]').replace(quote(v,safe=''),'[redacted]')
        super().error(msg)
    def ingest_alpaca(self,message,sub):
        try:items=json.loads(message)
        except (ValueError,TypeError):items=None
        if not isinstance(items,list):
            with self.lock:self.malformed+=1
            return False
        trades=[];auth=False
        with self.lock:
            for t in items:
                if not isinstance(t,dict):self.malformed+=1;continue
                kind=t.get('T')
                if kind=='error':
                    self.error('Alpaca '+str(t.get('code',''))+': '+str(t.get('msg','provider error')));raise ConnectionError('Alpaca provider error')
                if kind=='success' and t.get('msg')=='authenticated':auth=True
                elif kind=='subscription':self.acks=set(t.get('trades',[])) & sub
                elif kind=='t':
                    try:stamp=datetime.fromisoformat(t['t'].replace('Z','+00:00')); stamp=stamp.timestamp()*1000 if stamp.tzinfo else None
                    except (ValueError,KeyError,TypeError,AttributeError,OverflowError):stamp=None
                    trades.append(dict(s=t.get('S'),p=t.get('p'),t=stamp,v=t.get('s',0)))
                elif kind in ('c','x'):self.corrections+=1
            super().ingest(json.dumps({'type':'trade','data':trades}),sub)
        return auth
    def snapshot(self,symbol,interval=None):
        with self.lock:
            d=super().snapshot(symbol,interval);d['diagnostics']['subscription_acknowledged']=symbol in self.acks;d['connection']['corrections_unapplied']=self.corrections;return d
    def run(self):
        ws=None;sub=set();delay=1
        try:
            while not self.stop.is_set():
                with self.lock:desired=set(self.refs)
                try:allowed=self.policy() and self.key() and os.getenv('ALPACA_API_SECRET')
                except Exception:allowed=False
                if not desired or not allowed:
                    if ws:
                        try:ws.close()
                        except Exception:pass
                        ws=None
                    sub.clear()
                    with self.lock:self.state='idle' if not desired else 'disabled';self.sent.clear();self.fresh.clear();self.acks.clear()
                    self.stop.wait(1);continue
                try:
                    if ws is None:
                        with self.lock:self.state='connecting'
                        ws=self.connect('wss://stream.data.alpaca.markets/v2/iex',timeout=5);ws.settimeout(1)
                        ws.send(json.dumps(dict(action='auth',key=self.key(),secret=os.getenv('ALPACA_API_SECRET'))))
                        deadline=time.monotonic()+8;authenticated=False
                        while time.monotonic()<deadline and not authenticated:
                            try:authenticated=self.ingest_alpaca(ws.recv(),set())
                            except websocket.WebSocketTimeoutException:continue
                        if not authenticated:raise ConnectionError('Alpaca authentication timeout')
                        with self.lock:self.state='connected';self.fresh.clear()
                        sub.clear()
                    for action,syms in [('unsubscribe',sub-desired),('subscribe',desired-sub)]:
                        if syms:
                            ws.send(json.dumps(dict(action=action,trades=sorted(syms))))
                            with self.lock:
                                if action=='subscribe':
                                    self.sent.update(syms)
                                    for s in syms:
                                        if s in self.refs:self.record(s)['subscription_sent_at']=time.time()
                                else:self.sent.difference_update(syms);self.fresh.difference_update(syms);self.acks.difference_update(syms)
                    sub=desired
                    try:
                        message=ws.recv()
                        if not message:raise ConnectionError('Connection closed')
                        self.ingest_alpaca(message,sub);delay=1
                    except websocket.WebSocketTimeoutException:pass # sparse IEX trading is not a socket failure
                except Exception as exc:
                    if str(exc)!='Alpaca provider error':self.error(str(exc))
                    with self.lock:self.state='reconnecting';self.reconnects+=1;self.sent.clear();self.fresh.clear();self.acks.clear()
                    if ws:
                        try:ws.close()
                        except Exception:pass
                    ws=None;sub.clear();self.stop.wait(delay);delay=min(delay*2,60)
        finally:
            if ws:
                try:ws.close()
                except Exception:pass
            with self.lock:self.state='idle';self.sent.clear();self.fresh.clear();self.acks.clear()

class DataEngine:
    def __init__(self,arm,finn_stream,finn_allowed,http=requests.get):
        self.arm=arm;self.finn_allowed=finn_allowed;self.http=http;self.lock=threading.RLock();self.history_lock=threading.Lock();self.compare_lock=threading.Lock()
        self.alpaca=AlpacaStream(self.alpaca_allowed,lambda:self.config()['cap']);self.streams={'Finnhub':finn_stream,'Alpaca':self.alpaca}
    def init(self):
        with closing(self.arm.db()) as c,c:
            c.executescript('''CREATE TABLE IF NOT EXISTS data_engine_config(id INTEGER PRIMARY KEY CHECK(id=1),data TEXT);CREATE TABLE IF NOT EXISTS alpaca_usage(stamp REAL,result TEXT);CREATE INDEX IF NOT EXISTS alpaca_usage_stamp ON alpaca_usage(stamp);CREATE TABLE IF NOT EXISTS alpaca_cache(key TEXT PRIMARY KEY,stamp REAL,data TEXT);''')
            c.execute('INSERT OR IGNORE INTO data_engine_config VALUES(1,?)',(json.dumps(DEFAULT),))
    def config(self):
        with closing(self.arm.db()) as c:return {**DEFAULT,**json.loads(c.execute('SELECT data FROM data_engine_config WHERE id=1').fetchone()[0])}
    def save(self,d):
        if d['preference'] not in ('Finnhub','Alpaca','Automatic'):raise ValueError('Invalid preference')
        if not d['enabled'] and (d['historical'] or d['preference']=='Alpaca' or d['fallback']):raise ValueError('Enable Alpaca first')
        with closing(self.arm.db()) as c,c:c.execute('UPDATE data_engine_config SET data=? WHERE id=1',(json.dumps(d),))
        return self.summary()
    def alpaca_allowed(self):return self.config()['enabled'] and self.arm.config()['mode']!='development' and bool(os.getenv('ALPACA_API_KEY') and os.getenv('ALPACA_API_SECRET'))
    def allowed(self,name):return self.finn_allowed() if name=='Finnhub' else self.alpaca_allowed()
    def summary(self):
        now=time.time()
        with closing(self.arm.db()) as c:
            used=c.execute('SELECT COUNT(*) FROM alpaca_usage WHERE stamp>=?',(int(now//86400)*86400,)).fetchone()[0];minute=c.execute('SELECT COUNT(*) FROM alpaca_usage WHERE stamp>?',(now-60,)).fetchone()[0]
        return dict(config=self.config(),key_present=bool(os.getenv('ALPACA_API_KEY') and os.getenv('ALPACA_API_SECRET')),alpaca_allowed=self.alpaca_allowed(),finnhub_allowed=self.finn_allowed(),used=used,minute=minute,feed='IEX',paper_orders=False)
    def acquire(self,symbol,exchange,compare=False):
        if not eligible(symbol,exchange):raise ValueError('Explicit US exchange required')
        cfg=self.config();preferred='Alpaca' if cfg['preference']=='Alpaca' else 'Finnhub';other='Alpaca' if preferred=='Finnhub' else 'Finnhub'
        candidates=[preferred,other] if compare or cfg['fallback'] or cfg['preference']=='Automatic' else [preferred]
        acquired=[]
        for name in candidates:
            if self.allowed(name):
                try:self.streams[name].acquire(symbol,exchange);acquired.append(name)
                except ValueError:continue
        if not acquired:raise ValueError('No enabled streaming provider or capacity')
        return acquired
    def release(self,symbol,names):
        for n in names:self.streams[n].release(symbol)
    def snapshot(self,symbol,interval,names,active=None):
        allowed=[n for n in names if self.allowed(n)]
        if not allowed:return {'state':'disabled','tick':None,'provider':None,'series':{}}
        snaps={n:self.streams[n].snapshot(symbol,interval) for n in allowed}
        # Sticky routing: retain a fresh active feed; switch only to a fresh alternative.
        chosen=active if active in snaps else allowed[0]
        if snaps[chosen]['state']!='receiving':
            chosen=next((n for n in allowed if snaps[n]['state']=='receiving'),chosen)
        return {**snaps[chosen],'provider':chosen,'feed':'IEX' if chosen=='Alpaca' else 'Finnhub trade feed','provider_states':{n:v['state'] for n,v in snaps.items()}}
    def history(self,symbol,exchange,interval):
        """Explicit opt-in for manual analysis only. IEX bars stay separate from other feeds."""
        tf={'1min':'1Min','5min':'5Min','15min':'15Min','30min':'30Min','1h':'1Hour','4h':'4Hour','1day':'1Day','1week':'1Week','1month':'1Month'}[interval]
        if not eligible(symbol,exchange) or not self.alpaca_allowed():raise Blocked('Alpaca historical access disabled')
        key=f'{exchange}:{symbol}:{tf}:iex';now=time.time();cfg=self.config()
        with self.history_lock:
            now=time.time()
            if not self.alpaca_allowed():raise Blocked('Alpaca disabled')
            with closing(self.arm.db()) as c,c:
                old=c.execute('SELECT stamp,data FROM alpaca_cache WHERE key=?',(key,)).fetchone()
                if old and now-old['stamp']<300:return json.loads(old['data'])
                c.execute('BEGIN IMMEDIATE')
                day=int(now//86400)*86400
                c.execute('DELETE FROM alpaca_usage WHERE stamp<?',(day-86400,))
                if c.execute('SELECT COUNT(*) FROM alpaca_usage WHERE stamp>=?', (day,)).fetchone()[0]>=cfg['daily'] or c.execute('SELECT COUNT(*) FROM alpaca_usage WHERE stamp>?',(now-60,)).fetchone()[0]>=cfg['minute']:raise Blocked('Alpaca local quota exhausted')
                if c.execute("SELECT COUNT(*) FROM alpaca_usage WHERE result='429' AND stamp>?",(now-60,)).fetchone()[0]:raise Blocked('Alpaca rate limit cooldown')
                rid=c.execute("INSERT INTO alpaca_usage VALUES(?, 'reserved')",(now,)).lastrowid
            result='failed'
            try:
                days={'1min':7,'5min':14,'15min':30,'30min':60,'1h':90,'4h':180,'1day':500,'1week':2200,'1month':4000}[interval]
                r=self.http('https://data.alpaca.markets/v2/stocks/'+quote(symbol,safe='')+'/bars',headers={'APCA-API-KEY-ID':os.getenv('ALPACA_API_KEY'),'APCA-API-SECRET-KEY':os.getenv('ALPACA_API_SECRET')},params={'feed':'iex','timeframe':tf,'start':(datetime.now(timezone.utc)-timedelta(days=days)).isoformat(),'limit':250,'sort':'desc','adjustment':'split'},timeout=15)
                if r.status_code==429:result='429'
                r.raise_for_status();rows=[]
                for b in r.json()['bars'] or []:
                    t=datetime.fromisoformat(b['t'].replace('Z','+00:00'))
                    values={k:float(b[v]) for k,v in [('open','o'),('high','h'),('low','l'),('close','c'),('volume','v')]}
                    if not all(math.isfinite(x) for x in values.values()) or min(values[k] for k in ('open','high','low','close'))<=0 or values['volume']<0 or values['low']>min(values['open'],values['close']) or values['high']<max(values['open'],values['close']):raise ValueError('Invalid bar')
                    rows.append(dict(time=t.isoformat(),**values))
                rows.sort(key=lambda b:b['time'])
                if len(rows)<2:raise ValueError('Insufficient bars')
                data=[rows,dict(symbol=symbol,exchange=exchange,currency='USD',provider='Alpaca',feed='IEX',timezone='UTC',chart_received_at=now)]
                with closing(self.arm.db()) as c,c:
                    c.execute('INSERT OR REPLACE INTO alpaca_cache VALUES(?,?,?)',(key,now,json.dumps(data)));c.execute('DELETE FROM alpaca_cache WHERE key IN (SELECT key FROM alpaca_cache ORDER BY stamp DESC LIMIT -1 OFFSET 128)')
                result='success';return data
            except Exception:raise Blocked('Alpaca historical request failed; verify credentials and feed') from None
            finally:
                with closing(self.arm.db()) as c,c:c.execute('UPDATE alpaca_usage SET result=? WHERE rowid=?',(result,rid))
    def shutdown(self):self.alpaca.shutdown()
