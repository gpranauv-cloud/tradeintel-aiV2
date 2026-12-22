"""V7.8.6 deterministic, prospective trade setup and trigger engine.
No network calls. Historical OHLCV and live observations are deliberately separate.
A BUY NOW is a paper-testable rule signal, not an executable bid/ask or guarantee.
"""
import math
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
import pandas as pd
from strategies import NAMES, PROFILES

MODES = {
    'Desk 5m': dict(trigger='5min',setup='5min',context='5min',macro='5min',rr=1.5,lifetime=300),
    'Scalping': dict(trigger='1min', setup='5min', context='15min', macro='1h', rr=1.5, lifetime=120),
    'Intraday': dict(trigger='1min', setup='15min', context='1h', macro='1day', rr=1.5, lifetime=120),
    'Swing': dict(trigger='1h', setup='4h', context='1day', macro='1week', rr=2., lifetime=3600),
    'Positional': dict(trigger='1day', setup='1week', context='1month', macro='1month', rr=2., lifetime=3600),
}
SECONDS={'1min':60,'5min':300,'15min':900,'1h':3600,'4h':14400,'1day':86400,'1week':604800,'1month':2678400}


def frames_for(mode):
    spec=MODES[mode]
    return list(dict.fromkeys([spec['trigger'],spec['setup'],spec['context'],spec['macro']]+(['5min'] if mode in ('Scalping','Intraday') else [])))


def finite(x):
    return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x)


def positive(x): return finite(x) and x>0


def completed(rows,meta,frame,now,session):
    """Reject malformed/order-invalid bars; never read a forming candle as evidence."""
    tz=meta.get('exchange_timezone') or meta.get('timezone') or 'America/New_York'
    today=datetime.fromtimestamp(now,ZoneInfo('America/New_York')).date()
    op=datetime.fromisoformat(session['start']).timestamp() if session.get('start') else None
    end=datetime.fromisoformat(session['end']).timestamp() if session.get('end') else None
    result=[]; last=None
    for r in rows:
        vals=[r.get(k) for k in ('open','high','low','close','volume')]
        if not all(positive(x) for x in vals[:4]) or not finite(vals[4]) or vals[4]<0 or vals[2]>min(vals[0],vals[3]) or vals[1]<max(vals[0],vals[3]):
            raise ValueError('Invalid historical OHLCV')
        t=pd.Timestamp(r['time'])
        if pd.isna(t): raise ValueError('Missing historical timestamp')
        if t.tzinfo is None: t=t.tz_localize(tz)
        stamp=t.timestamp()
        if last is not None and stamp<=last: raise ValueError('Non-increasing historical timestamps')
        last=stamp
        local=t.tz_convert('America/New_York')
        if frame=='1day': done=t.date()<today
        elif frame=='1week': done=t.date().isocalendar()[:2]<today.isocalendar()[:2]
        elif frame=='1month': done=(t.year,t.month)<(today.year,today.month)
        else:
            # Current regular-session bars cannot extend past the session close.
            finish=min(stamp+SECONDS[frame],end) if op is not None and op<=stamp<end else stamp+SECONDS[frame]
            done=finish<=now
        if done: result.append({**r,'stamp':stamp})
    return result


def ema(values,n):
    v=values[0]
    for x in values[1:]: v+=2/(n+1)*(x-v)
    return v


def indicators(rows):
    if len(rows)<24: raise ValueError('Need at least 24 completed bars')
    c=[x['close'] for x in rows]; last=rows[-1]
    tr=[max(b['high']-b['low'],abs(b['high']-a['close']),abs(b['low']-a['close'])) for a,b in zip(rows,rows[1:])]
    atr=sum(tr[-14:])/14
    if not positive(atr): raise ValueError('Insufficient observed volatility')
    e9,e21=ema(c,9),ema(c,21)
    vol=[r['volume'] for r in rows[-21:-1]]; mean=sum(vol)/len(vol)
    rv=last['volume']/mean if mean>0 and last['volume']>0 else None
    trend='Bullish' if e9>e21 and c[-1]>e21 else 'Bearish' if e9<e21 and c[-1]<e21 else 'Mixed'
    return dict(atr=atr,ema9=e9,ema21=e21,relative_volume=rv,trend=trend,close=c[-1],bar=last['stamp'])


