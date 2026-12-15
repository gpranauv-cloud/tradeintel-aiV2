"""Experimental long-only paper strategy; never used for real-money suggestions."""
import math
from datetime import datetime
import precision

def evaluate(rows,meta,session,now,symbol,exchange,price):
    if session.get('state')!='open' or meta.get('currency')!='USD': raise ValueError('Exploration requires regular-session USD history')
    if any(meta.get(k) and str(meta[k]).upper()!=v for k,v in [('symbol',symbol),('exchange',exchange)]): raise ValueError('Historical instrument mismatch')
    bars=precision.completed(rows,meta,'5min',now,session); a=precision.indicators(bars)
    last,prev=bars[-1],bars[-2]; op=datetime.fromisoformat(session['start']).timestamp()
    if last['stamp']<op or not 0<=now-last['stamp']-300<=600: raise ValueError('Exploration waiting for fresh completed five-minute candle')
    atr=a['atr']; close=last['close']; distance=max(atr*.85,price*.004)
    checks={'Positive momentum or recovery':(close>prev['close'] and close>last['open']) or (a['ema9']>a['ema21'] and close>=a['ema9']), 'Observed volume':last['volume']>0,'Price near completed candle':abs(price-close)<=max(atr,close*.003),'Valid stop geometry':0<distance<price*.08}
    ok=all(checks.values()); stop=price-distance; target=price+distance*1.7
    return dict(bar='explore:'+str(last['stamp']),buy_now='BUY WATCH' if ok else 'WAIT',reason='Exploration: momentum/recovery confirmed; experimental ATR target' if ok else 'Exploration: '+', '.join(k for k,v in checks.items() if not v),strategy='Exploration',checklist=checks,technical=a,entry_floor=max(.000001,close-max(atr,close*.003)),entry_ceiling=close+max(atr,close*.003),risk={'price':stop},buy={'price':target},min_rr=1.0,precision=True,roadmap={'bias':a['trend']},arena_eligible=False,strategy_results=[])


def evaluate_observed(candles,session,now,symbol,exchange,price):
    """Use contiguous, completed, current-session bars from one observed feed only."""
    op=datetime.fromisoformat(session['start']).timestamp()
    close=datetime.fromisoformat(session['end']).timestamp()
    bars=sorted((b for b in candles if not b.get('forming') and op<=b.get('start',0)<close and b['start']+300<=now),key=lambda b:b['start'])[-24:]
    if len(bars)<24 or any(b['start']-a['start']!=300 for a,b in zip(bars,bars[1:])):raise ValueError('Need 24 contiguous completed observed bars (about two hours)')
    from datetime import timezone
    rows=[dict(time=datetime.fromtimestamp(b['start'],timezone.utc).isoformat(),**{k:b[k] for k in ('open','high','low','close','volume')}) for b in bars]
    return evaluate(rows,{'symbol':symbol,'exchange':exchange,'currency':'USD','timezone':'UTC'},session,now,symbol,exchange,price)
