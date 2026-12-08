import unittest,time,json
from strategies import evaluate,PROFILES,NAMES
import test_simulator_live as fixtures

class Strategies(unittest.TestCase):
    def fixture(self):
        rows=[dict(open=9.7,high=10.1,low=9.5,close=9.9,volume=1000) for _ in range(60)]
        rows[5]['high']=12
        rows[6]['high']=11.5
        rows[-2]=dict(open=9.8,high=10.0,low=9.5,close=9.6,volume=1000)
        rows[-1]=dict(open=9.6,high=10.05,low=9.5,close=10.,volume=1800)
        a=dict(atr=.5,ema20=9.8,ema50=9.7,rsi=58,relative_volume=1.8,trend='Bullish')
        return rows,a
    def test_rebound_without_breakout(self):
        rows,a=self.fixture(); d=evaluate(rows,a,10.,enabled=['Support Rebound'])
        self.assertEqual(d['buy_now'],'BUY WATCH'); self.assertEqual(d['buy']['price'],11.5)
        self.assertEqual(evaluate(rows,a,10.,enabled=['Breakout'])['buy_now'],'WAIT')
    def test_pullback(self):
        rows,a=self.fixture();self.assertEqual(evaluate(rows,a,10.,enabled=['Trend Pullback'])['buy_now'],'BUY WATCH')
    def test_breakout_and_momentum(self):
        rows,a=self.fixture();rows[-1].update(close=10.2,high=10.3,low=9.9)
        for n in ('Breakout','Momentum Continuation'):self.assertEqual(evaluate(rows,a,10.2,enabled=[n])['buy_now'],'BUY WATCH')
    def test_missing_volume(self):
        rows,a=self.fixture();a['relative_volume']=None;self.assertEqual(evaluate(rows,a,10.)['buy_now'],'WAIT')
    def test_no_target_no_entry(self):
        rows,a=self.fixture();rows[5]['high']=rows[6]['high']=10.1; self.assertEqual(evaluate(rows,a,10.)['buy_now'],'WAIT')
    def test_profile_and_selection(self):
        rows,a=self.fixture(); d=evaluate(rows,a,10.,'Balanced');self.assertEqual(len(d['strategy_results']),4);self.assertEqual(d['min_rr'],1.5);self.assertEqual(PROFILES['Aggressive']['interval'],'5min')
    def test_chasing_rejected(self):
        rows,a=self.fixture();self.assertEqual(evaluate(rows,a,10.8)['buy_now'],'WAIT')

class AdaptiveExecution(unittest.TestCase):
    def test_recheck_and_no_second_entry_same_candle(self):
        t=fixtures.LiveSimulatorTests();t.setUp()
        try:
            with t.db() as c:
                cfg={**t.cfg,'profile':'Balanced','strategies':['Support Rebound'],'adaptive':True}; c.execute('UPDATE sim_sessions SET config=? WHERE id=?',(json.dumps(cfg),t.sid))
            p=t.plan(buy_now='WAIT',strategy='Support Rebound',technical={'atr':.5,'trend':'Bullish'});t.sim.observe(t.sid,'TEST',t.q(10,3),p,t.close)
            p['buy_now']='BUY WATCH';t.sim.observe(t.sid,'TEST',t.q(10,2),p,t.close)
            self.assertEqual(len(t.sim.report()['positions']),1); t.event(11.2,1)
            t.sim.observe(t.sid,'TEST',t.q(10,.1),p,t.close)
            r=t.sim.report();self.assertEqual(len(r['orders']),2);self.assertEqual(r['strategy_stats'][0]['strategy'],'Support Rebound');self.assertEqual(r['strategy_stats'][0]['closed'],1);self.assertTrue(r['rejection_stats'])
        finally:t.tearDown()
if __name__=='__main__':unittest.main()
