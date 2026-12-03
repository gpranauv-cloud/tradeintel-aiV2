import os,tempfile,unittest,concurrent.futures
from unittest.mock import patch
from arm import Gateway,Blocked,source,DEFAULT
class Response:
    status_code=200;headers={}
    def json(self):return {'close':'151','symbol':'NVDA','datetime':'2026-12-03'}
    def raise_for_status(self):pass
class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.path=self.tmp.name+'/test.db';self.g=Gateway(self.path,lambda e,s:{'state':'closed'});self.g.init();self.env=patch.dict(os.environ,{'TWELVE_DATA_API_KEY':'test'});self.env.start();self.mock=patch('arm.requests.get',return_value=Response());self.req=self.mock.start()
    def tearDown(self):self.mock.stop();self.env.stop();self.tmp.cleanup()
    def live(self,budget=100,minute=7):self.g.save({**DEFAULT,'mode':'manual','budget':budget,'minute':minute})
    def get(self,s='NVDA'):return self.g.get('quote',{'symbol':s,'exchange':'NASDAQ'})
    def test_offline(self):
        with self.assertRaises(Blocked):self.get()
        self.req.assert_not_called()
    def test_cache_restart(self):
        self.live();self.get();self.g=Gateway(self.path,self.g.clock);self.g.init();self.get();self.assertEqual(self.req.call_count,1);self.assertEqual(self.g.summary()['used'],1)
    def test_concurrent(self):
        self.live();
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:list(pool.map(lambda _:self.get(),range(16)))
        self.assertEqual(self.req.call_count,1)
    def test_daily(self):
        self.live(2);self.get('A');self.get('B');
        with self.assertRaises(Blocked):self.get('C')
        self.assertEqual(self.req.call_count,2)
    def test_minute(self):
        self.live(100,2);self.get('A');self.get('B');
        with self.assertRaises(Blocked):self.get('C')
        self.assertEqual(self.req.call_count,2)
    def test_closed(self):
        self.g.save({**DEFAULT,'mode':'economy','budget':250,'alerts':True});self.assertFalse(self.g.allowed('alerts','NVDA','NASDAQ'));t=source.set('alerts')
        try:
            with self.assertRaises(Blocked):self.get()
        finally:source.reset(t)
        self.req.assert_not_called()
    def test_pause(self):
        self.live();self.get();self.g.save(DEFAULT);self.assertTrue(self.get()['_arm_stale']);self.req.assert_called_once()
    def test_429(self):
        self.live();r=Response();r.status_code=429;self.req.return_value=r
        with self.assertRaises(Blocked):self.get()
        with self.assertRaises(Blocked):self.get('MSFT')
        self.assertEqual(self.req.call_count,1);self.assertGreater(self.g.summary()['paused_until'],0)
    def test_manual_startup(self):
        self.live();t=source.set('startup')
        try:
            with self.assertRaises(Blocked):self.get()
        finally:source.reset(t)
        self.req.assert_not_called()
if __name__=='__main__':unittest.main()
