import json,time,unittest
from live_stream import LiveStream
class StreamTests(unittest.TestCase):
    def setUp(self):
        self.s=LiveStream(lambda:False); self.s.refs['LAES']=1;self.s.state='connected'
    def tick(self,p=3.5,t=None,s='LAES'):
        self.s.ingest(json.dumps({'type':'trade','data':[{'s':s,'p':p,'t':(time.time() if t is None else t)*1000}]}),{'LAES'})
    def test_trade(self):
        self.tick(); self.assertEqual(self.s.snapshot('LAES')['state'],'receiving');self.assertEqual(self.s.snapshot('LAES')['tick']['price'],3.5)
    def test_stale(self):
        self.tick(t=time.time()-60);self.assertEqual(self.s.snapshot('LAES')['state'],'stale')
    def test_invalid(self):
        self.tick(p=-1);self.tick(p=float('nan'));self.tick(s='NVDA');self.assertIsNone(self.s.snapshot('LAES')['tick'])
    def test_order(self):
        self.tick();self.tick(p=1,t=time.time()-5);self.assertEqual(self.s.snapshot('LAES')['tick']['price'],3.5)
    def test_release(self):
        self.tick();self.s.release('LAES');self.assertIsNotNone(self.s.snapshot('LAES')['tick']);self.assertEqual(self.s.snapshot('LAES')['state'],'awaiting_trade')
if __name__=='__main__':unittest.main()
