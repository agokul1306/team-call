# Set up the Church Guys app

You need free accounts on **GitHub**, **Supabase** and **Firebase**, plus the `team-call-private-keys` file. Do the steps in order.

## 1. Database (Supabase)
1. Go to supabase.com, create a project and choose the Mumbai region.
2. Open **SQL Editor**, paste all of `supabase/schema.sql` and press Run.
3. Under **Authentication > Sign In / Providers**, turn on **Anonymous sign-ins**. Players then join with a team code and need no password.

## 2. Android alerts (Firebase)
1. Go to console.firebase.google.com and create a project. You don't need Analytics.
2. Add an **Android app** with the package name `in.teamcall.app`. Download `google-services.json`.
3. Under **Project settings > Service accounts**, press **Generate new private key**. This file is secret.

## 3. Notification sender (Supabase)
1. Open **Edge Functions** and create a function in the dashboard editor. Name it `notify`.
2. Paste in `supabase/functions/notify/index.ts` and deploy.
3. In the function's settings, turn **off** "Verify JWT". The function takes no input and only sends questions that are due.
4. Under **Edge Functions > Secrets**, add:
   - `VAPID_PUBLIC` and `VAPID_PRIVATE`: from your private keys file
   - `VAPID_SUBJECT`: `mailto:` followed by your email address
   - `FCM_SERVICE_ACCOUNT`: the full text of the secret file from step 2.3
5. In `supabase/reminders.sql`, replace `YOUR-PROJECT` with your project id. Run it in the SQL Editor.

## 4. Build the app (GitHub)
1. Fill in `src/config.ts`:
   - `SUPABASE_URL` and `SUPABASE_KEY` (the *publishable* key): from your Supabase project's API settings
   - `VAPID_PUBLIC`: from your private keys file
   - `APK_URL`: put in your GitHub user name
2. Create a **public** GitHub repository called `team-call`. Free GitHub Pages needs a public repository.
3. Under **Settings > Pages**, set the source to **GitHub Actions**.
4. Under **Settings > Secrets and variables > Actions**, add:
   - `KEYSTORE_BASE64` and `KEYSTORE_PASSWORD`: from your private keys file
   - `GOOGLE_SERVICES_JSON`: the full text of `google-services.json`
5. Upload the code:
   ```
   git init -b main && git add . && git commit -m "Church Guys"
   git remote add origin https://github.com/YOU/team-call.git
   git push -u origin main
   ```
6. Open the **Actions** tab and wait for both jobs to turn green. The APK is then under **Releases**, and the iPhone version is at `https://YOU.github.io/team-call/`.

## 5. Start your team
1. Install the app on your own phone and choose **Start a team**. The first person to do this becomes the **app admin** and the admin of that team.
2. Follow the "Set up your team" list on Home: details, invite, captain, up to two scorers, first match.
3. New teams send a request. Approve them under **Me > App admin**.

| Role | Can do |
|---|---|
| App admin | Approve new teams, give any team another admin |
| Admin | Team details, members and roles, and everything a captain can do |
| Captain | Create matches and alerts, playing XI, toss, score, result |
| Scorer (two) | Toss, score, result |
| Player | Answer, follow the score |

If the app admin loses their phone: join a team from the new phone, then run this in the Supabase SQL Editor with your name in it:
`insert into public.super_admins (user_id) select user_id from public.members where name = 'YOUR NAME' order by joined_at desc limit 1;`

**Android players:** open the APK link, allow the install, join with the code, then tap Allow for each item in the yellow box.
- If "Appear on top" is greyed out: long-press the app icon > App info > the three-dot menu > **Allow restricted settings**. Then try again.
- On Xiaomi, Vivo, Oppo and Realme, also turn on **Autostart** in the app's settings. Without it, the phone may stop alerts.

**iPhone players (iOS 16.4 or newer):** open the web link in Safari, tap **Share > Add to Home Screen**, open Church Guys from the Home Screen, join with the code and allow notifications.

## Good to know
- A player can still leave the app by pressing Home. No normal app can prevent that. The question is there again when they come back.
- Scoring keeps working without signal. Balls are saved on the scorer's phone and sent when signal returns. Use one scorer at a time.
- When a player changes from In to Out, the admin and the captain get a notification.
- Reminders pause from 10 pm to 7 am India time. New questions go out at any hour.
- Match answers are visible to the whole team. Collection answers are visible only to the admin and the captain.
- Supabase can pause a free project that isn't used. If the app stops loading, open the Supabase dashboard and press Restore.
- Android is bringing in developer checks for apps installed outside the Play Store, worldwide from 2027. Google offers a free "limited distribution" account for up to 20 devices: https://developer.android.com/developer-verification
- To change the app, edit the code and push. Players then install the new APK over the old one.

## For developers
- `npm install`, then `npm run dev` runs the app, and `npm run demo` builds the offline demo.
- `npm test` checks the database rules. `test/e2e.mjs` runs two phones end to end; its first lines say what it needs.
