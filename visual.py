"""Pure technical scenario construction; no provider calls."""
import math

def roadmap(rows, analysis, price, horizon='swing'):
    def valid(x): return isinstance(x,(int,float)) and math.isfinite(x) and x>0
    if not valid(price): return None
    closed=rows[:-1]
    if len(closed)<25: return None
    atr=analysis.get('atr')
    if not valid(atr): return None
    window=closed[-{'intraday':48,'swing':60,'month':90,'long':120}.get(horizon,60):]
    # Cluster actual confirmed pivot prices, separately on either side of quote.
    pivots=[]
    for i in range(2,len(window)-2):
        r=window[i]; neighbors=window[i-2:i]+window[i+1:i+3]
        for key,fn in [('high',max),('low',min)]:
            v=r[key]
            if valid(v) and v==fn([v]+[x[key] for x in neighbors]) and any(v!=x[key] for x in neighbors):pivots.append(v)
    for key,fn in [('high',max),('low',min)]:
        v=fn(r[key] for r in window[-20:]);
        if valid(v):pivots.append(v)
    tolerance=min(atr*.18,price*.015)
    def clusters(values):
        groups=[]
        for v in sorted(values):
            if groups and v-groups[-1][0]<=tolerance:groups[-1].append(v)
            else:groups.append([v])
        return [{'low':min(g),'high':max(g),'touches':len(set(g))} for g in groups]
    up=clusters(v for v in pivots if v>price+price*.0001)[:3]
    down=clusters(v for v in pivots if v<price-price*.0001)[-3:][::-1]
    votes=analysis.get('strength',{}); bulls=votes.get('Bullish',0); bears=votes.get('Bearish',0)
    bias='Bullish' if bulls>=2 and bears==0 else 'Bearish' if bears>=2 and bulls==0 else 'Neutral'
    if (bias=='Bullish' and not up) or (bias=='Bearish' and not down):bias='Neutral'
    def scenario(zones,side):
        edge='high' if side=='bull' else 'low'
        return [price]+[z[edge] for z in zones[:2]]
    return {'price':price,'resistance':up,'support':down,'bias':bias,'bull':scenario(up,'bull'),'bear':scenario(down,'bear'),'evidence':analysis.get('evidence',[]),'bar':analysis.get('bar'),'lookback':len(window),'reason':f'{bulls} bullish and {bears} bearish technical checks. Direction is not a calibrated probability.'}
