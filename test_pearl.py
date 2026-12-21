"""Pearl watchlist regression tests, independent of the user's DB and providers."""
from contextlib import closing
import json
import tempfile
import unittest
from unittest.mock import patch

import app


class PearlWatchlistTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(patch.object(app, 'DB', tmp.name + '/pearl.db'))
        self.live = self.enterContext(patch.object(app.realtime, 'status', return_value={'rows': []}))
        self.enterContext(patch.object(app.arm, 'get', side_effect=AssertionError('unexpected vendor request')))
        self.enterContext(patch.object(app.finn, 'get', side_effect=AssertionError('unexpected vendor request')))
        with closing(app.db()) as c, c:
            c.executescript("""
                CREATE TABLE watch(symbol TEXT PRIMARY KEY, exchange TEXT, enabled INTEGER,
                                   last_bar TEXT DEFAULT '', last_signal TEXT DEFAULT '');
                CREATE TABLE arm_cache(key TEXT PRIMARY KEY,stamp REAL,payload TEXT);
                CREATE TABLE finn_cache(key TEXT PRIMARY KEY,stamp REAL,payload TEXT);
                CREATE TABLE sim_sessions(id INTEGER, state TEXT, cash REAL, capital REAL, parent_id INTEGER);
            """)
        self.asset = app.Watch(symbol='LAES', exchange='NASDAQ')
        app.add_favorite(self.asset)

    def test_preserves_monitor_and_exchange(self):
        app.set_watch(app.Watch(symbol='LAES', exchange='NASDAQ', enabled=True))
        app.add_favorite(self.asset)
        with self.assertRaises(app.HTTPException) as e:
            app.remove_favorite('LAES', 'NASDAQ')
        self.assertEqual(e.exception.status_code,409)
        with self.assertRaises(app.HTTPException):
            app.add_favorite(app.Watch(symbol='LAES', exchange='LSE'))
        self.assertEqual(app.get_watch()[0]['enabled'],1)
        self.assertEqual(app.get_watch()[0]['exchange'],'NASDAQ')

    def test_favorite_never_activates_a_scan(self):
        app.add_favorite(app.Watch(symbol='LAES', exchange='nasdaq',enabled=True))
        self.assertEqual(len(app.get_watch()),1)
        self.assertEqual(app.get_watch()[0]['enabled'],0)
        app.remove_favorite('LAES','Nasdaq')
        self.assertFalse(app.get_watch())

    def test_uncached_list_is_complete(self):
        for i in range(14):
            app.add_favorite(app.Watch(symbol='T'+str(i)))
        rows=app.signature_summary()['watch']
        self.assertEqual(len(rows),15)
        self.assertTrue(all(r['quote'] is None and r['closes']==[] for r in rows))

    def test_different_exchange_and_invalid_prices(self):
        with closing(app.db()) as c, c:
            c.execute('INSERT INTO finn_cache VALUES(?,?,?)',('quote:LSE:LAES',101,'{"close":93}'))
            key='time_series:'+json.dumps(dict(symbol='LAES',exchange='NASDAQ',interval='1day',outputsize=250),sort_keys=True)
            c.execute('INSERT INTO arm_cache VALUES(?,?,?)',(key,90,json.dumps({'values':[{'close':'3.50'},{'close':'nan'},{'close':3.4}]})))
        row=app.signature_summary()['watch'][0]
        self.assertEqual(row['closes'],[3.4,3.5])
        self.assertTrue(row['quote']['historical'])
        self.assertEqual(row['quote']['price'],3.5)
        self.assertIsNone(row['percent_change'])

    def test_live_trade_does_not_reuse_an_old_percent(self):
        with closing(app.db()) as c, c:
            c.execute('INSERT INTO finn_cache VALUES(?,?,?)',('quote:NASDAQ:LAES',101,'{"close":3.75,"percent_change":3.2,"_provider":"Finnhub"}'))
        cached=app.signature_summary()['watch'][0]
        self.assertEqual(cached['percent_change'],3.2)
        self.assertTrue(cached['quote']['cached'])
        self.live.return_value={'rows':[dict(symbol='LAES',exchange='NASDAQ',state='receiving',quote=dict(price=3.6,timestamp=102))]}
        current=app.signature_summary()['watch'][0]
        self.assertIsNone(current['percent_change'])
        self.assertEqual(current['quote']['price'],3.6)


if __name__=='__main__':
    unittest.main()
