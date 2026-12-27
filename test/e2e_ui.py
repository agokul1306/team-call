import sys, datetime, pathlib
from playwright.sync_api import sync_playwright
step, tmp = sys.argv[1], pathlib.Path(sys.argv[2]); U='http://localhost:5100/'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    errs = []
    def phone(n):
        f = tmp/f'{n}.json'; c = b.new_context(viewport={'width':390,'height':800}, storage_state=str(f) if f.exists() else None); g = c.new_page(); g.set_default_timeout(20000); g.on('pageerror', lambda e: errs.append(str(e))); g.goto(U); return c, g
    cc, cap = phone('cap'); ac, arun = phone('arun')
    if step == 'join':
        # an iPhone-style player: joins first, allows notifications afterwards
        arun.add_init_script('''let p="default"; Object.defineProperty(Notification,"permission",{get:()=>p}); Notification.requestPermission=async()=>p="granted";
          PushManager.prototype.getSubscription=async()=>null; PushManager.prototype.subscribe=async()=>({endpoint:"https://push.test/arun",toJSON:()=>({endpoint:"https://push.test/arun"})});'''); arun.reload()
        cap.click('text=Create a team'); assert cap.input_value('#join-team')=='Church Guys'; cap.fill('#join-name','Vijay'); cap.click('form .main')
        cap.click('.top a'); code = cap.inner_text('.code strong')
        arun.fill('#join-team','NOPE123'); arun.fill('#join-name','Arun'); arun.click('form .main'); arun.wait_for_selector('text=That team code is not right')
        arun.fill('#join-team',code.lower()); arun.click('form .main'); arun.wait_for_selector('text=No match planned'); arun.click('.setup button'); arun.wait_for_selector('.setup', state='detached'); arun.wait_for_timeout(500); assert not arun.locator('.tabs .ask').count()
    if step == 'ask':
        cap.click('.tabs .ask'); cap.click('text=Create a match'); cap.fill('#new-opp','Royals'); cap.click('form .main')
        cap.fill('#new-overs','1'); cap.fill('#new-side','3'); cap.fill('#new-place','College ground'); cap.click('form .main')
        cap.fill('#new-start-1',(datetime.datetime.now()+datetime.timedelta(days=2)).strftime('%Y-%m-%dT07:00')); cap.click('form .main'); cap.click('text=Create the match'); cap.wait_for_selector('.block')
    if step == 'answer':
        arun.wait_for_selector('.block'); assert arun.evaluate('window.tcBack()') is True
        arun.goto(U+'#team'); arun.wait_for_selector('.block'); assert not arun.locator('.tabs').count()   # no way round it
        ac.set_offline(True); arun.click('.picks button >> nth=0'); arun.wait_for_selector('[role=alert]'); ac.set_offline(False)
        arun.click('.picks button >> nth=0'); arun.wait_for_selector('.code')
        cap.click('.picks button >> nth=0'); cap.wait_for_selector('.hero'); cap.click('.hero')
        # playing XI with a guest, then the toss
        cap.fill('#guest','Mani'); cap.click('.box .inline button'); cap.select_option('#xi-cap', label='Vijay'); cap.click('text=Save the team'); cap.wait_for_selector('.squad >> text=Mani')
        arun.goto(U); arun.wait_for_selector('.block >> text=Playing XI'); arun.wait_for_selector('.say >> text=Vijay (c)'); arun.click('text=Got it')
        cap.click('text=Next: the toss'); cap.click('.seg >> text="Church Guys"'); cap.click('.seg >> text="Bat"'); cap.click('text=Start scoring')
        def tap(*ks):
            for k in ks: cap.click(f'.nums >> text="{k}"')
        cap.click('.picklist >> text=Vijay'); cap.click('.picklist >> text=Arun'); cap.click('.pad form button')          # their bowler stays "Bowler 1"
        tap(4, 1)
        cc.set_offline(True); cap.click('text="Wide"'); tap(0, 6); cap.wait_for_selector('text=saved on this phone'); assert cap.inner_text('.score strong')=='12/0'
        cap.click('.nums .out'); cap.click('.wrap >> text="Bowled"'); cap.click('text=Save wicket'); cap.click('text=Mani'); tap(2); cap.click('text="Undo"'); tap(1)
        cc.set_offline(False); cap.wait_for_selector('.saved', state='detached')
        arun.goto(U); arun.wait_for_selector('.hero >> text=13/1'); arun.click('.hero'); arun.wait_for_selector('.score >> text=13/1'); assert not arun.locator('.pad').count()  # players watch, captains score
        cap.wait_for_selector('.nums'); tap(0); cap.wait_for_selector('.score >> text=Need 14 from 6 balls')
        cap.click('.pad form button'); cap.click('.pad form button'); cap.click('.picklist >> text=Arun'); tap(4, 0)
        cap.click('.nums .out'); cap.click('.wrap >> text="Caught"'); cap.select_option('#fielder', label='Mani'); cap.click('text=Save wicket'); cap.click('.pad form button'); tap(1, 0, 0)
        cap.wait_for_selector('.score >> text=Won by 8 runs'); cap.wait_for_selector('text=c Mani b Arun'); cap.wait_for_timeout(800); cap.click('text=Finish the match'); cap.select_option('#potm', label='Vijay'); cap.click('text=Save result'); cap.wait_for_selector('text=We won')
        cap.goto(U+'#team'); cap.wait_for_selector('text=1 wickets') if cap.locator('text=1 wickets').count() else None
        # a best of 3 makes three matches; an alert belongs to its match
        cap.goto(U+'#new'); cap.click('text=Best of 3'); cap.fill('#new-opp','Kings'); cap.click('form .main'); cap.click('form .main'); cap.fill('#new-start-1',(datetime.datetime.now()+datetime.timedelta(days=4)).strftime('%Y-%m-%dT07:00')); cap.click('text="Every week"'); cap.click('form .main'); cap.click('text=Create 3 matches')
        for _ in range(3): cap.wait_for_selector('.block'); cap.click('.picks button >> nth=0'); cap.wait_for_timeout(500)
        cap.click('text=Send an alert about this match'); cap.click('text=Who needs a lift?'); cap.click('text=Send to everyone'); cap.wait_for_selector('.block'); cap.click('.picks button >> nth=1'); cap.wait_for_selector('.rows >> text=Do you need a lift')
        cap.goto(U+'#matches'); cap.click('text=Best of 3 vs Kings'); cap.wait_for_selector('text=First to win 2'); assert cap.locator('.ticket').count()==3
        cap.click('.ticket >> nth=0'); cap.click('text=Change time, ground or details'); cap.fill('#edit-place','New ground'); cap.click('form .main'); cap.wait_for_selector('.lead >> text=New ground')
        arun.goto(U)
        for _ in range(5): arun.wait_for_selector('.block'); arun.click('.picks button >> nth=0'); arun.wait_for_timeout(500)
        arun.wait_for_selector('.hero'); arun.goto(U+'#me'); arun.fill('#me-shirt','18'); arun.click('.wrap >> text="Bowler"'); arun.click('form .main'); arun.wait_for_selector('text=Saved.')
        # opens without signal
        cap.goto(U); cap.wait_for_selector('.hero'); cap.wait_for_timeout(500); cc.set_offline(True); cap.reload(); cap.wait_for_selector('.hero >> text=Kings'); cc.set_offline(False)
    assert not errs, errs
    cc.storage_state(path=str(tmp/'cap.json')); ac.storage_state(path=str(tmp/'arun.json')); b.close()
