# Brands

One brand per client. Each client has one Netlify site that builds from `main`.

## Add or change a brand

1. Create `brands/<slug>/brand.json`. Copy an existing one. The type is `BrandConfig` in `client/brand/schema.ts`.
2. Put images in `public/brands/<slug>/` and refer to them as `/brands/<slug>/<file>`.
3. Set `title` (the browser tab title) and `demos`. The first demo is where a new session starts.
4. Run `pnpm test`. The brand test checks required fields, real flow ids, and that every local image exists.

## Colors

A brand sets up to three colors under `program.colors`. Only `brand` is required.

```json
"colors": {
  "brand": "#1B3764",
  "accent": "#5DB37E",
  "action": "#EE4B6E",
  "source": "https://example.com"
}
```

- `brand`: the logo color. Headings, footer, links. Dark, light, and wash shades derive from it.
- `accent`: the second brand color. Pairs with `brand` in gradients. Optional.
- `action`: the button color. Defaults to `brand`.
- `source`: where the values came from. Read them from the live site's CSS or the logo file, not from a screenshot.

### Match the client exactly

Set `"fidelity": "exact"` to use the client's colors as given, even where contrast misses AA. The default (`accessible`) moves a color a little to pass AA. An exact brand:

- keeps `brand`, `accent`, and `action` as set, with no darkening and no tint changes;
- takes text color from `onAction` (buttons) and `onBrand` (badges, check circles, the chat header, the confirmation, the active step row, solid icon tiles) when set, and otherwise from whichever of white and near-black reads better;
- must set `source`, because the point is to match a named site. The brand test checks it;
- shows contrast misses as warnings in the Demo Lab and does not fail `pnpm test`.

```json
"colors": {
  "brand": "#36b0c9",
  "fidelity": "exact",
  "onAction": "#ffffff",
  "onBrand": "#ffffff",
  "source": "https://www.lumryzrems.com/"
}
```

`onAction` and `onBrand` also work without `exact`. Use one color for the brand and the button, so a screen never shows two versions of the client's color. The Demo Lab flags buttons that differ from brand fills.

### Find the client's colors

```bash
pnpm brand:scan https://client-site.example
```

It reads the page and its stylesheets, ranks colors by the role they play (theme-color, brand variables, button fills, links, header), skips hover and status variants and stock framework colors, and prints an exact `colors` block with the evidence beside it. It does not read the logo's pixels, so compare the pick with the logo, then check it in the Demo Lab. A site that builds its styles in JavaScript gives no result, and you set the colors by hand.

A site that answers 403 blocks scripts. Open it in a browser, choose File > Save Page As (web page, complete), and scan the saved file. Its stylesheets are read from the folder beside it.

```bash
pnpm brand:scan page.html --source https://client-site.example
```

### Every screen uses the brand's colors

Patient screens read color from tokens only: `bg-arx-action`, `text-arx-on-primary`, `text-arx-slate`, `bg-arx-white`, `border-arx-borders`, and the `hsl(var(--arx-...))` form in inline styles. Neutrals (white, black, status green) are fixed tokens too. A raw Tailwind palette class (`text-white`, `bg-gray-700`), a hex or rgb literal, or a color word fails `client/brand/__tests__/tokensOnly.test.ts`. The only exceptions are the screens that draw the phone's own interface (the lock screen and the text-message threads), named in that test with their reason. A fill goes with its own text token (`bg-arx-action` with `text-arx-on-action`, `bg-arx-primary` with `text-arx-on-primary`), and `client/engine/__tests__/patient.tokenPairs.test.tsx` renders every golden-path screen to check it.

Buttons keep white text. When white misses WCAG AA on `action`, the fill darkens a little (same hue) until it passes. If that takes a big change, the color stays and the text turns near-black. Buttons use `action`. Headings, links, icons, bars, and confirmation screens use `brand`. Button hover shades derive from `action`. The brand test fails when button text misses AA. Logo and hero images go in `program.assets` (`logoColor`, `logoWhite`, optional `hero` and `background`). Logos must be transparent files. Do not use a CSS filter.

`surfaces` holds style choices for the screens that use these colors. They are not colors, so brand, accent, and action stay the three-color standard. Every key is optional and a missing key takes its default. "Accent" below means the accent color, or the brand color when the brand has no accent.

