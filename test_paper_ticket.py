import unittest, sqlite3, tempfile, time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import paper_ticket as paper

class ManualPaperTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();path=str(Path(self.tmp.name)/'paper.db')
        def db():
            c=sqlite3.connect(path);c.row_factory=sqlite3.Row;return c
        self.db=db;self.now=time.time();iso=lambda t:datetime.fromtimestamp(t,timezone.utc).isoformat();self.session={'state':'open','start':iso(self.now-1000),'end':iso(self.now+1000)}
        with closing(db()) as c,c:paper.init(c)
    def tearDown(self):self.tmp.cleanup()
    def report(self):
        with closing(self.db()) as c:return paper.report(c)
    def order(self,side='Buy',qty=2,price=10,request='request-0001',order_type='Market',limit=None,**overrides):
        quote={'price':price,'timestamp':self.now-1,'provider':'Finnhub','currency':'USD','symbol':'TEST',**overrides}
        return paper.execute(self.db,'TEST','NASDAQ',side,qty,order_type,limit,request,quote,self.session,self.now)
    def test_buy_sell_cash_and_basis(self):
        b=self.order();self.assertEqual(b['account']['positions'][0]['qty'],2);self.assertAlmostEqual(b['account']['cash'],1000-2*10.01-.05)
        a=self.order('Sell',1,11,'request-0002');self.assertEqual(a['account']['positions'][0]['qty'],1);self.assertAlmostEqual(a['order']['pnl'],11*.999-.05-(2*10.01+.05)/2)
        self.order('Sell',1,9,'request-0003');self.assertEqual(self.report()['positions'],[])
    def test_idempotency(self):
        self.order();a=self.order(price=12,timestamp=self.now-100);self.assertTrue(a['duplicate']);self.assertEqual(len(a['account']['orders']),1)
    def test_wrong_order_id(self):
        self.order();self.assertRaises(ValueError,self.order,qty=3)
    def test_cash(self):self.assertRaises(ValueError,self.order,qty=1000)
    def test_no_short(self):self.assertRaises(ValueError,self.order,side='Sell')
    def test_stale(self):self.assertRaises(ValueError,self.order,timestamp=self.now-31)
    def test_wrong_currency(self):self.assertRaises(ValueError,self.order,currency='INR')
    def test_no_fill_limit(self):
        self.assertRaises(ValueError,self.order,order_type='Limit',limit=10);self.assertEqual(self.report()['orders'],[]);self.order(order_type='Limit',limit=10.02)
    def test_closed(self):
        self.session['state']='closed';self.assertRaises(ValueError,self.order)
    def test_init_preserves_data(self):
        self.order();old=self.report();
        with closing(self.db()) as c,c:paper.init(c)
        self.assertEqual(self.report(),old)