def vwap_from(rows,session,now):
    op=datetime.fromisoformat(session['start']).timestamp(); cl=datetime.fromisoformat(session['end']).timestamp()
    current=[r for r in rows if op<=r['stamp']<cl]
    if not current:return None,'No completed regular-session 5m bars'
    total=sum(r['volume'] for r in current)
    if total<=0:return None,'Session volume unavailable'
    # Require the beginning and recent end of session to be represented. Gaps are not filled.
    complete=current[0]['stamp']<=op+1 and now-current[-1]['stamp']<=900 and all(b['stamp']-a['stamp']<=300.01 for a,b in zip(current,current[1:]))
    if not complete:return None,'Incomplete regular-session 5m coverage; VWAP withheld'
    return sum((r['high']+r['low']+r['close'])/3*r['volume'] for r in current)/total,'Approximate OHLCV VWAP (completed 5m bars, not tick VWAP)'


def pivots(rows):
    out=[]
    for i in range(2,len(rows)-2):
        r=rows[i]
        if r['high']>=max(x['high'] for x in rows[i-2:i]+rows[i+1:i+3]):out.append(r['high'])
    return out


def prepare(datasets,mode,session,now,symbol,exchange,profile='Balanced',enabled=NAMES,adaptive=True):
    if mode not in MODES or profile not in PROFILES:raise ValueError('Unsupported precision mode/profile')
    if session.get('state')!='open':raise ValueError('Regular market session closed; no fresh entry plan')
    if mode=='Desk 5m':
        from intraday import prepare as desk
        return desk(datasets,session,now,symbol,exchange,profile,enabled,adaptive)
    spec=MODES[mode]; intraday=mode in ('Scalping','Intraday'); op=datetime.fromisoformat(session['start']).timestamp(); end=datetime.fromisoformat(session['end']).timestamp()
    closed={}; stats={}; status={}
    for frame in frames_for(mode):
        if frame not in datasets:raise ValueError('Missing '+frame+' historical data')
        rows,meta=datasets[frame]
        if meta.get('currency')!='USD':raise ValueError('Precision currently requires USD historical data')
        if meta.get('symbol') and str(meta['symbol']).upper()!=symbol:raise ValueError('Historical instrument mismatch')
        if meta.get('exchange') and str(meta['exchange']).upper()!=exchange:raise ValueError('Historical exchange mismatch')
        bars=completed(rows,meta,frame,now,session); a=indicators(bars)
        sec=SECONDS[frame]; age=now-bars[-1]['stamp']
        # Daily/weekly context can be legitimately old over weekends and holidays.
        if sec<86400:
            age_limit=3*sec+60
            if frame==spec['trigger'] and intraday and (bars[-1]['stamp']<op or age>age_limit):raise ValueError(frame+' trigger candle stale or not in current session')
            if bars[-1]['stamp']<op and now-op>=2*sec:raise ValueError(frame+' session history stale')
            if bars[-1]['stamp']>=op and age>age_limit:raise ValueError(frame+' completed candle stale')
            if age>5*86400:raise ValueError(frame+' history stale')
        elif age>max(7*86400,3*sec):raise ValueError(frame+' historical context stale')
        closed[frame]=bars;stats[frame]=a;status[frame]={'trend':a['trend'],'last_bar':a['bar'],'relative_volume':a['relative_volume']}
    fast=closed[spec['trigger']]; setup=closed[spec['setup']]; fa=stats[spec['trigger']]; sa=stats[spec['setup']]; ca=stats[spec['context']]; ma=stats[spec['macro']]
    last,prev=fast[-1],fast[-2]; p=last['close']; atr=fa['atr']; satr=sa['atr']; unit=max(atr,satr*.25,p*.0005)
    vwap,vwap_note=vwap_from(closed['5min'],session,now) if intraday else (None,'Session VWAP not required for multi-session modes')
    # The five-minute momentum frame is independent of the one-minute trigger.
    momentum=stats['5min'] if intraday else fa
    base_rr=max(spec['rr'],PROFILES[profile]['rr']); rv=fa['relative_volume']; volume_ok=rv is not None and rv>=({'Conservative':1.3,'Balanced':1.0,'Aggressive':.8}[profile])
    common={'Trigger volume confirmed':volume_ok,'Higher timeframe not jointly bearish':not (ca['trend']==ma['trend']=='Bearish'),'Session VWAP available':not intraday or vwap is not None}
    recovery=last['close']>last['open'] and last['close']>prev['close']
    strong=last['close']>=last['low']+.6*(last['high']-last['low'])
    resistance=max(r['high'] for r in fast[-9:-1]); support=min(r['low'] for r in setup[-12:-1]); recent_low=min(r['low'] for r in fast[-5:]); prior_high=max(r['high'] for r in fast[-5:-1]); momentum_ok=momentum['trend']=='Bullish' or (momentum['trend']=='Mixed' and recovery)
    bullish=sa['trend']=='Bullish' and ca['trend']!='Bearish'
    tested=recent_low<=support+max(.5*satr,unit) and recent_low>=support-1.5*satr
    ema_test=min(r['low'] for r in fast[-5:])<=sa['ema9']+.5*satr and recent_low>=sa['ema21']-satr
    specs={
        'Breakout': (resistance, max(recent_low,resistance-1.5*unit)-.15*unit, {'Momentum confirmation':momentum_ok,'Bullish closing candle':recovery and strong,'Trend not bearish':sa['trend']!='Bearish'}, 'breakout'),
        'Support Rebound': (max(prev['high'],p),min(recent_low,support)-.15*unit, {'Observed support tested':tested,'Recovery candle':recovery,'Momentum improving':momentum['trend']!='Bearish' or strong}, 'dip'),
        'Trend Pullback': (max(prev['high'],p),recent_low-.15*unit, {'Trend aligned':bullish,'Pullback into EMA area':ema_test,'Recovery candle':recovery,'Momentum confirmation':momentum_ok}, 'dip'),
        'Momentum Continuation': (prior_high,max(recent_low,prior_high-1.5*unit)-.15*unit, {'Trend aligned':bullish,'Momentum confirmation':momentum_ok,'Strong closing candle':recovery and strong,'Above recent fast EMA':p>fa['ema9']}, 'breakout'),
    }
    # Only prior confirmed swing highs are used as observed resistance references.
    overhead=sorted(set(pivots(setup[-90:])+pivots(closed[spec['context']][-90:])+pivots(closed[spec['macro']][-60:])))
    candidates=[]
    for name in NAMES:
        if name not in enabled:continue
        trigger,stop,checks,kind=specs[name]
        anchor=max(trigger,p) if p>=trigger and p-trigger<=.65*unit else trigger
        floor=trigger; ceiling=max(floor+.15*unit,anchor+.35*unit)
        if ceiling>floor+unit:ceiling=floor+unit
        risk=ceiling-stop
        # First significant overhead level is used; do not jump over resistance to manufacture R.
        higher=[h for h in overhead if h>ceiling+.25*unit]
        t1=higher[0] if higher else None
        basis='Observed swing high'
        if t1 is None and profile!='Conservative':
            # Price discovery: transparent model, not an observed price level. Capped by setup volatility.
            projected=ceiling+max(base_rr*risk,1.5*unit)
            if positive(risk) and projected-ceiling<=3*satr:
                t1=projected;basis='Modeled R target (no observed overhead; experimental)'
        t2=next((h for h in higher if t1 and h>t1+.3*unit),None)
        ratio=(t1-ceiling)/risk if t1 and risk>0 else None
        checks={**common,**checks,'Valid stop geometry':0<stop<floor<=ceiling and .25*unit<=risk<=max(3*satr,3*unit),'Reward/risk at zone ceiling':ratio is not None and ratio+1e-9>=base_rr}
        failed=[k for k,v in checks.items() if not v]
        candidates.append(dict(strategy=name,kind=kind,trigger=trigger,entry_floor=floor,entry_ceiling=ceiling,stop=stop if positive(stop) else None,target=t1,target2=t2,target_basis=basis if t1 else None,rr_at_ceiling=ratio,checklist=checks,failed=failed,ready=not failed,score=round(100*sum(checks.values())/len(checks)),watch_price=support if kind=='dip' else trigger))
    chart=[{**{k:r[k] for k in ('open','high','low','close','volume')},'time':int(r['stamp'])} for r in fast[-75:]]
    valid_until=min(end,now+spec['lifetime'],fast[-1]['stamp']+3*SECONDS[spec['trigger']]+60) if intraday else min(end,now+spec['lifetime'])
    # One-minute plans are never used beyond their short lifetime. They are not refreshed by polling.
    return dict(symbol=symbol,exchange=exchange,mode=mode,profile=profile,adaptive=adaptive,created=now,expires=valid_until,session_start=op,session_end=end,bar=last['time'],interval=spec['trigger'],setup_interval=spec['setup'],min_rr=base_rr,technical=dict(trend=sa['trend'],atr=satr,relative_volume=rv),timeframes=status,vwap=vwap,vwap_note=vwap_note,reference=p,chart=chart,candidates=candidates,history_source='Twelve Data OHLCV',spread_status='Bid/ask not verified; observed trade price only')