```json
"colors": {
  "brand": "#15355E",
  "accent": "#59B47D",
  "surfaces": { "confirmation": "gradient", "strip": "accent" }
}
```

| Key | Options (default first) | What it controls |
|---|---|---|
| `confirmation` | `brand`, `accent`, `gradient` | Background of the full-color confirmation screens. `gradient` runs brand to accent. |
| `strip` | `none`, `accent`, `brand` | The 3px line under the header. `none` leaves it white. |
| `tiles` | `tint`, `accent` | Icon tiles. `tint` is a light brand tint with a brand icon. `accent` is a solid tile with a readable icon. |
| `stepRow` | `brand`, `accent` | Fill of the active step in the order tracker. |
| `marker` | `accent` (`white` with no accent), `white`, `brand` | The number circle on the active step. It shows white when it would match its row. |
| `headings` | `brand`, `dark` | Color of headings and links. `dark` is the darker brand shade. |
| `footer` | `white`, `brand` | The patient footer. `brand` fills it with the brand color, uses the manufacturer's white logo (`manufacturer.logo.white`, required with `brand`), and picks white or near-black text. Dividers are the text color mixed toward the fill. |

Text on a confirmation screen, the step row, a solid tile, and a brand footer is white or near-black, whichever scores better. On a gradient it scores across the text area (the middle of the span, not the ends). A typo in a key or option fails the brand test.

### Preview and score a choice

Run `pnpm dev` and open `/demo-lab`. It is dev only and left out of client builds. Pick brand, accent, action, and each surface style. The mock screens and the contrast table update as you type. Each pair shows its ratio and the four WCAG levels (AA large 3.0, AA 4.5, AAA large 4.5, AAA 7.0). Text pairs need AA 4.5. Large text and UI parts need AA large 3.0. Copy the JSON into `program.colors` when you like it.

Two pairs are required and fail `pnpm test`: button text on the action color, and the confirmation heading (large text). The rest show as warnings in the Lab. Fix a warning by adjusting the color, not by editing the test.

Code reads these as CSS variables. Text on fills: `--arx-on-action`, `--arx-on-primary`, `--arx-on-hero`. Fixed neutrals: `--arx-white`, `--arx-black`, `--arx-success`. Brand: `--arx-primary` (same as `--arx-brand`), `--arx-primary-dark`, `--arx-primary-80`, `--arx-primary-30`, `--arx-accent`, `--arx-gradient`. Buttons: `--arx-action`, `--arx-action-hover`, `--arx-on-action`. Use the `bg-arx-action` family of Tailwind classes on buttons and `arx-primary` for everything else. Derivation lives in `client/brand/theme.ts`.

## Logo files and sizes

Every logo sits in a fixed box. The app scales the file to fit the box and keeps its aspect ratio, so a rebrand never pushes other controls off the screen. The boxes live in `client/portals/patient/components/brand/logoSizes.ts`.

| Logo | Where | Box (px) |
|---|---|---|
| Manufacturer, `header` | Top bar | 140 x 40 |
| Manufacturer, `footer` | Footer | 98 x 28 (70% of the header box, the same 3.5:1 shape) |
| Program, `card` | Cards | 120 x 40 |
| Program, `small` | Compact lists | 100 x 24 |
| Program, `row` | Rows | 160 x 32 |

The logo renders at the smaller of two widths: the box width, or the box height times the file's aspect ratio (width divided by height). A logo that is not wide enough is limited by the box height and renders smaller than the box.

Examples in the 98 x 28 footer box:

| File | Aspect | Renders at (px) |
|---|---|---|
| Wide wordmark | 3.5 or more | 98 wide, fills the box |
| Horizontal logo | 2.4 | about 67 x 28 |
| Logo with a small mark | 1.8 | about 50 x 28 |
| Square mark | 1.0 | 28 x 28 |

What to supply:

- A transparent PNG or SVG. No CSS filter, and no background.
- Crop it tight. Transparent padding shrinks the logo, because the padding counts toward the file's size.
- Make it as wide as the brand allows. Aim for an aspect of 3.5 or more, so it fills the 98 px footer box. A stacked, square, or tall logo always looks small in the footer.
- Give it at least twice the box in pixels, so it stays sharp on a high-density screen: 280 x 80 for the header and 196 x 56 for the footer. A 3.5:1 file at 280 x 80 or larger serves both. A larger file is fine. The app scales it down.
- Supply both variants: `colors` for white backgrounds, and `white` for dark ones. A brand footer (`surfaces.footer: "brand"`) shows the white one, so `manufacturer.logo.white` is required with it.

