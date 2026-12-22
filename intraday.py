"""Regular-session five-minute paper setups. No provider calls or order routing."""
from datetime import datetime
from strategies import NAMES, PROFILES
from precision import completed, indicators, pivots

MODE = 'Desk 5m'


def prepare(datasets, session, now, symbol, exchange, profile, enabled, adaptive):
    if session.get('state') != 'open':
        raise ValueError('Regular session closed')
    op, end = [datetime.fromisoformat(session[key]).timestamp() for key in ('start', 'end')]
    if not op <= now < end:
        raise ValueError('Outside regular session')
    rows, meta = datasets['5min']
    if (meta.get('currency') != 'USD' or str(meta.get('symbol', '')).upper() != symbol
            or str(meta.get('exchange', '')).upper() != exchange):
        raise ValueError('Verify USD instrument and exchange in candle history')
    # A provider snapshot cannot prove a close that occurred after it was fetched.
    cutoff = min(now, float(meta.get('chart_received_at') or now))
    history = completed(rows, meta, '5min', cutoff, session)
    bars = [b for b in history if op <= b['stamp'] < end]
    if not bars:
        raise ValueError('No completed regular-session 5m candle yet')
    boundary = op + ((now - op) // 300) * 300
    if bars[-1]['stamp'] != boundary - 300:
        raise ValueError('Stale 5m history · latest completed candle missing')
    if any(b['stamp'] != op + i*300 for i,b in enumerate(bars)):
        raise ValueError('Incomplete 5m session · cannot verify VWAP')
    if len(bars) < 4:
        raise ValueError('Opening range forming · need four closed 5m candles')
    stats = indicators(history)
    volume = weighted = 0
    chart = []
    for b in bars:
        volume += b['volume']
        weighted += (b['high'] + b['low'] + b['close']) * b['volume'] / 3
        chart.append(dict(time=int(b['stamp']), vwap=weighted/volume if volume else None,
                          **{k:b[k] for k in ('open','high','low','close','volume')}))
    vwap = chart[-1]['vwap']
    if not vwap or not stats['relative_volume']:
        raise ValueError('Missing volume · cannot confirm setup')
    last, prev = bars[-1], bars[-2]
    prior = bars[-9:-1]
    high, low = max(b['high'] for b in prior), min(b['low'] for b in prior)
    p = last['close']
    unit = max(stats['atr'], p*.001)
    rv = stats['relative_volume']
    limits = PROFILES[profile]
    rr = limits['rr']
    rising = p > last['open'] and p > prev['close']
    upward = stats['ema9'] > stats['ema21']
    recovery = p > prev['high']
    setups = {
        'Breakout': (high, {'Close above range':p>high}, 'breakout'),
        'Trend Pullback': (prev['high'], {'Rising EMA trend':upward,
            'VWAP retest':min(prev['low'],last['low']) <= vwap+.25*unit, 'Recovery close':recovery}, 'dip'),
        'Support Rebound': (prev['high'], {'Support tested':low-.5*unit <= last['low'] <= low+.2*unit,
            'Recovery close':recovery}, 'dip'),
        'Momentum Continuation': (prev['high'], {'Rising EMA trend':upward,
            'Higher lows':last['low'] > prev['low'], 'Strong close':p > last['low']+.7*(last['high']-last['low']),
            'Continuation close':recovery}, 'breakout')
    }
    levels = sorted(set(pivots(history[-80:])))
    candidates = []
    for name in NAMES:
        if name not in enabled:
            continue
        trigger, specific, kind = setups[name]
        floor = trigger
        ceiling = trigger + limits['window']*unit
        stop = min(trigger-.35*unit, min(last['low'],prev['low'])-.1*unit)
        risk = ceiling-stop
        target = next((h for h in levels if h>trigger), None)
        basis = 'Observed 5m swing high'
        if target is None and profile != 'Conservative':
            target = ceiling + max(2,rr+.5)*risk
            basis = 'Modeled volatility target · experimental'
        ratio = (target-ceiling)/risk if target else None
        checks = {**specific,'Bullish recovery':rising,'Above session VWAP':p>vwap,
                  'Volume confirmation':rv>=limits['volume'],
                  'Valid stop geometry':0<stop<floor and risk<=3*unit,
                  'Reward/risk at zone ceiling':ratio is not None and ratio+1e-9>=rr}
        failed = [k for k,v in checks.items() if not v]
        candidates.append(dict(strategy=name,kind=kind,trigger=trigger,watch_price=trigger,
             entry_floor=floor,entry_ceiling=ceiling,stop=stop if stop>0 else None,
             target=target,target2=None,target_basis=basis if target else None,
             rr_at_ceiling=ratio,checklist=checks,failed=failed,ready=not failed,
             score=round(100*sum(checks.values())/len(checks))))
    if not candidates:
        raise ValueError('Enable a strategy')
    return dict(symbol=symbol,exchange=exchange,mode=MODE,profile=profile,adaptive=adaptive,
        created=now,expires=min(end,boundary+300),session_start=op,session_end=end,
        closed_at=boundary,bar=last['time'],interval='5min',setup_interval='5min',min_rr=rr,
        technical=dict(trend=stats['trend'],atr=stats['atr'],relative_volume=rv),
        timeframes={'5min':dict(trend=stats['trend'],last_bar=last['stamp'],relative_volume=rv)},
        vwap=vwap,vwap_note='Regular session · approximate 5m VWAP',reference=p,chart=chart,
        candidates=candidates,history_source='Twelve Data · completed 5m OHLCV',
        spread_status='Trade price only · spread not verified')
