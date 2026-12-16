"""Reproduce the reported saved-but-unmonitored and first-quote cases offline."""
import unittest,tempfile,time,json,os,queue
from contextlib import closing, ExitStack
from unittest.mock import patch,Mock
import app
from arm import Gateway
from realtime import Realtime
from test_realtime import Engine

class AlertHotfixTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.stack=ExitStack();self.addCleanup(self.tmp.cleanup);self.addCleanup(self.stack.close)
        path=self.tmp.name+'/alert.db';self.stack.enter_context(patch.object(app,'DB',path))
        self.gateway=Gateway(path,lambda *_:{'state':'open'});self.gateway.init();self.stack.enter_context(patch.object(app,'arm',self.gateway))
        self.gateway.save(dict(mode='economy',budget=123,minute=7,scan=False,alerts=False,discover=False,closed=True))
        with closing(app.db()) as c,c:
            c.executescript('CREATE TABLE config(key TEXT PRIMARY KEY,value TEXT);CREATE TABLE events(id INTEGER PRIMARY KEY,stamp TEXT DEFAULT CURRENT_TIMESTAMP,symbol TEXT,message TEXT);CREATE TABLE price_alerts(id INTEGER PRIMARY KEY,symbol TEXT,exchange TEXT,direction TEXT,target REAL,purpose TEXT,repeat INTEGER,enabled INTEGER DEFAULT 1,last_price REAL,last_quote TEXT,checked TEXT,error TEXT,fired INTEGER DEFAULT 0);CREATE TABLE holdings(id INTEGER PRIMARY KEY,symbol TEXT,exchange TEXT,currency TEXT);')
            app.init_alert_delivery(c)
        self.stack.enter_context(patch.object(app.simulator,'live_demand',return_value=[]));self.stack.enter_context(patch.object(app,'precision_watch_demand',return_value=[]))
        self.engine=Engine();self.stack.enter_context(patch.object(app,'data_engine',self.engine))
        self.rt=Realtime(self.engine,app.rt_demand,app.rt_policy,app.rt_alerts,lambda a,q,r:app.evaluate_price_alert(a,q,r,True));self.stack.enter_context(patch.object(app,'realtime',self.rt))
        self.notify=self.stack.enter_context(patch.object(app,'rt_enqueue_notification'))
        self.ts=time.time()-2;self.seq=0
    def create(self,d='below',live=True,repeat=False,purpose='Price watch',symbol='LAES'):
        return app.create_alert(app.PriceAlert(symbol=symbol,exchange='NASDAQ',direction=d,target=3,purpose=purpose,repeat=repeat,enable_live=live))['id']
    def row(self,i):
        with closing(app.db()) as c:return dict(c.execute('SELECT * FROM price_alerts WHERE id=?',(i,)).fetchone())
    def tick(self,p,gen=0,symbol='LAES'):
        self.seq+=1;self.rt.consume('Finnhub',dict(symbol=symbol,price=p,timestamp=self.ts+self.seq*.01,sequence=self.seq,generation=gen))
    def test_reported_rca_and_one_click_recovery(self):
        i=self.create(live=False);self.rt.reconcile();self.assertEqual(self.rt.refs,{})
        self.tick(2.99);self.assertIsNone(self.row(i)['last_price']);self.assertEqual(app.list_alerts()[0]['monitor_state'],'Paused')
        app.enable_live_alerts();self.assertEqual(self.gateway.config()['budget'],123);self.rt.reconcile();self.tick(3.03);self.tick(2.99)
        self.assertEqual(self.row(i)['fired'],1);self.notify.assert_called_once()
    def test_level_below_first_tick_and_one_shot(self):
        i=self.create('at_below');self.rt.reconcile();self.tick(2.99);self.tick(2.98)
        self.assertEqual(self.row(i)['fired'],1);self.assertEqual(self.row(i)['enabled'],0);self.notify.assert_called_once()
        self.assertEqual(app.list_alerts()[0]['delivery']['state'],'Queued')
    def test_crossing_not_retroactively_triggered(self):
        i=self.create();self.rt.reconcile();self.tick(2.99);self.tick(2.98);self.assertEqual(self.row(i)['fired'],0)
        self.tick(3.02);self.tick(3.0);self.assertEqual(self.row(i)['fired'],1)
    def test_recurring_level_rearms_and_no_reconnect_duplicate(self):
        i=self.create('at_below',repeat=True);self.rt.reconcile();self.tick(2.99);self.tick(2.98,gen=1);self.assertEqual(self.row(i)['fired'],1)
        self.tick(3.01,gen=1);self.tick(2.97,gen=1);self.assertEqual(self.row(i)['fired'],2)
    def test_at_above_equality(self):
        i=self.create('at_above');self.rt.reconcile();self.tick(3.0);self.assertEqual(self.row(i)['fired'],1)
    def test_user_opt_in_preserves_budget_and_atomic_rollback(self):
        self.gateway.save(dict(mode='manual',budget=55,minute=7,scan=False,alerts=False,discover=False,closed=True))
        with self.assertRaises(app.HTTPException):self.create()
        self.assertEqual(app.list_alerts(),[]);self.assertFalse(app.rt_config()['enabled']);self.assertEqual(self.gateway.config()['budget'],55)
    def test_protective_priority_and_cap(self):
        self.create(symbol='NVDA');i=self.create(symbol='LAES',purpose='Stop loss')
        with closing(app.db()) as c,c:c.execute("INSERT OR REPLACE INTO config VALUES('realtime782',?)",(json.dumps(dict(enabled=True,cap=1)),))
        with patch.object(app.simulator,'live_demand',return_value=[('AAPL','NASDAQ',False)]):
            self.rt.reconcile();self.assertEqual(list(self.rt.refs),[('LAES','NASDAQ')]);states={r['symbol']:r['monitor_state'] for r in app.list_alerts()};self.assertEqual(states['NVDA'],'Capacity blocked')
    def test_unrelated_consumer_change_does_not_lose_crossing(self):
        i=self.create();self.rt.reconcile();self.tick(3.03)
        with closing(app.db()) as c,c:c.execute("INSERT INTO holdings VALUES(1,'LAES','NASDAQ','USD')")
        self.rt.reconcile();self.tick(2.99);self.assertEqual(self.row(i)['fired'],1)
    def test_delivery_failure_not_trigger_failure(self):
        i=self.create('at_below');self.rt.reconcile();self.tick(2.99);msg,aid,eid=self.notify.call_args.args
        with patch.object(app,'send_push',return_value=(0,1)),patch.dict(os.environ,{'TELEGRAM_BOT_TOKEN':'','TELEGRAM_CHAT_ID':''}):app.deliver_alert_notification(msg,aid,eid)
        r=app.list_alerts()[0];self.assertEqual(r['fired'],1);self.assertEqual(r['delivery']['state'],'Failed')
    def test_no_channels_explicit(self):
        i=self.create('at_below');self.rt.reconcile();self.tick(2.99);msg,aid,eid=self.notify.call_args.args
        with patch.object(app,'send_push',return_value=(0,0)),patch.dict(os.environ,{'TELEGRAM_BOT_TOKEN':'','TELEGRAM_CHAT_ID':''}):app.deliver_alert_notification(msg,aid,eid)
        self.assertEqual(app.list_alerts()[0]['delivery']['state'],'No channels configured')
    def test_acquire_failure_visible(self):
        i=self.create();self.engine.acquire=Mock(side_effect=ValueError('capacity'));self.rt.reconcile();r=app.list_alerts()[0];self.assertEqual(r['monitor_state'],'Awaiting subscription');self.assertIn('capacity',r['monitor_reason'])
    def test_stale_observation_cannot_trigger(self):
        i=self.create('at_below');self.rt.reconcile();self.ts-=60;self.tick(2.99);self.assertEqual(self.row(i)['fired'],0);self.assertIsNone(self.row(i)['last_price'])
    def test_notification_queue_full_records_failure(self):
        i=self.create('at_below');self.rt.reconcile();self.tick(2.99);msg,aid,eid=self.notify.call_args.args
        # Call the real function via the patch's saved original at class setup? Restore it locally.
        with patch.object(app,'rt_notifications',Mock(put_nowait=Mock(side_effect=queue.Full))):
            # Exercise the saved underlying function, not the mock used to capture dispatch.
            self.original_enqueue(msg,aid,eid)
        self.assertEqual(app.list_alerts()[0]['delivery']['state'],'Failed')
    original_enqueue=staticmethod(app.rt_enqueue_notification)

if __name__=='__main__':unittest.main()
