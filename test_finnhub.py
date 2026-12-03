import os,time,tempfile,unittest,concurrent.futures
from unittest.mock import patch
from arm import Gateway,DEFAULT,Blocked,source
from finnhub_provider import Finnhub,eligible
class Response:
    status_code=200
    def __init__(self,data=None,status=200):self.data=data if data is not None else {'c':151,'pc':150,'t':int(time.time())};self.status_code=status
    def json(self):return self.data
    def raise_for_status(self):
        if self.status_code>=400:raise RuntimeError('HTTP error')
class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.a=Gateway(self.tmp.name+'/db',lambda e,s:{'state':'open'});self.a.init();self.f=Finnhub(self.a);self.f.init();self.env=patch.dict(os.environ,{'FINNHUB_API_KEY':'secret'});self.env.start();self.req=patch('finnhub_provider.requests.get',return_value=Response());self.mock=self.req.start()
    def tearDown(self):self.req.stop();self.env.stop();self.tmp.cleanup()
    def live(self):self.a.save({**DEFAULT,'mode':'manual','budget':100})
    def get(self,s='NVDA'):return self.f.get('quote',s,'NASDAQ')
    def test_routes(self):
        self.assertTrue(eligible('NVDA','NASDAQ'));self.assertFalse(eligible('IDEA','NSE'));self.assertFalse(eligible('NVDA',''));self.assertFalse(eligible('BTC/USD','NASDAQ'))
    def test_offline(self):
        with self.assertRaises(Blocked):self.get()
        self.mock.assert_not_called()
    def test_cache_and_isolation(self):
        self.live();self.assertEqual(self.get()['close'],151);self.f=Finnhub(self.a);self.f.init();self.get();self.mock.assert_called_once();self.assertEqual(self.f.summary()['used'],1);self.assertEqual(self.a.summary()['used'],0);self.assertNotIn('secret',str(self.f.summary()))
    def test_concurrent(self):
        self.live()
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:list(pool.map(lambda _:self.get(),range(16)))
        self.mock.assert_called_once()
    def test_budget(self):
        self.live();self.f.save(True,2,30);self.get('A');self.get('B')
        with self.assertRaises(Blocked):self.get('C')
        self.assertEqual(self.mock.call_count,2)
    def test_minute(self):
        self.live();self.f.save(True,100,1);self.get('A')
        with self.assertRaises(Blocked):self.get('B')
        self.mock.assert_called_once()
    def test_429(self):
        self.live();self.mock.return_value=Response(status=429)
        with self.assertRaises(Blocked):self.get()
        with self.assertRaises(Blocked):self.get('B')
        self.mock.assert_called_once();self.assertGreater(self.f.summary()['paused_until'],time.time())
    def test_news(self):
        self.live();self.mock.return_value=Response([{'headline':'Example','url':'https://example.com/a','datetime':int(time.time()),'source':'Example','summary':'News'}, {'headline':'Bad','url':'javascript:alert(1)','datetime':int(time.time())}]);d=self.f.get('company-news','NVDA','NASDAQ');self.assertEqual(len(d['items']),1);self.assertEqual(self.f.cached_news('NVDA','NASDAQ'),d);self.mock.assert_called_once()
    def test_invalid(self):
        self.live();self.mock.return_value=Response({'c':0,'pc':0,'t':0})
        with self.assertRaises(Blocked):self.get()
    def test_disabled(self):
        self.live();self.f.save(False,100,30)
        with self.assertRaises(Blocked):self.get()
        self.mock.assert_not_called()
    def test_market_closed(self):
        self.a.clock=lambda e,s:{'state':'closed'};self.a.save({**DEFAULT,'mode':'economy','budget':250,'alerts':True});t=source.set('alerts')
        try:
            with self.assertRaises(Blocked):self.get()
        finally:source.reset(t)
        self.mock.assert_not_called()
if __name__=='__main__':unittest.main()
