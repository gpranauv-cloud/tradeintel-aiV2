import unittest,time,json
from live_candles import LiveCandles
from live_stream import LiveStream
class CandleTests(unittest.TestCase):
    def test_ohlcv(self):
        c=LiveCandles();t=1800
        for p,v in [(3,2),(4,5),(2,1),(3.5,3)]:c.add('X',p,t,v)
        a=c.snapshot('X',60,t+20)[0];self.assertEqual([a[k] for k in ('open','high','low','close','volume','events')],[3,4,2,3.5,11,4]);self.assertTrue(a['forming'])
    def test_gap(self):
        c=LiveCandles();c.add('X',3,1800,1);c.add('X',4,1980,2);self.assertEqual(len(c.snapshot('X',60,2000)),2);self.assertFalse(c.snapshot('X',60,2000)[0]['forming'])
    def test_bounded(self):
        c=LiveCandles();[c.add('X',3,i*60,1) for i in range(130)];self.assertEqual(len(c.snapshot('X',60,9000)),120)
    def test_stream(self):
        s=LiveStream(lambda:False);s.refs['X']=1;t=time.time();s.ingest(json.dumps({'type':'trade','data':[{'s':'X','p':3,'t':t*1000,'v':4},{'s':'X','p':4,'t':t*1000,'v':2}]}),{'X'});self.assertEqual(s.snapshot('X',900)['candles'][0]['volume'],6);s.release('X');self.assertEqual(s.snapshot('X',900)['candles'][0]['volume'],6)
    def test_stale(self):
        s=LiveStream(lambda:False);s.refs['X']=1;s.ingest(json.dumps({'type':'trade','data':[{'s':'X','p':3,'t':(time.time()-90)*1000,'v':4}]}),{'X'});self.assertEqual(s.snapshot('X',60)['candles'][0]['volume'],4);self.assertEqual(s.snapshot('X')['diagnostics']['delayed'],1)
