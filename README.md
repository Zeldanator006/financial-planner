# Financial Planner

A desktop app that tracks money in and out and plans how to split each paycheck across bills, everyday spending, savings and free money. It can pull transactions straight from your bank through [Plaid](https://plaid.com), or read the CSV file your bank lets you download.

Everything stays on your computer. There is no server and no account.

## What it does

- **Paycheck plan:** For each upcoming payday it shows what to put toward bills, everyday spending and savings, and what is free to spend. There are two ways to cover bills:
  - **Due-date mode:** each check pays the bills due before the next payday. If one check is short, the check before it holds money back to cover the gap.
  - **Even mode:** every check sets aside the same share of your monthly bills.
- **Money in and out:** Enter your income (weekly, every 2 weeks, twice a month or monthly), bills with due dates, monthly budgets for things like groceries and gas, and savings goals.
- **Activity:** Transactions come from Plaid or from a CSV file. They are sorted into categories automatically and compared against your budget. Bills get marked as paid when the app spots them on your statement.

## Run it

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. In this folder, run:
   ```
   npm install
   npm start
   ```

## Install

Download the installer for your computer from the [latest release](https://github.com/Zeldanator006/financial-planner/releases/latest): `.exe` for Windows, `.dmg` for Mac, `.AppImage` for Linux.

## Make an installer yourself

Run `npm run dist` on the computer you want the installer for. You get a `.exe` on Windows, a `.dmg` on macOS, or an `.AppImage` on Linux, in the `dist/` folder.

You can also skip installing Node. On GitHub, open **Actions**, choose **Build installers**, then **Run workflow**. When it finishes, download your installer from the run's **Artifacts**.

The installers aren't code-signed. The first time you open the app, Windows SmartScreen or macOS Gatekeeper will warn you:

- **Windows:** click **More info**, then **Run anyway**.
- **macOS:** right-click the app and choose **Open**.

## How the Plaid bank connection works

```
 You ──sign in──▶ Plaid Link (Plaid's secure screen, inside the app)
                        │ public_token (one-time, short-lived)
                        ▼
 App main process ──exchange──▶ Plaid API ──▶ access_token (read-only, per bank)
        │                                      stored encrypted on this computer
        └──/transactions/sync with cursor──▶ new, changed and removed transactions
```

1. **Keys.** You create a free Plaid developer account and paste your **Client ID** and **Secret** into the app's Bank connection tab. The secret is encrypted with your OS keychain (Keychain on macOS, DPAPI on Windows, libsecret on Linux) and never goes into the app's window code.
2. **Link token.** When you click **Connect a bank**, the app's main process asks Plaid for a short-lived `link_token` (`/link/token/create`, product `transactions`).
3. **Plaid Link.** Plaid's own sign-in screen opens. You pick your bank and log in there. The app never sees your bank username or password. Some big banks, like Chase, send you to their own site in a popup to approve access.
4. **Token exchange.** Plaid gives back a one-time `public_token`. The main process swaps it for a permanent, read-only `access_token` (`/item/public_token/exchange`) and stores it encrypted.
5. **Sync.** **Sync transactions now** (and every app launch) calls `/transactions/sync`. It returns only what's new, changed or removed since the last sync, using a saved cursor. The cursor is saved only after the transactions are written to disk, so nothing is skipped if the app closes mid-sync. Plaid's categories are mapped to the app's categories, and anything that matches one of your bills uses the bill's category.
6. **Disconnect.** This calls `/item/remove`, so Plaid stops accessing that bank.

### Getting set up with Plaid

1. Sign up at [dashboard.plaid.com](https://dashboard.plaid.com/signup).
2. Copy your Client ID and Sandbox secret from **Developers → Keys**, choose **Sandbox** in the app, and connect a test bank with username `user_good` and password `pass_good`.
3. To use your real bank, request **Production** access in the Plaid dashboard. Plaid reviews the request. For a personal app, describe it as a personal budgeting tool for your own accounts. Check Plaid's [pricing page](https://plaid.com/pricing) for current costs, since a small number of connections may be free.
4. Once you're approved, paste your Production secret, switch the app to **Production**, and connect your bank.

If Plaid isn't worth it for you, export a CSV from your bank and drop it into **Activity**. You get the same features, just with a manual step.

## If the window stays blank

The app restarts itself once with graphics acceleration turned off if its window never draws. If it's still blank:

- **Windows:** right-click the Financial Planner shortcut, choose **Properties**, add ` --disable-gpu` to the end of **Target**, and open it again.
- **Any system:** create an empty file named `disable-gpu` in the data folder below.

Errors are written to `app.log` in the same folder.

## Where your data lives

Your data is saved in the app's data folder:

- **Windows:** `%APPDATA%\Financial Planner`
- **macOS:** `~/Library/Application Support/Financial Planner`
- **Linux:** `~/.config/Financial Planner`

| File | Contains |
|------|----------|
| `plan.json` | Income, bills, budgets, goals and transactions |
| `plaid.json` | Plaid settings, encrypted secret and bank tokens, and sync cursors |

Back these files up if you want to keep your history. If your computer has no keychain available, which can happen on some Linux setups, the secret and tokens are stored unencrypted and the app tells you so.

## Project layout

```
src/main.js            Window, file storage, all Plaid API calls
src/preload.js         The narrow bridge the window can call
src/renderer/          The planner interface (HTML, CSS, JS)
.github/workflows/     Installer builds for Windows, macOS, Linux
```
