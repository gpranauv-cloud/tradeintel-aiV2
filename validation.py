"""Prospective directional validation. No requests, no retrospective predictions."""
import json, math
from collections import Counter

HORIZONS=(("5m",300),("15m",900),("30m",1800),("1H",3600))
GRACE=60
VERSION='7.8.6'

def init(c):
    c.executescript('''CREATE TABLE IF NOT EXISTS sim_forecasts(
      id INTEGER PRIMARY KEY, session INTEGER NOT NULL, symbol TEXT NOT NULL,
      horizon TEXT NOT NULL, bar TEXT NOT NULL, issued REAL NOT NULL, due REAL NOT NULL,
      price REAL NOT NULL, direction TEXT NOT NULL, provider TEXT NOT NULL,
      evidence TEXT NOT NULL, outcome TEXT NOT NULL DEFAULT 'Pending', actual REAL,
      evaluated REAL, reason TEXT, UNIQUE(session,symbol,horizon,bar));
      CREATE INDEX IF NOT EXISTS sim_forecasts_due ON sim_forecasts(session,symbol,outcome,due);
      CREATE INDEX IF NOT EXISTS sim_forecasts_pending ON sim_forecasts(session,symbol,due) WHERE outcome='Pending';''')

def issue(c,sid,symbol,q,a,now,close,deadline=None,next_open=None):
    bias=(a.get('roadmap') or {}).get('bias'); bar=a.get('bar'); provider=q.get('provider')
    if not bar or bias not in ('Bullish','Bearish','Neutral') or not provider or a.get('error'):return
    if not 0<=now-float(q['timestamp'])<=30:return
    price=float(q['price'])
    if not math.isfinite(price) or price<=0:return
    evidence=json.dumps(dict(analysis=a,quote=q,version=VERSION,deadband=.0015,grace_seconds=GRACE),allow_nan=False,default=str)
    targets=[(h,bar,now+seconds) for h,seconds in HORIZONS if now+seconds+GRACE<close]
    # First eligible assessment per symbol/session forecasts the next opening print.
    if next_open and next_open>close and (not deadline or next_open+GRACE<deadline):
        targets.append(('Next session open',str(int(close)),next_open))
    for horizon,key,due in targets:
        c.execute('INSERT OR IGNORE INTO sim_forecasts(session,symbol,horizon,bar,issued,due,price,direction,provider,evidence) VALUES(?,?,?,?,?,?,?,?,?,?)',(sid,symbol,horizon,str(key),now,due,price,bias,provider,evidence))

def settle(c,sid,symbol,q,now):
    stamp=float(q['timestamp']); price=float(q['price'])
    if not math.isfinite(stamp) or not math.isfinite(price) or price<=0 or q.get('cache_stale') or not 0<=now-stamp<=30:return
    for r in c.execute("SELECT * FROM sim_forecasts WHERE session=? AND symbol=? AND outcome='Pending' AND due<=?",(sid,symbol,stamp)).fetchall():
        actual=None
        if stamp>r['due']+GRACE or now>r['due']+GRACE+30:
            outcome='Missed';reason='No eligible observation within horizon window'
        elif q.get('provider')!=r['provider']:
            outcome='Missed';reason='Provider changed; not a comparable endpoint'
        else:
            actual=price; delta=price/r['price']-1
            observed='Neutral' if abs(delta)<=.0015 else 'Bullish' if delta>0 else 'Bearish'
            outcome='Inconclusive' if observed=='Neutral' and r['direction']!='Neutral' else 'Correct' if observed==r['direction'] else 'Incorrect'
            reason='Observed '+observed+'; ±0.15% neutral band'
        c.execute("UPDATE sim_forecasts SET outcome=?,actual=?,evaluated=?,reason=? WHERE id=? AND outcome='Pending'",(outcome,actual,stamp,reason,r['id']))

def expire(c,sid,now,all_pending=False,reason='No eligible observation within horizon window'):
    c.execute("UPDATE sim_forecasts SET outcome='Missed',evaluated=?,reason=? WHERE session=? AND outcome='Pending'"+('' if all_pending else ' AND due<?'),(now,reason,sid) if all_pending else (now,reason,sid,now-GRACE-30))

def report(c,sid,full=False):
    groups=c.execute('SELECT horizon,symbol,direction,outcome,COUNT(*) AS n FROM sim_forecasts WHERE session=? GROUP BY horizon,symbol,direction,outcome',(sid,)).fetchall()
    def summarize(rows):
        counts=Counter(); directional=Counter()
        for r in rows:
            counts[r['outcome']]+=r['n']
            if r['direction']!='Neutral':directional[r['outcome']]+=r['n']
        decisive=directional['Correct']+directional['Incorrect']
        return dict(counts={k:counts[k] for k in ('Correct','Incorrect','Inconclusive','Pending','Missed')},directional_correct=directional['Correct'],directional_incorrect=directional['Incorrect'],directional_accuracy=100*directional['Correct']/decisive if decisive else None,decisive=decisive,total=sum(counts.values()))
    result=summarize(groups)
    for key in ('horizon','symbol'):
        result['by_'+key]=[{key:v,**summarize([r for r in groups if r[key]==v])} for v in sorted({r[key] for r in groups})]
    fields='*' if full else 'id,session,symbol,horizon,bar,issued,due,price,direction,provider,outcome,actual,evaluated,reason'
    result['journal']=[dict(r) for r in c.execute(f'SELECT {fields} FROM sim_forecasts WHERE session=? ORDER BY issued DESC,id DESC'+('' if full else ' LIMIT 100'),(sid,))]
    return result
