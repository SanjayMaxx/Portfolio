# Supabase setup

The old project address does not resolve, so it is probably deleted or paused. The portfolio works without Supabase (it shows the built-in text); only `/admin.html` needs it.

## New project

1. At supabase.com, choose **New project**. Pick any name, a region near India, and a database password (keep it in a password manager; the site never needs it).
2. **Project Settings > API Keys**: copy the Project URL and the **publishable** (anon) key into `site/.env.local`:

       VITE_SUPABASE_URL=https://YOUR-REF.supabase.co
       VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...

   Never put the `service_role` or secret key here.
3. **Authentication > Users > Add user**: Sanjay's email and a password he chooses (10+ characters). Tick **Auto confirm user**. Do not write the password anywhere.
4. **Authentication > Sign In / Providers**: turn **off** "Allow new users to sign up".
5. **Authentication > URL Configuration**: add `http://localhost:5183/admin.html` to Redirect URLs (and later the live `/admin.html` address).
6. **SQL Editor**: paste all of `site/supabase/schema.sql` and run it. If Sanjay's login is not Kamarothusanjay@gmail.com, change that email near the end first. The last result must show one row.
7. Restart `npm run dev`, open `http://localhost:5183/admin.html`, sign in, edit a word, save, and reload the portfolio.

## Changing the sign-in email

Supabase sends confirmation links before the email changes. Its built-in mailer is limited and may refuse addresses that are not members of your Supabase organisation. If the admin page reports that, either:

- add your own mail provider under **Authentication > SMTP Settings** (keeps confirmation on), or
- in the **Email** provider settings, turn off **Confirm email** and **Secure email change**. The change then needs no link. Sign-ups must stay off (step 4).

The admin is tied to the account, not the address, so he stays admin after changing it.

## Check the lock

In a private window the portfolio loads and `/admin.html` asks for a login. A second user that you create for testing sees "No access"; delete it afterwards.

When the site is deployed, set the same two `VITE_` variables on the host.