def decide(plan,quote,now,session_open=True):
    """Re-evaluate the same frozen setup on a fresh, real provider observation."""
    q=quote or {}; p=q.get('price'); ts=q.get('timestamp'); provider=q.get('provider');
    fresh=(positive(p) and finite(ts) and 0<=now-ts<=30 and plan['session_start']<=ts<plan['session_end'] and provider in ('Finnhub','Alpaca') and q.get('currency')=='USD' and not q.get('cache_stale') and q.get('symbol',plan['symbol'])==plan['symbol'])
    desk = plan['mode']=='Desk 5m'
    if desk:
        fresh = fresh and ts>=plan['closed_at'] and q.get('exchange',plan['exchange'])==plan['exchange']
    valid=bool(session_open and plan['session_start']<=now<plan['expires'] and now<plan['session_end'])
    results=[]
    for r in plan['candidates']:
        stop,target=r['stop'],r['target']; risk=(p-stop) if positive(p) and positive(stop) else None
        rr=(target-p)/risk if risk and risk>0 and positive(target) else None
        checks={**r['checklist'],'Fresh observed in-session trade':bool(fresh),'Plan has not expired':valid,'Price in entry zone':bool(positive(p) and r['entry_floor']<=p<=r['entry_ceiling']),'Price above session VWAP':bool(plan['vwap'] is None and plan['mode'] not in ('Scalping','Intraday') or positive(p) and positive(plan['vwap']) and p>=plan['vwap']),'Current reward/risk':bool(rr is not None and rr+1e-9>=plan['min_rr'])}
        failed=[k for k,v in checks.items() if not v]
        results.append({**r,'checklist':checks,'failed':failed,'eligible':not failed,'score':round(100*sum(checks.values())/len(checks)),'current_rr':rr,'risk':{'price':stop,'basis':'Observed swing / support with volatility buffer'} if stop else None,'buy':{'price':target,'basis':r['target_basis']} if target else None})
    eligible=[r for r in results if r['eligible']]
    ready=[r for r in results if r['ready'] and positive(p) and p<r['entry_floor'] and p> (r['stop'] or p)]
    best=(max(eligible,key=lambda r:r['current_rr']) if plan['adaptive'] else eligible[0]) if eligible else (max(ready,key=lambda r:r['score']) if ready else max(results,key=lambda r:r['score'],default=None))
    pending = next((r for r in results if desk and r['strategy']=='Breakout'
                    and r['failed'] and set(r['failed']) <= {'Close above range','Price in entry zone','Current reward/risk'}
                    and fresh and r['stop']<p<=r['entry_ceiling'] and p>=plan['vwap']),None)
    if not session_open or not plan['session_start']<=now<plan['session_end']:decision,reason='AVOID','Regular session closed; no new entry.'
    elif not valid:decision,reason='DATA UNAVAILABLE','Setup expired. Refresh completed candles before a new entry.'
    elif not fresh:decision,reason='DATA UNAVAILABLE','No fresh observed USD trade within 30 seconds. Check provider, exchange and streaming capacity.'
    elif eligible:decision,reason='BUY NOW',best['strategy']+': all configured rule checks passed at the observed trade. Verify bid/ask and costs before acting.'
    elif ready:decision,reason=('BUY ON BREAKOUT' if best['kind']=='breakout' else 'BUY ON DIP'),f"Conditional {best['strategy'].lower()}: price must reach the entry zone while confirmation remains valid."
    elif pending:
        best=pending
        decision,reason='WATCH CLOSE',f"Needs a completed 5m close above ${best['trigger']:.5g}. Recheck on the next bar."
    elif not desk and best and best['kind']=='dip' and best['target'] and positive(p) and p>best['watch_price'] and p> (best['stop'] or p) and all(best['checklist'].get(k) for k in ('Higher timeframe not jointly bearish','Valid stop geometry','Reward/risk at zone ceiling')):
        decision,reason='BUY ON DIP',f"Watch {best['watch_price']:.4g} for a new support test and recovery; no entry is confirmed. Refresh after a new candle."
    else:decision,reason='AVOID','No eligible setup: '+(', '.join(best['failed'][:4]) if best else 'no enabled strategy')+'.'
    if desk and best and decision=='AVOID' and positive(p) and p>best['entry_ceiling']:
        reason='Price above entry zone. Reassess after the next close.'
    return {**{k:v for k,v in plan.items() if k!='candidates'},'decision':decision,'reason':reason,'price':p if fresh else None,'quote_time':ts if fresh else None,'provider':provider if fresh else None,'fresh':bool(fresh),'evaluated_at':now,'strategy_results':results,'selected':best,'buy_now':'BUY WATCH' if decision=='BUY NOW' else 'WAIT','sell_now':'MONITOR','arena_eligible':bool(valid and fresh)}


