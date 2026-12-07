"""Bounded observed-trade candles; not consolidated or historical signals."""
from collections import OrderedDict
import math

INTERVALS=(60,300,900,1800,3600)
class LiveCandles:
    def __init__(self): self.bars={}
    def clear(self,symbol=None):
        if symbol is None:self.bars.clear()
        else:self.bars.pop(symbol,None)
    def add(self,symbol,price,stamp,volume):
        if not all(math.isfinite(x) for x in (price,stamp,volume)) or price<=0 or volume<0:return
        series=self.bars.setdefault(symbol,{})
        for interval in INTERVALS:
            buckets=series.setdefault(interval,OrderedDict()); start=int(stamp)//interval*interval
            if len(buckets)>=120 and start<next(iter(buckets)):continue
            bar=buckets.get(start)
            if bar is None:
                bar=dict(start=start,open=price,high=price,low=price,close=price,volume=0,events=0,first=stamp,last=stamp)
                buckets[start]=bar
                if len(buckets)>1 and start<max(buckets):
                    buckets=series[interval]=OrderedDict(sorted(buckets.items()))
            if stamp<bar['first']:bar['open']=price;bar['first']=stamp
            if stamp>=bar['last']:bar['close']=price;bar['last']=stamp
            bar['high']=max(bar['high'],price);bar['low']=min(bar['low'],price);bar['volume']+=volume;bar['events']+=1
            while len(buckets)>120:buckets.popitem(last=False)
    def snapshot(self,symbol,interval,now):
        return [dict({k:v for k,v in b.items() if k not in ('first','last')},forming=now<b['start']+interval) for b in self.bars.get(symbol,{}).get(interval,{}).values() if b['start']+interval>now-86400]
