import json,time,unittest,threading
from live_stream import LiveStream
from live_candles import LiveCandles

class ReliabilityTests(unittest.TestCase):
    def setUp(self):
        self.s=LiveStream(lambda:False,key=lambda:'secret123');self.s.refs['X']=1;self.s.state='connected'
    def ingest(self,*trades):self.s.ingest(json.dumps({'type':'trade','data':list(trades)}),{'X'})
    def trade(self,p=3,t=None):return {'s':'X','p':p,'t':(time.time() if t is None else t)*1000,'v':1}
    def test_diagnostics(self):
        self.ingest(self.trade(),self.trade(-1),self.trade(t=time.time()+100),{'s':'X'},None,{'s':'Y'})
        a=self.s.snapshot('X');d=a['diagnostics'];self.assertEqual((d['raw'],d['accepted'],d['rejected']),(4,1,3));self.assertEqual(d['reasons'],{'invalid_price':1,'invalid_timestamp':1,'invalid_fields':1});self.assertEqual(a['connection']['malformed'],1);self.assertEqual(a['connection']['unmatched'],1)
    def test_late_trade_updates_chart_not_latest_price(self):
        t=int(time.time())//60*60-55;self.ingest(self.trade(4,t),self.trade(3,t-1));a=self.s.snapshot('X',60);self.assertEqual(a['tick']['price'],4);self.assertEqual(a['diagnostics']['out_of_order'],1);self.assertEqual(a['candles'][0]['open'],3);self.assertEqual(a['candles'][0]['close'],4)
    def test_reordered_ohlc(self):
        c=LiveCandles();c.add('X',4,1810,2);c.add('X',2,1801,1);c.add('X',3,1805,1);a=c.snapshot('X',60,1820)[0];self.assertEqual([a[k] for k in ('open','high','low','close','volume')],[2,4,2,4,4])
    def test_cached_price_is_not_live_after_release(self):
        self.ingest(self.trade());self.s.release('X');a=self.s.snapshot('X',60);self.assertEqual(a['state'],'awaiting_trade');self.assertTrue(a['candles']);self.assertIsNotNone(a['tick'])
    def test_cache_bound(self):
        for i in range(40):self.s.record(str(i))
        self.assertEqual(len(self.s.records),32);self.assertNotIn('0',self.s.records)
    def test_error_redaction(self):
        self.s.ingest(json.dumps({'type':'error','msg':'bad secret123 wss://host?token=secret123'}),{'X'});self.assertNotIn('secret123',self.s.snapshot('X')['connection']['last_error'])
    def test_heartbeat(self):
        self.s.ingest('{"type":"ping"}',{'X'});self.assertIsNotNone(self.s.snapshot('X')['connection']['last_message'])
    def test_reconnect_preserves_candles(self):
        self.ingest(self.trade());self.s.policy=lambda:True
        stream=self.s
        class Fake:
            def settimeout(self,t):pass
            def send(self,m):pass
            def recv(self):stream.stop.set();raise ConnectionError('test disconnect')
            def close(self):pass
        self.s.connect=lambda *a,**k:Fake();self.s.run();a=self.s.snapshot('X',60);self.assertEqual(a['connection']['reconnects'],1);self.assertTrue(a['candles']);self.assertEqual(a['state'],'idle')
    def test_expired_candles_hidden(self):
        c=LiveCandles();c.add('X',3,60,1);self.assertEqual(c.snapshot('X',60,90000),[])
    def test_invalid_volume(self):
        t=self.trade();t['v']='bad';self.ingest(t);a=self.s.snapshot('X',60);self.assertEqual(a['diagnostics']['invalid_volume'],1);self.assertEqual(a['candles'][0]['volume'],0)