def sim_plan(plan,quote,now,session_open=True):
    d=decide(plan,quote,now,session_open); r=d['selected'] or {}
    return {**d,'bar':plan['bar'],'strategy':r.get('strategy'),'checklist':r.get('checklist',{}),'risk':r.get('risk'),'buy':r.get('buy'),'profit':r.get('buy'),'current_rr':r.get('current_rr'),'entry_floor':r.get('entry_floor') or 0,'entry_ceiling':r.get('entry_ceiling') or 0,'roadmap':{'bias':plan['technical']['trend']},'precision':True}


def position_status(price,entry,stop,target,trail_pct=0,peak=None):
    """A manually confirmed position's fixed or trailing exit plan; no actual order."""
    if not all(positive(v) for v in (price,entry,stop,target)) or not stop<entry<target:raise ValueError('Require positive stop < entry < target')
    if not finite(trail_pct) or not 0<=trail_pct<=20:raise ValueError('Invalid trailing percentage')
    peak=max(price,entry,peak or entry)
    effective=max(stop,peak*(1-trail_pct/100)) if trail_pct else stop
    return dict(decision='EXIT NOW' if price<=effective else 'BOOK PROFIT' if price>=target else 'HOLD',effective_stop=effective,peak=peak,reason='Protective / trailing stop triggered' if price<=effective else 'Profit target triggered' if price>=target else 'Neither configured exit condition triggered')
