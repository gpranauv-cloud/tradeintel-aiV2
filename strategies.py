"""Deterministic long-only setup evaluation on completed OHLCV, no external calls."""
import math
NAMES=('Breakout','Support Rebound','Trend Pullback','Momentum Continuation')
PROFILES={'Conservative':{'interval':'1h','rr':2.,'volume':1.5,'window':.35},'Balanced':{'interval':'15min','rr':1.5,'volume':1.15,'window':.65},'Aggressive':{'interval':'5min','rr':1.2,'volume':1.,'window':1.}}

def evaluate(closed,a,p,profile='Balanced',enabled=NAMES,adaptive=True):
    cfg=PROFILES[profile]; rr_min=cfg['rr']; atr=a.get('atr') or 0
    if len(closed)<60 or not all(math.isfinite(float(v)) and v>0 for v in (p,atr)):
        return dict(buy_now='WAIT',reason='Insufficient completed candles or ATR',strategy_results=[],checklist={},min_rr=rr_min)
    last,prev=closed[-2:][::-1]; prior=closed[:-1]; close=last['close']; rsi=a.get('rsi'); rv=a.get('relative_volume'); e20=a.get('ema20'); e50=a.get('ema50')
    if any(v is None or not math.isfinite(v) for v in (rsi,rv,e20,e50)) or e20<=0 or e50<=0:
        return dict(buy_now='WAIT',reason='Indicator or volume data unavailable',strategy_results=[],checklist={},min_rr=rr_min)
    bullish=e20>e50 and close>e20; strict=profile=='Conservative'; trend=bullish and (not strict or a.get('trend')=='Bullish')
    resistance=max(r['high'] for r in prior[-5:]); support=min(r['low'] for r in prior[-10:]); swing_stop=min(r['low'] for r in closed[-3:]); up=close>last['open'] and close>prev['close']; near=cfg['window']*atr
    # Historical observed highs only. Select the closest overhead level that meets R; no synthetic targets.
    highs=sorted(set(float(r['high']) for r in prior[-60:]))
    specs={
      NAMES[0]:(max(resistance-.5*atr,swing_stop) if swing_stop<close else resistance-.5*atr, close, {'Trend aligned':trend,'RSI range':50<rsi<80,'Volume confirmation':rv>=cfg['volume'],'Breakout confirmed':close>resistance}),
      NAMES[1]:(min(support,last['low']),close,{'Support tested':last['low']<=support+.4*atr,'Recovery candle':up and close>support,'RSI range':30<rsi<68,'Volume confirmation':rv>=cfg['volume']*.85,'Trend not strongly bearish':not strict or a.get('trend')!='Bearish'}),
      NAMES[2]:(swing_stop,close,{'Trend aligned':trend,'Pullback to EMA':min(last['low'],prev['low'])<=e20+.5*atr,'Recovery candle':up and close>e20,'RSI range':45<rsi<75,'Volume confirmation':rv>=cfg['volume']*.85}),
      NAMES[3]:(swing_stop,close,{'Trend aligned':trend,'Momentum continuation':up and close>max(r['close'] for r in prior[-3:]),'RSI range':55<rsi<85,'Volume confirmation':rv>=cfg['volume']})}
    results=[]
    for name in NAMES:
        if name not in enabled:continue
        stop,anchor,checks=specs[name]; floor=max(stop,anchor-near*.5); ceiling=anchor+near
        risk=p-stop; candidates=[h for h in highs if h>p and risk>0 and (h-p)/risk>=rr_min and h-p<=4*atr]
        target=candidates[0] if candidates else None; ratio=(target-p)/risk if target else None
        checks={**checks,'Price near confirmation':floor<=p<=ceiling,'Valid stop distance':0<stop<p and .15*atr<=risk<=3*atr,'Observed reward/risk':ratio is not None and ratio>=rr_min}
        failed=[k for k,v in checks.items() if not v]; results.append(dict(strategy=name,eligible=not failed,checklist=checks,failed=failed,score=round(100*sum(checks.values())/len(checks)),risk={'price':stop,'basis':'Observed support / swing stop'} if stop>0 else None,buy={'price':target,'basis':'Observed historical high'} if target else None,current_rr=ratio,entry_floor=floor,entry_ceiling=ceiling))
    if not results:return dict(buy_now='WAIT',reason='No strategies enabled',strategy_results=[],checklist={},min_rr=rr_min)
    # Adaptive ranks eligible setups by net-independent gross R; fixed mode uses configured order.
    eligible=[r for r in results if r['eligible']]; best=(max(eligible,key=lambda r:r['current_rr']) if adaptive else eligible[0]) if eligible else max(results,key=lambda r:r['score'])
    return {**best,'buy_now':'BUY WATCH' if best['eligible'] else 'WAIT','reason':best['strategy']+(': all setup checks passed' if best['eligible'] else ': '+', '.join(best['failed'])),'min_rr':rr_min,'strategy_results':results,'profile':profile,'profit':best['buy'],'rr':best['current_rr'],'entry':{'price':close,'basis':'Completed confirmation candle'}}
