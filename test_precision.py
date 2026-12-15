import unittest
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
from precision import prepare,decide,position_status,frames_for,SECONDS,completed

class PrecisionTests(unittest.TestCase):
    def setUp(self):
        tz=ZoneInfo('America/New_York'); self.op=datetime(2026,12,14,9,30,tzinfo=tz); self.now=(self.op+timedelta(minutes=90,seconds=2)).timestamp(); self.session={'state':'open','start':self.op.isoformat(),'end':(self.op+timedelta(hours=6,minutes=30)).isoformat()}; self.data={}
        for f in frames_for('Intraday'):
            sec=SECONDS[f]; starts=[]
            if f=='1day':starts=[self.op-timedelta(days=i) for i in range(80,0,-1)]
            else:
                for day in range(12,-1,-1):
                    start=self.op-timedelta(days=day)
                    if start.weekday()>4:continue
                    for off in range(0,23400,sec):
                        t=start+timedelta(seconds=off)
                        if t.timestamp()+sec<=self.now:starts.append(t)
                starts=starts[-250:]
            rows=[]
            for i,t in enumerate(starts):
                c=10-.006*(len(starts)-i-1); w=.012 if f=='1min' else .075
                rows.append(dict(time=t.isoformat(),open=c-.006,high=c+w,low=c-w,close=c,volume=1000))
            if f=='1min':rows[-1].update(open=9.99,high=10.025,low=9.98,close=10.02,volume=2000)
            self.data[f]=(rows,{'currency':'USD','symbol':'TEST','exchange':'NASDAQ'})
        self.plan=prepare(self.data,'Intraday',self.session,self.now,'TEST','NASDAQ');self.q=dict(price=10.02,timestamp=self.now,currency='USD',provider='Finnhub',symbol='TEST')
    def test_real_setup(self):
        d=decide(self.plan,self.q,self.now);self.assertEqual(d['decision'],'BUY NOW',d['reason']);self.assertGreater(d['selected']['target'],self.q['price']);self.assertLess(d['selected']['stop'],self.q['price']);self.assertTrue(d['fresh'])
    def test_stale(self):self.assertEqual(decide(self.plan,{**self.q,'timestamp':self.now-31},self.now)['decision'],'DATA UNAVAILABLE')
    def test_expired(self):self.assertEqual(decide(self.plan,{**self.q,'timestamp':self.plan['expires']},self.plan['expires'])['decision'],'DATA UNAVAILABLE')
    def test_closed(self):self.assertEqual(decide(self.plan,self.q,self.now,False)['decision'],'AVOID')
    def test_currency(self):self.assertEqual(decide(self.plan,{**self.q,'currency':'INR'},self.now)['decision'],'DATA UNAVAILABLE')
    def test_chasing(self):self.assertNotEqual(decide(self.plan,{**self.q,'price':11},self.now)['decision'],'BUY NOW')
    def test_missing_frame(self):
        with self.assertRaises(ValueError):prepare({k:v for k,v in self.data.items() if k!='5min'},'Intraday',self.session,self.now,'TEST','NASDAQ')
    def test_vwap_gap(self):
        rows,meta=self.data['5min']; self.data['5min']=(rows[:-5]+rows[-4:],meta);p=prepare(self.data,'Intraday',self.session,self.now,'TEST','NASDAQ');self.assertIsNone(p['vwap']);self.assertNotEqual(decide(p,self.q,self.now)['decision'],'BUY NOW')
    def test_exit(self):
        self.assertEqual(position_status(9,10,9,12)['decision'],'EXIT NOW');self.assertEqual(position_status(12,10,9,12)['decision'],'BOOK PROFIT');self.assertEqual(position_status(10.5,10,9,12)['decision'],'HOLD');self.assertEqual(position_status(10.6,10,9,12,5,11.5)['decision'],'EXIT NOW')
    def test_forming(self):
        rows,meta=self.data['1min']; row={**rows[-1],'time':datetime.fromtimestamp(self.now-2,ZoneInfo('America/New_York')).isoformat()};self.assertEqual(len(completed(rows+[row],meta,'1min',self.now,self.session)),len(rows))
if __name__=='__main__':unittest.main()
