# Put TAKHT-E-KHYBER online for free (Vercel + Upstash)

You need: a free GitHub account, a free Vercel account and a free Upstash database. None of them should ask for
a credit card for the free plans. **If any step asks for a card, stop and tell me.**

Your friends need nothing: they just open the link you send.

## 1. Put the project on GitHub (no installs needed)

1. Unzip `takht-e-khyber-project.zip` on your computer. You get a folder called `takht-e-khyber`.
2. Go to https://github.com and sign up (free). Click **+ → New repository**. Name it `takht-e-khyber`, keep it
   **Private** if you like, and click **Create repository**.
3. On the new repository page click **uploading an existing file**.
4. Open the unzipped `takht-e-khyber` folder, select **everything inside it** and drag it into the GitHub page.
   GitHub accepts up to 100 files per upload. If it refuses, upload the `src` folder on its own first, then the
   other files. Click **Commit changes**.
   (You can skip any `node_modules`, `dist` or `server-dist` folder if you have one. The folder `api` with the
   file `room.js` **must** be uploaded.)

## 2. Create the website on Vercel

1. Go to https://vercel.com and **Sign Up** with your GitHub account. Choose the free **Hobby** plan.
2. Click **Add New → Project**, pick the `takht-e-khyber` repository and click **Import**.
3. Leave the settings as they are (it detects Vite) and click **Deploy**. Wait for the confetti.
4. Open the address Vercel shows (like `takht-e-khyber-abc.vercel.app`). The game works now, and **Classic, Freestyle,
   Sandbox and Play the computer already work**. Online play will say it is not set up yet. That is step 3.

## 3. Add the free database

1. In your Vercel project open the **Storage** tab, click **Create Database** and choose **Upstash (Redis)**.
   Pick the **Free** plan, any region near you, and finish creating it.
2. When it asks, **connect it to your project** for all environments. Vercel adds the settings by itself.
3. Open the **Deployments** tab, click the three dots on the latest deployment and choose **Redeploy**.

If you can't find the Vercel Storage option, create the database on https://upstash.com instead (**Create
Database → Redis → Free**), copy its **REST URL** and **REST Token**, then in Vercel open **Settings →
Environment Variables** and add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Redeploy afterwards.

## 4. Check that it works

Open `https://YOUR-SITE.vercel.app/api/room`. You should see something like:

    {"ok":true,"storage":"upstash","ready":true}

If it says `"storage":"missing"`, the database is not connected yet (repeat step 3).

## 5. Play

1. On your site open the menu → **Play online**.
2. Pick your colour and a clock (untimed, 5, 10, 15 or 30 minutes each) and press **Create game**.
3. Press **Copy invite link** and send it to a friend. They open it and are in the game.
4. If someone's phone loses signal, they open the same link again and sit back in their seat.

## Good to know

- Rooms disappear on their own after 6 hours of nobody playing.
- Free plans have limits. A few friends playing is fine. If you ever see "The server is busy" or errors after a
  lot of play, you may have hit the free limits for the day.
- Whenever you change the game's code, upload the changed files to GitHub and Vercel redeploys by itself.
