import json, os, tempfile, time, unittest
from datetime import datetime, timezone
from unittest.mock import patch, Mock
from arm import Gateway, Blocked
from live_stream import LiveStream
from data_engine import DataEngine, AlpacaStream, DEFAULT

class DataEngineTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.arm=Gateway(self.tmp.name+'/test.db',lambda e,s:{'state':'open'});self.arm.init()
        self.arm.save(dict(mode='active',budget=750,minute=7,scan=False,alerts=False,discover=False,closed=True))
        self.env=patch.dict(os.environ,{'ALPACA_API_KEY':'test-key','ALPACA_API_SECRET':'test-secret'});self.env.start();self.addCleanup(self.env.stop)
        self.finn=LiveStream(lambda:True);self.http=Mock();self.engine=DataEngine(self.arm,self.finn,lambda:True,self.http);self.engine.init()
    def enable(self,**kw):self.engine.save(dict(DEFAULT,enabled=True,**kw))
    def test_opt_in_and_persistence(self):
        self.assertFalse(self.engine.alpaca_allowed());self.enable(preference='Alpaca');self.assertTrue(self.engine.alpaca_allowed());self.assertEqual(self.engine.config()['preference'],'Alpaca');self.engine.init();self.assertEqual(self.engine.config()['preference'],'Alpaca')
    def test_development_blocks(self):
        self.enable();self.arm.save(dict(mode='development',budget=0,minute=7,scan=False,alerts=False,discover=False,closed=True));self.assertFalse(self.engine.alpaca_allowed());self.assertRaises(Blocked,self.engine.history,'NVDA','NASDAQ','1day');self.http.assert_not_called()
    def test_india_not_routed(self):
        self.enable();self.assertRaises(ValueError,self.engine.acquire,'TCS','NSE');self.assertRaises(Blocked,self.engine.history,'TCS','NSE','1day')
    def test_default_acquire_only_finn(self):
        with patch.object(self.finn,'acquire') as f,patch.object(self.engine.alpaca,'acquire') as a:
            self.assertEqual(self.engine.acquire('NVDA','NASDAQ'),['Finnhub']);f.assert_called_once();a.assert_not_called()
    def test_explicit_comparison(self):
        self.enable()
        with patch.object(self.finn,'acquire'),patch.object(self.engine.alpaca,'acquire'):
            self.assertEqual(self.engine.acquire('NVDA','NASDAQ',True),['Finnhub','Alpaca'])
    def test_sticky_fallback_no_merge(self):
        self.enable(fallback=True);s=self.engine.alpaca;self.finn.refs['NVDA']=1;s.refs['NVDA']=1;self.finn.state=s.state='connected'
        now=time.time();self.finn.ingest(json.dumps({'type':'trade','data':[{'s':'NVDA','p':100,'t':(now-60)*1000,'v':5}]}),{'NVDA'})
        s.ingest_alpaca(json.dumps([{'T':'t','S':'NVDA','p':101,'s':2,'t':datetime.now(timezone.utc).isoformat()}]),{'NVDA'})
        d=self.engine.snapshot('NVDA',60,['Finnhub','Alpaca'],'Finnhub');self.assertEqual(d['provider'],'Alpaca');self.assertEqual(d['tick']['price'],101);self.assertEqual(sum(b['volume'] for b in d['candles']),2)
        self.finn.ingest(json.dumps({'type':'trade','data':[{'s':'NVDA','p':102,'t':time.time()*1000,'v':5}]}),{'NVDA'});self.assertEqual(self.engine.snapshot('NVDA',60,['Finnhub','Alpaca'],'Alpaca')['provider'],'Alpaca')
    def test_alpaca_ack_and_errors(self):
        s=self.engine.alpaca;s.refs['NVDA']=1;s.ingest_alpaca('[{"T":"subscription","trades":["NVDA"]}]',{'NVDA'});self.assertTrue(s.snapshot('NVDA')['diagnostics']['subscription_acknowledged']);self.assertRaises(ConnectionError,s.ingest_alpaca,'[{"T":"error","code":401,"msg":"test-secret test-key"}]',set());self.assertNotIn('test-secret',s.last_error);self.assertNotIn('test-key',s.last_error)
    def test_invalid_timestamp_count(self):
        s=self.engine.alpaca;s.refs['NVDA']=1;s.ingest_alpaca('[{"T":"t","S":"NVDA","p":100,"t":"invalid","s":1}]',{'NVDA'});self.assertEqual(s.snapshot('NVDA')['diagnostics']['rejected'],1)
    def test_history_cache_and_budget(self):
        self.enable(historical=True,daily=1);r=self.http.return_value;r.status_code=200;r.json.return_value={'bars':[{'t':f'2026-01-0{i}T00:00:00Z','o':100,'h':102,'l':99,'c':101,'v':10} for i in (3,2,1)]}
        rows,meta=self.engine.history('NVDA','NASDAQ','1day');self.assertEqual(meta['feed'],'IEX');self.assertLess(rows[0]['time'],rows[-1]['time']);self.engine.history('NVDA','NASDAQ','1day');self.http.assert_called_once();self.assertRaises(Blocked,self.engine.history,'AAPL','NASDAQ','1day')
    def test_history_429(self):
        self.enable(historical=True);r=self.http.return_value;r.status_code=429;r.raise_for_status.side_effect=RuntimeError('test-secret');self.assertRaisesRegex(Blocked,'historical request failed',self.engine.history,'NVDA','NASDAQ','1day');self.assertRaisesRegex(Blocked,'cooldown',self.engine.history,'AAPL','NASDAQ','1day');self.http.assert_called_once()
    def test_alpaca_disabled_configuration(self):
        self.assertRaises(ValueError,self.engine.save,dict(DEFAULT,fallback=True))

if __name__=='__main__':unittest.main()
