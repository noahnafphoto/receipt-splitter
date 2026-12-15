# Receipt Splitter PWA: Build Spec

## 1. Overview

Build a mobile-first Progressive Web App (PWA) for tracking group meal expenses on a trip.

The core idea: one or more people pay for group meals throughout a trip. Instead of doing math at the table, the payer scans the receipt, the app extracts every line item, and anyone can then assign each item to the group members who ate it. At the end of the trip, a summary shows how much each payer is owed, and by whom.

The app must work for receipts from any country. The first real use is a trip to Japan, so Japanese receipts (Japanese text, JPY with no decimals, tax-inclusive pricing, mixed 8% and 10% tax rates) must be handled well.

### Design priorities

1. **Fast at the table.** Scanning and saving a receipt should take under 30 seconds. Assigning items can happen later.
2. **Works offline.** All data lives on the device. Only the receipt scan step needs a network connection.
3. **Correct math.** Totals must match the receipt exactly, including rounding. Never lose or invent a yen.
4. **Simple.** No accounts, no backend server, no login.

---

## 2. Tech Stack

- **Framework:** Vite + React + TypeScript
- **Styling:** Tailwind CSS
- **PWA:** `vite-plugin-pwa` (service worker, manifest, offline caching, installable to home screen)
- **Storage:** IndexedDB via Dexie.js (all data stays on the device)
- **Routing:** React Router
- **Receipt parsing:** Anthropic Claude API (vision), called directly from the browser with a user-supplied API key (see section 6)
- **Image handling:** Compress and resize photos client-side before sending (max ~1600px on the long edge, JPEG quality ~0.8)
- **Testing:** Vitest for the calculation logic (required, see section 9)

No backend. The app should be deployable as static files (GitHub Pages, Netlify, Vercel, or Cloudflare Pages).

---

## 3. Core Concepts and Data Model

### Entities

```ts
// A trip groups everything together. Support multiple trips, but one is "active" at a time.
interface Trip {
  id: string;
  name: string;              // e.g. "Japan 2026"
  homeCurrency: string;      // ISO 4217, e.g. "USD". Optional conversion target for the summary.
  createdAt: number;
}

// Anyone in the group. Payers are also members (they eat too).
interface Member {
  id: string;
  tripId: string;
  name: string;
  isPayer: boolean;          // true = this person is a "payer profile"
  color: string;             // auto-assigned, used for chips/avatars
}

interface Receipt {
  id: string;
  tripId: string;
  payerId: string;           // Member with isPayer = true
  merchantName: string;
  date: string;              // ISO date
  currency: string;          // ISO 4217, e.g. "JPY"
  taxMode: "inclusive" | "exclusive" | "none";
  taxAmount: number;         // total tax shown on receipt (in minor units, see below)
  serviceCharge: number;     // service charge / table charge if present (minor units)
  tip: number;               // minor units
  discount: number;          // receipt-level discount, positive number (minor units)
  receiptTotal: number;      // the grand total printed on the receipt (minor units)
  splitMode: {
    tax: "proportional" | "even";
    serviceCharge: "proportional" | "even";
    tip: "proportional" | "even";
  };
  imageBlob?: Blob;          // optional stored photo (user setting)
  notes?: string;
  status: "draft" | "unassigned" | "complete";
  createdAt: number;
}

interface LineItem {
  id: string;
  receiptId: string;
  originalName: string;      // as printed, e.g. "生ビール"
  translatedName?: string;   // e.g. "Draft beer"
  quantity: number;
  unitPrice: number;         // minor units
  lineTotal: number;         // minor units, what the line actually costs
  assignedTo: Assignment[];  // empty = unassigned
}

// Supports shared items. Default is an even split among the selected members.
interface Assignment {
  memberId: string;
  shares: number;            // default 1. e.g. A:2, B:1 means A pays 2/3
}

interface Settings {
  anthropicApiKey?: string;
  defaultTaxSplit: "proportional" | "even";
  saveReceiptImages: boolean;
  exchangeRates: Record<string, number>; // manual rates, e.g. { JPY: 0.0067 } to home currency
}
```

### Money rules

- Store all amounts as **integers in minor units** (cents for USD, yen for JPY since JPY has 0 decimals). Use the ISO 4217 decimal count per currency (JPY = 0, USD = 2, KRW = 0, etc.).
- Never use floating point for stored money. Only use floats for intermediate ratios, then round with the allocation algorithm in section 7.

---

## 4. User Workflow

### Step 1: Create payer profiles
- Screen: "Who's paying?"
- Add one or more payer profiles. A profile just needs a name.
- Payers are automatically added as group members too, since they also eat.

### Step 2: Set up the group
- Screen: "Who's in the group?"
- Show payers already listed. Add the remaining members by name.
- Allow quick entry: type a name, hit enter, next name.
- Members can be edited or added later (someone joins halfway through the trip). A member who has items assigned cannot be deleted, only renamed.

