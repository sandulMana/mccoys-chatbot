# Approval emails from a Gmail account: setup

When Marketing clicks **Approve**, the store manager who sent the design gets an email
("Approved: <design>") with a button to their Approved Inbox, where they download the PDF.
Emails are sent from a dedicated Gmail account through the Gmail API.

Until the four secrets below are set, approvals work exactly as before and no email is sent.

## 1. Create the Gmail account
Create a new Gmail account just for this, e.g. `mccoys.brandstudio@gmail.com`.
Do every step below while signed in as that account.

## 2. Google Cloud project (one time, ~15 minutes)
1. Go to https://console.cloud.google.com and create a project, e.g. "Brand Studio Email".
2. **APIs & Services → Library**: search **Gmail API** and click **Enable**.
3. **Google Auth Platform → Branding** (or "OAuth consent screen"): choose **External**,
   app name "McCoy's Brand Studio", support email = the Gmail account. Save.
4. **Data Access → Add or remove scopes**: add `https://www.googleapis.com/auth/gmail.send`. Save.
5. **Audience**: click **Publish app** so the status is **In production**.
   Important: in "Testing" status Google expires the sign-in after 7 days and emails stop.
   You don't need Google's verification; you'll just see an "unverified app" warning once in step 3.
6. **Clients → Create client**: type **Web application**. Under *Authorized redirect URIs* add
   `https://developers.google.com/oauthplayground`. Create, then copy the **Client ID** and **Client secret**.

## 3. Get the refresh token
1. Open https://developers.google.com/oauthplayground
2. Click the gear icon (top right), tick **Use your own OAuth credentials**, paste the Client ID and secret.
3. In "Step 1", type `https://www.googleapis.com/auth/gmail.send` in the box and click **Authorize APIs**.
   Sign in as the Gmail account. On "Google hasn't verified this app" click **Advanced → Go to … (unsafe)**
   (it's your own app), then **Continue**.
4. In "Step 2" click **Exchange authorization code for tokens** and copy the **Refresh token**.

## 4. Lovable Secrets (sandulMana, or anyone with project settings access)
Add these in the Lovable project's Secrets. Never paste them into chat, email or code.

| Secret | Value |
| --- | --- |
| `GMAIL_CLIENT_ID` | Client ID from step 2.6 |
| `GMAIL_CLIENT_SECRET` | Client secret from step 2.6 |
| `GMAIL_REFRESH_TOKEN` | Refresh token from step 3.4 |
| `GMAIL_SENDER` | The Gmail address, e.g. `mccoys.brandstudio@gmail.com` |
| `APP_URL` (recommended) | `https://mccoyschatbot.lovable.app`, so email links always open the live site (Lovable's preview address needs a Lovable login that store managers don't have) |

## 5. Test
1. As a store manager (use your own email), send a design to Marketing.
2. As Marketing, approve it. Within a few seconds the manager should get the email
   (check Spam the first time and mark it "Not spam").
3. The submission's history shows "approval email sent". If sending fails, Marketing sees a warning,
   the approval still goes through, and the design is still in the manager's Approved Inbox.

Limits: Gmail allows about 500 emails a day from a free account. Re-approving a design that is
already approved doesn't send a second email.
