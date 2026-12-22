"""Browser exercise with a local authenticated service and intercepted synthetic feed data."""
from pathlib import Path
import json,time,os
from playwright.sync_api import sync_playwright
from browser_support import navigate
import test_desk,precision


def run(base,password):
    test=test_desk.DeskTests();test.setUp()
    plan=test.plan()
    tick=test.q.copy()
    errors=[]
    def fixture(route):
        req=route.request
        args=req.post_data_json if req.method=='POST' else {}
        if '/desk/board' in req.url:
            result={'rows':[dict(symbol=s,exchange='NASDAQ',state='Fresh' if i!=3 else 'No stream',
                        age=1,provider='Finnhub',quote_time=time.time(),valid=True,expires=time.time()+180,
                        price=10.035 if i==0 else None,decision=decision,closed_at=plan['closed_at'],
                        closes=[x['close'] for x in plan['chart']]) for i,(s,decision) in enumerate(zip(
                        ['LAES','NVDA','SOFI','POET'],['BUY NOW','WATCH CLOSE','AVOID',None]))]}
        elif 'opportunities' in req.url or 'signals' in req.url:
            return route.continue_()
        else:
            result=precision.decide(plan,tick,test.now)
            result.update(prepared=True,expires=time.time()+180,quote_time=time.time(),symbol=args.get('symbol','LAES'))
        route.fulfill(json=result)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox'])
        page=browser.new_page(viewport=dict(width=1400,height=980))
        page.set_default_timeout(5000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base)
        page.locator('[name=username]').fill('trader')
        page.locator('[name=password]').fill(password)
        page.route('**/api/desk/board',fixture)
        page.route('**/api/precision*',fixture)
        page.locator('form button').click()
        page.wait_for_url(base+'/')
        page.wait_for_selector('#plot82 svg')
        page.add_style_tag(content='#session:after{content:"Sample data";color:#61738a}')
        assert page.locator('#verdict82').inner_text()=='Entry eligible'
        page.locator('#why82').click()
        assert 'Pass' in page.locator('#more82').inner_text()
        page.keyboard.press('Escape')
        page.locator('#health82').click()
        assert 'POET' in page.locator('#more82').inner_text()
        page.keyboard.press('Escape')
        for w in (1400,390,320):
            page.set_viewport_size(dict(width=w,height=980))
            page.wait_for_timeout(210)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
            if os.getenv('CAPTURE_DESK'):page.screenshot(path='desk'+str(w)+'.png')
        page.locator('#strip82 button').nth(1).click()
        page.wait_for_function("document.getElementById('label82').innerText.includes('NVDA')")
        tick.update(price=11)
        page.locator('#analyze').click()
        page.wait_for_function("document.getElementById('verdict82').innerText==='Skip entry'")
        assert not page.locator('#levels82 b').count()
        tick['timestamp']=test.now-35
        page.locator('#run82').click()
        page.wait_for_function("document.getElementById('verdict82').innerText==='Data stale'")
        navigate(page,'discover')
        page.locator('#scanRun82').click()
        page.wait_for_selector('#scanRun82:enabled')
        assert page.locator('#rank82 button').count()==4
        assert not errors,errors
        browser.close()
        print('Desktop, phone, stale feed, skip, ranked scan and signal details passed.')


if __name__=='__main__':
    from browser_pearl_smoke import serve
    serve(run)
