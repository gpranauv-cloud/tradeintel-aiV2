"""Manual paper account, deliberately separate from autonomous validation data."""
import math, time
from contextlib import closing

CAPITAL=1000.0
FEE=.05
SLIP=.001

def init(c):
    c.executescript('''CREATE TABLE IF NOT EXISTS manual_paper_account(id INTEGER PRIMARY KEY CHECK(id=1), cash REAL NOT NULL);
CREATE TABLE IF NOT EXISTS manual_paper_positions(symbol TEXT NOT NULL, exchange TEXT NOT NULL, qty INTEGER NOT NULL, cost REAL NOT NULL, mark REAL NOT NULL, PRIMARY KEY(symbol,exchange));
CREATE TABLE IF NOT EXISTS manual_paper_orders(id INTEGER PRIMARY KEY, request_id TEXT UNIQUE NOT NULL, stamp REAL, symbol TEXT, exchange TEXT, side TEXT, qty INTEGER, quote REAL, fill REAL, fee REAL, pnl REAL, provider TEXT);
INSERT OR IGNORE INTO manual_paper_account VALUES(1,1000.0);''')

def report(c):
    cash=c.execute('SELECT cash FROM manual_paper_account WHERE id=1').fetchone()[0]
    positions=[dict(r) for r in c.execute('SELECT * FROM manual_paper_positions ORDER BY symbol,exchange')]
    orders=[dict(r) for r in c.execute('SELECT * FROM manual_paper_orders ORDER BY id DESC LIMIT 30')]
    return dict(capital=CAPITAL,cash=cash,positions=positions,orders=orders,marked_equity=cash+sum(p['qty']*p['mark'] for p in positions),realized=c.execute('SELECT COALESCE(SUM(pnl),0) FROM manual_paper_orders').fetchone()[0],fee=FEE,slippage_bps=SLIP*10000,valuation='Last simulated fills; not a live portfolio valuation')

def execute(db,symbol,exchange,side,qty,order_type,limit,request_id,quote,session,now=None):
    now=time.time() if now is None else now
    if side not in ('Buy','Sell') or order_type not in ('Market','Limit') or type(qty) is not int or not 1<=qty<=1000000 or not isinstance(request_id,str) or not 8<=len(request_id)<=80:raise ValueError('Invalid virtual order')
    if order_type=='Limit' and (not isinstance(limit,(float,int)) or not math.isfinite(limit) or limit<=0):raise ValueError('A positive limit price is required')
    with closing(db()) as c,c:
        c.execute('BEGIN IMMEDIATE')
        prior=c.execute('SELECT * FROM manual_paper_orders WHERE request_id=?',(request_id,)).fetchone()
        if prior:
            if (prior['symbol'],prior['exchange'],prior['side'],prior['qty'])!=(symbol,exchange,side,qty):raise ValueError('Duplicate request identifier with different order')
            return {'order':dict(prior),'account':report(c),'duplicate':True}
        q=quote or {};p=q.get('price');stamp=q.get('timestamp');provider=q.get('provider')
        if not session or session.get('state')!='open' or q.get('currency')!='USD' or provider not in ('Finnhub','Alpaca') or q.get('cache_stale') or q.get('symbol',symbol)!=symbol or not isinstance(p,(int,float)) or not math.isfinite(p) or p<=0 or not isinstance(stamp,(int,float)) or not math.isfinite(stamp) or not 0<=now-stamp<=30:raise ValueError('A fresh observed USD trade during regular market hours is required. Check the live feed.')
        from datetime import datetime
        if not datetime.fromisoformat(session['start']).timestamp()<=stamp<=now<datetime.fromisoformat(session['end']).timestamp():raise ValueError('Observed trade is outside the current regular session')
        fill=p*(1+SLIP if side=='Buy' else 1-SLIP)
        if order_type=='Limit' and (fill>limit if side=='Buy' else fill<limit):raise ValueError('Limit not reached after simulated slippage. Nothing filled; no pending order was created.')
        cash=c.execute('SELECT cash FROM manual_paper_account WHERE id=1').fetchone()[0]
        h=c.execute('SELECT * FROM manual_paper_positions WHERE symbol=? AND exchange=?',(symbol,exchange)).fetchone();pnl=0.0
        if side=='Buy':
            cost=qty*fill+FEE
            if cost>cash:raise ValueError('Insufficient manual paper cash including fee')
            cash-=cost;new_qty=qty+(h['qty'] if h else 0);new_cost=cost+(h['cost'] if h else 0)
            c.execute('INSERT OR REPLACE INTO manual_paper_positions VALUES(?,?,?,?,?)',(symbol,exchange,new_qty,new_cost,p))
        else:
            if not h or h['qty']<qty:raise ValueError('Insufficient virtual shares. Short selling is disabled.')
            basis=h['cost']*qty/h['qty'];proceeds=qty*fill-FEE;cash+=proceeds;pnl=proceeds-basis
            if cash<0:raise ValueError('Sale fee exceeds available manual paper cash')
            if h['qty']==qty:c.execute('DELETE FROM manual_paper_positions WHERE symbol=? AND exchange=?',(symbol,exchange))
            else:c.execute('UPDATE manual_paper_positions SET qty=?,cost=?,mark=? WHERE symbol=? AND exchange=?',(h['qty']-qty,h['cost']-basis,p,symbol,exchange))
        c.execute('UPDATE manual_paper_account SET cash=? WHERE id=1',(cash,))
        oid=c.execute('INSERT INTO manual_paper_orders(request_id,stamp,symbol,exchange,side,qty,quote,fill,fee,pnl,provider) VALUES(?,?,?,?,?,?,?,?,?,?,?)',(request_id,now,symbol,exchange,side,qty,p,fill,FEE,pnl,provider)).lastrowid
        return {'order':dict(c.execute('SELECT * FROM manual_paper_orders WHERE id=?',(oid,)).fetchone()),'account':report(c),'duplicate':False}
