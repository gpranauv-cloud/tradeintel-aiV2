"""Persistent long-only paper trading. No broker interface. All fills are estimates."""
import json, math, time, sqlite3, threading
from contextlib import closing
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

VERSION='7.6.0'
class Simulator:
    def __init__(self,db,market,quote,analysis,permitted,deadline=None):
        self.db=db; self.market=market; self.quote=quote; self.analysis=analysis; self.permitted=permitted; self.deadline=deadline; self.lock=threading.Lock()
    def init(self):
        with closing(self.db()) as c,c:
            c.executescript('''CREATE TABLE IF NOT EXISTS sim_sessions(id INTEGER PRIMARY KEY, created REAL, state TEXT, capital REAL, cash REAL, config TEXT, note TEXT, next_cycle REAL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sim_positions(session INTEGER,symbol TEXT,qty REAL,entry REAL,cost REAL,stop REAL,target REAL,mark REAL,stamp REAL,PRIMARY KEY(session,symbol));
CREATE TABLE IF NOT EXISTS sim_decisions(id INTEGER PRIMARY KEY,session INTEGER,symbol TEXT,stamp REAL,action TEXT,reason TEXT,evidence TEXT);
CREATE TABLE IF NOT EXISTS sim_orders(id INTEGER PRIMARY KEY,session INTEGER,symbol TEXT,stamp REAL,side TEXT,quote REAL,fill REAL,qty REAL,fee REAL,pnl REAL,reason TEXT,evidence TEXT,version TEXT);
CREATE TABLE IF NOT EXISTS sim_predictions(id INTEGER PRIMARY KEY,session INTEGER,symbol TEXT,stamp REAL,due REAL,price REAL,direction TEXT,bar TEXT,evidence TEXT,outcome TEXT DEFAULT 'Pending',actual REAL, evaluated REAL, UNIQUE(session,symbol,bar));
CREATE TABLE IF NOT EXISTS sim_equity_history(id INTEGER PRIMARY KEY,session INTEGER,stamp REAL,equity REAL,cash REAL);
CREATE TABLE IF NOT EXISTS sim_reference(session INTEGER,symbol TEXT,first_price REAL,last_price REAL,stamp REAL,PRIMARY KEY(session,symbol));
CREATE TABLE IF NOT EXISTS sim_observations(session INTEGER,symbol TEXT,stamp REAL,bar TEXT,PRIMARY KEY(session,symbol));
''')
    def create(self,config):
        with closing(self.db()) as c,c:
            c.execute('BEGIN IMMEDIATE')
            if c.execute("SELECT 1 FROM sim_sessions WHERE state IN ('running','paused')").fetchone():raise ValueError('Finish the existing session first.')
            now=time.time(); cap=config['capital']; sid=c.execute('INSERT INTO sim_sessions(created,state,capital,cash,config,note) VALUES(?,?,?,?,?,?)',(now,'paused',cap,cap,json.dumps(config),'Ready; start to enable paper trading')).lastrowid
            c.execute('INSERT INTO sim_equity_history(session,stamp,equity,cash) VALUES(?,?,?,?)',(sid,now,cap,cap))
            return sid
    def control(self,sid,action):
        if action not in ('start','pause','finish'):raise ValueError('Invalid action')
        with closing(self.db()) as c,c:
            c.execute('BEGIN IMMEDIATE'); s=c.execute('SELECT * FROM sim_sessions WHERE id=?',(sid,)).fetchone()
            if not s or s['state']=='finished':raise ValueError('Session unavailable or finished')
            if action=='start' and not self.permitted():raise ValueError('Select Economy or Active mode in Resources first.')
            state={'start':'running','pause':'paused','finish':'finished'}[action]
            cfg=json.loads(s['config'])
            if action=='start' and self.deadline and not cfg.get('deadline'):
                cfg['deadline']=self.deadline(cfg.get('days',5)); c.execute('UPDATE sim_sessions SET config=? WHERE id=?',(json.dumps(cfg),sid))
            if action=='start' and cfg.get('deadline') and time.time()>=cfg['deadline']:raise ValueError('Session testing period has ended; finish and create a new session')
            c.execute('UPDATE sim_sessions SET state=?,note=?,next_cycle=0 WHERE id=?',(state,'Finished; remaining positions are marked, not sold' if action=='finish' else state,sid))
            if action=='finish':c.execute("UPDATE sim_predictions SET outcome='Missed',evaluated=? WHERE session=? AND outcome='Pending'",(time.time(),sid))
    def active(self,sid):
        with closing(self.db()) as c:return bool(c.execute("SELECT 1 FROM sim_sessions WHERE id=? AND state='running'",(sid,)).fetchone())
    def note(self,sid,msg):
        with closing(self.db()) as c,c:c.execute("UPDATE sim_sessions SET note=? WHERE id=? AND state='running'",(msg,sid))
    def cycle(self):
        if not self.lock.acquire(False):return
        try:
            with closing(self.db()) as c:
                s=c.execute("SELECT * FROM sim_sessions WHERE state='running' ORDER BY id DESC LIMIT 1").fetchone()
            if not s:return
            sid=s['id']; cfg=json.loads(s['config']); now=time.time()
            if cfg.get('deadline') and now>=cfg['deadline']:
                self.control(sid,'finish');return
            if not self.permitted():self.note(sid,'Waiting: Resources mode blocks automatic simulator requests');return
            if now<s['next_cycle']:return
            with closing(self.db()) as c,c:c.execute("UPDATE sim_predictions SET outcome='Missed',evaluated=? WHERE session=? AND outcome='Pending' AND due<?",(now,sid,now-1080))
            with closing(self.db()) as c,c:c.execute('UPDATE sim_sessions SET next_cycle=? WHERE id=?',(now+cfg['interval']*60,sid))
            errors=[]; observed=0; open_count=0
            for item in cfg['stocks']:
                sym=item['symbol']; ex=item['exchange']
                try:
                    if not self.permitted() or not self.active(sid):break
                    session=self.market(ex,sym)
                    if session.get('state')!='open':continue
                    open_count+=1
                    q=self.quote(sym,ex); ts=float(q.get('timestamp') or 0); p=float(q.get('price') or 0); now=time.time()
                    op=datetime.fromisoformat(session['start']).timestamp(); cl=datetime.fromisoformat(session['end']).timestamp()
                    if q.get('cache_stale') or q.get('currency')!='USD' or not math.isfinite(p) or p<=0 or not op<=ts<=now+5 or now-ts>180:raise ValueError('No fresh in-session USD quote (maximum age 3 minutes)')
                    # Skip duplicate observations before requesting analysis.
                    with closing(self.db()) as c:
                        last=c.execute('SELECT stamp FROM sim_observations WHERE session=? AND symbol=?',(sid,sym)).fetchone()
                    if last and ts<=last[0]:continue
                    if not self.active(sid) or not self.permitted():break
                    try:a=self.analysis(sym,ex,p,ts)
                    except Exception as exc:a={'error':str(exc)[:180]}
                    if not self.permitted() or self.market(ex,sym).get('state')!='open' or time.time()-ts>180 or (cfg.get('deadline') and time.time()>=cfg['deadline']):continue
                    self.observe(sid,sym,q,a,cl); observed+=1
                except Exception as exc:errors.append(sym+': '+str(exc)[:140])
            self.note(sid,('; '.join(errors) if errors else (f'{observed} new observations; waiting for next scheduled cycle' if open_count else 'Regular market session closed or calendar unavailable; no requests made'))[:900])
        finally:self.lock.release()
    def observe(self,sid,sym,q,a,session_close):
        p=float(q['price']); ts=float(q['timestamp']); now=time.time()
        with closing(self.db()) as c,c:
            c.execute('BEGIN IMMEDIATE'); s=c.execute('SELECT * FROM sim_sessions WHERE id=?',(sid,)).fetchone()
            if not s or s['state']!='running' or not self.permitted():return
            cfg=json.loads(s['config']);
            if cfg.get('deadline') and now>=cfg['deadline']:return
            issued=max(now,ts); last=c.execute('SELECT * FROM sim_observations WHERE session=? AND symbol=?',(sid,sym)).fetchone()
            if last and ts<=last['stamp']:return
            h=c.execute('SELECT * FROM sim_positions WHERE session=? AND symbol=?',(sid,sym)).fetchone()
            # Evaluate only with observed quotes within 15 minutes after the predeclared horizon.
            for pred in c.execute("SELECT * FROM sim_predictions WHERE session=? AND symbol=? AND outcome='Pending' AND due<=?",(sid,sym,ts)).fetchall():
                delta=p/pred['price']-1; outcome='Missed' if ts>pred['due']+900 else 'Inconclusive' if abs(delta)<=.0015 else 'Correct' if (delta>0)==(pred['direction']=='Bullish') else 'Incorrect'
                c.execute('UPDATE sim_predictions SET outcome=?,actual=?,evaluated=? WHERE id=?',(outcome,None if outcome=='Missed' else p,ts,pred['id']))
            bar=a.get('bar'); newbar=bool(bar and (not last or bar!=last['bar'])); bias=a.get('roadmap',{}).get('bias') if a.get('roadmap') else None
            evidence=json.dumps({'quote':q,'analysis':a,'strategy_version':VERSION},allow_nan=False,default=str)
            if newbar and bias in ('Bullish','Bearish') and issued+3600<session_close:
                c.execute('INSERT OR IGNORE INTO sim_predictions(session,symbol,stamp,due,price,direction,bar,evidence) VALUES(?,?,?,?,?,?,?,?)',(sid,sym,issued,issued+3600,p,bias,bar,evidence))
            cash=s['cash']; slip=cfg['slippage_bps']/10000; fee=cfg['fee']; action='WAIT'; reason=a.get('error') or a.get('reason') or 'No confirmed entry'; fill=qty=pnl=None
            if h:
                c.execute('UPDATE sim_positions SET mark=?,stamp=? WHERE session=? AND symbol=?',(p,ts,sid,sym))
                reason='Existing position: no exit condition'; action='HOLD'
                if p<=h['stop'] or p>=h['target'] or a.get('sell_now')=='REASSESS':
                    action='SELL';reason='Protective stop reached' if p<=h['stop'] else 'Profit target reached' if p>=h['target'] else a.get('sell_reason','Technical exit signal')
                    qty=h['qty'];fill=p*(1-slip); proceeds=qty*fill-fee;cash+=proceeds;pnl=proceeds-h['cost'];c.execute('DELETE FROM sim_positions WHERE session=? AND symbol=?',(sid,sym))
                    evidence=json.dumps({'quote':q,'analysis':a,'position':dict(h),'strategy_version':VERSION},allow_nan=False,default=str)
            elif newbar and a.get('buy_now')=='BUY WATCH':
                risk=(a.get('risk') or {}).get('price'); target=(a.get('buy') or {}).get('price');fill=p*(1+slip)
                if risk and target and 0<risk<fill<target and (target-fill)/(fill-risk)>=2:
                    reserve=fee*(c.execute('SELECT COUNT(*) FROM sim_positions WHERE session=?',(sid,)).fetchone()[0]+1)
                    allocation=min(max(0,cash-reserve),s['capital']*cfg['allocation_pct']/100); risk_cash=s['capital']*cfg['risk_pct']/100
                    qty=math.floor(max(0,min((allocation-fee)/fill,(risk_cash-2*fee)/(fill-risk*(1-slip))))*1000000)/1000000
                    cost=qty*fill+fee
                    if qty>0 and cost<=cash:
                        action='BUY';reason=a['reason'];cash-=cost;c.execute('INSERT INTO sim_positions VALUES(?,?,?,?,?,?,?,?,?)',(sid,sym,qty,fill,cost,risk,target,p,ts))
                    else:reason='Insufficient virtual cash or risk budget'
                else:reason='Entry blocked: observed stop/target or reward-to-risk invalid after slippage'
            if action in ('BUY','SELL'):
                c.execute('INSERT INTO sim_orders(session,symbol,stamp,side,quote,fill,qty,fee,pnl,reason,evidence,version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(sid,sym,issued,action,p,fill,qty,fee,pnl,reason,evidence,VERSION))
            c.execute('INSERT INTO sim_decisions(session,symbol,stamp,action,reason,evidence) VALUES(?,?,?,?,?,?)',(sid,sym,issued,action,reason,evidence))
            c.execute('INSERT INTO sim_reference(session,symbol,first_price,last_price,stamp) VALUES(?,?,?,?,?) ON CONFLICT(session,symbol) DO UPDATE SET last_price=excluded.last_price,stamp=excluded.stamp',(sid,sym,p,p,ts))
            c.execute('INSERT OR REPLACE INTO sim_observations VALUES(?,?,?,?)',(sid,sym,ts,bar or (last['bar'] if last else None)))
            c.execute('UPDATE sim_sessions SET cash=? WHERE id=?',(cash,sid)); equity=cash+c.execute('SELECT COALESCE(SUM(qty*mark),0) FROM sim_positions WHERE session=?',(sid,)).fetchone()[0]
            c.execute('INSERT INTO sim_equity_history(session,stamp,equity,cash) VALUES(?,?,?,?)',(sid,now,equity,cash))
    def report(self,sid=None,full=False):
        with closing(self.db()) as c:
            c.execute('BEGIN')
            sessions=[dict(x) for x in c.execute('SELECT id,created,state,capital FROM sim_sessions ORDER BY id DESC')]; s=c.execute('SELECT * FROM sim_sessions WHERE id=?',(sid,)).fetchone() if sid else c.execute('SELECT * FROM sim_sessions ORDER BY id DESC LIMIT 1').fetchone()
            if not s:return {'sessions':sessions,'session':None}
            sid=s['id']; result={'sessions':sessions,'session':{**dict(s),'config':json.loads(s['config'])}}
            for key,table in [('positions','sim_positions'),('orders','sim_orders'),('decisions','sim_decisions'),('predictions','sim_predictions'),('curve','sim_equity_history')]:
                order='stamp ASC' if key=='curve' else 'stamp DESC';limit='' if full or key in ('positions','orders','predictions','curve') else ' LIMIT 100'
                result[key]=[dict(x) for x in c.execute(f'SELECT * FROM {table} WHERE session=? ORDER BY {order}{limit}',(sid,))]
            equity=s['cash']+sum(h['qty']*h['mark'] for h in result['positions']);closed=[o['pnl'] for o in result['orders'] if o['side']=='SELL'];peak=s['capital'];dd=0
            for e in result['curve']:peak=max(peak,e['equity']);dd=max(dd,(peak-e['equity'])/peak*100)
            counts={k:sum(p['outcome']==k for p in result['predictions']) for k in ('Correct','Incorrect','Inconclusive','Pending','Missed')}
            decisive=counts['Correct']+counts['Incorrect'];loss=-sum(x for x in closed if x<0)
            refs=[dict(r) for r in c.execute('SELECT * FROM sim_reference WHERE session=?',(sid,))]; result['universe']=[{**item,**next((r for r in refs if r['symbol']==item['symbol']),{}),'decision':next((x for x in result['decisions'] if x['symbol']==item['symbol']),None)} for item in result['session']['config']['stocks']]
            benchmark=100*sum(r['last_price']/r['first_price']-1 for r in refs)/len(refs) if refs and len(refs)==len(result['session']['config']['stocks']) else None
            result['by_stock']=[{'symbol':item['symbol'],'correct':sum(p['symbol']==item['symbol'] and p['outcome']=='Correct' for p in result['predictions']),'incorrect':sum(p['symbol']==item['symbol'] and p['outcome']=='Incorrect' for p in result['predictions'])} for item in result['session']['config']['stocks']]
            result['metrics']={'target_exits':sum(o['reason']=='Profit target reached' for o in result['orders'] if o['side']=='SELL'),'stop_exits':sum(o['reason']=='Protective stop reached' for o in result['orders'] if o['side']=='SELL'),'benchmark':benchmark,'equity':equity,'pnl':equity-s['capital'],'realized':sum(closed),'drawdown':dd,'win_rate':100*sum(x>0 for x in closed)/len(closed) if closed else None,'profit_factor':sum(x for x in closed if x>0)/loss if loss else None,'counts':counts,'accuracy':100*counts['Correct']/decisive if decisive else None}
            result['totals']={k:len(result[k]) for k in ('orders','predictions','curve')}
            result['totals']['decisions']=c.execute('SELECT COUNT(*) FROM sim_decisions WHERE session=?',(sid,)).fetchone()[0]
            if not full:
                for k in ('orders','predictions'):result[k]=result[k][:200]
                curve=result['curve']; n=len(curve)
                if n>400:result['curve']=[curve[round(i*(n-1)/399)] for i in range(400)]
            return result