### Step 3: Scan a receipt
1. Tap the big **Scan Receipt** button (always visible on the home screen).
2. Pick the payer for this receipt. Default to the last-used payer.
3. Take a photo (use `<input type="file" accept="image/*" capture="environment">`) or upload from the photo library.
4. The app sends the image to the parsing service and shows a loading state.
5. A **review screen** shows the extracted merchant, date, currency, line items, tax, service charge, and total. Every field is editable. The user can add, delete, or split lines.
6. A **reconciliation check** compares the sum of line items + tax + service + tip − discount against the printed total. Show a green check if it matches and a yellow warning with the difference if it doesn't. The user can still save with a mismatch.
7. Save. The receipt now appears in the list as "Unassigned."

If there's no network or no API key, offer **manual entry** with the same review screen, starting empty.

### Step 4: Assign items
- Screen shows each line item as a card with the name (original + translated), quantity, and price.
- Member chips at the bottom of the screen. Tapping a chip toggles that member on the currently selected item.
- **Fast assign mode:** select a member first, then tap every item they had. This is the quickest flow for most meals.
- **Shared item:** select multiple members on one item and it splits evenly. Long-press to set uneven shares (e.g. 2 beers for Alex, 1 for Sam on a 3-beer line).
- **Split quantity:** a line with quantity > 1 can be expanded into separate single-unit lines for individual assignment.
- **"Everyone" button** assigns an item to all members (useful for shared appetizers).
- Show a live per-person subtotal at the top that updates as items get assigned.
- The receipt is "complete" once every item is assigned.

### Step 5: Trip summary
- Home summary lists every payer profile with the total they're owed (excluding their own share).
- Tapping a payer opens their detail page:
  - Each member who owes them, with the amount
  - Expand a member to see the breakdown by receipt, then by item
- Show a warning banner if any receipts have unassigned items, since totals aren't final yet.
- If a receipt currency differs from the home currency, show the original currency total and an optional converted total using the manual exchange rate from Settings.

---

## 5. Screens

1. **Home**: active trip name, big Scan button, receipt list (merchant, date, payer, total, status badge), link to Summary.
2. **Trip setup**: payer profiles + group members (Steps 1 and 2).
3. **Scan / Review receipt**: camera capture, loading state, editable review form, reconciliation check.
4. **Assign items**: the assignment screen from Step 4.
5. **Receipt detail**: read-only view of a completed receipt with per-person totals, edit button, and optional stored photo.
6. **Summary**: all payers and amounts owed.
7. **Payer detail**: who owes this payer and the breakdown.
8. **Settle up** (optional, see section 8): simplified "who pays whom" view.
9. **Settings**: API key, default tax split, save images toggle, exchange rates, export/import data, manage trips.

Mobile-first layout, designed for one-handed use. Large tap targets, bottom navigation bar. Support dark mode via `prefers-color-scheme`.

---

## 6. Receipt Parsing

### Approach
Use the Anthropic Messages API with a vision-capable Claude model. It handles Japanese text, mixed languages, handwriting, and odd receipt layouts far better than browser OCR libraries like Tesseract.js, and it can translate item names in the same call.

- The user pastes their own Anthropic API key into Settings. It's stored only in IndexedDB on the device.
- Call the API directly from the browser. This requires the header `anthropic-dangerous-direct-browser-access: true`. Add a note in Settings explaining that the key is stored locally on this device only.
- Make the model name a constant in one config file so it's easy to update.
- Use structured output (tool use with a JSON schema) so the response is always valid JSON matching the schema below.

### Extraction schema

```json
{
  "merchantName": "string",
  "date": "YYYY-MM-DD or null",
  "currency": "ISO 4217 code, inferred from the receipt (¥ / 円 → JPY)",
  "taxMode": "inclusive | exclusive | none",
  "items": [
    {
      "originalName": "string, exactly as printed",
      "translatedName": "string, short English translation, or null if already English",
      "quantity": "number",
      "unitPrice": "number in major units",
      "lineTotal": "number in major units"
    }
  ],
  "taxAmount": "number in major units, 0 if none",
  "serviceCharge": "number, 0 if none",
  "tip": "number, 0 if none",
  "discount": "number, 0 if none",
  "total": "number, the final amount paid"
}
```

Convert major units to minor units in app code after parsing.

### Prompt guidance for the parser
The system prompt should tell the model to:
- Extract only purchased items. Skip payment lines, change given, card numbers, points, and loyalty info.
- Japanese receipts: 内税 / 税込 means tax-inclusive, 外税 / 税抜 means tax-exclusive. Receipts may list 8% (軽減税率, often marked with ※ or ＊) and 10% items separately. Report the total tax across rates.
- Japanese receipts may include お通し (otoshi, a mandatory table charge/appetizer) or 席料 (seating charge). Treat these as line items, not service charges, so they can be assigned.
- If a line shows a quantity like `×2` or `2点`, set quantity accordingly.
- Discounts on a single item (値引, 割引) should reduce that item's lineTotal. Receipt-wide discounts go in `discount`.
- Never invent items. If something is unreadable, include it with originalName "(unreadable)" and the price if visible.

