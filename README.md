# Receipt Splitter

A mobile-first PWA for splitting group meals on a trip. One person pays, scans the receipt, and the app tracks who owes what.

**Live app:** https://noahnafphoto.github.io/receipt-splitter/

## How it works

1. Start a trip and add payer profiles (the people who pay for meals) and everyone else in the group.
2. After a meal, tap **Scan receipt**, pick who paid, and take a photo. Claude reads every line item, including Japanese receipts, and translates item names.
3. Assign items to people. Tap a name, then tap everything they had. Shared dishes can be split evenly or unevenly.
4. The **Summary** tab shows how much each payer is owed. Tap a payer to see who owes them and the item-by-item breakdown.

Tax, service charge and tip can be split evenly or by how much each person ordered. Amounts are stored as whole yen or cents, and leftover units from splitting are handed out so every share adds up to the receipt exactly.

## Receipt scanning

Scanning uses the Anthropic API with your own key, set in **Settings**. The key stays on your device and is sent only to Anthropic. Without a key, photos are saved and you can type items in by hand. The model is set in `src/lib/parser.ts`.

## Data

Everything lives in IndexedDB on the device. There are no accounts and no server. Use **Settings → Export** to back up a trip or move it to another phone.

## Install

- iPhone: open the link in Safari, tap Share, then Add to Home Screen.
- Android: open it in Chrome, tap the menu, then Install app.

## Development

```bash
npm install
npm run dev      # local dev server
npm test         # split-math and parser tests
npm run build    # production build in dist/
```

Pushing to `main` builds and deploys to GitHub Pages through `.github/workflows/deploy.yml`. The original build spec is in `docs/SPEC.md`.

Stack: Vite, React, TypeScript, Tailwind CSS, Dexie (IndexedDB), vite-plugin-pwa, Vitest.
