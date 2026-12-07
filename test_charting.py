import unittest
from datetime import datetime, timezone
from charting import chart_rows

class ChartingTests(unittest.TestCase):
    def row(self,t,**kw):return dict(time=t,open=3.5,high=3.7,low=3.4,close=3.6,volume=10,**kw)
    def test_market_timezone_winter(self):
        r=chart_rows([self.row('2026-12-07 09:30:00')],{'exchange_timezone':'America/New_York'},'1min')
        self.assertEqual(r[0]['time'],int(datetime(2026,12,7,14,30,tzinfo=timezone.utc).timestamp()))
    def test_market_timezone_summer(self):
        r=chart_rows([self.row('2026-07-06 09:30:00')],{'exchange_timezone':'America/New_York'},'1min')
        self.assertEqual(r[0]['time'],int(datetime(2026,7,6,13,30,tzinfo=timezone.utc).timestamp()))
    def test_india_timezone(self):
        r=chart_rows([self.row('2026-12-07 09:15:00')],{'exchange_timezone':'Asia/Kolkata'},'5min')
        self.assertEqual(r[0]['time'],int(datetime(2026,12,7,3,45,tzinfo=timezone.utc).timestamp()))
    def test_naive_without_timezone_rejected(self):
        self.assertEqual(chart_rows([self.row('2026-12-07 09:30:00')],{},'1h'),[])
    def test_invalid_zone_rejected(self):
        self.assertEqual(chart_rows([self.row('2026-12-07 09:30:00')],{'timezone':'Invalid'},'1h'),[])
    def test_aware_iex_and_dedupe(self):
        rows=[self.row('2026-12-07T14:31:00Z'),self.row('2026-12-07T14:30:00Z'),self.row('2026-12-07T14:30:00+00:00')]
        d=chart_rows(rows,{},'1min');self.assertEqual(len(d),2);self.assertLess(d[0]['time'],d[1]['time'])
    def test_invalid_prices_rejected(self):
        bad=self.row('2026-12-07');bad['high']=3;self.assertEqual(chart_rows([bad],{},'1day'),[])
    def test_daily_yearly_labels(self):
        for value,frame in [('2026-12-07','1day'),('2026','1year')]:
            r=chart_rows([self.row(value)],{},frame);self.assertEqual(len(r),1)
    def test_provisional_cached_bar(self):
        ts=int(datetime(2026,12,7,14,30,tzinfo=timezone.utc).timestamp())
        meta={'chart_received_at':ts+10};r=chart_rows([self.row('2026-12-07T14:30:00Z')],meta,'1min');self.assertTrue(r[0]['provisional'])
        meta['chart_received_at']=ts+61;self.assertFalse(chart_rows([self.row('2026-12-07T14:30:00Z')],meta,'1min')[0]['provisional'])

if __name__=='__main__':unittest.main()
