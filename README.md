# mindGigs

Marketplace where experts sell 1-on-1 video sessions, subscriptions, digital
products and books, and anyone can book or buy them. Live at
[www.mindgigs.com](https://www.mindgigs.com).

React + Vite frontend, Firebase (Auth, Firestore, Storage, Cloud Functions on
Node 24), Stripe for money, Google Calendar/Meet for the actual calls. The
frontend is hosted on SiteGround, not Firebase Hosting — see *Deploying* below,
because that trips people up.

## One account

There is one kind of account. Everyone can browse, book, buy and refer from the
moment they sign up. Selling is something you switch on from inside the
dashboard ("Start selling") by filling in an expert profile — same account, no
second login, no role picker anywhere. The dashboard shows a buying half to
everyone and adds the selling half once the account has a seller profile.

Admin is the one exception: a single admin account, provisioned by hand
(`scripts/createAdmin.js`), with its own dashboard.

On the user doc that looks like:

| field | meaning |
|---|---|
| `role` | `'client'` \| `'expert'` \| `'admin'`. Frozen at signup. Only `'admin'` gates anything now. |
| `isExpert` | The seller gate — has a profile, is publicly listed, handle works as a coupon. |
| `onboardingComplete` | The expert wizard finished. Don't gate selling on this — plenty of experts built their profile from the dashboard and never ran the wizard. |
| `handle` | Public URL slug (`mindgigs.com/{handle}`). Claimed through `handles/{handle}`, never written directly. |
| `couponCode` | Every account's referral code. An expert's handle is also a valid code. |
| `verified` | Blue tick. Manual, set by admin. Gates the blog. |

How we got here is written up in `singleuserchanges.md` (the July merge of the
old expert/client/affiliate accounts) and `docs-vault/Unified Account.md` (the
August pass that removed the last role question and the mode toggle).

## Running it

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # -> dist/
```

You need a `.env` with the Firebase web config and the functions base URL:

```
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=mindgigs-62f27
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_MEASUREMENT_ID=
VITE_FUNCTIONS_URL=https://us-central1-mindgigs-62f27.cloudfunctions.net
```

Cloud Functions live in `functions/` with their own `package.json`. Secrets are
set with `firebase functions:secrets:set` (Stripe keys, the Google service
account, Gmail sender, Resend key, `CLIENT_URL`) — the list is in
`docs-vault/Firebase Backend.md`.

### Tests

```bash
npm run test:richtext     # the offer/bio formatting syntax
npm run test:newsletter   # block renderer, incl. that functions/ copy is in sync
npm run test:blog         # blog renderer + SEO metadata + crawler response
npm run test:referral     # who gets credited at signup
npm run test:timezone
npm run test:rules        # needs the Firestore emulator (JDK 21)
```

They're plain Node scripts, no test runner. `test:newsletter` and `test:blog`
fail if `functions/newsletterRenderer.js` or `functions/blogRenderer.js` are
stale — those files are generated from `src/utils/` by
`npm run sync:newsletter`, so what the dashboard previews is byte-for-byte what
the mailer sends and what a crawler is served.

## Layout of the code

```
src/
  App.jsx                    router (custom, pushState-based — no react-router),
                             vanity-URL resolution, SEO tags, post-login redirect
  context/AuthContext.jsx    signup/login/Google, the user doc, isExpert, impersonation
  components/
    pages/                   public pages: landing, directory, profile, book, blog,
                             booking flow, login, signup, the expert wizard
    dashboards/
      Dashboard.jsx          the one dashboard — nav groups, embedded activation
      Settings.jsx           tabbed settings (General / Expert Profile / Notifications / Billing)
      client/                buying-side sections
      expert/sections/       selling-side sections (offers, bookings, newsletter, blog, …)
      sections/              shared: Affiliate
      admin/                 admin dashboard
    common/                  DashShell, ProfileMenu, modals, small widgets
  services/                  one file per Firestore/Function concern
  utils/                     currency, price parsing, rich text, renderers, seo, slug
  hooks/
  styles/                    plain CSS, five files, tokens in globals.css
functions/index.js           every Cloud Function (Stripe, calendar, newsletter,
                             ogProxy, admin, verification)
scripts/                     migrations, tests, sitemap generator, renderer sync
docs-vault/                  Obsidian notes, one per component/service — kept
                             current as code changes; start at mindGigs.md
```

`docs-vault/` is gitignored and is the real documentation. If you change how
something works, update its note in the same change.

## URLs

Vanity URLs are resolved client-side in `App.jsx`:

```
/{handle}                 expert profile
/{handle}/{book-slug}     one book
/{handle}/blog            expert's blog index
/{handle}/blog/{slug}     one post
/experts                  directory
/experts/{category}       directory, filtered
/privacy
```

`blog` is a reserved second segment, so a book titled "Blog" can't be reached at
`/{handle}/blog` — checked, nobody has one. `RESERVED_HANDLES` in
`services/handleService.js` is the list of first segments an expert can't claim.

Every page is served with its content already in the HTML: the `.htaccess`
catch-all goes to `public/api/page.php`, which fills `index.html`'s head and
`#root` from the `prerender` Cloud Function (`src/ssr/prerender.js`) — same HTML
for every visitor, no User-Agent check. `/sitemap.xml` is live too, via
`public/api/sitemap.php`. See `docs-vault/prerender.md`. Social crawlers still
get a redirect to the `ogProxy` function (`public/.htaccess`).

## Money

Stripe Checkout for everything. `stripeWebhook` is the only thing that marks a
booking paid or writes a purchase — the "Book now" click never does. Sellers
get 70%; the rest is split between platform, referrers and coupon owners by
`processCommissionSplit` in `functions/index.js`, and that server copy is the
authoritative one. Payouts are requested from the dashboard and processed by
hand from the admin Transactions page. Prices are stored in the seller's
currency; FX rates for the "≈ £148" hints refresh daily and are never used to
decide a charge.

Referrals: a visitor who lands on an expert's profile or blog, or arrives via
`?ref=CODE`, is attributed to that expert for 30 days and credited at signup.
`services/referralService.js` — and `test:referral` — cover the precedence.

## Deploying

Four independent targets, and this is where things go wrong:

```bash
firebase deploy --only firestore:rules --project mindgigs-62f27
firebase deploy --only firestore:indexes --project mindgigs-62f27
firebase deploy --only storage --project mindgigs-62f27
firebase deploy --only functions --project mindgigs-62f27
```

**The frontend is not on Firebase Hosting.** `firebase deploy --only hosting`
does nothing to the live site. `dist/` goes to SiteGround over FTPS — pushing
to `main` runs `.github/workflows/deploy.yml`, which builds and uploads it, then
checks the live site is actually serving the build it just made.

Pick one path. Uploading `dist/` by hand *as well* is what makes that pipeline
report a mismatch: both write the same `index.html` and the last one wins, and
the FTP action's incremental state file then thinks files are current when
they aren't. If you must upload by hand, make sure `.htaccess` and `api/` come
along — file managers hide dotfiles, and without them the crawler routing above
silently does nothing.

If a change touches checkout, pricing or coupons, ship functions and `dist/`
close together; the old frontend can show a discount the new server rejects.

Full setup from scratch (Stripe webhooks, Google OAuth, calendar delegation) is
in `DEPLOY.md`. Post-deploy checks that have actually mattered — IAM for
impersonation, Cloud Scheduler for FX rates, Stripe Dashboard settings — are in
`docs-vault/Deployment.md`.

## Admin

`scripts/createAdmin.js` provisions the one admin account. Admin can toggle a
profile out of public listing, award/remove the blue tick, and "log in as" any
user (`adminImpersonateUser` mints a custom token; irreversible actions are
blocked while impersonating). There's a manual verification queue — experts
request it from the dashboard, admin approves it.
