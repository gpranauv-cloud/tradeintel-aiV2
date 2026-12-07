"""Shared demand-driven Finnhub stream with bounded cache and diagnostics."""
import json, math, os, re, threading, time
from collections import Counter, OrderedDict
from urllib.parse import urlencode, quote
import websocket
from live_candles import LiveCandles, INTERVALS

class LiveStream:
    def __init__(self, policy, key=lambda:os.getenv('FINNHUB_API_KEY'), connect=websocket.create_connection):
        self.policy,self.key,self.connect=policy,key,connect
        self.candles=LiveCandles(); self.lock=threading.RLock(); self.refs=Counter(); self.ticks={}; self.state='idle'; self.events=0; self.stop=threading.Event(); self.thread=None
        self.records=OrderedDict(); self.sent=set(); self.fresh=set(); self.messages=0; self.reconnects=0; self.last_message=None; self.last_error=None; self.last_error_at=None; self.malformed=0; self.unmatched=0
    def record(self,symbol):
        if symbol not in self.records:
            self.records[symbol]={'raw':0,'accepted':0,'rejected':0,'delayed':0,'out_of_order':0,'invalid_volume':0,'last_received':None,'last_trade':None,'delay_seconds':None,'reasons':Counter(),'subscription_sent_at':None}
        self.records.move_to_end(symbol)
        while len(self.records)>32:
            old=next(k for k in self.records if k not in self.refs and k!=symbol)
            self.records.pop(old); self.candles.clear(old); self.ticks.pop(old,None)
        return self.records[symbol]
    def acquire(self,symbol,exchange):
        with self.lock:
            if sum(self.refs.values())>=30 or (symbol not in self.refs and len(self.refs)>=11):raise ValueError('Stream subscription capacity reached')
            self.refs[symbol]+=1;self.record(symbol)
            if not self.thread or not self.thread.is_alive():
                self.stop.clear();self.thread=threading.Thread(target=self.run,daemon=True);self.thread.start()
    def release(self,symbol):
        with self.lock:
            if symbol not in self.refs:return
            self.refs[symbol]-=1
            if self.refs[symbol]<=0:
                self.refs.pop(symbol,None);self.fresh.discard(symbol)
    def error(self,message):
        # Provider errors are untrusted. Never expose the key or URLs containing it.
        msg=str(message)
        try:key=self.key()
        except Exception:key=None
        if key:msg=msg.replace(key,'[redacted]').replace(quote(key,safe=''),'[redacted]')
        msg=re.sub(r'(?i)(token|api[_ -]?key|authorization)\s*[:=]\s*[^\s&,;]+',r'\1=[redacted]',msg)
        msg=re.sub(r'(?i)\b(?:https?|wss?)://\S+','[url redacted]',msg)
        with self.lock:self.last_error=msg[:300];self.last_error_at=time.time()
    def ingest(self,message,subscribed):
        with self.lock:
            self.messages+=1;self.last_message=time.time()
            try:d=json.loads(message)
            except (ValueError,TypeError):self.malformed+=1;return
            if not isinstance(d,dict):self.malformed+=1;return
            if d.get('type')=='error':self.error(d.get('msg') or d.get('message') or 'Provider error without message');return
            if d.get('type')!='trade':return
            if not isinstance(d.get('data'),list):self.malformed+=1;return
            now=time.time()
            for t in d['data']:
                if not isinstance(t,dict) or not isinstance(t.get('s'),str):self.malformed+=1;continue
                s=t['s']
                if s not in subscribed or s not in self.refs:self.unmatched+=1;continue
                r=self.record(s);r['raw']+=1;r['last_received']=now
                try:
                    p=float(t['p']);stamp=float(t['t'])/1000
                    if not math.isfinite(p) or p<=0:raise ValueError('invalid_price')
                    if not math.isfinite(stamp) or stamp>now+10 or stamp<now-86400:raise ValueError('invalid_timestamp')
                except (KeyError,TypeError,ValueError,OverflowError) as exc:
                    reason=str(exc) if str(exc) in ('invalid_price','invalid_timestamp') else 'invalid_fields'
                    r['rejected']+=1;r['reasons'][reason]+=1;continue
                try:volume=float(t.get('v',0))
                except (ValueError,TypeError,OverflowError):volume=-1
                if not math.isfinite(volume) or volume<0:volume=0;r['invalid_volume']+=1
                lag=now-stamp;r['delay_seconds']=round(lag,2);r['last_trade']=max(stamp,r['last_trade'] or 0)
                if lag>30:r['delayed']+=1
                old=self.ticks.get(s,{}).get('timestamp',0)
                if stamp<old:r['out_of_order']+=1
                self.candles.add(s,p,stamp,volume);r['accepted']+=1;self.events+=1
                if stamp>=old:
                    self.ticks[s]={'symbol':s,'price':p,'timestamp':stamp,'received_at':now,'sequence':self.events};self.fresh.add(s)
    def snapshot(self,symbol,interval=None):
        with self.lock:
            now=time.time();tick=self.ticks.get(symbol);state=self.state
            if state=='connected':state='awaiting_trade' if symbol not in self.fresh or not tick else 'receiving' if now-tick['timestamp']<=30 else 'stale'
            r=self.records.get(symbol); diag=dict(r,reasons=dict(r['reasons'])) if r else {}
            if diag:diag['subscription_sent']=symbol in self.sent
            return {'state':state,'tick':dict(tick) if tick else None,'subscriptions':sorted(self.refs),'events':self.events,'diagnostics':diag,'connection':{'messages':self.messages,'malformed':self.malformed,'unmatched':self.unmatched,'reconnects':self.reconnects,'last_message':self.last_message,'last_error':self.last_error,'last_error_at':self.last_error_at,'cached_symbols':len(self.records)}, **({'candles':self.candles.snapshot(symbol,interval,now),'interval':interval,'series':{str(i):self.candles.snapshot(symbol,i,now) for i in INTERVALS}} if interval in INTERVALS else {})}
    def run(self):
        ws=None;sub=set();delay=1;last_message=0
        try:
            while not self.stop.is_set():
                with self.lock:desired=set(self.refs)
                try:allowed=self.policy() and bool(self.key())
                except Exception:allowed=False
                if not desired or not allowed:
                    if ws:
                        try:ws.close()
                        except Exception:pass
                        ws=None
                    sub.clear()
                    with self.lock:self.state='idle' if not desired else 'disabled';self.sent.clear();self.fresh.clear()
                    self.stop.wait(1);continue
                try:
                    if ws is None:
                        with self.lock:self.state='connecting'
                        ws=self.connect('wss://ws.finnhub.io?'+urlencode({'token':self.key()}),timeout=5);ws.settimeout(1);last_message=time.monotonic();sub.clear()
                        with self.lock:self.state='connected';self.fresh.clear()
                    for s in sub-desired:
                        ws.send(json.dumps({'type':'unsubscribe','symbol':s}))
                        with self.lock:self.sent.discard(s);self.fresh.discard(s)
                    for s in desired-sub:
                        ws.send(json.dumps({'type':'subscribe','symbol':s}))
                        with self.lock:
                            self.sent.add(s)
                            if s in self.refs:self.record(s)['subscription_sent_at']=time.time()
                    sub=desired
                    try:
                        msg=ws.recv()
                        if not msg:raise ConnectionError('Connection closed')
                        last_message=time.monotonic()
                        self.ingest(msg,sub)
                        try:payload=json.loads(msg)
                        except (ValueError,TypeError):payload={}
                        if isinstance(payload,dict) and payload.get('type')=='error':raise ConnectionError('Provider reported error')
                        delay=1
                    except websocket.WebSocketTimeoutException:
                        if time.monotonic()-last_message>60:raise ConnectionError('Heartbeat timeout')
                except Exception as exc:
                    if str(exc)!='Provider reported error':self.error(str(exc))
                    with self.lock:self.state='reconnecting';self.reconnects+=1;self.sent.clear();self.fresh.clear()
                    if ws:
                        try:ws.close()
                        except Exception:pass
                    ws=None;sub.clear();self.stop.wait(delay);delay=min(60,delay*2)
        finally:
            if ws:
                try:ws.close()
                except Exception:pass
            with self.lock:self.state='idle';self.sent.clear();self.fresh.clear()
    def shutdown(self):self.stop.set()
