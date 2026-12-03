import unittest, tempfile, sqlite3, time, json
from pathlib import Path
from simulator import Simulator
class TestSimulator(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.path=str(Path(self.tmp.name)/'test.db'); self.allow=True
        def db():
            c=sqlite3.connect(self.path,timeout=5);c.row_factory=sqlite3.Row;return c
        self.db=db;self.sim=Simulator(db,lambda *_:{'state':'closed'},lambda *_:None,lambda *_:None,lambda:self.allow);self.sim.init()
        self.sid=self.sim.create(dict(capital=200,stocks=[{'symbol':'TEST','exchange':'NASDAQ'}],interval=15,allocation_pct=20,risk_pct=1,fee=.05,slippage_bps=10));self.sim.control(self.sid,'start');self.t=time.time()
    def tearDown(self):self.tmp.cleanup()
    def observe(self,p,offset=0,bar='one',**kwargs):
        a=dict(bar=bar,buy_now='BUY WATCH',sell_now='MONITOR',reason='Confirmed volume breakout',risk={'price':9.8},buy={'price':11},roadmap={'bias':'Bullish'},technical={'rsi':60});a.update(kwargs)
        self.sim.observe(self.sid,'TEST',{'price':p,'timestamp':self.t+offset,'currency':'USD','provider':'mock'},a,self.t+25000)
    def test_buy_sell_reason_and_cash(self):
        self.observe(10);r=self.sim.report();self.assertEqual(r['orders'][0]['side'],'BUY');self.assertEqual(r['orders'][0]['reason'],'Confirmed volume breakout');self.assertEqual(json.loads(r['orders'][0]['evidence'])['analysis']['technical']['rsi'],60);self.assertGreaterEqual(r['session']['cash'],0);self.assertLessEqual(r['positions'][0]['cost'],40)
        self.observe(11.2,3601,bar='two');r=self.sim.report();self.assertEqual(r['orders'][0]['side'],'SELL');self.assertEqual(r['orders'][0]['reason'],'Profit target reached');self.assertGreater(r['metrics']['pnl'],0);self.assertEqual(r['metrics']['counts']['Correct'],1);self.assertEqual(r['positions'],[])
    def test_duplicate_and_pause(self):
        self.observe(10);self.observe(10);self.assertEqual(len(self.sim.report()['orders']),1);self.sim.control(self.sid,'pause');self.observe(11.2,3600);self.assertEqual(len(self.sim.report()['orders']),1)
    def test_stop_gap(self):
        self.observe(10);self.observe(9,900);r=self.sim.report();self.assertEqual(r['orders'][0]['reason'],'Protective stop reached');self.assertLess(r['orders'][0]['fill'],9);self.assertLess(r['metrics']['pnl'],0)
    def test_missed_prediction(self):
        self.observe(10);self.observe(10,6000,bar='two');self.assertEqual(self.sim.report()['metrics']['counts']['Missed'],1)
    def test_persist(self):
        self.observe(10);other=Simulator(self.db,None,None,None,lambda:True);other.init();self.assertEqual(other.report()['orders'][0]['side'],'BUY')
    def test_mode_block(self):
        self.allow=False;self.observe(10);self.assertFalse(self.sim.report()['orders']);self.sim.cycle();self.assertIn('blocks',self.sim.report()['session']['note'])
    def test_no_duplicate_session(self):
        with self.assertRaises(ValueError):self.sim.create({'capital':200})
    def test_closed_market(self):
        self.sim.cycle();self.assertEqual(self.sim.report()['orders'],[])
    def test_invalid_risk(self):
        self.observe(10,risk={'price':11});self.assertFalse(self.sim.report()['orders'])
    def test_cycle_quote_freshness(self):
        from datetime import datetime,timezone
        now=time.time(); iso=lambda t:datetime.fromtimestamp(t,timezone.utc).isoformat()
        self.sim.market=lambda *_:{'state':'open','start':iso(now-3600),'end':iso(now+7200)}
        self.sim.quote=lambda *_:{'price':10,'timestamp':now-400,'currency':'USD','provider':'mock'}
        self.sim.cycle();self.assertFalse(self.sim.report()['orders']);self.assertIn('No fresh',self.sim.report()['session']['note'])
    def test_cycle_uses_analysis_callback(self):
        from datetime import datetime,timezone
        now=time.time(); iso=lambda t:datetime.fromtimestamp(t,timezone.utc).isoformat()
        self.sim.market=lambda *_:{'state':'open','start':iso(now-3600),'end':iso(now+7200)}
        self.sim.quote=lambda *_:{'price':10,'timestamp':now,'currency':'USD','provider':'mock'}
        self.sim.analysis=lambda *args:dict(bar='one',buy_now='BUY WATCH',reason='Existing engine confirmed',risk={'price':9.8},buy={'price':11},roadmap={'bias':'Bullish'})
        self.sim.cycle();self.assertEqual(self.sim.report()['orders'][0]['reason'],'Existing engine confirmed')
    def test_finish_resolves_pending(self):
        self.observe(10);self.sim.control(self.sid,'finish');r=self.sim.report();self.assertEqual(r['metrics']['counts']['Missed'],1);self.assertEqual(r['session']['state'],'finished');self.assertEqual(len(r['positions']),1)
if __name__=='__main__':unittest.main()