### Fallbacks
- If parsing fails or returns invalid JSON, show an error and drop the user into manual entry with whatever was parsed.
- Queue scans taken offline: save the photo as a draft receipt and let the user tap "Parse now" once back online.

---

## 7. Calculation Logic

Put all of this in a pure TypeScript module (`src/lib/calc.ts`) with no UI dependencies, so it can be unit tested.

### Per-receipt member totals

For each receipt:

1. **Item subtotal per member.** For each line item, split `lineTotal` among its assignments by shares, using the allocation algorithm below.
2. **Tax** (only when `taxMode` is `"exclusive"`):
   - `proportional`: allocate `taxAmount` across members in proportion to their item subtotals.
   - `even`: allocate `taxAmount` evenly across every member who has at least one item on this receipt.
   - When `taxMode` is `"inclusive"`, tax is already in item prices. Do nothing extra.
3. **Service charge and tip:** same two options, each with its own setting on the receipt.
4. **Discount:** allocate proportionally to item subtotals and subtract.
5. **Member total** = items + tax + service + tip − discount.
6. The sum of all member totals must equal the computed receipt total exactly. Assert this in tests.

> Note on the requested "split tax evenly" setting: include both `even` and `proportional`. Even split matches the original request. Proportional is fairer when one person orders much more, so offer it as a toggle. The default comes from Settings and can be overridden per receipt.

### Allocation algorithm (no lost yen)

To split an integer amount `A` across parties with weights `w1..wn`:
1. Compute each raw share `A * wi / sum(w)`.
2. Floor each share.
3. Distribute the leftover units (A − sum of floors) one at a time to the parties with the largest fractional remainders. Break ties by a stable order (member creation order).

Use this everywhere money is divided.

### Amounts owed

For each payer P:
- For each receipt where `payerId = P`, each other member M owes P their member total from that receipt.
- P's own share on their own receipts is not owed to anyone.
- Group totals by currency. Do not mix currencies unless converting with a user-set exchange rate.

---

## 8. Settle Up (nice to have)

When there are multiple payers, people may owe each other in both directions (A paid dinner, B paid lunch). Add a "Settle up" view that nets these out per currency:
- Compute each member's net balance (total paid for others − total owed to others).
- Use a greedy algorithm to produce a minimal list of transfers: "Sam pays Alex ¥4,200."
- Keep the payer detail page showing the raw, un-netted numbers too, since that's the primary view requested.

---

## 9. Tests (required)

Write Vitest tests for `calc.ts` covering at least:
- Single item, single member
- Shared item split 3 ways with a remainder (e.g. ¥1,000 / 3 → 334, 333, 333)
- Uneven shares (2:1)
- Tax-exclusive receipt with even split and with proportional split
- Tax-inclusive receipt (no extra tax added)
- Service charge + tip + receipt discount together
- USD receipt with cents rounding
- Payer's own items are not counted as owed
- Two payers, members owing both, settle-up netting
- Sum of member totals always equals the receipt total (property-style test with random inputs)

---

## 10. Data Safety

- **Export:** Settings → "Export trip" downloads a JSON file of all trip data (images optional).
- **Import:** load a JSON export to restore or move to another phone.
- **Share summary:** a "Copy summary" button that produces plain text for pasting into a group chat, e.g.:
  ```
  Japan 2026: owed to Noah
  Alex: ¥12,340
  Sam: ¥9,800
  ```
- Request persistent storage with `navigator.storage.persist()` so the browser doesn't evict data.

---

## 11. PWA Requirements

- Web app manifest with name, short name, icons (192 and 512), theme color, `display: standalone`.
- Service worker caches the app shell so it opens and works fully offline (except parsing).
- Installable on iOS Safari (Add to Home Screen) and Android Chrome. Include `apple-touch-icon` and iOS meta tags.
- Test the camera capture flow on iOS Safari specifically, since that's the most restrictive.

---

## 12. Build Order

Build and verify in this order:

1. Project scaffold, Tailwind, PWA plugin, Dexie schema, routing
2. `calc.ts` + full test suite (get this right before any UI)
3. Trip setup: payers and members
4. Manual receipt entry + review screen + reconciliation check
5. Assignment screen
6. Summary and payer detail pages
7. Claude API receipt parsing
8. Export / import / copy summary
9. Settle up
10. Polish: dark mode, empty states, offline draft queue, install prompt

---

## 13. Out of Scope (for now)

- User accounts, cloud sync, or real-time multi-device collaboration
- Live exchange rate lookups (manual rates only)
- Payment integrations (Venmo, PayPay, etc.)
- Splitting non-meal expenses (it should work for any receipt, but no special categories)
