import unittest, time, sqlite3, tempfile
from datetime import datetime, timezone
from unittest.mock import Mock
from pathlib import Path
from exploration import evaluate
from simulator import Simulator

class ExplorationTests(unittest.TestCase):
    def setUp(self):
        self.now=time.time(); self.op=int(self.now//300)*300-9000; self.close=self.now+10000
        self.iso=lambda v:datetime.fromtimestamp(v,timezone.utc).isoformat()
        self.session={'state':'open','start':self.iso(self.op),'end':self.iso(self.close)}
        self.rows=[]
        for i in range(30):
            p=10+i*.008
            self.rows.append(dict(time=self.iso(self.op+i*300),open=p-.005,close=p,high=p+.045,low=p-.045,volume=1000))
        self.meta={'currency':'USD','symbol':'TEST','exchange':'NASDAQ','timezone':'UTC'}
        self.price=self.rows[-1]['close']; self.tmp=tempfile.TemporaryDirectory(); self.path=str(Path(self.tmp.name)/'sim.db')
        def db():
            c=sqlite3.connect(self.path);c.row_factory=sqlite3.Row;return c
        self.db=db;self.sim=Simulator(db,lambda *_:self.session,Mock(),Mock(),lambda:True);self.sim.init()
        self.cfg=dict(capital=1000,stocks=[{'symbol':'TEST','exchange':'NASDAQ'}],interval=5,allocation_pct=30,risk_pct=2,daily_loss_pct=3,fee=.05,slippage_bps=10,profile='Aggressive',execution_mode='live',exploration=True)
        self.sid=self.sim.create(self.cfg);self.sim.control(self.sid,'start')
    def tearDown(self):self.tmp.cleanup()
    def plan(self,price=None,rows=None,meta=None):return evaluate(rows or self.rows,meta or self.meta,self.session,self.now,'TEST','NASDAQ',self.price if price is None else price)
    def q(self,p,ago=1):return dict(price=p,timestamp=time.time()-ago,currency='USD',provider='Finnhub')
    def buy(self):self.sim.observe_group(self.sid,'TEST',self.q(self.price,4),self.plan(),self.close)
    def test_more_permissive_real_geometry(self):
        p=self.plan();self.assertEqual(p['buy_now'],'BUY WATCH');self.assertEqual(p['strategy'],'Exploration');self.assertLess(p['risk']['price'],self.price);self.assertGreater(p['buy']['price'],self.price)
    def test_no_chasing(self):self.assertEqual(self.plan(self.price*1.1)['buy_now'],'WAIT')
    def test_missing_volume(self):
        rows=[dict(r) for r in self.rows];rows[-1]['volume']=0;self.assertEqual(self.plan(rows=rows)['buy_now'],'WAIT')
    def test_stale_history(self):
        with self.assertRaisesRegex(ValueError,'fresh completed'):self.plan(rows=self.rows[:-4])
    def test_wrong_currency(self):
        with self.assertRaises(ValueError):self.plan(meta={**self.meta,'currency':'INR'})
    def test_trade_and_protective_exit(self):
        self.buy();r=self.sim.report();self.assertEqual(r['orders'][0]['side'],'BUY');self.assertLessEqual(r['orders'][0]['qty']*r['orders'][0]['fill']+.05,300);self.sim.live_event('TEST','NASDAQ',self.q(self.price*.97,.1));r=self.sim.report();self.assertEqual(r['orders'][0]['side'],'SELL');self.assertLess(r['metrics']['realized'],0)
    def test_stale_no_buy(self):
        self.sim.observe_group(self.sid,'TEST',self.q(self.price,31),self.plan(),self.close);self.assertEqual(self.sim.report()['orders'],[])
    def test_trailing_persists(self):
        self.buy();r=self.sim.report();h=r['positions'][0];dist=h['entry']-h['stop'];self.sim.live_event('TEST','NASDAQ',self.q(h['entry']+dist*1.1,.1));r=self.sim.report();self.assertGreaterEqual(r['positions'][0]['stop'],h['entry']);other=Simulator(self.db,lambda *_:self.session,Mock(),Mock(),lambda:True);other.init();self.assertGreaterEqual(other.report()['positions'][0]['stop'],h['entry']);other.live_event('TEST','NASDAQ',self.q(h['entry']-.01,0));self.assertEqual(other.report()['orders'][0]['side'],'SELL')
    def test_time_exit(self):
        self.buy();
        with self.db() as c:c.execute('UPDATE sim_explore_state SET opened=?',(time.time()-2800,))
        self.sim.live_event('TEST','NASDAQ',self.q(self.price,.1));self.assertIn('time exit',self.sim.report()['orders'][0]['reason'])
    def test_observed_fallback_contiguous(self):
        from exploration import evaluate_observed
        bars=[{'start':self.op+i*300,'forming':False,**{k:r[k] for k in ('open','high','low','close','volume')}} for i,r in enumerate(self.rows)]
        a=evaluate_observed(bars,self.session,self.now,'TEST','NASDAQ',self.price);self.assertEqual(a['buy_now'],'BUY WATCH')
        with self.assertRaisesRegex(ValueError,'contiguous'):evaluate_observed(bars[:-5]+bars[-4:],self.session,self.now,'TEST','NASDAQ',self.price)
    def test_actual_cycle_buy(self):
        self.sim.analysis=Mock(return_value=self.plan());self.sim.live_quote=Mock(side_effect=[self.q(self.price,4),self.q(self.price,1)]);self.sim.cycle();self.assertEqual(self.sim.report()['orders'][0]['side'],'BUY')
