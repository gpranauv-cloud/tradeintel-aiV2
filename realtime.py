"""Bounded, opt-in background subscriptions and ordered alert event delivery."""
import queue, threading, time, math, logging
from finnhub_provider import eligible

class Realtime:
    def __init__(self, engine, demand, policy, alerts, evaluate):
        self.engine=engine; self.demand=demand; self.policy=policy; self.alerts=alerts; self.evaluate=evaluate; self.precision_event=None; self.precision_error=None; self.simulator_event=None; self.simulator_error=None; self.simulator_errors=0
        self.lock=threading.RLock(); self.refs={}; self.active={}; self.latest={}; self.pending=queue.Queue(4096); self.dropped=0; self.processed=0; self.signature=None; self.error=None; self.reset=set(); self.watched=frozenset(); self.policy_cache={};self.consumers={};self.acquire_errors={};self.alert_error=None;self.alert_errors=0
        for name,stream in engine.streams.items():
            stream.listener=lambda tick,n=name:self.publish(n,tick)
    def publish(self,provider,tick):
        if tick['symbol'] not in self.watched:return
        try:self.pending.put_nowait((provider,dict(tick)))
        except queue.Full:self.dropped+=1
    def reconcile(self):
        wanted=self.demand(); signature=str(self.engine.config()); allowed=tuple(n for n in self.engine.streams if self.engine.allowed(n)); signature+=(str(allowed))
        with self.lock:
            if signature!=self.signature:
                self.clear();self.signature=signature
            for key in list(self.refs):
                if key not in wanted:
                    self.engine.release(key[0],self.refs.pop(key));self.active.pop(key,None);self.latest.pop(key,None);self.reset.add(key)
            self.acquire_errors={}
            for key in wanted:
                if key not in self.refs:
                    try:self.refs[key]=self.engine.acquire(*key);self.reset.add(key)
                    except ValueError:
                        self.acquire_errors['@'.join(key)]='No eligible preferred/fallback stream or provider capacity; review Resources';continue
            # Consumer changes must not reset an existing crossing baseline.
            # Newly added alerts have their own NULL baseline in the database.
            # Re-enable after a gap in alert monitoring must establish a new baseline.
            for key in self.refs:
                if 'Alerts' in wanted[key] and 'Alerts' not in self.consumers.get(key,()):self.reset.add(key)
            self.consumers={key:wanted[key] for key in self.refs}
            self.policy_cache.clear();self.reset.intersection_update(self.refs);self.watched=frozenset(k[0] for k in self.refs)
    def clear(self):
        with self.lock:
            for key,names in self.refs.items():self.engine.release(key[0],names)
            self.refs.clear();self.active.clear();self.latest.clear();self.reset.clear();self.watched=frozenset();self.consumers.clear();self.acquire_errors.clear()
    def permitted(self,key,provider):
        k=(key,provider); now=time.monotonic(); cached=self.policy_cache.get(k)
        if cached and now-cached[0]<1:return cached[1]
        value=self.policy(*key) and self.engine.allowed(provider)
        self.policy_cache[k]=(now,value);return value
    def consume(self,provider,tick):
        now=time.time(); stamp=tick['timestamp']; p=tick['price']
        if not math.isfinite(p) or p<=0 or not 0<=now-stamp<=30:return
        with self.lock:keys=[k for k,names in self.refs.items() if k[0]==tick['symbol'] and provider in names]
        for key in keys:
            if not self.permitted(key,provider):continue
            with self.lock:
                old=self.latest.get(key); active=self.active.get(key)
                if old and (stamp<old['timestamp'] or (provider==active and stamp==old['timestamp'] and p==old['price'])):continue
                if not active and provider!=self.refs[key][0] and self.engine.streams[self.refs[key][0]].snapshot(key[0])['state']=='receiving':continue
                if active and provider!=active and old and now-old['timestamp']<=30:
                    if self.engine.streams[active].snapshot(key[0])['state']=='receiving':continue
                if active!=provider or (old and (stamp-old['timestamp']>30 or old.get('generation')!=tick.get('generation'))):self.reset.add(key)
                self.active[key]=provider;self.latest[key]={**tick,'provider':provider,'currency':'USD','feed':'IEX' if provider=='Alpaca' else 'Finnhub trade feed'}
                baseline=key in self.reset;self.reset.discard(key)
            for alert in self.alerts(*key) if 'Alerts' in self.consumers.get(key,()) else []:
                try:self.evaluate(alert,{'price':p,'timestamp':f'{stamp:.6f}:{tick["sequence"]:020d}','provider':provider+' live','currency':'USD','cache_stale':False},baseline)
                except Exception:
                    self.alert_errors+=1;logging.exception('Live price alert evaluation failed')
                    if self.alert_error:
                        try:self.alert_error(alert)
                        except Exception:logging.exception('Alert error status update failed')
            if self.simulator_event and 'Simulator' in self.consumers.get(key,()):
                try:self.simulator_event(*key,dict(self.latest[key]));self.simulator_error=None
                except Exception:self.simulator_errors+=1;self.simulator_error='Simulator trade processing failed; check service logs or pause session'
            if self.precision_event and 'Signals' in self.consumers.get(key,()):
                try:self.precision_event(*key,dict(self.latest[key]));self.precision_error=None
                except Exception:self.precision_error='Precision signal processing failed; check monitoring health'
            self.processed+=1
    def status(self):
        with self.lock:
            rows=[]
            for key,names in self.refs.items():
                q=self.latest.get(key);active=self.active.get(key);fresh=bool(q and time.time()-q['timestamp']<=30 and self.engine.allowed(active) and self.engine.streams[active].snapshot(key[0])['state']=='receiving')
                rows.append(dict(symbol=key[0],exchange=key[1],providers=names,quote=q,state='receiving' if fresh else 'stale' if q else 'awaiting_trade'))
            return dict(rows=rows,acquire_errors=dict(self.acquire_errors),alert_errors=self.alert_errors,processed=self.processed,dropped=self.dropped,queued=self.pending.qsize(),error=self.error,simulator_error=self.simulator_error,simulator_errors=self.simulator_errors,precision_error=self.precision_error)
    def run(self,stop):
        next_check=0;last_dropped=0
        try:
            while not stop.is_set():
                try:
                    if time.monotonic()>=next_check:self.reconcile();next_check=time.monotonic()+5
                    if self.dropped!=last_dropped:
                        with self.lock:self.reset.update(self.refs);self.latest.clear();self.active.clear()
                        last_dropped=self.dropped
                        while True:
                            try:self.pending.get_nowait()
                            except queue.Empty:break
                    try:provider,tick=self.pending.get(timeout=.25)
                    except queue.Empty:continue
                    self.consume(provider,tick);self.error=None
                except Exception:
                    with self.lock:self.reset.update(self.refs)
                    self.error='Monitoring cycle failed; retrying';stop.wait(1)
        finally:self.clear()
