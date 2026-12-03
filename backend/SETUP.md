# Connecting the site to a Google Sheet

The site reads the campaign from a Google Sheet and saves edits back to it.
Anyone with the group password can fix warbands, games and settings on the site.
You can also edit the sheet by hand.

Setup takes about 10 minutes and is done once, by one person (the sheet owner).

## 1. Make the sheet

1. Go to <https://sheets.google.com> and create a blank spreadsheet. Name it, for example, "Mordheim campaign".
2. Open **Extensions → Apps Script**.
3. Delete what is in `Code.gs` and paste in the whole of [`Code.gs`](Code.gs) from this folder. Save (Ctrl+S).

## 2. Set the group password

1. In Apps Script, click the cog (**Project Settings**) on the left.
2. Under **Script Properties**, click **Add script property**.
3. Property: `EDIT_PASSWORD`. Value: the password the group will share. Save.

To change the password later, edit this value. Everyone then has to unlock again.

## 3. Fill the sheet

1. Back in the editor, pick `setup` in the function list at the top and click **Run**.
2. Google asks for permission the first time. Choose your account and allow it.
   (On "Google hasn't verified this app", click **Advanced → Go to … (unsafe)**. It is your own script.)
3. The sheet now has three tabs, **Warbands**, **Games** and **Settings**, filled with the campaign so far.

`setup` refuses to run once the sheet has games in it, so it cannot wipe the campaign by mistake.

## 4. Publish the web app

1. Click **Deploy → New deployment**.
2. Click the cog next to "Select type" and pick **Web app**.
3. Execute as: **Me**. Who has access: **Anyone**.
4. Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).

"Anyone" lets the site read the campaign without a Google login.
Saving still needs the group password.

## 5. Point the site at it

Open [`../data/config.js`](../data/config.js) and paste the URL:

```js
window.CONFIG = {
  apiUrl: "https://script.google.com/macros/s/…/exec"
};
```

Reload the site. An **Unlock editing** button appears in the header.

## After changing Code.gs

Saving the script is not enough.
Use **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**.
The URL stays the same.

## Editing the sheet by hand

- **Warbands.** `id` is the warband's short name used in games. Do not change it once games use it.
- **Games.** `warbands` holds ids separated by commas. `winner` is one of those ids, or empty for a draw. `date` is `yyyy-mm-dd`. `photos` holds links separated by spaces.
- **Settings.** `startDistricts` holds district ids separated by commas, for example `middle-bridge`. Leave it empty to start at the gates, as the rules are written.

The site shows changes on the next reload.

## If the sheet is down

The site then shows the copy in `data/campaign.js`, with a warning, and editing is off.
To refresh that copy now and then, open the web app URL and paste what it shows into `data/campaign.js` after `window.CAMPAIGN = `.
