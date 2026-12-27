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
        cap.click('text=Start a team'); cap.fill('#join-team','Church Guys'); cap.fill('#join-name','Vijay'); cap.click('form .main'); cap.wait_for_selector('text=Set up your team')
        cap.click('.top a'); code = cap.inner_text('.code strong')
        arun.fill('#join-code','NOPE123'); arun.fill('#join-name','Arun'); arun.click('form .main'); arun.wait_for_selector('text=That team code is not right')
        arun.fill('#join-code',code.lower()); arun.click('form .main'); arun.wait_for_selector('text=No match planned'); arun.click('.setup button'); arun.wait_for_selector('.setup', state='detached'); arun.wait_for_timeout(500); assert not arun.locator('.tabs .ask').count()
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
        cap.click('text=Next: the toss'); cap.click('.seg >> text="Church Guys"'); cap.click('.seg >> text="Bat"'); cap.click('text=Next: the score'); cap.click('text=Ball by ball')
        def tap(*ks):
            for k in ks: cap.click(f'.nums >> text="{k}"')
        cap.click('.picklist >> text=Vijay'); cap.click('.picklist >> text=Arun'); cap.click('.pad form button')          # their bowler stays "Bowler 1"
        tap(4, 1)
        cc.set_offline(True); cap.click('text="Wide"'); tap(0, 6); cap.wait_for_selector('text=saved on this phone'); assert cap.inner_text('.score strong')=='12/0'
        cap.click('.nums .out'); cap.click('.wrap >> text="Bowled"'); cap.click('text=Save wicket'); cap.click('text=Mani'); tap(2); cap.click('text="Undo"'); tap(1)
        cc.set_offline(False); cap.wait_for_selector('.saved', state='detached')
        arun.goto(U); arun.wait_for_selector('.hero >> text=13/1'); arun.click('.hero'); arun.wait_for_selector('.score >> text=13/1'); assert not arun.locator('.pad').count()  # players watch, captains score
        cap.wait_for_selector('.nums'); tap(0); cap.wait_for_selector('.score >> text=Need 14 from 6 balls')
        cap.click('text=Ball by ball'); cap.click('.pad form button'); cap.click('.pad form button'); cap.click('.picklist >> text=Arun'); tap(4, 0)
        cap.click('.nums .out'); cap.click('.wrap >> text="Caught"'); cap.select_option('#fielder', label='Mani'); cap.click('text=Save wicket'); cap.click('.pad form button'); tap(1, 0, 0)
        cap.wait_for_selector('.score >> text=Won by 8 runs'); cap.wait_for_selector('text=c Mani b Arun'); cap.wait_for_timeout(800); cap.click('text=Announce the winner'); cap.select_option('#potm', label='Vijay'); cap.click('text=Announce the result'); cap.wait_for_selector('text=We won')
        cap.goto(U+'#team'); cap.wait_for_selector('.roster >> text=1 wicket')
        arun.goto(U); arun.wait_for_selector('.block >> text=We won! Match vs Royals'); arun.click('text=Got it')
        # a best of 3 makes three matches; an alert belongs to its match
        cap.goto(U+'#new'); cap.click('text=Best of 3'); cap.fill('#new-opp','Kings'); cap.click('form .main'); cap.click('form .main'); cap.fill('#new-start-1',(datetime.datetime.now()+datetime.timedelta(days=4)).strftime('%Y-%m-%dT07:00')); cap.click('text="Every week"'); cap.click('form .main'); cap.click('text=Create 3 matches')
        for _ in range(3): cap.wait_for_selector('.block'); cap.click('.picks button >> nth=0'); cap.wait_for_timeout(500)
        cap.click('text=Send an alert about this match'); cap.click('text=Who needs a lift?'); cap.click('text=Send to everyone'); cap.wait_for_selector('.block'); cap.click('.picks button >> nth=1'); cap.wait_for_selector('.rows >> text=Do you need a lift')
        cap.goto(U+'#matches'); cap.click('text=Best of 3 vs Kings'); cap.wait_for_selector('text=First to win 2'); assert cap.locator('.ticket').count()==3
        cap.click('.ticket >> nth=0'); cap.click('text=Change time, ground or details'); cap.fill('#edit-place','New ground'); cap.click('form .main'); cap.wait_for_selector('.lead >> text=New ground')
        arun.goto(U)
        for _ in range(5): arun.wait_for_selector('.block'); arun.click('.picks button >> nth=0'); arun.wait_for_timeout(500)
        arun.wait_for_selector('.hero'); arun.goto(U+'#me'); arun.fill('#me-shirt','18'); arun.click('.wrap >> text="Bowler"'); arun.click('form .main'); arun.wait_for_selector('text=Saved.')
        # no ball-by-ball: only totals, no playing XI, then a change of mind halfway
        cap.goto(U+'#new'); cap.fill('#new-opp','Stars'); cap.click('form .main'); cap.fill('#new-overs','10'); cap.fill('#new-side','11'); cap.click('form .main'); cap.fill('#new-start-1',(datetime.datetime.now()+datetime.timedelta(days=1)).strftime('%Y-%m-%dT07:00')); cap.click('form .main'); cap.uncheck('#new-ask'); cap.click('text=Create the match')
        cap.click('.flow button >> nth=2'); cap.click('.seg >> text="Stars"'); cap.click('.seg >> text="Bat"'); cap.click('text=Next: the score'); cap.click('text=Enter the total')
        cap.fill('#tot-r','80'); cap.fill('#tot-w','11'); cap.click('text=Save the total'); cap.wait_for_selector('text=wickets go from 0 to 10'); cap.fill('#tot-w','7'); cap.click('text=Save the total'); cap.wait_for_selector('.score >> text=Need 81 from 60 balls')
        cap.click('text=Change the first innings total'); cap.click('text=Enter the total'); cap.fill('#tot-r','85'); cap.fill('#tot-w','7'); cap.click('text=Save the total'); cap.wait_for_selector('.score >> text=Need 86')
        cap.click('text=Enter the total'); cap.fill('#tot-r','86'); cap.fill('#tot-w','3'); cap.fill('#tot-o','9'); cap.select_option('#tot-b','4'); cap.click('text=Save the total'); cap.wait_for_selector('.score >> text=Won by 7 wickets'); cap.click('text=Announce the winner'); cap.uncheck('#res-tell'); cap.click('text=Save the result'); cap.wait_for_selector('text=We won')
        # roles: Arun becomes a scorer and sees the toss, but cannot create matches
        cap.goto(U+'#team'); cap.click('.roster summary'); cap.click('.roster .seg >> text="Scorer"'); cap.wait_for_selector('text=Arun is now a scorer'); arun.goto(U+'#me'); arun.wait_for_selector('.top >> text=Scorer'); assert not arun.locator('.tabs .ask').count(); arun.goto(U+'#team'); assert not arun.locator('.roster summary').count()
        cap.click('.top a[href="#team-edit"]'); cap.fill('#team-name','Church Guys XI'); cap.fill('#team-town','Chengalpattu'); cap.click('form .main'); cap.wait_for_selector('.top >> text=Church Guys XI')
        # a second team asks to join the app
        nc, neo = phone('neo'); neo.click('text=Start a team'); neo.fill('#join-team','Lions'); neo.fill('#join-name','Neo'); neo.fill('#join-contact','98400'); neo.click('form .main'); neo.wait_for_selector('text=Waiting for approval')
        cap.goto(U); cap.click('text=1 new team is waiting'); cap.wait_for_selector('text=Contact: 98400'); cap.click('text=Turn down'); cap.fill('article input','Which league?'); cap.click('text=Turn it down'); cap.wait_for_selector('text=No team is waiting')
        neo.reload(); neo.wait_for_selector('text=Which league?'); neo.click('text=Start again'); neo.click('text=Start a team'); neo.fill('#join-team','Lions'); neo.fill('#join-name','Neo'); neo.click('form .main'); neo.wait_for_selector('text=Waiting for approval')
        cap.reload(); cap.click('text=Approve, with Neo as admin'); cap.wait_for_selector('.roster >> text=Lions'); neo.wait_for_selector('text=Set up your team', timeout=25000); assert not neo.locator('text=App admin').count(); neo.goto(U+'#app'); neo.wait_for_selector('.hero'); assert not neo.locator('text=Waiting for approval').count(); nc.close()
        # the admin sees who has alerts off, and an old copy hears about the new version
        cap.goto(U+'#team'); cap.wait_for_selector('.roster >> text=Alerts off'); cap.goto(U+'#matches'); cap.wait_for_selector('.leaders >> text=Most runs')
        arun.goto(U); arun.wait_for_selector('text=A new version is ready')
        # Arun moves to a new phone; the old one is out
        arun.goto(U+'#me'); arun.click('text="Get a code"'); mv = arun.inner_text('.move strong')
        xc, new = phone('new'); new.click('text=I changed my phone'); new.fill('#move-code','WRONG-CODE'); new.click('form .main'); new.wait_for_selector('text=wrong or too old'); new.fill('#move-code',mv.lower()); new.click('form .main'); new.wait_for_selector('.hero'); new.goto(U+'#me'); new.wait_for_selector('.top >> text=Scorer'); assert new.input_value('#me-shirt')=='18'
        arun.goto(U); arun.reload(); arun.wait_for_selector('text=I changed my phone')
        # with the app open: an update plays the soft sound, a question plays the horn
        new.add_init_script('window.heard=[]; const st=AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start=function(...a){heard.push(this.buffer.duration<2?"soft":"horn"); return st.apply(this,a)}')
        new.goto(U+'#me'); new.reload(); new.wait_for_selector('#me-shirt'); new.click('.top'); new.wait_for_timeout(1000)
        new.click('text=Test the soft sound'); new.click('text=Test the horn'); assert new.evaluate('heard')==['soft','horn'], new.evaluate('heard'); new.click('text=Stop the horn')
        for kind, title, sound in (('Update','Nets at 5','soft'),('Question','Lunch after?','horn')):
            cap.goto(U+'#alert'); cap.click(f'.kinds >> text="{kind}"'); cap.fill('#ask-title',title); cap.click('text=Send to everyone')
            if sound=='horn': cap.wait_for_selector(f'.block >> text={title}'); cap.click('.picks button >> nth=0')   # the sender of an update is not asked
            cap.wait_for_selector('.hero'); new.wait_for_selector(f'.block >> text={title}', timeout=40000); new.wait_for_timeout(300); assert new.evaluate('heard')[-1]==sound, (kind, new.evaluate('heard'))
            new.evaluate('heard.push("-")'); new.click('.picks button >> nth=0'); new.wait_for_selector('.block', state='detached')
        # a match in two steps, a reason for Out, the captain's next step, and who has paid
        cap.goto(U+'#plus'); opp = cap.inner_text('.choices a >> nth=1 >> b')[5:-6]; cap.click('.choices a >> nth=1'); cap.wait_for_selector('text=3 of 4'); cap.click('.quick button >> nth=0'); cap.click('form .main'); cap.click('text=Create the match'); cap.wait_for_selector('.block'); cap.click('.picks button >> nth=0'); cap.wait_for_selector('.block', state='detached')
        new.wait_for_selector('.block', timeout=40000); new.click('.picks button >> nth=1'); new.wait_for_selector("text=What's keeping you away?"); new.click('text=Out of town'); new.wait_for_selector('.why', state='detached')
        cap.goto(U); cap.reload(); cap.wait_for_selector('.todo >> text=Next step'); cap.click('.todo .main'); cap.wait_for_selector('.flow [aria-current]')
        cap.goto(U+'#matches'); cap.reload(); cap.click(f'.ticket >> text=vs {opp} >> nth=0'); cap.click('.flow button >> nth=1'); cap.wait_for_selector('text=Said Out: Out of town', state='attached')
        cap.goto(U+'#alert'); cap.click('.kinds >> text="Collection"'); cap.fill('#ask-title','Balls: ₹200 each'); cap.click('text=Send to everyone'); cap.wait_for_selector('.block >> text=Balls'); cap.click('.picks button >> nth=0'); cap.wait_for_selector('.block', state='detached')
        new.wait_for_selector('.block >> text=Balls', timeout=40000); new.click('.picks button >> nth=0'); new.wait_for_selector('.block', state='detached')
        new.goto(U); new.reload(); new.wait_for_selector('.last5'); new.wait_for_selector('.season'); assert not new.locator('.row >> text=Balls').count(); new.wait_for_selector('.tabs .dot'); new.click('.tabs >> text=Alerts'); new.wait_for_selector('.row >> text=Balls'); new.click('.tabs >> text=Home'); new.wait_for_selector('.mates'); assert not new.locator('.tabs .dot').count()
        cap.goto(U+'#alerts'); cap.reload(); cap.click('.row >> text=Balls'); cap.wait_for_selector('.paid >> text=of ₹400 collected'); cap.click('.paid li button >> nth=0'); cap.wait_for_selector('.paid h3 >> text=₹200'); cap.wait_for_selector('.paid [aria-pressed=true]')
        # one person can be the admin and the captain
        cap.goto(U+'#team'); cap.select_option('#team-cap', label='Vijay (admin)'); cap.wait_for_selector('text=Vijay is the captain now'); cap.goto(U+'#me'); cap.wait_for_selector('.top >> text=Admin and captain'); assert cap.locator('.tabs .ask').count()
        # an alert and a match can be deleted for good
        cap.goto(U+'#alerts'); cap.click('.row >> text=Balls'); cap.click('text=Delete this alert'); cap.click('text=Yes, delete it'); cap.wait_for_selector('h1 >> text=Alerts'); cap.wait_for_selector('.row >> text=Balls', state='detached')
        cap.goto(U+'#matches'); n = cap.locator('.ticket').count(); cap.click('.ticket >> nth=-1'); cap.click('text=Delete this match'); cap.click('text=Yes, delete it'); cap.wait_for_selector('h1 >> text=Matches'); cap.wait_for_timeout(500); assert cap.locator('.ticket').count() == n-1
        # opens without signal
        cap.goto(U); cap.wait_for_selector('.hero'); cap.wait_for_timeout(500); cc.set_offline(True); cap.reload(); cap.wait_for_selector('.hero'); cc.set_offline(False)
    if step == 'messy':
        import urllib.request
        def sql(q): urllib.request.urlopen(urllib.request.Request(U+'test-sql', data=q.encode(), method='POST')).read()
        def fresh(g, at=''): g.goto('about:blank'); g.goto(U+at)
        # an empty team: every page opens
        cap.click('text=Start a team'); cap.fill('#join-team','Church Guys'); cap.fill('#join-name','Gokul'); cap.click('form .main'); cap.wait_for_selector('text=Set up your team')
        for h, t in (('','No match planned'),('matches','No match planned yet'),('alerts','No alerts yet'),('team','1 player'),('me','Admin'),('plus','Create a match'),('new-again','What are you playing?'),('new','What are you playing?')): fresh(cap,'#'+h); cap.wait_for_selector(f'text={t}')
        fresh(cap,'#team'); code = cap.inner_text('.code strong')
        bc, bala = phone('bala'); jc, john = phone('john')
        for g, n in ((arun,'Arun'),(bala,'Bala'),(john,'John')): g.fill('#join-code',code); g.fill('#join-name',n); g.click('form .main'); g.wait_for_selector('.tabs')
        # a new captain gets the + button without doing anything
        fresh(cap,'#team'); cap.select_option('#team-cap', label='John'); cap.wait_for_selector('text=John is the captain now'); john.wait_for_selector('.tabs .ask', timeout=40000)
        cap.select_option('#team-cap', label='Gokul (admin)'); cap.wait_for_selector('text=Gokul is the captain now'); john.wait_for_selector('.tabs .ask', state='detached', timeout=40000)
        # John becomes a scorer; a match in two hours, two a side
        cap.click('.roster summary >> text=John'); cap.click('.roster details[open] .seg >> text="Scorer"'); cap.wait_for_selector('text=John is now a scorer')
        def make(opp, hours):
            fresh(cap,'#new'); cap.fill('#new-opp',opp); cap.click('form .main'); cap.fill('#new-overs','2'); cap.fill('#new-side','2'); cap.click('form .main')
            cap.fill('#new-start-1',(datetime.datetime.now()+datetime.timedelta(hours=hours)).strftime('%Y-%m-%dT%H:%M')); cap.click('form .main'); cap.click('text=Create the match'); cap.wait_for_selector('.block')
        make('Kings',2)
        cap.dblclick('.picks button >> nth=0'); cap.wait_for_selector('.block', state='detached'); fresh(cap); cap.wait_for_selector('.todo >> text=3 players have not answered')
        arun.wait_for_selector('.block', timeout=40000); arun.click('.picks button >> nth=0'); arun.wait_for_selector('.hero')
        fresh(cap); cap.wait_for_selector('.todo >> text=Pick your playing XI'); cap.click('.todo .main'); cap.wait_for_selector('text=Pick the playing XI'); cap.click('text=Save the team'); cap.wait_for_selector('.squad')
        fresh(cap); cap.wait_for_selector('.todo >> text=Time for the toss')
        # Arun drops out after the team is picked
        arun.wait_for_selector('.block', timeout=40000); arun.click('text=Got it'); arun.wait_for_selector('.hero'); arun.click('.hero'); arun.click('.flow button >> nth=0'); arun.click('.seg.answer >> text="Out"'); arun.wait_for_selector('text=Answer changed')
        fresh(cap); cap.wait_for_selector('.todo >> text=Arun dropped out'); cap.click('.todo .main'); cap.wait_for_selector('text=Dropped out'); cap.click('text=Change the team'); cap.wait_for_selector('text=Arun dropped out and is no longer picked'); cap.wait_for_selector('text=1 of 2 picked'); assert cap.locator('.eleven i').count() in (0, 2)
        # Bala and John still have to answer; John says Out and closes the app at the reason: the answer is kept
        john.wait_for_selector('.block', timeout=40000)
        while john.locator('text=Got it').count(): john.click('text=Got it'); john.wait_for_timeout(700)
        john.click('.picks button >> nth=1'); john.wait_for_selector("text=What's keeping you away?"); fresh(john); john.wait_for_timeout(1000)
        while john.locator('text=Got it').count(): john.click('text=Got it'); john.wait_for_timeout(700)
        john.wait_for_selector('.hero >> text=You: Out')
        # an alert is deleted while a player looks at it
        fresh(cap,'#alert'); cap.fill('#ask-title','Wrong message'); cap.click('text=Send to everyone'); arun.wait_for_selector('.block >> text=Wrong message', timeout=40000)
        fresh(cap,'#alerts'); cap.click('.row >> text=Wrong message'); cap.click('text=Delete this alert'); cap.click('text=Yes, delete it'); cap.wait_for_selector('h1 >> text=Alerts')
        if arun.locator('.block').count():
            arun.click('text=Got it'); arun.wait_for_timeout(1500)
        arun.wait_for_selector('.tabs', timeout=40000)
        # the start time passes, then a scorer opens the app during the match
        sql("update public.matches set starts_at = now() - interval '30 minutes'; update public.questions set closes_at = now() - interval '30 minutes' where kind = 'match'")
        fresh(cap); cap.wait_for_selector('.hero'); cap.wait_for_selector('.todo >> text=Arun dropped out'); fresh(john); john.wait_for_selector('.todo >> text=Time for the toss'); john.click('.todo .main'); john.click('.seg >> text="Kings"'); john.click('.seg >> text="Bowl"'); john.click('text=Next: the score'); john.click('text=Enter the total')
        john.fill('#tot-r','10'); john.fill('#tot-w','1'); john.click('text=Save the total'); john.wait_for_selector('.score'); fresh(john); john.wait_for_selector('.todo >> text=The match is on'); john.wait_for_selector('.hero >> text=Live'); fresh(bala)
        while bala.locator('.block').count(): bala.click('.picks button >> nth=0'); bala.wait_for_timeout(700)
        assert not bala.locator('.todo').count()
        # nobody entered the result: the captain is reminded the day after, and can finish it
        make('Lions',30); cap.click('.picks button >> nth=0'); cap.wait_for_selector('.block', state='detached'); sql("update public.matches set starts_at = now() - case opponent when 'Lions' then interval '20 hours' else interval '44 hours' end; update public.members set joined_at = now() - interval '9 days'"); fresh(cap)
        cap.wait_for_selector('text=How did it go?'); assert cap.locator('text=How did it go?').count() == 2; cap.click('text=Add the result of Match vs Lions'); cap.click('.flow button >> nth=4'); cap.click('.seg >> text="Won"'); cap.click('text=Announce the result'); cap.wait_for_selector('.final >> text=We won')
        fresh(cap); cap.wait_for_selector('.last5 >> text=W'); cap.wait_for_selector('text=Said In'); assert cap.locator('text=100%').count()   # totals only: no "0 runs"
        # play again knows the last opponent; a match can be removed while someone is on its page
        fresh(cap,'#plus'); cap.click('text=Play Lions again'); cap.click('.quick button >> nth=1'); cap.click('form .main'); cap.click('text=Create the match'); cap.wait_for_selector('.block'); cap.click('.picks button >> nth=0'); cap.wait_for_selector('.block', state='detached')
        fresh(bala)
        for _ in range(6):
            bala.wait_for_timeout(700)
            if bala.locator('.block').count(): bala.click('.picks button >> nth=0')
        bala.click('.hero'); bala.wait_for_selector('.flow'); fresh(cap); cap.click('.hero'); cap.click('text=Delete this match'); cap.click('text=Yes, delete it'); cap.wait_for_selector('h1 >> text=Matches'); bala.wait_for_selector('.flow', state='detached', timeout=40000); bala.wait_for_selector('.tabs')
        # removed from the team while the app is open
        fresh(cap,'#team'); cap.click('.roster summary >> text=Bala'); cap.click('.roster details[open] >> text=Remove from the team'); cap.click('text=Remove Bala'); bala.wait_for_selector('#join-code', timeout=40000)
        # leaving: the only admin cannot, a player can
        fresh(cap,'#me'); cap.click('text=Leave the team'); cap.click('text=Yes, leave the team'); cap.wait_for_selector('text=You are the only admin'); fresh(john)
        while john.locator('.block').count(): john.click('.picks button >> nth=0'); john.wait_for_timeout(700)
        fresh(john,'#me'); john.click('text=Leave the team'); john.click('text=Yes, leave the team'); john.wait_for_selector('#join-code')
    assert not errs, errs
    cc.storage_state(path=str(tmp/'cap.json')); ac.storage_state(path=str(tmp/'arun.json')); b.close()
