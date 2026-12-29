# Put MILA online and call between two phones

Everything here works from a phone browser. It costs nothing. The server holds **fake people only**, so it
needs no SMS, Firebase, Supabase or domain yet.

What you get: one free Oracle Cloud server running the MILA API, database and audio calls, plus an Android
app that connects to it.

## 0. Once, on GitHub (1 minute)

1. Merge the pull request that adds this guide.
2. Open https://github.com/acexlab/mila/settings and set **Default branch** to `main`. The app build in step 3 only
   shows up when the default branch contains it.

## 1. Create an Oracle Cloud account (about 10 minutes)

1. Sign up at https://signup.oraclecloud.com. A bank card is needed to prove who you are; the free server isn't charged.
2. For **Home region** choose **India West (Mumbai)** or **India South (Hyderabad)**. It can't be changed later,
   and the free server only exists there.

## 2. Start the server (about 5 minutes, then a 20-minute wait)

1. Tap this button and sign in:

   [![Deploy to Oracle Cloud](https://oci-resourcemanager-plugin.plugins.oci.oraclecloud.com/latest/deploy-to-oracle-cloud.svg)](https://cloud.oracle.com/resourcemanager/stacks/create?zipUrl=https://github.com/acexlab/mila/raw/main/infra/beta/oracle-stack.zip)

2. Accept the terms, then tap **Next**.
3. Enter a **test sign-in code**: 6 digits you choose. Enter a **first admin website password** too, if you want to
   try the moderators' website (step 5). Tap **Next**.
4. Keep **Run apply** ticked and tap **Create**.
5. When it says *Succeeded*, open **Outputs** (or *Application information*) and copy the **Server address**.
   It looks like `https://api.1-2-3-4.sslip.io`.
6. Wait about 20 minutes, then open the **Health check** link. It is ready when it shows `"status":"ok"`.

**"Out of host capacity"** means Oracle has no free servers at that moment. Open the stack, tap **Edit**, try
availability domain 2 or 3 if your region has them, and tap **Apply** again later. Upgrading the account to
Pay As You Go usually fixes it, and the free allowance stays free. Add a budget alert if you do.

**Private repository?** Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new)
with read-only *Contents* access to `mila` only, and paste it in the **GitHub token** field. The button also can't
read a private repository, so download `infra/beta/oracle-stack.zip` from GitHub and upload it under
**Resource Manager → Stacks → Create stack → My configuration → .Zip file**.

## 3. Build the app for that server (about 20 minutes)

1. Open https://github.com/acexlab/mila/actions/workflows/android-test-apk.yml
2. Tap **Run workflow**, paste the server address, and tap the green **Run workflow** button.
3. When the run is green, open it and download **mila-online-apk** on both phones. Install it as described in
   [test-on-phone.md](test-on-phone.md). Remove an older MILA test app first if Android refuses.

## 4. Make a call

Sign in with the phone number and your 6-digit test code. No SMS arrives.

| Phone number | Who |
| --- | --- |
| `99990 00001` | Nikhil, 27, Kochi. 30 people already liked him |
| `99990 00002` | Anjali, 26, Kochi |
| Any other number | A new account that goes through sign-up |

**With one phone:** tap **Join audio match**. After about 12 seconds one of the built-in bots joins and you hear a steady tone. The call ends after a minute.

**With two phones:** sign in as Nikhil on one and Anjali on the other, and tap **Join audio match** on both within
10 seconds of each other. You are paired with each other, because the bots wait before they step in. Try it once with
both phones on mobile data and Wi-Fi off.

On the Free plan a person has 2 audio matches a day (Nikhil has 30, Anjali 10), and the same two people aren't paired again for 24 hours. For another
two-phone call the same day, use new accounts.

## 5. Try the moderators' website (optional)

1. Open the **Admin website** link from the stack's **Outputs** (the server address followed by `/admin/`).
2. Sign in as `admin` with the password you typed in step 2, and leave the code empty.
3. Add MILA to an authenticator app such as Google Authenticator, type the code it shows, and choose your own password.

A new server makes you the super admin, who adds other staff under **Staff**. On a server from before that existed, run
`pnpm staff role admin super_admin` (see below for how to run it).

To see a case, report someone in the app: the report appears under **Reports**.

## Running the server

Commands need access to the server. Add an SSH key when you create the stack, then connect from
[Oracle Cloud Shell](https://docs.oracle.com/iaas/Content/API/Concepts/cloudshellintro.htm), which works in a browser.

```bash
cd /opt/mila/infra/beta
sudo docker compose stop bots-audio bots-chat        # optional: turn the bots off ("start" brings them back)
sudo docker compose ps                               # what is running
sudo tail -50 /var/log/mila-setup.log                # how the installation went
sudo docker compose run --rm tooling pnpm staff list # who can use the admin website; also: create, role, reset, disable
sudo bash bootstrap.sh                               # update to the newest code; keeps data and secrets
```

## Before real people use it

This setup is for testing. A closed beta with real people also needs a domain, Supabase, Cloudflare R2, Firebase
phone sign-in with App Check, the legal texts reviewed, and moderators. See `docs/plan/TASKS.md`, H04 onwards.
The server refuses to start in production mode with the shared test code.
