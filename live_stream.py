"""Shared, demand-driven Finnhub trade stream. No REST requests, no credentials in UI."""
import json, math, os, threading, time
from collections import Counter
from urllib.parse import urlencode
import websocket
from live_candles import LiveCandles, INTERVALS

class LiveStream:
    def __init__(self, policy, key=lambda:os.getenv('FINNHUB_API_KEY'), connect=websocket.create_connection):
        self.policy,self.key,self.connect=policy,key,connect
        self.candles=LiveCandles(); self.lock=threading.RLock(); self.refs=Counter(); self.ticks={}; self.state='idle'; self.events=0; self.stop=threading.Event(); self.thread=None
    def acquire(self,symbol,exchange):
        with self.lock:
            if sum(self.refs.values())>=30 or (symbol not in self.refs and len(self.refs)>=11):raise ValueError('Stream subscription capacity reached')
            self.refs[symbol]+=1
            if not self.thread or not self.thread.is_alive():
                self.stop.clear();self.thread=threading.Thread(target=self.run,daemon=True);self.thread.start()
    def release(self,symbol):
        with self.lock:
            self.refs[symbol]-=1
            if self.refs[symbol]<=0:self.refs.pop(symbol,None);self.ticks.pop(symbol,None);self.candles.clear(symbol)
    def ingest(self,message,subscribed):
        try: d=json.loads(message)
        except (ValueError,TypeError):return
        if not isinstance(d,dict) or d.get('type')!='trade' or not isinstance(d.get('data'),list):return
        now=time.time()
        with self.lock:
            for t in d['data']:
                try:
                    s=t['s'];p=float(t['p']);stamp=float(t['t'])/1000
                    if s not in subscribed or s not in self.refs or not math.isfinite(p) or p<=0 or not math.isfinite(stamp) or stamp>now+10 or stamp<now-86400:continue
                    if stamp<self.ticks.get(s,{}).get('timestamp',0):continue
                    try: volume=float(t.get('v',0))
                    except (ValueError,TypeError): volume=0
                    if not math.isfinite(volume) or volume<0:volume=0
                    if now-stamp<=30:self.candles.add(s,p,stamp,volume)
                    self.events+=1;self.ticks[s]={'symbol':s,'price':p,'timestamp':stamp,'received_at':now,'sequence':self.events}
                except (KeyError,TypeError,ValueError,OverflowError):continue
    def snapshot(self,symbol,interval=None):
        with self.lock:
            tick=self.ticks.get(symbol); state=self.state
            if state=='connected':state='awaiting_trade' if not tick else 'receiving' if time.time()-tick['timestamp']<=30 else 'stale'
            return {'state':state,'tick':dict(tick) if tick else None,'subscriptions':sorted(self.refs),'events':self.events, **({'candles':self.candles.snapshot(symbol,interval,time.time()),'interval':interval,'series':{str(i):self.candles.snapshot(symbol,i,time.time()) for i in INTERVALS}} if interval in INTERVALS else {})}
    def run(self):
        ws=None;sub=set();delay=1;last_message=0
        try:
            while not self.stop.is_set():
                with self.lock: desired=set(self.refs)
                try: allowed=self.policy() and bool(self.key())
                except Exception:allowed=False
                if not desired or not allowed:
                    if ws:ws.close();ws=None
                    sub.clear()
                    with self.lock:self.state='idle' if not desired else 'disabled';self.ticks.clear();self.candles.clear()
                    self.stop.wait(1);continue
                try:
                    if ws is None:
                        self.state='connecting';ws=self.connect('wss://ws.finnhub.io?'+urlencode({'token':self.key()}),timeout=5);ws.settimeout(1);last_message=time.monotonic();sub.clear();self.state='connected'
                    for s in sub-desired:ws.send(json.dumps({'type':'unsubscribe','symbol':s}))
                    for s in desired-sub:ws.send(json.dumps({'type':'subscribe','symbol':s}))
                    sub=desired
                    try:
                        msg=ws.recv()
                        if not msg:raise ConnectionError('closed')
                        last_message=time.monotonic();delay=1
                        try: payload=json.loads(msg)
                        except ValueError:payload={}
                        if isinstance(payload,dict) and payload.get('type')=='error':raise ConnectionError('provider error')
                        self.ingest(msg,sub)
                    except websocket.WebSocketTimeoutException:
                        if time.monotonic()-last_message>60:raise ConnectionError('heartbeat timeout')
                except Exception:
                    self.state='reconnecting'
                    if ws:
                        try:ws.close()
                        except Exception:pass
                    ws=None;sub.clear()
                    with self.lock:self.ticks.clear();self.candles.clear()
                    self.stop.wait(delay);delay=min(60,delay*2)
        finally:
            if ws:
                try:ws.close()
                except Exception:pass
            with self.lock:self.state='idle';self.ticks.clear();self.candles.clear()
    def shutdown(self):self.stop.set()
