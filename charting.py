"""Canonical display timestamps; never infer intraday timezone from browser locale."""
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
import math

INTERVALS={'1min':60,'5min':300,'15min':900,'30min':1800,'1h':3600,'4h':14400}
FRAMES=tuple(INTERVALS)+('1day','1week','1month','1year')

def chart_rows(rows, meta, interval):
    result={}
    zone=meta.get('exchange_timezone') or meta.get('timezone')
    for row in rows:
        try:
            t=str(row['time'])
            if interval not in INTERVALS:
                stamp=int(datetime.fromisoformat(t[:10] if len(t)>=10 else t+'-01-01').replace(tzinfo=timezone.utc).timestamp())
            else:
                dt=datetime.fromisoformat(t.replace('Z','+00:00'))
                if dt.tzinfo is None:
                    if not zone:continue
                    dt=dt.replace(tzinfo=ZoneInfo(zone))
                stamp=int(dt.timestamp())
            o,h,l,c,v=(float(row[k]) for k in ('open','high','low','close','volume'))
            if not all(map(math.isfinite,(o,h,l,c,v))) or min(o,h,l,c)<=0 or v<0 or l>min(o,c) or h<max(o,c):continue
            received=meta.get('chart_received_at')
            provisional=interval in INTERVALS and isinstance(received,(int,float)) and stamp+INTERVALS[interval]>received
            result[stamp]=dict(time=stamp,open=o,high=h,low=l,close=c,volume=v,provisional=bool(provisional))
        except (ValueError,TypeError,KeyError,OverflowError):continue
    return [result[k] for k in sorted(result)]
