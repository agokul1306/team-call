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
        cap.click('text=1 player'); code = cap.inner_text('.code strong')
        arun.fill('#join-team','NOPE123'); arun.fill('#join-name','Arun'); arun.click('form .main'); arun.wait_for_selector('text=That team code is not right')
        arun.fill('#join-team',code.lower()); arun.click('form .main'); arun.wait_for_selector('text=Nothing to answer'); arun.click('.setup button'); arun.wait_for_selector('.setup', state='detached'); arun.wait_for_timeout(500); assert not arun.locator('.dock').count()
    if step == 'ask':
        cap.click('.dock a'); cap.fill('#ask-title','Sunday vs Royals'); cap.fill('#ask-starts',(datetime.datetime.now()+datetime.timedelta(days=2)).strftime('%Y-%m-%dT07:00')); cap.fill('#ask-place','College ground'); cap.click('text=Send to everyone'); cap.wait_for_selector('.block')
    if step == 'answer':
        arun.wait_for_selector('.block'); assert arun.evaluate('window.tcBack()') is True
        arun.goto(U+'#team'); arun.wait_for_selector('.block'); assert not arun.locator('.top').count()   # no way round it
        ac.set_offline(True); arun.click('text="In"'); arun.wait_for_selector('[role=alert]'); ac.set_offline(False)
        arun.click('text="In"'); arun.wait_for_selector('.code')
        cap.click('text="In"'); cap.wait_for_selector('.card')
        cap.click('.card'); cap.click('text=Pick the playing XI'); cap.check('.checks input >> nth=0'); cap.click('text=Announce 1 player'); cap.wait_for_selector('.squad'); cap.goto(U); arun.goto(U); arun.click('text=Got it'); arun.wait_for_selector('.card')
        cap.click('.card.match'); cap.click('.seg >> text="Out"'); cap.wait_for_selector('text=dropped out'); cap.goto(U)
        cap.wait_for_selector('.card.match'); assert '1 In' in cap.inner_text('.card.match .tally').replace('\n',' ')
        # an answer tapped on the notification
        qid = arun.goto(U) and arun.locator('.card.match').get_attribute('href')[3:]; arun.goto(f'{U}?qid={qid}&pick=1'); arun.wait_for_function("document.querySelector('.card.match .tally')?.innerText.replace(/\\s+/g,' ').includes('2 Out')")
    cc.storage_state(path=str(tmp/'cap.json')); ac.storage_state(path=str(tmp/'arun.json')); b.close()