To make a footer logo larger, supply a wider lockup of the white logo. The footer box is 70% of the header box. Changing it affects every brand, so change it for all brands or not at all.

## Start from another brand

A brand that looks like the default but shows different flows needs only a short file:

```json
{
  "extends": "assistivan",
  "slug": "hikma",
  "name": "Hikma",
  "title": "Hikma Demo",
  "demos": [
    { "id": "fax-qs-pa-approved", "flow": "Fax_QS_PA_Approved", "label": "Standard" },
    { "id": "iassist-pa-approved", "flow": "iAssist_PA_Approved", "label": "iAssist" }
  ]
}
```

The build merges it over the parent. Objects merge field by field. Arrays and values replace the parent's, so a child's `demos` replaces the whole list. Change only what differs. A change to the parent reaches every child. The brand test checks the merged result.

## Demos

`demos` is the dropdown a client uses. Each entry is a story: a flow plus the branch to take at each fork.

```json
"demos": [
  { "id": "coa-coverage-pharmacy-covered", "flow": "CoA_Coverage",
    "label": "Coverage: Pharmacy Coverage",
    "description": "The pharmacy benefit covers it and needs a PA.",
    "choices": { "bi": "pharmacy_covered" } },
  { "id": "coa-coverage-no-coverage", "flow": "CoA_Coverage",
    "label": "Coverage: No Coverage (Cash)",
    "choices": { "bi": "no_coverage" } }
]
```

- `id` is unique in the brand. `flow` is a real flow id. `label` is what the client sees.
- `choices` maps a fork id to an exit id. Forks are declared in `client/workflows/<workflow>/forks.ts`. A demo can only pick declared exits, so a typo fails the brand test instead of building a bad path. Leave out a fork to take the scenario's default.
- Selecting a demo switches to its flow. If the running flow is on different branches, it restarts with the demo's. Otherwise it keeps its progress. Reset restarts the selected demo.
- The presenter never picks a branch live. To show another outcome, pick another demo from the dropdown.
- To show one flow several ways, list it more than once with different `choices`. The brand test rejects two demos with the same flow and choices.

## Views

`enabledViews` lists the views a brand allows: `"full"` (the salesperson's view) and `"patient"` (the patient's phone alone, for the client to drive). Every brand sets `["full", "patient"]`, so every demo opens in either view from the "Patient view" switch in the header. The switch saves the choice for the session. There is no URL parameter for it. A brand left without the field gets `full` only, and no toggle. A brand that extends another takes its parent's list, so Hikma, Lilly, and RyzUp inherit Assistivan's. Set it again in a child only to change it. The brand test checks both rules. A demo may pin one view with `view`. None does yet.

## Images stay with their client

The build keeps only the active brand's image folder, plus the folders of any brand it extends. Other clients' folders are deleted from the build, so their URLs return nothing on that site. A brand may therefore point only at images in its own folder or a parent's. The brand test checks this. `pnpm dev` still serves every folder.

## Documents

PDFs for Related Documents and the viewers live in `public/brands/<slug>/docs/` and are named under `program.documents`. They follow the same isolation rule as images.

```json
"documents": {
  "enrollmentForm": { "file": "/brands/<slug>/docs/enrollment-form.pdf", "fileName": "Enrollment_Form.pdf" },
  "summaryOfBenefits": { "file": "/brands/<slug>/docs/summary-of-benefits.pdf", "fileName": "Summary_of_Benefits.pdf" },
  "paForm": { "file": "/brands/<slug>/docs/pa-form.pdf", "fileName": "PA_Form.pdf" }
}
```

Every key is optional. Without `enrollmentForm` or `summaryOfBenefits`, a brand shows the shared files in `public/`. Without `paForm`, no PA form row appears. The PA form shows in the CRM and Field Related Documents on every flow except the PAP flows. Screens read these through `client/brand/documents.ts`. Do not hardcode a PDF path or file name.

## Pick a brand

Set `BRAND=<slug>` in the Netlify site settings. The default is `assistivan`. The build fails when the slug has no `brands/<slug>/brand.json`.

```
BRAND=dexcom pnpm build:client
BRAND=dexcom pnpm dev
```

A brand change costs one redeploy. There is no runtime fetch, no Netlify Blobs, and no admin screen.

