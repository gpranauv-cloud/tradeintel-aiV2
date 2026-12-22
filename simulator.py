"""Persistent long-only paper trading. No broker interface. All fills are estimates."""
import json, math, time, sqlite3, threading
from contextlib import closing, nullcontext
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import validation
import precision

VERSION='8.2.0'
class Simulator:
    def __init__(self,db,market,quote,analysis,permitted,deadline=None):
        self.db=db; self.market=market; self.quote=quote; self.analysis=analysis; self.permitted=permitted; self.deadline=deadline; self.lock=threading.Lock(); self.live_quote=None; self.live_windows={}; self.execution_lock=threading.RLock(); self.live_holds={}; self.forecast_due={}; self.next_open=None; self.precision_plans={}; self.precision_attempts={}; self.precision_generation=0
    def init(self):
        with closing(self.db()) as c,c:
            c.executescript('''CREATE TABLE IF NOT EXISTS sim_sessions(id INTEGER PRIMARY KEY, created REAL, state TEXT, capital REAL, cash REAL, config TEXT, note TEXT, next_cycle REAL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sim_positions(session INTEGER,symbol TEXT,qty REAL,entry REAL,cost REAL,stop REAL,target REAL,mark REAL,stamp REAL,PRIMARY KEY(session,symbol));
CREATE TABLE IF NOT EXISTS sim_decisions(id INTEGER PRIMARY KEY,session INTEGER,symbol TEXT,stamp REAL,action TEXT,reason TEXT,evidence TEXT);
CREATE TABLE IF NOT EXISTS sim_orders(id INTEGER PRIMARY KEY,session INTEGER,symbol TEXT,stamp REAL,side TEXT,quote REAL,fill REAL,qty REAL,fee REAL,pnl REAL,reason TEXT,evidence TEXT,version TEXT);
CREATE TABLE IF NOT EXISTS sim_predictions(id INTEGER PRIMARY KEY,session INTEGER,symbol TEXT,stamp REAL,due REAL,price REAL,direction TEXT,bar TEXT,evidence TEXT,outcome TEXT DEFAULT 'Pending',actual REAL, evaluated REAL, UNIQUE(session,symbol,bar));
CREATE TABLE IF NOT EXISTS sim_equity_history(id INTEGER PRIMARY KEY,session INTEGER,stamp REAL,equity REAL,cash REAL);
CREATE TABLE IF NOT EXISTS sim_reference(session INTEGER,symbol TEXT,first_price REAL,last_price REAL,stamp REAL,PRIMARY KEY(session,symbol));
CREATE TABLE IF NOT EXISTS sim_day_risk(session INTEGER, day TEXT, baseline REAL, halted INTEGER DEFAULT 0, PRIMARY KEY(session,day));
CREATE INDEX IF NOT EXISTS sim_equity_session_stamp ON sim_equity_history(session,stamp);
CREATE TABLE IF NOT EXISTS sim_explore_state(session INTEGER,symbol TEXT,opened REAL,initial_risk REAL,peak REAL,PRIMARY KEY(session,symbol));
CREATE TABLE IF NOT EXISTS sim_observations(session INTEGER,symbol TEXT,stamp REAL,bar TEXT,PRIMARY KEY(session,symbol));
''')
            if 'parent_id' not in {r[1] for r in c.execute('PRAGMA table_info(sim_sessions)')}:
                c.execute('ALTER TABLE sim_sessions ADD COLUMN parent_id INTEGER')
            c.execute('CREATE INDEX IF NOT EXISTS sim_arena_parent ON sim_sessions(parent_id,state)')
            c.execute('CREATE TABLE IF NOT EXISTS sim_arena_benchmark(session INTEGER, stamp REAL, equity REAL, PRIMARY KEY(session,stamp))')
            validation.init(c)
            self.refresh_live_holds(c)
    def refresh_live_holds(self,c):
        self.live_holds={}
        for s in c.execute("SELECT id,config FROM sim_sessions WHERE state='running'"):
            if json.loads(s['config']).get('execution_mode')!='live':continue
            for h in c.execute('SELECT * FROM sim_positions WHERE session=?',(s['id'],)):
                self.live_holds.setdefault(h['symbol'],[]).append(dict(h))
        self.forecast_due={(r['session'],r['symbol']):r['due'] for r in c.execute("SELECT f.session,f.symbol,MIN(f.due) AS due FROM sim_forecasts f JOIN sim_sessions s ON s.id=f.session WHERE f.outcome='Pending' AND s.state='running' GROUP BY f.session,f.symbol")}
    def create(self,config):
        with closing(self.db()) as c,c:
            c.execute('BEGIN IMMEDIATE')
            if c.execute("SELECT 1 FROM sim_sessions WHERE parent_id IS NULL AND state IN ('running','paused')").fetchone():raise ValueError('Finish the existing session first.')
            now=time.time(); cap=config['capital']; sid=c.execute('INSERT INTO sim_sessions(created,state,capital,cash,config,note) VALUES(?,?,?,?,?,?)',(now,'paused',cap,cap,json.dumps(config),'Ready; start to enable paper trading')).lastrowid
            c.execute('INSERT INTO sim_equity_history(session,stamp,equity,cash) VALUES(?,?,?,?)',(sid,now,cap,cap))
            if config.get('arena') and config.get('profile') and config.get('execution_mode')=='live':
                from strategies import NAMES
                for name in config['strategies']:
                    if name not in NAMES:raise ValueError('Invalid arena strategy')
                    child={**config,'arena':False,'validation':False,'strategies':[name],'adaptive':False,'arena_name':name}
                    cid=c.execute('INSERT INTO sim_sessions(created,state,capital,cash,config,note,parent_id) VALUES(?,?,?,?,?,?,?)',(now,'paused',cap,cap,json.dumps(child),'Arena participant',sid)).lastrowid
                    c.execute('INSERT INTO sim_equity_history(session,stamp,equity,cash) VALUES(?,?,?,?)',(cid,now,cap,cap))
            return sid
    def control(self,sid,action):
        if action not in ('start','pause','finish'):raise ValueError('Invalid action')
        with self.execution_lock,closing(self.db()) as c,c:
            c.execute('BEGIN IMMEDIATE'); s=c.execute('SELECT * FROM sim_sessions WHERE id=?',(sid,)).fetchone()
            if not s or s['parent_id'] is not None or s['state']=='finished':raise ValueError('Session unavailable or finished')
            if action=='start' and not self.permitted():raise ValueError('Select Economy or Active mode in Resources first.')
            state={'start':'running','pause':'paused','finish':'finished'}[action]
            self.precision_generation+=1
            self.precision_plans={k:v for k,v in self.precision_plans.items() if k[0]!=sid}
            self.precision_attempts={k:v for k,v in self.precision_attempts.items() if k[0]!=sid}
            cfg=json.loads(s['config'])
            if action=='start' and self.deadline and not cfg.get('deadline'):
                cfg['deadline']=self.deadline(cfg.get('days',5)); c.execute('UPDATE sim_sessions SET config=? WHERE id=?',(json.dumps(cfg),sid))
            if action=='start' and cfg.get('deadline') and time.time()>=cfg['deadline']:raise ValueError('Session testing period has ended; finish and create a new session')
            c.execute('UPDATE sim_sessions SET state=?,note=?,next_cycle=0 WHERE id=?',(state,'Finished; remaining positions are marked, not sold' if action=='finish' else state,sid))
            for child in c.execute('SELECT id,config FROM sim_sessions WHERE parent_id=?',(sid,)).fetchall():
                cc=json.loads(child['config']);cc['deadline']=cfg.get('deadline')
                c.execute('UPDATE sim_sessions SET config=?,state=?,note=?,next_cycle=0 WHERE id=?',(json.dumps(cc),state,'Arena '+state,child['id']))
            if action in ('pause','finish'):
                validation.expire(c,sid,time.time(),True,'Session '+state+' before horizon resolution')
            if action=='finish':c.execute("UPDATE sim_predictions SET outcome='Missed',evaluated=? WHERE (session=? OR session IN (SELECT id FROM sim_sessions WHERE parent_id=?)) AND outcome='Pending'",(time.time(),sid,sid))
            c.commit();self.refresh_live_holds(c)
    def active(self,sid):
        with closing(self.db()) as c:return bool(c.execute("SELECT 1 FROM sim_sessions WHERE id=? AND state='running'",(sid,)).fetchone())
    def note(self,sid,msg):
        with closing(self.db()) as c,c:c.execute("UPDATE sim_sessions SET note=? WHERE id=? AND state='running'",(msg,sid))
    def cycle(self):
        if not self.lock.acquire(False):return
        try:
            with closing(self.db()) as c:
                s=c.execute("SELECT * FROM sim_sessions WHERE parent_id IS NULL AND state='running' ORDER BY id DESC LIMIT 1").fetchone()
            if not s:return
            sid=s['id']; cfg=json.loads(s['config']); now=time.time()
            if cfg.get('deadline') and now>=cfg['deadline']:
                self.control(sid,'finish');return
            if not self.permitted():self.note(sid,'Waiting: Resources mode blocks automatic simulator requests');return
            if now<s['next_cycle']:return
            if cfg.get('validation'):
                with self.execution_lock,closing(self.db()) as c,c:
                    validation.expire(c,sid,now);self.refresh_live_holds(c)
            with closing(self.db()) as c,c:c.execute("UPDATE sim_predictions SET outcome='Missed',evaluated=? WHERE (session=? OR session IN (SELECT id FROM sim_sessions WHERE parent_id=?)) AND outcome='Pending' AND due<?",(now,sid,sid,now-1080))
            next_cycle=now+(min(cfg['interval'],1) if cfg.get('precision') else cfg['interval'])*60
            if cfg.get('precision') and cfg.get('precision_mode')=='Desk 5m':
                next_cycle=(now//300+1)*300+3
            with closing(self.db()) as c,c:
                c.execute('UPDATE sim_sessions SET next_cycle=? WHERE id=?',(next_cycle,sid))
            generation=self.precision_generation
            errors=[]; observed=0; open_count=0; attempted=0; fresh_count=0
            for item in cfg['stocks']:
                sym=item['symbol']; ex=item['exchange']
                try:
                    if not self.permitted() or not self.active(sid):break
                    session=self.market(ex,sym)
                    if session.get('state')!='open':continue
                    open_count+=1
                    if cfg.get('execution_mode')=='live' and not self.live_quote:raise ValueError('Shared live feed unavailable')
                    q=(self.live_quote(sym,ex) if cfg.get('execution_mode')=='live' else self.quote(sym,ex)); ts=float(q.get('timestamp') or 0); p=float(q.get('price') or 0); now=time.time()
                    op=datetime.fromisoformat(session['start']).timestamp(); cl=datetime.fromisoformat(session['end']).timestamp()
                    if cfg.get('execution_mode')=='live' and (not self.live_quote or q.get('cache_stale') or now-ts>30):raise ValueError('Waiting for fresh shared live trade')
                    if q.get('cache_stale') or q.get('currency')!='USD' or not math.isfinite(p) or p<=0 or not op<=ts<=now+5 or now-ts>180:raise ValueError('No fresh in-session USD quote (maximum age 3 minutes)')
                    fresh_count+=1
                    # Skip duplicate observations before requesting analysis.
                    with closing(self.db()) as c:
                        last=c.execute('SELECT stamp FROM sim_observations WHERE session=? AND symbol=?',(sid,sym)).fetchone()
                    if last and ts<=last[0]:continue
                    if not self.active(sid) or not self.permitted():break
                    attempted+=1
                    try:a=self.analysis(sym,ex,p,ts,cfg) if cfg.get("profile") else self.analysis(sym,ex,p,ts)
                    except Exception as exc:a={'error':str(exc)[:180]}
                    if not self.permitted() or self.market(ex,sym).get('state')!='open' or time.time()-ts>180 or (cfg.get('deadline') and time.time()>=cfg['deadline']):continue
                    if cfg.get('execution_mode')=='live':
                        q2=self.live_quote(sym,ex)
                        if q2.get('cache_stale') or not 0<=time.time()-float(q2['timestamp'])<=30 or not op<=float(q2['timestamp'])<cl or q2['provider']!=q['provider']:continue
                        q=q2
                    if a.get('_precision_plan'):
                        plan=a['_precision_plan']; key=(sid,sym,ex)
                        with self.execution_lock:
                            if generation!=self.precision_generation or not self.active(sid):continue
                            a=precision.sim_plan(plan,q,time.time(),True);a.pop('chart',None)
                            self.precision_plans[key]=plan;self.precision_attempts.pop(key,None)
                            self.observe_group(sid,sym,q,a,cl);observed+=1
                    else:
                        if cfg.get('precision'):
                            with self.execution_lock:self.precision_plans.pop((sid,sym,ex),None)
                        self.observe_group(sid,sym,q,a,cl);observed+=1
                except Exception as exc:errors.append(sym+': '+str(exc)[:140])
            if cfg.get('execution_mode')=='live' and open_count and (not observed or (cfg.get('precision_mode')=='Desk 5m' and errors)):
                # Missing live observations retry promptly; data/API failures back off.
                with closing(self.db()) as c,c:c.execute("UPDATE sim_sessions SET next_cycle=? WHERE id=? AND state='running'",(time.time()+(60 if attempted else 15),sid))
            self.note(sid,('; '.join(errors) if errors else (f'{observed} entry evaluations; waiting for next analysis cycle' if open_count else 'Regular market session closed or calendar unavailable; no requests made'))[:900])
        finally:self.lock.release()
    def observe_group(self,sid,sym,q,a,session_close):
        # One transaction and one observation clock for all arena accounts.
        with self.execution_lock,closing(self.db()) as c,c:
            c.execute('BEGIN IMMEDIATE');now=time.time()
            self.observe(sid,sym,q,a,session_close,_conn=c,_now=now)
            children=[dict(r) for r in c.execute("SELECT id,config FROM sim_sessions WHERE parent_id=? AND state='running' ORDER BY id",(sid,))]
            for child in children:
                name=json.loads(child['config'])['arena_name']; result=next((r for r in a.get('strategy_results',[]) if r['strategy']==name),None)
                if result:
                    allowed=bool(result['eligible'] and a.get('arena_eligible',True) and not a.get('error'))
                    plan={**a,**result,'buy_now':'BUY WATCH' if allowed else 'WAIT','reason':name+(': all setup checks passed' if allowed else ': '+(', '.join(result['failed']) or a.get('reason','Session entry blocked')))}
                else:plan={**a,'buy_now':'WAIT','strategy':name,'reason':a.get('error') or 'Strategy evaluation unavailable'}
                self.observe(child['id'],sym,q,plan,session_close,_conn=c,_now=now)
            c.commit();self.refresh_live_holds(c)

    def exploration_exit(self,c,sid,sym,h,p,now):
        state=c.execute('SELECT * FROM sim_explore_state WHERE session=? AND symbol=?',(sid,sym)).fetchone()
        if not state:return None
        peak=max(state['peak'],p);risk=state['initial_risk'];stop=h['stop']
        if peak>=h['entry']+risk:
            stop=max(stop,h['entry'],peak-risk)
        c.execute('UPDATE sim_explore_state SET peak=? WHERE session=? AND symbol=?',(peak,sid,sym))
        if stop>h['stop']:c.execute('UPDATE sim_positions SET stop=? WHERE session=? AND symbol=?',(stop,sid,sym))
        if p<=stop:return 'Protective stop reached'
        if p>=h['target']:return 'Profit target reached'
        if now-state['opened']>=45*60 and p<h['entry']+.5*risk:return 'Exploration time exit: insufficient progress'
        return None
    def observe(self,sid,sym,q,a,session_close,_conn=None,_now=None):
        p=float(q['price']); ts=float(q['timestamp']); now=time.time() if _now is None else _now
        with self.execution_lock,(closing(self.db()) if _conn is None else nullcontext(_conn)) as c,(c if _conn is None else nullcontext()):
            if _conn is None:c.execute('BEGIN IMMEDIATE')
            s=c.execute('SELECT * FROM sim_sessions WHERE id=?',(sid,)).fetchone()
            if not s or s['state']!='running' or not self.permitted():return
            cfg=json.loads(s['config']);
            if cfg.get('deadline') and now>=cfg['deadline']:return
            live=cfg.get('execution_mode')=='live'
            if live and (q.get('cache_stale') or q.get('currency')!='USD' or not math.isfinite(p) or p<=0 or not 0<=now-ts<=30):return
            issued=max(now,ts); last=c.execute('SELECT * FROM sim_observations WHERE session=? AND symbol=?',(sid,sym)).fetchone()
            if last and ts<=last['stamp']:return
            h=c.execute('SELECT * FROM sim_positions WHERE session=? AND symbol=?',(sid,sym)).fetchone()
            if live and h and ts<h['stamp']:return
            daily=self.day_risk(c,s,cfg,now) if live else None
            # Evaluate only with observed quotes within 15 minutes after the predeclared horizon.
            for pred in c.execute("SELECT * FROM sim_predictions WHERE session=? AND symbol=? AND outcome='Pending' AND due<=?",(sid,sym,ts)).fetchall():
                delta=p/pred['price']-1; outcome='Missed' if ts>pred['due']+900 else 'Inconclusive' if abs(delta)<=.0015 else 'Correct' if (delta>0)==(pred['direction']=='Bullish') else 'Incorrect'
                c.execute('UPDATE sim_predictions SET outcome=?,actual=?,evaluated=? WHERE id=?',(outcome,None if outcome=='Missed' else p,ts,pred['id']))
            bar=a.get('bar'); newbar=bool(bar and (not last or bar!=last['bar'])); bias=a.get('roadmap',{}).get('bias') if a.get('roadmap') else None
            evidence=json.dumps({'quote':q,'analysis':a,'strategy_version':VERSION if live else '7.6.0'},allow_nan=False,default=str)
            if newbar and bias in ('Bullish','Bearish') and issued+3600<session_close:
                c.execute('INSERT OR IGNORE INTO sim_predictions(session,symbol,stamp,due,price,direction,bar,evidence) VALUES(?,?,?,?,?,?,?,?)',(sid,sym,issued,issued+3600,p,bias,bar,evidence))
            if live and cfg.get('validation') and s['parent_id'] is None and newbar and bar and a.get('arena_eligible',True):
                next_open=None
                if self.next_open:
                    try:next_open=self.next_open(session_close)
                    except (ValueError,KeyError,TypeError,IndexError):pass
                validation.issue(c,sid,sym,q,a,now,session_close,cfg.get('deadline'),next_open)
            from strategies import PROFILES
            min_rr=max(PROFILES[cfg['profile']]['rr'] if cfg.get('profile') else 2,a.get('min_rr') or 0) if cfg.get('precision') else PROFILES[cfg['profile']]['rr'] if cfg.get('profile') else 2
            if cfg.get('exploration'):min_rr=1.0
            already_entered=bool(bar and any(json.loads(o['evidence']).get('analysis',{}).get('bar')==bar for o in c.execute("SELECT evidence FROM sim_orders WHERE session=? AND symbol=? AND side='BUY'",(sid,sym)))) if cfg.get('profile') else False
            cash=s['cash']; slip=cfg['slippage_bps']/10000; fee=cfg['fee']; action='WAIT'; reason=a.get('error') or a.get('reason') or 'No confirmed entry'; fill=qty=pnl=None
            if h:
                c.execute('UPDATE sim_positions SET mark=?,stamp=? WHERE session=? AND symbol=?',(p,ts,sid,sym))
                reason='Existing position: no exit condition'; action='HOLD'
                technical_exit=not cfg.get('profile') and a.get('sell_now')=='REASSESS' and (not live or (a.get('technical',{}).get('trend')=='Bearish' or p<(a.get('technical',{}).get('support') or 0)))
                explore_exit=self.exploration_exit(c,sid,sym,h,p,now) if cfg.get('exploration') else None
                if p<=h['stop'] or p>=h['target'] or technical_exit or explore_exit:
                    action='SELL';reason=explore_exit or ('Protective stop reached' if p<=h['stop'] else 'Profit target reached' if p>=h['target'] else a.get('sell_reason','Technical exit signal'))
                    qty=h['qty'];fill=p*(1-slip); proceeds=qty*fill-fee;cash+=proceeds;pnl=proceeds-h['cost'];c.execute('DELETE FROM sim_positions WHERE session=? AND symbol=?',(sid,sym));c.execute('DELETE FROM sim_explore_state WHERE session=? AND symbol=?',(sid,sym))
                    evidence=json.dumps({'quote':q,'analysis':a,'position':dict(h),'strategy_version':VERSION if live else '7.6.0'},allow_nan=False,default=str)
            elif live and daily['halted']:reason='Daily loss limit reached; new entries blocked'
            elif live and c.execute('SELECT 1 FROM sim_positions WHERE session=? AND stamp<?',(sid,now-30)).fetchone():reason='Existing position has a stale mark; new entries blocked'
            elif (newbar or (cfg.get('profile') and bar and not already_entered)) and not already_entered and a.get('buy_now')=='BUY WATCH':
                risk=(a.get('risk') or {}).get('price'); target=(a.get('buy') or {}).get('price');fill=p*(1+slip)
                if risk and target and 0<risk<fill<target and (bool(a.get('checklist',{}).get('Valid stop geometry')) if a.get('precision') else (not cfg.get('profile') or .15*(a.get('technical',{}).get('atr') or 0)<=p-risk<=3*(a.get('technical',{}).get('atr') or 0))) and (target-fill)/(fill-risk)>=min_rr and (not live or a.get('entry_floor',p)<=p<=a.get('entry_ceiling',p)):
                    reserve=fee*(c.execute('SELECT COUNT(*) FROM sim_positions WHERE session=?',(sid,)).fetchone()[0]+1)
                    account_equity=self.equity(c,s) if live else s['capital']; allocation=min(max(0,cash-reserve),account_equity*cfg['allocation_pct']/100); risk_cash=account_equity*cfg['risk_pct']/100
                    qty=math.floor(max(0,min((allocation-fee)/fill,(risk_cash-2*fee)/(fill-risk*(1-slip))))*1000000)/1000000
                    cost=qty*fill+fee
                    net_rr=((qty*(target*(1-slip)-fill)-2*fee)/(qty*(fill-risk*(1-slip))+2*fee)) if qty>0 else 0
                    if qty>0 and cost<=cash and (not live or net_rr>=min_rr):
                        action='BUY';reason=a['reason'];cash-=cost;c.execute('INSERT INTO sim_positions VALUES(?,?,?,?,?,?,?,?,?)',(sid,sym,qty,fill,cost,risk,target,p,ts))
                        if cfg.get('exploration'):c.execute('INSERT OR REPLACE INTO sim_explore_state VALUES(?,?,?,?,?)',(sid,sym,now,fill-risk,max(fill,p)))
                    else:reason='Insufficient virtual cash, risk budget or net reward-to-risk after costs'
                else:reason='Entry blocked: observed stop/target or reward-to-risk invalid after slippage'
            if cfg.get('profile') and already_entered and not h and not daily['halted']:reason='Already entered on this completed candle; waiting for a new candle'
            if live:
                ev=json.loads(evidence);checks=dict(a.get('checklist') or {});risk=(a.get('risk') or {}).get('price');target=(a.get('buy') or {}).get('price');f=p*(1+slip)
                checks['Price near confirmation']=bool(a.get('bar') and a.get('entry_floor',p)<=p<=a.get('entry_ceiling',p))
                checks['Observed reward/risk' if cfg.get('profile') else 'Observed reward/risk ≥ 2']=bool(risk and target and 0<risk<f<target and (target-f)/(f-risk)>=min_rr)
                if cfg.get('profile'):checks['No prior entry on this candle']=not already_entered
                ev['analysis']={**a,'checklist':checks};ev['risk']={'day':daily['day'],'daily_baseline':daily['baseline'],'daily_halted':daily['halted'],'cash_before':s['cash'],'entry_bar_new':newbar,'estimated_net_rr':locals().get('net_rr') if not h else None};ev['action']=action;ev['reason']=reason;evidence=json.dumps(ev,allow_nan=False,default=str)
            if action in ('BUY','SELL'):
                c.execute('INSERT INTO sim_orders(session,symbol,stamp,side,quote,fill,qty,fee,pnl,reason,evidence,version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(sid,sym,issued,action,p,fill,qty,fee,pnl,reason,evidence,VERSION if live else '7.6.0'))
            c.execute('INSERT INTO sim_decisions(session,symbol,stamp,action,reason,evidence) VALUES(?,?,?,?,?,?)',(sid,sym,issued,action,reason,evidence))
            c.execute('INSERT INTO sim_reference(session,symbol,first_price,last_price,stamp) VALUES(?,?,?,?,?) ON CONFLICT(session,symbol) DO UPDATE SET last_price=excluded.last_price,stamp=excluded.stamp',(sid,sym,p,p,ts))
            if cfg.get('arena') and cfg.get('arena_benchmark',True) and s['parent_id'] is None:
                refs=c.execute('SELECT first_price,last_price,stamp FROM sim_reference WHERE session=?',(sid,)).fetchall()
                if len(refs)==len(cfg['stocks']) and all(now-r['stamp']<=30 for r in refs):
                    bench=s['capital']*sum(r['last_price']/r['first_price'] for r in refs)/len(refs)
                    c.execute('INSERT OR IGNORE INTO sim_arena_benchmark VALUES(?,?,?)',(sid,now,bench))
            c.execute('INSERT OR REPLACE INTO sim_observations VALUES(?,?,?,?)',(sid,sym,ts,bar or (last['bar'] if last else None)))
            c.execute('UPDATE sim_sessions SET cash=? WHERE id=?',(cash,sid)); equity=cash+c.execute('SELECT COALESCE(SUM(qty*mark),0) FROM sim_positions WHERE session=?',(sid,)).fetchone()[0]
            c.execute('INSERT INTO sim_equity_history(session,stamp,equity,cash) VALUES(?,?,?,?)',(sid,now,equity,cash))
            if live:self.check_daily(c,sid,daily,equity,cfg)
            if _conn is None:c.commit();self.refresh_live_holds(c)
    @staticmethod
    def equity(c,s):
        return s['cash']+c.execute('SELECT COALESCE(SUM(qty*mark),0) FROM sim_positions WHERE session=?',(s['id'],)).fetchone()[0]
    def day_risk(self,c,s,cfg,now):
        day=datetime.fromtimestamp(now,ZoneInfo('America/New_York')).date().isoformat()
        c.execute('INSERT OR IGNORE INTO sim_day_risk(session,day,baseline) VALUES(?,?,?)',(s['id'],day,self.equity(c,s)))
        r=dict(c.execute('SELECT * FROM sim_day_risk WHERE session=? AND day=?',(s['id'],day)).fetchone())
        r['halted']=bool(r['halted'] or self.check_daily(c,s['id'],r,self.equity(c,s),cfg));return r
    @staticmethod
    def check_daily(c,sid,r,equity,cfg):
        hit=equity<=r['baseline']*(1-cfg.get('daily_loss_pct',3)/100)
        if hit and not r['halted']:c.execute('UPDATE sim_day_risk SET halted=1 WHERE session=? AND day=?',(sid,r['day']))
        return hit
    def in_live_session(self,exchange,symbol,now,stamp):
        window=self.live_windows.get(exchange)
        if not window or not window[0]<=now<window[1]:
            try:
                m=self.market(exchange,symbol)
                if m.get('state')!='open':return False
                window=(datetime.fromisoformat(m['start']).timestamp(),datetime.fromisoformat(m['end']).timestamp());self.live_windows[exchange]=window
            except (ValueError,KeyError,TypeError):return False
        return window[0]<=stamp<=now<window[1]
    def live_event(self,symbol,exchange,q):
        with self.execution_lock:
            p=float(q['price']);ts=float(q['timestamp']);now=time.time()
            pending=[sid for (sid,sym),due in self.forecast_due.items() if sym==symbol and ts>=due]
            affected=[h for h in self.live_holds.get(symbol,[]) if ts>=h['stamp'] and not (h['stop']<p<h['target'] and ts-h['stamp']<2)]
            armed=[]
            for key,plan in list(self.precision_plans.items()):
                if now>=plan['expires']:
                    self.precision_plans.pop(key,None);self.precision_attempts.pop(key,None)
                elif key[1:]==(symbol,exchange):armed.append((key,plan))
            if not pending and not affected and not armed:return
            if not self.permitted() or q.get('cache_stale') or q.get('currency')!='USD' or not math.isfinite(p) or p<=0 or not 0<=now-ts<=30 or not self.in_live_session(exchange,symbol,now,ts):return
            with closing(self.db()) as c,c:
                c.execute('BEGIN IMMEDIATE')
                for sid in pending:
                    row=c.execute("SELECT config FROM sim_sessions WHERE id=? AND state='running'",(sid,)).fetchone()
                    if row:
                        cfg=json.loads(row['config'])
                        if (not cfg.get('deadline') or now<cfg['deadline']) and any(i['symbol']==symbol and i['exchange']==exchange for i in cfg['stocks']):validation.settle(c,sid,symbol,q,now)
                for h in affected:self._live_event(symbol,exchange,q,h['session'],_conn=c,_now=now)
                c.commit();self.refresh_live_holds(c)
            # Re-use the frozen multi-timeframe plan on every accepted trade until expiry.
            # Entries still use the same transactional cash, risk and duplicate-candle gates.
            for key,plan in armed:
                sid=key[0]
                if not self.active(sid):continue
                a=precision.sim_plan(plan,q,now,True);a.pop('chart',None)
                signature=tuple(r['strategy'] for r in a['strategy_results'] if r['eligible'])
                if not signature:
                    self.precision_attempts.pop(key,None);continue
                previous=self.precision_attempts.get(key)
                if previous and previous[0]==signature and (plan.get('mode')!='Desk 5m' or now-previous[1]<15):continue
                if previous and now-previous[1]<2:continue
                self.precision_attempts[key]=(signature,now)
                self.observe_group(sid,symbol,q,a,plan['session_end'])
    def _live_event(self,symbol,exchange,q,sid,_conn=None,_now=None):
        # Called by the ordered shared event consumer, not the WebSocket reader.
        now=time.time() if _now is None else _now; p=float(q['price']); ts=float(q['timestamp'])
        if _conn is None and (not self.permitted() or q.get('cache_stale') or q.get('currency')!='USD' or not math.isfinite(p) or p<=0 or not 0<=now-ts<=30 or not self.in_live_session(exchange,symbol,now,ts)):return
        with (closing(self.db()) if _conn is None else nullcontext(_conn)) as c,(c if _conn is None else nullcontext()):
            if _conn is None:c.execute('BEGIN IMMEDIATE')
            s=c.execute("SELECT * FROM sim_sessions WHERE id=? AND state='running'",(sid,)).fetchone()
            if not s:return
            cfg=json.loads(s['config']);sid=s['id']
            if cfg.get('execution_mode')!='live' or (cfg.get('deadline') and now>=cfg['deadline']) or not any(i['symbol']==symbol and i['exchange']==exchange for i in cfg['stocks']):return
            h=c.execute('SELECT * FROM sim_positions WHERE session=? AND symbol=?',(sid,symbol)).fetchone()
            if not h or ts<h['stamp']:return
            reason='Protective stop reached' if p<=h['stop'] else 'Profit target reached' if p>=h['target'] else None
            if cfg.get('exploration') and not reason:reason=self.exploration_exit(c,sid,symbol,h,p,now)
            # Check every eligible trade for an exit; throttle ordinary valuation writes.
            if not reason and ts-h['stamp']<2:return
            daily=self.day_risk(c,s,cfg,now);cash=s['cash']
            if reason:
                fill=p*(1-cfg['slippage_bps']/10000);fee=cfg['fee'];qty=h['qty'];proceeds=qty*fill-fee;cash+=proceeds;pnl=proceeds-h['cost']
                buy=c.execute("SELECT evidence FROM sim_orders WHERE session=? AND symbol=? AND side='BUY' ORDER BY id DESC LIMIT 1",(sid,symbol)).fetchone(); entry_analysis=json.loads(buy['evidence']).get('analysis',{}) if buy else {}
                evidence=json.dumps(dict(quote=q,position=dict(h),strategy_version=VERSION,execution='live observed trade',entry_strategy=entry_analysis.get('strategy','Legacy breakout')),allow_nan=False,default=str)
                c.execute('DELETE FROM sim_positions WHERE session=? AND symbol=?',(sid,symbol));c.execute('DELETE FROM sim_explore_state WHERE session=? AND symbol=?',(sid,symbol))
                c.execute('INSERT INTO sim_orders(session,symbol,stamp,side,quote,fill,qty,fee,pnl,reason,evidence,version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(sid,symbol,now,'SELL',p,fill,qty,fee,pnl,reason,evidence,VERSION))
                c.execute('INSERT INTO sim_decisions(session,symbol,stamp,action,reason,evidence) VALUES(?,?,?,?,?,?)',(sid,symbol,now,'SELL',reason,evidence))
                c.execute('UPDATE sim_sessions SET cash=? WHERE id=?',(cash,sid))
            else:c.execute('UPDATE sim_positions SET mark=?,stamp=? WHERE session=? AND symbol=?',(p,ts,sid,symbol))
            equity=cash+c.execute('SELECT COALESCE(SUM(qty*mark),0) FROM sim_positions WHERE session=?',(sid,)).fetchone()[0]
            self.check_daily(c,sid,daily,equity,cfg)
            last_equity=c.execute('SELECT stamp FROM sim_equity_history WHERE session=? ORDER BY stamp DESC LIMIT 1',(sid,)).fetchone()
            if reason or not last_equity or now-last_equity['stamp']>=30:c.execute('INSERT INTO sim_equity_history(session,stamp,equity,cash) VALUES(?,?,?,?)',(sid,now,equity,cash))
            if _conn is None:c.commit();self.refresh_live_holds(c)
    def live_demand(self):
        with closing(self.db()) as c:
            s=c.execute("SELECT * FROM sim_sessions WHERE parent_id IS NULL AND state='running' ORDER BY id DESC LIMIT 1").fetchone()
            if not s:return []
            cfg=json.loads(s['config'])
            if cfg.get('execution_mode')!='live' or (cfg.get('deadline') and time.time()>=cfg['deadline']):return []
            held={r[0] for r in c.execute('SELECT symbol FROM sim_positions WHERE session=? OR session IN (SELECT id FROM sim_sessions WHERE parent_id=?)',(s['id'],s['id']))}
            return sorted([(i['symbol'],i['exchange'],i['symbol'] in held) for i in cfg['stocks']],key=lambda x:not x[2])
    def report(self,sid=None,full=False,_conn=None):
        with (closing(self.db()) if _conn is None else nullcontext(_conn)) as c:
            if _conn is None:c.execute('BEGIN')
            sessions=[dict(x) for x in c.execute('SELECT id,created,state,capital FROM sim_sessions WHERE parent_id IS NULL ORDER BY id DESC')]; s=c.execute('SELECT * FROM sim_sessions WHERE id=?',(sid,)).fetchone() if sid else c.execute('SELECT * FROM sim_sessions WHERE parent_id IS NULL ORDER BY id DESC LIMIT 1').fetchone()
            if not s:return {'sessions':sessions,'session':None}
            sid=s['id']; result={'sessions':sessions,'session':{**dict(s),'config':json.loads(s['config'])}}
            for key,table in [('positions','sim_positions'),('orders','sim_orders'),('decisions','sim_decisions'),('predictions','sim_predictions'),('curve','sim_equity_history')]:
                order='stamp ASC' if key=='curve' else 'stamp DESC';limit='' if full or key in ('positions','orders','predictions','curve') else ' LIMIT 100'
                result[key]=[dict(x) for x in c.execute(f'SELECT * FROM {table} WHERE session=? ORDER BY {order}{limit}',(sid,))]
            equity=s['cash']+sum(h['qty']*h['mark'] for h in result['positions']);closed=[o['pnl'] for o in result['orders'] if o['side']=='SELL'];peak=s['capital'];dd=0
            for e in result['curve']:peak=max(peak,e['equity']);dd=max(dd,(peak-e['equity'])/peak*100)
            peak=max(peak,equity);dd=max(dd,(peak-equity)/peak*100)
            counts={k:sum(p['outcome']==k for p in result['predictions']) for k in ('Correct','Incorrect','Inconclusive','Pending','Missed')}
            decisive=counts['Correct']+counts['Incorrect'];loss=-sum(x for x in closed if x<0)
            refs=[dict(r) for r in c.execute('SELECT * FROM sim_reference WHERE session=?',(sid,))]; result['universe']=[{**item,**next((r for r in refs if r['symbol']==item['symbol']),{}),'decision':next((x for x in result['decisions'] if x['symbol']==item['symbol']),None)} for item in result['session']['config']['stocks']]
            benchmark=100*sum(r['last_price']/r['first_price']-1 for r in refs)/len(refs) if refs and len(refs)==len(result['session']['config']['stocks']) else None
            result['by_stock']=[{'symbol':item['symbol'],'correct':sum(p['symbol']==item['symbol'] and p['outcome']=='Correct' for p in result['predictions']),'incorrect':sum(p['symbol']==item['symbol'] and p['outcome']=='Incorrect' for p in result['predictions'])} for item in result['session']['config']['stocks']]
            result['metrics']={'closed_trades':len(closed),'target_exits':sum(o['reason']=='Profit target reached' for o in result['orders'] if o['side']=='SELL'),'stop_exits':sum(o['reason']=='Protective stop reached' for o in result['orders'] if o['side']=='SELL'),'benchmark':benchmark,'equity':equity,'pnl':equity-s['capital'],'realized':sum(closed),'drawdown':dd,'win_rate':100*sum(x>0 for x in closed)/len(closed) if closed else None,'profit_factor':sum(x for x in closed if x>0)/loss if loss else None,'counts':counts,'accuracy':100*counts['Correct']/decisive if decisive else None}
            from collections import Counter
            rejected=Counter(r[0] for r in c.execute("SELECT reason FROM sim_decisions WHERE session=? AND action='WAIT'",(sid,)))
            groups=Counter()
            for reason,count in rejected.items():
                groups[skip_group(reason)]+=count
            result['skips']=[dict(label=k,count=v) for k,v in groups.most_common()]
            result['rejection_stats']=[{'reason':k,'count':v} for k,v in rejected.most_common(12)]
            stats={}; pending={}
            for o in reversed(result['orders']):
                ev=json.loads(o['evidence']); sym=o['symbol']
                if o['side']=='BUY':
                    name=ev.get('analysis',{}).get('strategy','Legacy breakout');pending[sym]=name
                    row=stats.setdefault(name,dict(strategy=name,entries=0,closed=0,wins=0,pnl=0));row['entries']+=1
                elif o['side']=='SELL':
                    name=pending.pop(sym,ev.get('entry_strategy','Legacy breakout'));row=stats.setdefault(name,dict(strategy=name,entries=0,closed=0,wins=0,pnl=0));row['closed']+=1;row['wins']+=int(o['pnl']>0);row['pnl']+=o['pnl']
            result['strategy_stats']=list(stats.values())
            result['daily_risk']=next((dict(r) for r in c.execute('SELECT * FROM sim_day_risk WHERE session=? ORDER BY day DESC LIMIT 1',(sid,))),None)
            result['totals']={k:len(result[k]) for k in ('orders','predictions','curve')}
            result['totals']['decisions']=c.execute('SELECT COUNT(*) FROM sim_decisions WHERE session=?',(sid,)).fetchone()[0]
            if s['parent_id'] is None and result['session']['config'].get('validation'):
                result['validation']=validation.report(c,sid,full)
            if s['parent_id'] is None and result['session']['config'].get('arena'):
                children=[r[0] for r in c.execute('SELECT id FROM sim_sessions WHERE parent_id=? ORDER BY id',(sid,))]
                def summary(d,name):
                    m=d['metrics'];sess=d['session'];orders=[dict(o) for o in c.execute('SELECT id,side,pnl,symbol,stamp,evidence FROM sim_orders WHERE session=? ORDER BY id',(sess['id'],))];closed=[o for o in orders if o['side']=='SELL'];wins=[o['pnl'] for o in closed if o['pnl']>0];losses=[o['pnl'] for o in closed if o['pnl']<0]
                    entries={};durations=[];regimes={}
                    for o in orders:
                        if o['side']=='BUY':
                            technical=json.loads(o['evidence']).get('analysis',{}).get('technical',{})
                            trend=technical.get('trend','Unknown');entries[o['symbol']]=(o['stamp'],trend)
                        elif o['symbol'] in entries:
                            opened,trend=entries.pop(o['symbol']);durations.append(max(0,o['stamp']-opened))
                            r=regimes.setdefault(trend,{'trend':trend,'closed':0,'wins':0,'pnl':0});r['closed']+=1;r['wins']+=int(o['pnl']>0);r['pnl']+=o['pnl']
                    curve=d['curve'];n=len(curve)
                    if not full and n>200:curve=[curve[round(i*(n-1)/199)] for i in range(200)]
                    return dict(name=name,id=sess['id'],capital=sess['capital'],cash=sess['cash'],state=sess['state'],metrics=m,return_pct=100*m['pnl']/sess['capital'],open_positions=len(d['positions']),stale_positions=sum(sess['state']=='running' and time.time()-h['stamp']>30 for h in d['positions']),observations=d['totals']['decisions'],avg_win=sum(wins)/len(wins) if wins else None,avg_loss=sum(losses)/len(losses) if losses else None,avg_hold_minutes=sum(durations)/len(durations)/60 if durations else None,return_over_drawdown=(100*m['pnl']/sess['capital'])/m['drawdown'] if m['drawdown']>0 else None,curve=curve,rejection_stats=d['rejection_stats'],by_entry_trend=list(regimes.values()))
                arena=[summary(result,'Adaptive Intelligence' if result['session']['config'].get('adaptive') else 'Fixed strategy selection')]
                for cid in children:
                    d=self.report(cid,full,_conn=c);item=summary(d,d['session']['config']['arena_name'])
                    if full:item['journal']=d
                    arena.append(item)
                result['arena']=arena
                benchmark=[dict(r) for r in c.execute('SELECT stamp,equity FROM sim_arena_benchmark WHERE session=? ORDER BY stamp',(sid,))]
                if not full and len(benchmark)>200:benchmark=[benchmark[round(i*(len(benchmark)-1)/199)] for i in range(200)]
                result['arena_benchmark']=benchmark
            if not full:
                for k in ('orders','predictions'):result[k]=result[k][:200]
                curve=result['curve']; n=len(curve)
                if n>400:result['curve']=[curve[round(i*(n-1)/399)] for i in range(400)]
            return result


def skip_group(reason):
    text=(reason or '').lower()
    for group,words in (
        ('Data unavailable', ('stale','missing','provider','blocked: offline','timestamp','volume ·','history','incomplete','quota','api key','daily budget','minute budget','no completed','unavailable','expired','coverage','insufficient usd','data blocked','fresh observed')),
        ('Costs & limits', ('cash','slippage','risk budget','after costs','daily loss','already entered')),
        ('Volume', ('volume',)),
        ('Entry zone', ('zone','reach','watch','price near')),
        ('Risk / reward', ('reward','stop geometry','target')),
        ('Confirmation', ('close','setup','confirmed','candle','trend','recovery','momentum','vwap'))):
        if any(word in text for word in words):
            return group
    return 'Other'
