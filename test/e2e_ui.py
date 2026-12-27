import sys, datetime, pathlib
from playwright.sync_api import sync_playwright
step, tmp = sys.argv[1], pathlib.Path(sys.argv[2]); U='http://localhost:5100/'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def phone(n):
        f = tmp/f'{n}.json'; c = b.new_context(viewport={'width':390,'height':800}, storage_state=str(f) if f.exists() else None); g = c.new_page(); g.goto(U); return c, g
    cc, cap = phone('cap'); ac, arun = phone('arun')
    if step == 'join':
        # an iPhone-style player: joins first, allows notifications afterwards
        arun.add_init_script('''let p="default"; Object.defineProperty(Notification,"permission",{get:()=>p}); Notification.requestPermission=async()=>p="granted";
          PushManager.prototype.getSubscription=async()=>null; PushManager.prototype.subscribe=async()=>({endpoint:"https://push.test/arun",toJSON:()=>({endpoint:"https://push.test/arun"})});'''); arun.reload()
        cap.click('text=Create a team'); assert cap.input_value('#join-team')=='Church Guys'; cap.fill('#join-name','Vijay'); cap.click('button[type=submit], form .main')
        cap.click('.top a'); code = cap.inner_text('.code strong')
        arun.fill('#join-team','NOPE123'); arun.fill('#join-name','Arun'); arun.click('form .main'); arun.wait_for_selector('text=That team code is not right')
        arun.fill('#join-team',code.lower()); arun.click('form .main'); arun.wait_for_selector('text=No match planned'); arun.click('.setup button'); arun.wait_for_selector('.setup', state='detached'); arun.wait_for_timeout(500); assert not arun.locator('.tabs .ask').count()
    if step == 'ask':
        cap.click('.tabs .ask'); cap.fill('#ask-title','Sunday vs Royals'); cap.fill('#ask-starts',(datetime.datetime.now()+datetime.timedelta(days=2)).strftime('%Y-%m-%dT07:00')); cap.fill('#ask-place','College ground'); cap.click('text=Send to everyone'); cap.wait_for_selector('.block')
    if step == 'answer':
        arun.wait_for_selector('.block'); assert arun.evaluate('window.tcBack()') is True
        arun.goto(U+'#team'); arun.wait_for_selector('.block'); assert not arun.locator('.tabs').count()   # no way round it
        ac.set_offline(True); arun.click('.picks button >> nth=0'); arun.wait_for_selector('[role=alert]'); ac.set_offline(False)
        arun.click('.picks button >> nth=0'); arun.wait_for_selector('.code')
        cap.click('.picks button >> nth=0'); cap.wait_for_selector('.hero')
        cap.click('.hero'); cap.click('summary:has-text("Pick the playing XI")'); cap.check('.checks input >> nth=0'); cap.click('text=Announce 1 player'); cap.wait_for_selector('.squad'); cap.goto(U); arun.goto(U); arun.click('text=Got it'); arun.wait_for_selector('.hero')
        cap.click('.hero'); cap.click('.seg >> text="Out"'); cap.wait_for_selector('text=Dropped out'); cap.goto(U)
        cap.wait_for_selector('.hero'); assert '1 In' in cap.inner_text('.hero .tally').replace('\n',' ')
        # an answer tapped on the notification
        qid = arun.goto(U) and arun.locator('.hero').get_attribute('href')[3:]; arun.goto(f'{U}?qid={qid}&pick=1'); arun.wait_for_function("document.querySelector('.hero .tally')?.innerText.replace(/\\s+/g,' ').includes('2 Out')")
    # profile, colour, note, edit, stats: the version 2 screens against the real database
    if step == 'answer':
            arun.goto(U+'#me'); arun.fill('#me-shirt','18'); arun.click('.wrap >> text="Bowler"'); arun.click('form .main'); arun.wait_for_selector('text=Saved.')
            arun.goto(U); arun.click('.hero'); arun.fill('#note','Late by 10'); arun.click('.inline button'); arun.wait_for_selector('text=Note saved.')
            cap.goto(U+'#team'); cap.wait_for_selector('.shirt:has-text("18")'); cap.click('.colors button[aria-label=royal]'); cap.wait_for_function("getComputedStyle(document.documentElement).getPropertyValue('--team').trim()=='#17439b'")
            cap.goto(U); cap.wait_for_selector('.hero'); cap.click('.hero'); cap.wait_for_selector('text=Late by 10'); cap.click('text=Change time, ground or details'); cap.fill('#edit-place','New ground'); cap.click('form .main'); cap.wait_for_selector('.lead >> text=New ground')
            arun.goto(U); arun.wait_for_selector('.block >> text=Match changed')
    cc.storage_state(path=str(tmp/'cap.json')); ac.storage_state(path=str(tmp/'arun.json')); b.close()