## Not in the brand file yet

Some brand and drug names still sit in source (patient copy, sample patients, the provider portal). See `REFACTOR_AUDIT.md`, Step 10.

## Pharmacy transfer and the Demo Lab Demos tab

`program.transferPartner` sets the pharmacy a transfer shows (name, address, city, state, zip, phone). It applies to every `bi` exit that assigns a pharmacy: `pharmacy_transfer` in CoA_Coverage and `medical_pa_required` in iAssist_Medical_Transfer. The patient does not pick a pharmacy on those branches. When the brand names no partner, a placeholder pharmacy (CVS Pharmacy #3795) shows. Add it to `brand.json` by hand: the Demo Lab has no editor for it, and it saves nothing.

`program.dosages` lists the strengths the EHR's eRx form offers, in order, and the first is selected. A brand with none shows 0.5, 1.0 and 2.4 mg.

`program.specialtyPharmacy` (same fields, optional) is the client's own pharmacy. It joins the dispensing pharmacy list in the EHR's eRx form and in the CRM's Triage to Pharmacy dropdown. A recipe with `pharmacy_selection` variant `prescriber` sends the case to whichever pharmacy the prescriber picks on the eRx, and the CRM triage opens with that pharmacy filled in. The `mirum-accessplus` brand sets it.

`CoA_PAP` (the free drug program) uses `transferPartner` too: the `no_coverage_pap` exit assigns the pharmacy and runs no PA. The patient never picks one. `program.name` is the patient support program the case transfers to. The `ryzup` brand sets both.

A demo can pin only a `bi` exit its scenario can reach. `CoA_PAP` reaches `no_coverage_pap` alone, so the brand test rejects any other pin on it, and rejects a pin whose exit needs a module the recipe lacks.

The CRM has no branch buttons. The demo dropdown picks the branch. A fresh session starts on the selected demo's choices.

The Demo Lab at `/demo-lab` has three tabs. Canvas draws each recipe and the brand's demos as a row of cards with the forks under them, and edits them: add a card on either side of a card, move or remove it, change its variant, pick each demo's outcome, pin a patient fork's branch, and fill the request details. Export writes the request and prompt under `docs/demos/` (dev only). Picking an entry or "Start blank" starts a draft, and the lab asks before it replaces edits. Colors previews and scores a palette. Demos picks a workflow and a branch for each fork, shows the journey, and copies the `demos` JSON. Forks are read only there. A new fork needs rule code.

`brands/_template/brand.json` lists every field. Required: `slug`, `name`, `title`, at least one demo, `manufacturer`, `program` with `drugDisplayName` and `colors.brand`, `manufacturer.legal.privacyUrl`, and `chatbotIcon`. Everything else is optional. The tests also need every local image path to point at a committed file.

## Apply a demo request

`pnpm demo:apply <client>/<slug>` reads `docs/demos/<client>/<slug>.request.json` (from the Demo Lab canvas) and writes its demos into `brands/<client>/brand.json`, then runs the brand test. If the test fails, the file goes back as it was. Add `--dry` to see the plan only. When the blocks match no existing recipe, apply picks the closest scenario with the same intake and forks, runs the request's blocks on it, and writes them into the demo as `recipe`. The scenario still supplies content. The same ordering checks as a recipe apply, and the brand test re-runs them. A ghost card still needs the generated prompt.

It works only for a request with no ghost cards. Blocks that match an existing recipe write no recipe. Blocks that match none are written into the demo as `recipe`, as described above. A request with a ghost card goes through the generated prompt instead. A new demo replaces one with the same id, and other demos stay. With no brand file, it makes a minimal one that extends the default brand and sets the brand and drug names. Add colors, logos, and copy by hand.

## The provider's PA form

The clinical questions and the medication row on the provider's PA form come from the brand, so the form fits the drug.

- `program.paQuestions`: an ordered list of yes or no questions. Put a client's real criteria here. It wins over everything else.
- With no list, the form builds three questions from `program.indication` (a confirmed diagnosis, prior therapy, supporting documentation), each naming the diagnosis.
- With neither, the form asks three generic questions that name no condition.
- `program.ndc`: shown on the medication row. A brand with none shows the drug name only.

The Letter of Necessity question stays on the form for every brand. `client/brand/paQuestions.ts` holds the rule, and `paQuestions.test.ts` checks every brand.
