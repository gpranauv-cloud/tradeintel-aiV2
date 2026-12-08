"""Synthetic tests for the V7.8.3 shared-feed virtual execution path."""
import json, sqlite3, tempfile, time, unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock
from simulator import Simulator
from realtime import Realtime
from test_realtime import Engine

class LiveSimulatorTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.path=str(Path(self.tmp.name)/'sim.db');self.allowed=True
        def db():
            c=sqlite3.connect(self.path,timeout=5);c.row_factory=sqlite3.Row;return c
        self.db=db; self.now=time.time();self.close=self.now+10000;self.iso=lambda t:datetime.fromtimestamp(t,timezone.utc).isoformat()
        self.market=lambda *_:dict(state='open',start=self.iso(self.now-3600),end=self.iso(self.close))
        self.rest=Mock(side_effect=AssertionError('Live sessions must not use REST quotes'))
        self.analysis=Mock(return_value=self.plan())
        self.sim=Simulator(db,self.market,self.rest,self.analysis,lambda:self.allowed);self.sim.init()
        self.cfg=dict(capital=1000,stocks=[dict(symbol='TEST',exchange='NASDAQ'),dict(symbol='OTHER',exchange='NASDAQ')],interval=15,allocation_pct=20,risk_pct=1,daily_loss_pct=3,fee=.05,slippage_bps=10,execution_mode='live')
        self.sid=self.sim.create(self.cfg); self.sim.control(self.sid,'start')
    def tearDown(self):self.tmp.cleanup()
    def q(self,p,ago=1,**kw):return dict(price=p,timestamp=time.time()-ago,currency='USD',provider='Finnhub',**kw)
    def plan(self,bar='one',**kw):
        a=dict(bar=bar,buy_now='BUY WATCH',sell_now='MONITOR',reason='Confirmed breakout',risk={'price':9.8},buy={'price':11},entry_floor=9.95,entry_ceiling=10.1,roadmap={'bias':'Bullish'},technical={'trend':'Bullish','rsi':60},checklist={'Bullish trend':True});a.update(kw);return a
    def buy(self,sym='TEST',ago=2,bar='one',**kw):self.sim.observe(self.sid,sym,self.q(10,ago),self.plan(bar,**kw),self.close)
    def event(self,p,ago=.1,sym='TEST',ex='NASDAQ',**kw):self.sim.live_event(sym,ex,self.q(p,ago,**kw))
    def test_gap_stop_observed_not_stop_price(self):
        self.buy();self.event(8.8);r=self.sim.report();self.assertEqual(r['orders'][0]['side'],'SELL');self.assertLess(r['orders'][0]['fill'],8.8);self.assertEqual(r['orders'][0]['reason'],'Protective stop reached');self.assertEqual(r['positions'],[]);self.assertLess(r['metrics']['realized'],0)
    def test_transient_target_and_duplicate(self):
        self.buy();self.event(11.2,.5);self.event(10,.3);self.event(11.2,.1);r=self.sim.report();self.assertEqual(len(r['orders']),2);self.assertEqual(r['orders'][0]['reason'],'Profit target reached');self.assertEqual(r['metrics']['closed_trades'],1);self.assertGreater(r['metrics']['realized'],0)
    def test_stale_wrong_exchange_and_mode(self):
        self.buy();self.event(8,ago=35);self.event(8,ex='NYSE');self.event(8,cache_stale=True);self.allowed=False;self.event(8);self.assertEqual(len(self.sim.report()['orders']),1)
    def test_pause_and_finish_preserve_positions(self):
        self.buy();self.sim.control(self.sid,'pause');self.event(8);self.assertEqual(len(self.sim.report()['positions']),1);self.assertEqual(self.sim.live_demand(),[]);self.sim.control(self.sid,'start');self.event(8);self.assertEqual(len(self.sim.report()['positions']),0)
    def test_daily_loss_latch_persists_and_blocks_entry(self):
        self.buy();self.event(5);self.assertTrue(self.sim.report()['daily_risk']['halted']);other=Simulator(self.db,self.market,self.rest,self.analysis,lambda:True);other.init();other.observe(self.sid,'OTHER',self.q(10),self.plan('two'),self.close);r=other.report();self.assertEqual(len(r['orders']),2);self.assertIn('Daily loss limit',r['decisions'][0]['reason']);self.assertTrue(r['daily_risk']['halted'])
    def test_live_quote_no_rest_and_latest_recheck(self):
        self.sim.live_quote=Mock(side_effect=[self.q(10,2),self.q(10,.1),self.q(10,2),self.q(10,.1)])
        self.sim.cycle();self.rest.assert_not_called();self.assertEqual(self.analysis.call_count,2);self.assertEqual(len(self.sim.report()['positions']),2)
    def test_missing_live_feed_no_rest_and_retry(self):
        self.sim.live_quote=Mock(side_effect=ValueError('No fresh trade'));self.sim.cycle();self.rest.assert_not_called();self.analysis.assert_not_called();self.assertLess(self.sim.report()['session']['next_cycle']-time.time(),20)
    def test_new_price_outside_confirmation(self):
        self.sim.observe(self.sid,'TEST',self.q(10.3),self.plan(),self.close);self.assertFalse(self.sim.report()['orders'])
    def test_net_reward_after_costs(self):
        self.sim.observe(self.sid,'TEST',self.q(10),self.plan(buy={'price':10.42}),self.close);self.assertFalse(self.sim.report()['orders'])
    def test_new_bar_and_no_stale_open_position(self):
        self.buy();
        with self.db() as c:c.execute('UPDATE sim_positions SET stamp=?',(time.time()-60,))
        self.buy('OTHER',bar='two');self.assertEqual(len(self.sim.report()['orders']),1);self.assertIn('stale mark',self.sim.report()['decisions'][0]['reason'])
    def test_background_demand_held_first_and_legacy_untouched(self):
        self.buy('OTHER');self.assertEqual(self.sim.live_demand()[0],('OTHER','NASDAQ',True));self.sim.control(self.sid,'finish');self.assertEqual(self.sim.live_demand(),[])
        cfg={k:v for k,v in self.cfg.items() if k!='execution_mode'};sid=self.sim.create(cfg);self.sim.control(sid,'start');self.assertEqual(self.sim.live_demand(),[])
    def test_outside_session_event(self):
        self.buy();self.sim.market=lambda *_:{'state':'closed'};self.sim.live_windows.clear();self.event(8);self.assertEqual(len(self.sim.report()['positions']),1)
    def test_realtime_dispatch_isolated(self):
        e=Engine();alert=Mock();rt=Realtime(e,lambda:{('TEST','NASDAQ'):{'Simulator','Alerts'}},lambda *_:True,lambda *_:[{'id':1}],alert);rt.simulator_event=self.sim.live_event;rt.reconcile();self.buy();rt.consume('Finnhub',dict(symbol='TEST',price=11.2,timestamp=time.time()-.1,sequence=1,generation=1));self.assertEqual(self.sim.report()['orders'][0]['side'],'SELL');alert.assert_called_once()
    def test_live_mark_and_persist_restart(self):
        self.buy(ago=4);self.event(10.05);r=self.sim.report();self.assertEqual(r['positions'][0]['mark'],10.05);restored=Simulator(self.db,self.market,self.rest,self.analysis,lambda:True);restored.init();self.assertEqual(restored.report()['positions'][0]['mark'],10.05)

if __name__=='__main__':unittest.main()
