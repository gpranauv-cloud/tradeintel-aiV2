"""Isolated, deterministic five-minute replay. No provider, brokerage or notification access."""
import unittest, sqlite3, tempfile, os
from contextlib import closing
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
from unittest.mock import patch,Mock
import app, precision, arm
from simulator import Simulator
from strategies import NAMES

class DeskTests(unittest.TestCase):
    def setUp(self):
        op=datetime(2026,12,14,9,30,tzinfo=ZoneInfo('America/New_York'))
        self.now=op.timestamp()+300*40+10
        self.session={'start':op.isoformat(),'end':(op+timedelta(minutes=390)).isoformat(),'state':'open'}
        self.rows=[]
        for i in range(40):
            p=9+i*.025
            self.rows.append(dict(time=(op+timedelta(minutes=i*5)).isoformat(),open=p-.02,close=p,
                                  high=p+.05,low=p-.07,volume=1000))
        self.rows[-1].update(high=10.08,close=10.04,volume=2200)
        self.meta={'exchange':'NASDAQ','symbol':'TEST','currency':'USD','chart_received_at':self.now}
        self.data={'5min':(self.rows,self.meta)}
        self.q=dict(price=10.035,timestamp=self.now-1,provider='Finnhub',symbol='TEST',currency='USD')
    def plan(self,enabled=NAMES):
        return precision.prepare(self.data,'Desk 5m',self.session,self.now,'TEST','NASDAQ',enabled=enabled)
    def test_entry_exit_and_checks(self):
        p=self.plan()
        self.assertEqual(precision.frames_for('Desk 5m'),['5min'])
        d=precision.decide(p,self.q,self.now)
        self.assertEqual(d['decision'],'BUY NOW',d['reason'])
        self.assertEqual(p['vwap'],p['chart'][-1]['vwap'])
        self.assertTrue('Modeled' in d['selected']['target_basis'])
        self.assertEqual(precision.decide(p,dict(self.q,price=11),self.now)['decision'],'AVOID')
        self.assertEqual(precision.decide(p,self.q,self.now,False)['decision'],'AVOID')
    def test_same_bar_watch(self):
        self.rows[-1].update(close=9.99)
        p=self.plan(['Breakout'])
        self.assertEqual(precision.decide(p,self.q,self.now)['decision'],'WATCH CLOSE')
        self.assertFalse(precision.decide(p,self.q,self.now)['selected']['eligible'])
    def test_missing_volume(self):
        self.rows[-1]['volume']=0
        with self.assertRaises(ValueError):self.plan()
    def test_bad_feed(self):
        p=self.plan()
        for bad in [dict(currency='INR'),dict(symbol='NVDA'),dict(exchange='NYSE'),dict(price=float('nan')),
                    dict(provider='Unknown'),dict(timestamp=self.now+1),dict(timestamp=self.now-11),dict(cache_stale=True)]:
            self.assertEqual(precision.decide(p,{**self.q,**bad},self.now)['decision'],'DATA UNAVAILABLE')
        self.assertEqual(precision.decide(p,self.q,self.now+30)['decision'],'DATA UNAVAILABLE')
        self.assertEqual(precision.decide(p,dict(self.q,timestamp=p['expires']),p['expires'])['decision'],'DATA UNAVAILABLE')
    def test_history(self):
        p=self.plan()
        self.rows.append(dict(self.rows[-1],time=datetime.fromtimestamp(self.now-10,ZoneInfo('UTC')).isoformat(),high=99))
        self.assertEqual(self.plan(),p)
        self.rows.pop(10)
        with self.assertRaisesRegex(ValueError,'Incomplete'):self.plan()
    def test_stale_snapshot(self):
        self.meta['chart_received_at']=self.now-11
        with self.assertRaisesRegex(ValueError,'Stale'):self.plan()
    def test_wrong_instrument(self):
        self.meta['symbol']='XYZ'
        with self.assertRaisesRegex(ValueError,'instrument'):self.plan()
    def test_illiquid(self):
        self.rows[-1]['volume']=300
        self.assertEqual(precision.decide(self.plan(),self.q,self.now)['decision'],'AVOID')
    def test_shared_scan_signal(self):
        key=app.precision_key('TEST','NASDAQ','Desk 5m','Balanced')
        with patch.dict(app.precision_cache,{key:self.plan()},clear=True),patch('time.time',return_value=self.now),patch.object(app,'market_clock',return_value=self.session),patch.object(app,'precision_quote',return_value=self.q),patch.object(app.arm,'config',return_value={'mode':'active'}),patch.object(app,'fetch',side_effect=AssertionError):
            board=app.desk_board(app.DeskBoard(stocks=[dict(symbol='TEST',exchange='NASDAQ')]))
            self.assertEqual(board['rows'][0]['decision'],'BUY NOW')
            self.assertEqual(app.precision_opportunities('Desk 5m')['rows'][0]['decision'],'BUY NOW')
            with patch.object(app,'precision_quote',return_value=None):
                self.assertIsNone(app.desk_board(app.DeskBoard(stocks=[dict(symbol='TEST',exchange='NASDAQ')]))['rows'][0]['decision'])
    def test_one_signal_per_watch(self):
        with tempfile.TemporaryDirectory() as t,patch.object(app,'DB',t+'/x.db'),patch.dict(app.precision_watches,{},clear=True),patch.object(app,'precision_watch_policy',return_value=True),patch.object(app,'rt_enqueue_notification') as send,patch('time.time',return_value=self.now):
            with closing(app.db()) as c,c:c.execute('CREATE TABLE events(symbol TEXT,message TEXT)')
            app.precision_init()
            p=self.plan()
            app.precision_add_watch('TEST','NASDAQ','entry',p,p['expires'])
            for tick in [dict(self.q,timestamp=self.now-32),self.q,self.q]:
                app.precision_watch_event('TEST','NASDAQ',tick)
            send.assert_called_once()
            self.assertEqual(app.precision_signals()[0]['state'],'triggered')
    def test_cache_boundary(self):
        with tempfile.TemporaryDirectory() as t,patch.dict(os.environ,TWELVE_DATA_API_KEY='offline-test'),patch('arm.requests.get') as req,patch('time.time') as clock:
            clock.return_value=self.now-12
            req.return_value.status_code=200
            req.return_value.json.return_value={'values':self.rows}
            g=arm.Gateway(t+'/cache.db',lambda *_:self.session);g.init();g.save({**arm.DEFAULT,'mode':'manual','budget':10})
            for sec in [-12,-11,1,2]:
                clock.return_value=self.now+sec
                g.get('time_series',dict(symbol='TEST',exchange='NASDAQ',interval='5min'))
            self.assertEqual(req.call_count,2)
    def test_simulator_replay(self):
        with tempfile.TemporaryDirectory() as t,patch('time.time') as clock:
            clock.return_value=self.now
            def db():
                c=sqlite3.connect(t+'/sim.db');c.row_factory=sqlite3.Row;return c
            p=self.plan()
            sim=Simulator(db,lambda *_:self.session,None,lambda *_:{'_precision_plan':p},lambda:True)
            sim.init()
            cfg=dict(capital=1000,stocks=[dict(symbol='TEST',exchange='NASDAQ')],interval=5,allocation_pct=20,
                profile='Balanced',precision=True,precision_mode='Desk 5m',risk_pct=1,daily_loss_pct=3,fee=.05,slippage_bps=10,execution_mode='live')
            sid=sim.create(cfg);sim.control(sid,'start')
            sim.live_quote=lambda *_:dict(self.q,price=9.97)
            sim.cycle()
            self.assertEqual(sim.report()['orders'],[])
            self.assertEqual(sum(x['count'] for x in sim.report()['skips']),1)
            for i,v in enumerate([10.035,10.036,11.8,10.035],1):
                clock.return_value=self.now+i
                sim.live_event('TEST','NASDAQ',dict(self.q,price=v,timestamp=self.now+i))
            d=sim.report()
            self.assertEqual([x['side'] for x in reversed(d['orders'])],['BUY','SELL'],d['session']['note'])
            self.assertFalse(d['positions'])
    def test_actual_api_and_simulator_share_history(self):
        with patch('time.time',return_value=self.now),patch.dict(app.precision_cache,{},clear=True),patch.object(app,'market_clock',return_value=self.session),patch.object(app.arm,'config',return_value={'mode':'active'}),patch.object(app,'precision_quote',return_value=self.q),patch.object(app,'fetch',return_value=self.data['5min']) as get:
            cfg=dict(precision=True,profile='Balanced',strategies=list(NAMES),precision_mode='Desk 5m')
            d=app.precision_analyze(app.PrecisionQuery(symbol='TEST',exchange='NASDAQ',mode='Desk 5m'))
            plan=app.sim_analysis('TEST','NASDAQ',self.q['price'],self.now,cfg)['_precision_plan']
            get.assert_called_once_with('TEST','NASDAQ','5min')
            sim=precision.sim_plan(plan,self.q,self.now)
            self.assertEqual(d['decision'],'BUY NOW')
            self.assertEqual(d['selected'],sim['selected'])
    def test_opening_range_cost(self):
        with patch.object(app,'market_clock',return_value=self.session),patch('time.time',return_value=self.now-11400),patch.object(app,'fetch',side_effect=AssertionError):
            with self.assertRaisesRegex(ValueError,'Opening range'):
                app.precision_prepare('TEST','NASDAQ','Desk 5m')
    def test_stream_stale_is_distinct_from_disconnected(self):
        engine=Mock()
        stream=Mock();stream.refs={'TEST':1}
        engine.streams={'Finnhub':stream}
        engine.config.return_value={'preference':'Automatic','fallback':False}
        engine.allowed.return_value=True
        engine.snapshot.return_value={'state':'stale','tick':dict(self.q,timestamp=self.now-37),'provider':'Finnhub'}
        with patch.object(app,'data_engine',engine),patch.object(app,'market_clock',return_value=self.session),patch('time.time',return_value=self.now),patch.object(app.arm,'config',return_value={'mode':'active'}):
            self.assertIsNone(app.precision_quote('TEST','NASDAQ'))
            result=app.desk_board(app.DeskBoard(stocks=[dict(symbol='TEST',exchange='NASDAQ')]))['rows'][0]
            self.assertEqual(result['state'],'Stale')
            self.assertIsNone(result['price'])
            self.assertEqual(result['age'],37)
