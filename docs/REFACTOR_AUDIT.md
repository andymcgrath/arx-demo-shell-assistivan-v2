# Refactor audit

Audited on `main` (same commit as `Refactor`), 17 Oct 2026. Numbers come from the repo, not estimates. Read-only audit: no code changed.

## Progress

### Step 01: CoAssist on the factory (tag `refactor/01-coassist-machine`)

Three machines (2,305 lines) became one rules table (`workflows/coassist/rules.ts`, 284 lines), three scenarios as data (48 lines), and a generic factory that every other workflow can reuse (`engine/workflow/`, 202 lines). CoAssist now totals 347 lines. Verification: all golden-path, undo, reset, and email fixtures recorded from the OLD machines pass unchanged against the new one. A second set of fixtures, the presenter's jump-to-stage replays, was recorded at `refactor/00-baseline` and also passes. New ordering tests (rule 12) fail when preconditions are weakened. Type errors stayed at 198.

Intentional differences from the old machines (none visible in the fixtures, all in edge cases):

- The machine has one state. Preconditions read `workflowData`. No code read the old state names.
- Onboarding events (SMS, OTP, consent) are accepted until done, in any order BI and PA are in. The old machines accepted them only up to the PA-approved sub-step.
- Repeat events are ignored (a second `RUN_BI`, `PATIENT_PAYS`, `VERIFY_PAYMENT`, address, or ENROLL). The old machines re-fired some of them and appended duplicate log entries.
- DME: the cash-offer SMS goes out whenever BI completes with neither benefit covered. The old machine sent it only if the machine happened to be in its BI-complete node, so a BI that finished before the patient's onboarding missed it.
- Snapshots saved in sessionStorage by the old machines cannot restore, so the snapshot key moved to `-v2` and a failed restore now starts fresh. Open demo sessions reset once.

Still true, pinned as-is: the three CoAssist flows do not support Undo.

Fixed after step 01 (tag `refactor/02-dme-ladder-fix`): the DME jump-to-stage menu never advanced past stage 6 because it sent `SHIP_RX` without `READY_RX`. The CoAssist ladders now live in `shell/coassistLadders.ts`, a pure module that both `DemoShell` and the tests use (the test used to mirror a copy, which hid the bug). Stage 7 now lands on shipped and stage 8 on delivered. A test fails if any ladder sends an event the machine ignores.

Not yet done for CoAssist: auto-advance timers still run in the CRM React component, preconditions for PA (BI says a PA is required) are not enforced for DTP and Copay, and screen order is still `derivePatientRoute`. Those are the next steps.

### Step 03: pricing options wait for enrollment (tag `refactor/03-pricing-after-enrollment`)

Found by a presenter run of CoAssist DTP: BI and PA run off the eRx, so the PA can be approved while the patient is still enrolling. The CRM then said "pricing options sent to patient", and after the patient finished enrollment they sat on the home screen. This was true before the refactor (the old and new machines behave identically here). Three causes:

- No rule said the patient's pricing SMS needs completed enrollment. Added as a precondition on `VERIFY_PA_APPROVED_SMS` (consent confirmed). A new golden path and an invariant test cover it.
- The CRM label ignored consent. It now says "pricing options will be sent once the patient completes enrollment" until consent is confirmed.
- Screen order lives in three places that disagree: `derivePatientRoute`, the patient portal's `DELIVERY_FLOW_PATHS` guard (it will not navigate away from `/enrollment-complete`), and hard-coded `navigate()` calls in pages. `UploadInsurance` fired consent and then hard-coded `/enrollment-complete`, which the guard then protected. The page now navigates to the state-derived route (still `/enrollment-complete` when nothing further is due). This is a patch. Screen order as one list in the workflow definition (rule 13) removes the class of bug.

### Step 04: no second SMS when the patient is already in the app (tag `refactor/04-pa-approved-in-session`)

Presenter feedback on CoAssist DTP: after finishing enrollment, the patient got a "PA approved" text and a second one-time code, then pricing. A real patient is already in the app and would just continue. The PA-approved SMS and code exist for a patient who is away when the decision lands.

Rule, in `coassist/rules.ts` (all three CoAssist scenarios): if the PA was approved before the patient confirmed consent, `CONFIRM_CONSENT` also marks the PA-approved SMS and code as done, so the next screen is pricing. If the PA is approved after consent, the SMS and code still happen. Two invariant tests and one updated golden path pin both cases.

This is the pattern the step-module model describes: the PA-approved notification is a module with a condition (is the patient away?), not a fixed screen. When screen order moves into the workflow definition, this condition moves with it.

### Step 05: CoAssist screen list drives the route and the menu (tag `refactor/05-coassist-screens`)

`workflows/coassist/screens.ts` now holds two lists. A catalog lists every screen in menu order, with its label and group. An ordered rule list picks the screen for the current data (first match wins). `derivePatientRoute` calls `routeFor` for CoA_DTP, CoA_Copay and CoA_DME, so about 290 lines of hand-written `if` chain are gone. The hamburger menu for those three flows comes from `menuFor`. The generic helpers are in `engine/workflow/screens.ts`.

The golden and ladder fixtures record the route after every step. They did not change, so the new rules return the same routes as the old chain.

New tests (`coassist.screens.test.ts`): every screen a rule can pick is in the menu, every screen a scenario visits is in the menu, and every rule path has a catalog entry. A throwaway copy with the Order Tracker entry removed fails seven of them.

The menu changed on purpose. DME now lists its PA, pharmacy, cash-pay and order screens. Copay lists Pharmacy Selection. DTP and Copay list Copay Enrollment and the PA-denied cash path.

Not done yet:
- `DELIVERY_FLOW_PATHS` and the hard-coded `navigate()` calls still exist. Step 06 moved the CoAssist guard to the catalog (see below). The `navigate()` calls remain.
- The CRM stage list is still hand-written.
- Fax, PAP, PrES and iAssist still use the old chain and menu in `Header.tsx`.
- The Header change was not run in a browser.

### Step 06: CoAssist stay-put screens and automation live in the workflow (tag `refactor/06-coassist-automation`)

**Stay-put screens.** The global `DELIVERY_FLOW_PATHS` list no longer applies to CoAssist. Screens the patient may sit on while the data catches up are marked `sticky` in the catalog (`workflows/coassist/screens.ts`). `StateDrivenNav` reads them through `workflows/screenMaps.ts`. The list stays for Fax, PAP, PrES and iAssist. Behavior is the same as before, plus `/phone-verification` (which CoAssist visits after the SMS tap) is now in the catalog and the menu.

**Automation.** A rule can carry `then` (fire another event now or after a delay, marked `system` or `agent`) and `cancel`. Three things moved out of `portals/crm/pages/Index.tsx` into `coassist/rules.ts`:
- ENROLL starts BI (system).
- COMPLETE_BI submits the PA (system). For DTP and Copay the PA now needs `biResult === "coverage_found"`; DME still needs pharmacy covered and medical not. A BI that says no PA is required leaves the PA at `none`.
- The 3 second reveals for BI, PA and the DME provider transfer (agent). The CRM now sends `VIEW_STAGE` when the agent opens the tab and `LEAVE_STAGE` when they leave. The machine owns the delay and the outcome. Leaving the stage or a reset cancels the pending step. The PA outcome (approve or deny) comes from scenario content, not a React branch.

DTP and Copay COMPLETE_BI now sets `biResult` (it was null).

Fixtures changed on purpose. BI is running right after ENROLL, so the explicit RUN_BI and SUBMIT_PA steps are gone from the golden paths and the stage ladders. COMPLETE_BI now records `paStatus: submitted`. Field emails list the RUN_BI notice before the consent notice because that is the order it happens. Ladder stage 3 equals stage 2. Ladder stage 4 for DME now shows the PA submitted.

New tests (`coassist.automation.test.ts`) use a simulated clock: BI start, PA gating on the BI result, reveal timing at 2999 and 3000 ms, cancel on leave, cancel on reset, a late reveal after a manual completion, and a stage with nothing to reveal.

Not done yet:
- The DME BI outcome still comes from the CRM toggle buttons and rides on `VIEW_STAGE`. It belongs in workflow data.
- The appeal timers and the iAssist, Fax, PAP and PrES timers are still CRM effects. `machineOwnsAutomation` (`workflows/factoryFlows.ts`) switches a flow over.
- The manual "Complete BI" button in the CRM still sends COMPLETE_BI directly.
- None of the CRM or patient portal changes were run in a browser.

### Step 07: iAssist on the factory (tag `refactor/07-iassist-factory`)

Two copied 600-line machines (`iAssist.ts`, `iAssistPap.ts`) became `workflows/iassist/` (rules, scenarios, screens) on the shared factory. `iAssist_PA_Approved` and `iAssist_PAP` (the appeal) are two scenarios of one workflow.

**Event rename.** `ENROLL` is now `REFERRAL_RECEIVED` everywhere (source, tests, fixtures). It is the eRx arriving, not patient enrollment. A pure rename: 156 lines swapped and every test passed against the renamed fixtures. The snapshot key moved to v3.

**BI first, PA after.** Before, one referral started BI and submitted the PA at the same moment. Now the referral starts BI, and the PA starts when BI completes with a result that requires one. This is rule 11 for an `erx` workflow. iAssist BI no longer waits for patient consent (the old CRM effect did). A BI that says no PA is required leaves the PA at `none`.

**Appeal automation.** The "Initiate Appeal on PA denial" rule built in the Rules portal now reaches the machine as `SET_APPEAL_RULE` (the CRM reports the store value, and again after a reset). The machine files the appeal 2.5 seconds after a denial, or after the rule is activated on a case already denied. Turning the rule off cancels it. Opening the Appeals stage approves the appeal after 2.5 seconds (`VIEW_STAGE`). `appealRuleActive` is a new optional `WorkflowData` field.

**Undo in the factory.** iAssist had Undo and the CoAssist machines did not. The factory now keeps a snapshot per step, so every factory workflow has Undo (the CoAssist undo fixtures changed from unsupported to supported). One Undo takes back what a person did. A same-step automation (BI starting, the PA submitting) rides along with the step that fired it. A delayed reveal is its own step. VIEW_STAGE and LEAVE_STAGE are UI signals and are not steps. Undo and reset cancel pending delayed automations.

**Stricter ordering.** The old iAssist events were mostly unguarded. They now have preconditions like CoAssist: pricing needs the PA-approved SMS and code done, fulfillment needs a ship date (and payment for self-pay), an appeal needs a denied PA, and the appeal scenario never approves its PA. The "approved before the patient consents" rule from step 04 now applies to iAssist too, so that patient also skips the second SMS and code.

**Ladders.** `shell/iassistLadders.ts` holds the iAssist jump-to-stage lists and the ladder test covers them. The old ladder approved the PA while BI was still running, which the new order rejects.

Not done yet:
- The DME BI outcome still rides on `VIEW_STAGE` from the CRM toggle buttons.
- Fax, PAP and PrES still use the old machines, the CRM timers and the hand-written route chain and menu.
- `/pa-denied` and `/pa-approved` for the appeal flow stay on screen after the infusion is scheduled when no date is passed. This is pinned as it was.
- None of the CRM, patient portal or Rules portal changes were run in a browser.

### Step 08: Standard and PAP on the factory (tag `refactor/08-standard-pap`)

- Every flow now runs on a factory machine: `standardMachine` (Fax_QS_PA_Approved), `papMachine` (Fax_PAP_Audit and PrES_PAP, with PrES marked `legacy`), `coassistMachine`, `iassistMachine`. The old `workflowMachine.ts`, `presPap.ts` and the `SET_FLOW_TYPE` hack are gone. `derivePatientRoute` is a lookup and throws if a flow has no screen map.
- Shared intake rules live in `workflows/shared/intake.ts`. Both fax workflows use them. A fax or esign intake never starts a PA on its own. The PA is manual and needs a BI result that requires one.
- BI runs at consent for fax and esign, and at referral for erx. The CRM no longer fires RUN_BI or SUBMIT_PA. It only sends `VIEW_STAGE` and `LEAVE_STAGE`.
- `useEnrollPatient` and `useRunEBenefits` read `isPending` from `workflowData` (`patientInvited`, `biStatus`). They used to read machine children.
- Stage ladders now exist for all 10 flows (`client/shell/faxLadders.ts` added).
- Check in a browser: Fax and PAP golden paths, the PrES route chain, and the enroll and BI buttons in the CRM.

### Step 09: one UI kit and one `@/` alias (tag `refactor/09-ui-kit-alias`)

- The four portal `components/ui` folders were byte-identical (49 files each). They are now one folder at `client/ui/`. `use-toast`, `use-mobile` and `cn` live in `client/hooks/` and `client/lib/`.
- The `portalAliasPlugin` and the `@crm`, `@patient` and other portal aliases are gone. Portal code that used a portal-local `@/` path now says `@/portals/<name>/...`. 153 imports were rewritten by script.
- Pure re-export shims (`portals/*/hooks/useDemoState.ts` and friends) are deleted. Importers use `@/hooks/...`.
- `scripts/sync-portals.sh` and `scripts/setup-portals.mjs` are deleted. The portals are no longer synced from outside repos.
- Type errors fell from 198 to 2 because the duplicates and the alias guessing caused most of them. Baseline is now 2.
- Not run: `vite build` (the sandbox has no macOS binding). Run `pnpm build:client` and open each portal.

### Step 10: brand as committed JSON, `BRAND` and `enabledFlows` (tag `refactor/10-brand-json`)

- Each brand is `brands/<slug>/brand.json` with a typed schema (`client/brand/schema.ts`). Images live in `public/brands/<slug>/`. Vite inlines the brand chosen by `BRAND` (default `assistivan`) as `__BRAND__`. An unknown slug fails the build.
- `enabledFlows` filters the flow pickers. The first entry is the start flow. A saved session on a flow the brand does not enable falls back to the start flow. Assistivan and Boehringer show all flows they had before. Dexcom shows `CoA_DME`. TG shows the two iAssist flows. Boehringer omits `CoA_DME` (my guess: confirm).
- Removed: the boot fetch and its 3 second wait, `activeBrandCache`, `assetUrl`, every Netlify function, the Blobs store, the `/api` and `/uploads` redirects, the `/admin` route and `Admin.tsx`, `BRANDING_ADMIN_GUIDE.md`. All are in git history if the admin app is wanted later (audit item 6).
- Behavior change: the Client tab used to be fixed to TG. It now follows the active brand like every other portal.
- A brand test checks required fields, real flow ids and that every local image exists. Mutation checks (a bogus flow, a missing image) both fail the test.
- Gaps: six Dexcom images exist only in a deployed site's Blobs and were never committed. The test lists them as known missing. Four unreferenced images in `public/uploads` were deleted with the folder. `@netlify/blobs` and `@netlify/functions` are still in `package.json` until someone runs `pnpm remove` (the lockfile needs pnpm). Hardcoded brand and drug names in source are still there (Step 11).

### Step 11: brand and drug names out of source (tag `refactor/11-brand-copy`)

- 35 hardcoded names in 15 files now read the active brand: the patient pages (`PADenied`, `PAApproved`, `PaApprovedSms`, `CopayEnroll`, `BenefitPricing`, `PapUpdateSms`, `OrderShipped`) use `PROGRAM.drugDisplayName`. The Provider portal, Analytics, `samplePatients` and the Client tab banner use `BRAND`. The Rules portal route `/profile/wegovy` is now `/profile/default`.
- A test (`client/brand/__tests__/noBrandNames.test.ts`) fails when a brand or drug name appears in code or strings. Comments may name them. "CoAssist" is a workflow name and is allowed. A planted name in a page made the test fail.
- On the default brand the text is unchanged. Other brands now read their own drug name. Copy such as "Copay Program" is still the Assistivan wording with the drug name swapped in. Check Dexcom and TG screens for text that reads wrong.
- Still open: patient name, DOB and other identity data live in `patientStore` and `PATIENT_SEED`. The audit wants them in the scenario file. That is a separate step.

### Step 12: patient identity is scenario data (tag `refactor/12-scenario-identity`)

- The patient (Keanu Dixon and the rest) moved out of `patientStore.ts` into `client/workflows/persona.ts` as `DEFAULT_PERSONA`. `ScenarioDefinition` has an optional `patient` field that overrides single fields. `personaFor(flowType)` returns the shared persona, then the override, then the drug and dosage from the brand. A scenario cannot set the drug.
- `client/workflows/scenarios.ts` lists every scenario. A test checks each tested flow has one.
- `PATIENT_SEED` is now `personaFor(DEFAULT_FLOW)`. Nothing changes on screen. No scenario overrides a field yet.
- Not done, on purpose: per-scenario patients at runtime. About ten files still read `PATIENT_SEED` as a load-time constant (`caseWizardStore`, `samplePatients`, Provider lists, the iAssist dashboard). They need to read the store or the active scenario before an override can take effect. The sample rosters in `samplePatients.ts` and the Provider portal still hold their own names.

### Brand `extends` and the live-site brands (tag `refactor/13-brand-extends`)

- A brand can start from another with `"extends": "<slug>"`. `client/brand/resolve.ts` merges it at build time (objects field by field, arrays replace) and rejects loops and missing parents. `hikma` is the first user: the default look with the fax and iAssist flows. More default-look clients need only a short file.
- Four live-site brands were converted from their exports: Edding Genor, Hikma, Moon Lake and PharmaEssentia. Images came from the old sites. Edding, Hikma and PharmaEssentia use placeholder flow lists until the flows per client are confirmed.
- Hikma assets in `public/brands/hikma/` are left untracked on purpose, for a later real Hikma brand.
- Image isolation (tag `refactor/14-asset-isolation`): a build plugin deletes every other brand's folder from `dist/brands/` after Vite copies `public/`. The brand test requires each brand to use only its own folder or a parent's. Not run in a real build here: check `ls dist/brands` after `BRAND=hikma pnpm build:client`. It should list `hikma` and `assistivan` only (hikma only if it has files).

### Netlify readiness (tag `refactor/15-netlify-readiness`)

- Deleted `package-lock.json`, `deno.lock` and two scratch files. `pnpm-lock.yaml` is the only lockfile, so Netlify uses pnpm.
- `netlify.toml` pins `NODE_VERSION = "22.14.0"`.
- Still to do by hand: `pnpm remove @netlify/blobs @netlify/functions` (updates the lockfile), then commit `package.json` and `pnpm-lock.yaml`.

### Steps 14 to 58: assets, journeys, recipes, and client demos (tags `refactor/14-asset-isolation` to `refactor/58-free-drug-approval-text`)

Summarized from the tag messages on 27 Oct 2026. The type-error baseline held at 2 throughout. Tests grew from 211 (step 15) to 583 (step 58).

- **14 to 16, 20, 21: brand build.** Asset isolation (a build keeps only the active brand's images), brand tokens with the brand, accent, and action color split, and the dev-only `/demo-lab` page.
- **17 to 19, 48: forks and demos.** Forks and demos became platform concepts, with a fork-aware stage-jump ladder. A fresh machine starts on the selected demo's branches. The journeys branch merged to `main` (571 tests).
- **22 to 34: CoAssist as recipes.** Component types and recipes as data. BI, PA, pricing, and copay became forks. Rules got ids, moved into module files, and take their scope from recipes and forks. Screen route rules got ids and moved into modules. A composition proof and scenario end-state tests followed.
- **35 to 38: iAssist as recipes.** Recipes, forks, and rule modules for iAssist, plus a Servier pharmacy-transfer golden path.
- **39 to 47: coverage and medical transfer.** The DME special case became a generic CoAssist `bi` fork, and `CoA_DME` became `CoA_Coverage`. A shared BI component, a benefits panel, and iAssist assigned pharmacy led to the iAssist and CoAssist medical transfer scenarios. Exit `requires` can name a module variant.
- **49, 50: brand documents and cleanup.** Per-brand PDFs and a PA form viewer. Dead scripts and the Promote env removed. Documentation moved into `docs/`.
- **51 to 58: client demo content.** Buy-and-bill free-drug field and approval text, shared documents and copay views, income and credit check, collapsible stage sections, and notes from the 10/21 call. Steps 54 and 55 were tagged before a full test run, so rerun `pnpm test` on those tags before relying on them as restore points.

### Brand color fidelity (branch `brand-fidelity`, 2 Nov 2026)

Tests went from 993 to 1056. The type-error baseline held at 2. No engine fixture changed.

**Why.** A client's colors must show as the client set them, even below WCAG AA, and every patient screen must use the same colors. Before, the theme moved client colors to pass AA, the brand test rejected any it could not fix, and about 330 raw Tailwind palette classes plus inline hex values (including the old default teal `#007178` in input focus borders) sat outside the brand tokens. One brand could show two teals and two text colors.

- **Exact mode.** `colors.fidelity: "exact"` uses the colors as set, defaults text to the better of white and near-black, and needs a `source`. Contrast misses are warnings in the Demo Lab, not test failures. `onAction` and `onBrand` fix the text color for buttons and for brand fills (badges, check circles, chat header, confirmation, step row, solid tiles). RyzUp is exact with one teal and white text.
- **Tokens only.** Added fixed neutral and status tokens (`arx-white`, `arx-black`, `arx-success*`, `--arx-on-primary`, icon inversion variables). Every patient screen outside the phone-chrome screens reads tokens. `tokensOnly.test.ts` fails on a raw palette class, hex, rgb, or color word. `patient.tokenPairs.test.tsx` renders every step of every golden path and checks that each brand fill carries its own text token and inline styles use tokens. Both were checked against a deliberate violation.
- **Fidelity report.** `client/brand/fidelity.ts` measures each applied color against the client's (OKLab distance), lists every color the journey draws with, and flags buttons that differ from brand fills. The Demo Lab shows it and its form sets `onAction`, `onBrand`, and exact mode.
- **Scanner.** `pnpm brand:scan <url>` proposes an exact colors block with evidence. It ignores hover and status variants and stock framework colors. On the RyzUp source site it finds the brand teal and proposes no accent or action.

**Fixed along the way.** `OrderTracker` formed its date at import time, which made the patient render fixture change daily (patient-view branch). A few small value changes from tokenizing: the 404 page's gray and blue became body-copy and link tokens, the Header's inline grays became slate and body-copy, and input focus borders now follow the brand.

**Not run in a browser.** Patient screens in a real layout. I read the Demo Lab's fidelity panel for RyzUp in a browser and checked generated CSS variables, nothing more. The rendered test reads classes and styles in jsdom, not pixels, and covers the screens the golden paths reach. Screens off those paths are covered by the source test only. The scanner was run once against one site.

**Merge note.** The patient-view branch adds two text-message screens under `portals/patient/skins/patient/`. `tokensOnly.test.ts` already lists them as phone chrome. Its skin screens and `TwoFactorShell` must pass the test when that branch merges.

The "Not yet done" items from step 01 are done: auto-advance timers run in the machines as `after` transitions, PA preconditions are enforced, and screen order comes from `screens.ts`.

### Patient view, step 00: baseline (tag `patient-view/00-baseline`)

Plan: `docs/plans/arx-demo-patient-refactor-plan.md`. Branch `patient-view`, off `main`. No source changed. `main` was green first: 987 tests, type-error baseline 2.

Added the leak guard for the patient view work: `engine/__tests__/patient.render.test.tsx`. It mounts the real patient portal against the real machine in the default view. For each of the 22 scenarios it records the visible text of the patient's screen at the start, the middle, and the end (fixture `ui/patientRender.json`). A later skin step that changes the default view shows up as a diff in that fixture. Engine fixtures must not change during skin work.

- The test sits in `engine/__tests__/` beside `crm.render.test.tsx`, because the fixture helper lives there.
- It records text only, not styles or layout. A pure CSS leak will not show up. The browser comparison after steps 3 and 6 still has to be done.
- Not done here: the `archive/patient-fork` tag on `../arx-demo-patient`. That repo is read-only for this work, so the tag is left to be made by hand.
- Not run in a browser.

### Patient view, step 01: view plumbing (tag `patient-view/01-view-plumbing`)

The view is now shell state with no visible change. `demoStore` holds `view` (`full` or `patient`). The brand schema has `enabledViews` and a per-demo `view`. The view starts from the saved session value, then the demo's pin, then the brand's first view (the `?view=` URL read was removed later, see tag `patient-view/25-view-switch`). A skin resolver returns the `Header` and `Footer` for the current view, and both views return today's components. `patientRender.json` and every engine fixture are unchanged. Tests 1010 to 1041, type-error baseline 2.

- **Rules in `shell/view.ts` (pure).** The view to start in is the URL, then the saved one, then the demo's pin, then the brand's first enabled view. A view the brand does not enable never wins. The toggle shows only when a brand lists more than one view (used from step 2). A brand with no `enabledViews` gets `full` and no toggle.
- **Store.** `selectDemo` opens a demo's pinned view and keeps the current view for a demo with no pin. `resetDemo` keeps the view. A saved session with no `view` takes the default, so open sessions survive and the persist key and version did not change.
- **Brand test.** `viewProblems` fails an unknown view, an empty or repeating `enabledViews`, and a demo that pins a view the brand does not enable.
- **Rule 2 test.** `skin.rule2.test.ts` scans source for reads of the view. Only `skin.ts`, `view.ts`, and `demoStore.ts` may read it. The patient portal now takes `Header` and `Footer` from `useSkin()`.
- **Plan change.** The plan says `view` persists through "the one persistence helper". No such helper exists (about 14 files call `sessionStorage`), so `view` rides in `demoStore`'s existing persist block. A real helper is still open.
- **Not run in a browser.** The `?view=` read and the saved-view restore are covered by unit tests only. Nothing reads `view` in the UI yet, so a browser check waits for step 2.

### Patient view, step 02: patient shell layout (tag `patient-view/02-patient-shell`)

In the patient view the shell shows the patient portal alone, with no layout buttons, and the header has a Full / Patient toggle for brands that list more than one view. The full view with the current brands is unchanged. `patientRender.json` and every engine fixture are unchanged. Tests 1041 to 1050, type-error baseline 2.

- **Policy lives in `shell/view.ts` (pure).** `shellPolicy(view)` names the portals a view shows and whether it stays in one panel. `toggleOptions` builds the toggle's buttons. `skin.ts` exposes both through `useShellView()`, so `DemoShell` never reads the view (rule 2 test still passes).
- **`DemoShell` edit (about 15 lines).** The tab strip, the panels, and the redirect effects all take the portal list filtered by the policy. The existing single-panel redirect sends a presenter on `/hub` to `/patient`. A split layout collapses to single when the view is patient. The toggle is `shell/ViewToggle.tsx`.
- **Other portals unmount in the patient view.** They drop out of the list the shell maps over. Workflow state lives in the machine, so progress survives switching back, and a test checks that. Local React state in those portals (for example the open CRM tab) resets.
- **Step bar stays in the patient view.** The plan replaces presenter chrome in step 5.
- **Tests.** `shell.render.test.tsx` renders `DemoShell` twice over: with the real brand (every tab, layout buttons, no toggle, the leak guard for the header) and with a brand that enables both views (patient alone, no layout buttons, toggle round trip keeps `workflowData`). It mocks `enabledViews` because no brand lists it before step 7.
- **Still over the size rule.** `DemoShell.tsx` is 1088 lines. This step added 15 and did not split it. The split is a separate step.
- **Not run in a browser.** No brand enables the patient view yet, so the toggle cannot be seen in the real app. The checks above run in jsdom.

### Patient view, step 03: patient skin (tag `patient-view/03-patient-skin`)

The patient view now has its own two-factor screens and a tap cue on the text-message screens. The full view is unchanged. `patientRender.json` and every engine fixture are unchanged. One new fixture, `ui/patientRenderPatientView.json`. Tests 1050 to 1086, type-error baseline 2.

**The plan's premise did not hold for most of this step.** The fork is the older code, not a restyled one, so most of what the plan listed has nothing to port:

- **CSS and Tailwind.** The fork's `global.css` is a subset of the reference's and its Tailwind config adds nothing. Copying it would drop the `arx-action`, `arx-link`, `arx-strip` tokens and the type scale. No CSS was ported. The shell root now carries `data-shell` (from `useShellView()`) so a later skin can hang CSS on `[data-shell="patient"]`. Nothing uses it yet.
- **Header and Footer.** The fork's Header diff is its hand-written per-flow menus (`flowType ===` chains), which rule 13 replaced with the generated menu. Its Footer is the older 10px text. The skin keeps the default Header and Footer in both views.
- **`MedicationDelivered`.** The fork's adherence block and mock video check `flowType === 'Fax_QS_PA_Approved'`, dispatch `VIEW_FIRST_DOSE_EDUCATION` (it exists only in the fork's machine), and read the fork's phase nav. Not visual-only. Not ported. It belongs with step 5, and the new event needs its own decision because it would move engine fixtures.

**What was ported** (`portals/patient/skins/patient/`, slots in `shell/skin.ts`, routes in `portals/patient/index.tsx` render the slot):

- `TwoFactorShell` and `OtpBoxes` (boxed code with the SMS-autofill bubble), used by patient-skin `OTPVerification` and `PaApprovedOtp`.
- Patient-skin `SMSMessage` and `PaApprovedSms`: the reference pages plus a pulsing dot beside the link and a "Tap the link above to continue" hint.

**Logic differences found in the fork's pages, and what was decided:**

- **Code length.** The first enrollment code takes 8 digits (`83145897`) in both views. The PA re-check takes 8 in the patient view (`20439761`) and 6 in the default (`314589`). A change to the code in one skin will not change the other.
- **Phone check.** Removed (see "No phone-number step" below).
- **`PapUpdateSms` and `PapUpdateOtp`.** Left alone: they differ from the fork by 3 and 6 lines.
- **Other text-message screens.** `CashOfferSms`, `ProviderTransferSms`, `PapTransferSms`, and `PapUpdateSms` also ask the patient to tap a link and have no cue. The fork never had them. Left alone, open for a decision.

**Drift guard.** The skin's `SMSMessage` and `PaApprovedSms` are copies of the default pages, because the default components stay untouched (plan rule 3). `patient.skinRender.test.tsx` walks every scenario and, at every step on one of those routes, checks the patient view reads exactly like the default view plus the cue. The two-factor behavior is tested against both skins (`patient.skin.test.tsx`): same events, same next route, wrong code rejected.

**Browser check (Chrome pane, dev server on port 8091).** Done with a temporary `enabledViews` edit to `brands/assistivan/brand.json`, reverted before the commit. Seen with the Standard demo: the toggle, the patient view (one tab, no layout buttons, `data-shell="patient"`, URL `/patient`), the SMS screen with the cue, the phone screen, the eight-box code screen with the autofill bubble, the autofill tap landing on Confirm Details, and the full view showing the unchanged default pages (no cue, six-digit input). I reached the SMS screen through the patient menu after a stage jump, because the patient view has no way to send the enrollment invite until step 4. Not seen in a browser: any scenario but Standard, `PaApprovedSms` and `PaApprovedOtp` (jsdom only), the wrong-code path, the Split 2 and Split 3 layouts, and the visual comparison against `main` pixel for pixel.

### Patient view, step 04: Trigger panel (tag `patient-view/04-trigger-panel`)

The patient view has no CRM, provider, or iAssist app, so it now carries a Trigger panel in the shell header. It is read from the workflow definition, not from a list of events. The full view has no panel. `patientRender.json`, `patientRenderPatientView.json`, and every engine fixture are unchanged. Tests 1086 to 1120, type-error baseline 2.

**What the panel shows** (`engine/workflow/triggers.ts`, pure, rows computed from the rules and the stage map for the running scenario):

- **Agent steps.** A `VIEW_STAGE` rule whose automation is `agent` and whose precondition holds now: "Open BI", "Open PA", "Open Appeal". Pressing it sends `VIEW_STAGE`, the machine reveals the result after its own delay (3 s today), and the panel sends `LEAVE_STAGE` when the result lands, as the CRM does when the tab closes. Closing the popover does not cancel the reveal. Leaving the patient view does, as closing the tab does.
- **Manual steps.** Events another app sends (`emit.portal` is not `patient`) that the rules allow now and no automation sends: the referral, the invite, the provider's PA submission, the Triage pharmacy pick, Fill, Ready, Ship, Deliver, and so on.
- **Runs on its own.** Events a `system` automation sends in this scenario, with its delay. No button. The same event is `system` in one scenario and `manual` in another: the PA starts on its own for eRx workflows and waits for the provider's submission on fax.
- A step whose rule would change nothing is hidden, so a repeated press is never offered.

**Changes to workflow files (metadata only, no machine behavior).** Each workflow now exports its `WorkflowDefinition` beside its machine, and `workflows/definitions.ts` has `definitionFor(flowType)`. `Rule.autoOnly` marks events only an automation sends: the BI result, the PA decision, the appeal decision, the provider transfer notice, and filing the appeal. The panel never offers these as buttons, because the presenter does not pick a branch (CLAUDE.md rule 14). A test fails if an agent automation can send an event whose rule is not marked. `Rule.from` names the sending app for a rule that logs nothing (`SET_APPEAL_RULE`, the Rules portal's switch).

**Payloads** (`shell/triggerPayloads.ts`). Two manual events need more than their type: `SELECT_PHARMACY` (a pharmacy, from the same list the CRM Triage tab offers) and `SUBMIT_COPAY_CLAIM` (a date of service). This table is hand-written because the rules read the payload inside their own functions.

**Test.** `triggers.panel.test.ts` plays every golden path with only the patient's own events and what the panel offers, and fails with where it got stuck. Three findings came out of it:

- **Standard has no denied branch.** The scenario's PA outcome is `approved` and no app can deny it. `fax-standard-pa-denied` sends `DENY_PA` directly, so the denied branch exists only in tests. Listed in `CANNOT_FINISH` with the reason. The list only shrinks.
- **Outcome golden paths need the demo's branch.** Paths that deny a PA or land on another coverage result send that outcome directly. The test starts them with the fork choice a demo would pass (`DEMO_CHOICES`).
- **The iAssist appeal needs the Rules portal's switch.** Filing the appeal only happens when "Initiate appeal on PA denial" is switched on there. The golden path jumps over it. The panel offers the switch as a manual step (`ALSO_FIRE`).

**Browser check (Chrome pane, dev server on port 8091, temporary `enabledViews` edit reverted).** Seen with the Standard demo: the panel at the lock screen with "Referral received" and "Complete provider PA", the patient SMS screen after the referral, the patient screens to the upload step, the "Open BI" agent row with a 3 s wait, "Submit PA" appearing after the BI result, "Open PA" after the submission, the Triage pharmacy picker with its select, Fill, Ready, Ship, and Deliver pressed in turn, and the step bar showing all eight stages done. The full view showed no Trigger button, the usual tabs and layout buttons, and no console errors. Seen with CoAssist DTP: "Referral received", then "Open BI", then "Open PA" with no "Submit PA" (the PA started on its own). Not seen in a browser: the other eight scenarios, the Rules-portal switch row, the date-of-service input, and a denied path.

**Observations, not fixed here.**
- After the Standard run reaches Medication Delivered, the patient screen stays on the sticky "Thanks!" screen until "Got it", and then lands on Home, not Medication Delivered. This matches the full view, where the same stay-put screen applies.
- "Complete provider PA" is offered from the first moment of Standard. The rules allow it.

### Patient view, step 05: guided phase rail (tag `patient-view/05-phase-nav`)

The patient view is handed to a client to drive alone, so it now has a phase rail that tells them what to do: a list of the scenario's stages, a marker for where the case is, Next, Back, and a click on any stage to jump. The Trigger panel is a presenter tool behind a "Presenter" toggle, off by default. The full view is unchanged and keeps its step bar. Every fixture is unchanged. Tests 1120 to 1194, type-error baseline 2.

The plan's step 5 also had `StepExplainer`. That moves to step 06 (notes keyed by stage label). Steps after it shift down by one.

**One stage list.** The jump list and the replay moved out of `DemoShell` into `shell/stageJump.ts` unchanged (`stageList`, `jumpEvents`). The header's jump menu and the rail both read them, so they cannot disagree. `stageLadders.test.ts` now calls `jumpEvents`, the real dispatch, not a mirror table. `DemoShell` went from 1088 to 952 lines. `useStageJump` is the one hook that resets and replays.

**Which stage the case is on** (`shell/stageAt.ts`). Each stage's ladder is replayed on a throwaway machine to get its progress (counters that only go up). A stage is reached when the case shows at least half of what it adds over the stage before. A case that took another path still counts (the ladder pays for the order, the story does not). Tests: replaying every stage of every scenario, on every `bi` fork exit, lands on a stage with the same progress. No golden path ever moves backwards, and one that delivers ends on the last stage.

**What Next does** (`shell/guidedNav.ts`). It works on the first stage with work left, in the ladder's order, so the patient consents before the PA is decided. If one of the Trigger rows (an agent opens a stage, another app sends an event) is part of that stage, Next sends it. If the next thing is the patient's own tap, Next is off and says "Continue on the phone: SMS Verification", using the screen label the patient route already has. When the ladder list ends before the story does (a transfer, then the pharmacy steps), Next sends what still moves the case on. When the Rx is delivered or the last stage is fully done, it says "Journey complete".

**Test.** `guidedNav.test.ts` plays every golden path with only Next and the story's phone steps. It fails with where Next left the client stuck, as the step 4 test does for the panel. All pass except one in the allow-list, as before: the Standard scenario has no denied branch.

**Finding, not fixed.** In iAssist Medical Transfer the transfer pharmacy is assigned at `VERIFY_PA_APPROVED_OTP`, but `CONFIRM_CONSENT` marks that code verified without assigning it. If the PA is approved before the patient consents (possible from the Trigger panel or the full view), the case ends with no pharmacy assigned (`selectedPharmacy` is null). The CoAssist rule assigns it at consent. Guided Next never reaches this, because it follows the ladder's order. I left the rule alone. It needs a decision, and it would move fixtures.

**Plan change.** The plan listed Next, Back, and phase jump as the fork's presenter chrome. They are the client's guide, so they stay. The audience note is in the project memory.

**Browser check (Chrome pane, dev server on port 8091, temporary `enabledViews` edit, reverted).**
- **Standard, seen:** the rail in the patient view with no step bar. Next walked the whole journey: Referral, Invite, then "Continue on the phone: SMS Verification". I did the patient screens (text link, phone, code, details, consent, signature, skip upload). The rail then read Stage 3 and offered Open BI, Submit PA, Open PA, Select pharmacy, Fill, Ready, Ship, Deliver, and ended on "Journey complete" at Stage 8 of 8. Back went to Stage 7 and a click on Benefits Investigation jumped to Stage 3. The Presenter toggle showed and hid the Trigger button.
- **iAssist Appeal and CoAssist Coverage, partly seen:** each showed its own stage list. Next fired the referral and then said to continue on the phone. I did not drive them through the patient screens.
- **Not seen in a browser:** the other eight scenarios past their first Next, Back from the middle of a fork scenario, and the rail on a narrow window (the rail is 280 px).

**Unrelated.** A folder `public/brands/alkermes-ryzup/` appeared untracked in the working tree during this step. I did not create it and did not commit it.

### Patient view, rebase and port from the fork (branch `patient-view-rebase`, tags `patient-view/06` to `patient-view/13`)

The patient-view branch was 133 commits behind `main`. It was rebased onto `main` on a new branch, then the newer patient screens in `../arx-demo-patient` were ported into `main`'s structure. Tests went from 1868 on `main` to 2414. The type-error baseline is 0. Not merged to `main`. Nothing here has been run in a browser.

- **06, rebase.** Conflicts were in `DemoShell.tsx`, `brand/schema.ts`, `triggers`, and the stage ladders. `main`'s structure won and the view logic stayed. The trigger panel and the rail now read the definition: `Rule.probe` gives a rule's own payload (the prescriber's NPI and PIN), `Rule.from` accepts the Gateway tab, and trigger kind is judged per scenario, so `SUBMIT_PA` is manual on a fax scenario and a result on a CoAssist one. `stageJump.ts` is one dispatch, and each ladder module owns its labels. This fixed a bug on `main`: the jump menu sent HCP enrollment, web copay and the APA scenarios to the Fax ladder. The skin screens read tokens only.
- **07, brands.** `enabledViews: ["full", "patient"]` is in the eleven standalone brand files and the template. Hikma, Lilly and RyzUp inherit it from Assistivan. The template's `extends` could not set it once for all brands, because most brands are standalone.
- **08, toggle.** It sits beside the demo picker in the `DemoShell` header. The view survives a demo switch, Reset All and a stage jump.
- **09, matrix.** `view.matrix.test.ts` reads every committed brand and demo. `shell/portals.ts` holds the tab list so tests need not load every portal.
- **10, triage intake.** Additional medications, allergies and the pharmacist question are inline in the Standard workflow, with ordered preconditions. `nextPath()` reads the screen catalog, so a screen never names its successor.
- **11, adherence.** Articles, refill, the re-verification placeholder (labeled, no behavior) and the BI tracker. The five fork events are rules with preconditions. `ANNOUNCE_PA_APPROVED` is an agent step that nothing reads yet.
- **12, journey and rail.** The fork's explainers are `journey` metadata on the Standard definition, read by a `StepExplainer` skin slot. The rail asks for the intake and the steps after delivery, and Next waits for a patient step that comes before a back-office step.
- **13, 2FA and fixes.** The skin's two-factor screens are the fork's, tokenized. The patient view asks for a typed phone number, not the last four digits on file, because the client drives it alone. Of the fork's fixes, only `forceNav` reproduced on `main` (the phone stayed frozen when the shell fired a step), and it is ported. Back as RESET plus replay and the phase jump do not reproduce, and tests guard them.
- **18 to 20, Skip.** On a patient step the rail's Next becomes Skip. Next still fires the back-office step. Skip sends the patient's steps in that stage, as real machine events with the ladder's sample payloads, each checked with `can()` first. A refused event stops it and the rail says which. The phone follows through `forceNav`. Two gaps made Next call a step the patient's when it was the agent's or the provider's, so Skip had nothing to send. Both are fixed (tag `patient-view/24-next-gaps`). `APPROVE_PAP` was the CRM agent's step but logged on the patient's side, so it had no Trigger row. A rule's `from` now wins over its log portal, and `APPROVE_PAP` says `from: "crm"`. The DTP ladder approved the PA whatever the `pa` fork picked. It now follows a denied pick: it denies the PA, sends the cash offer and the payment, then the address and date. `guidedNav.skip.test.ts` fails if a scenario is left in its no-safe-Skip list after it passes, so the gap cannot hide again.
- **22, Skip in the browser.** All 22 demos were driven with Next and Skip in the Chrome pane. It found two things in the shell, both fixed. A demo's recipe (signature and insurance capture) was missing from the stage ladders and from the trigger rules, so Skip sent `CONFIRM_CONSENT` too early and the machine refused it. Ladders and rules now read the scenario with the demo's recipe laid over it (`scenarioOf`). The web enrollment pages kept their step in local state, so a submit sent from the shell left the phone on the first page. They now follow the case, as they already did for Undo.
- **25, view switch.** The Full and Patient button pair is one "Patient view" switch (`role="switch"`), still beside the demo picker. The `?view=patient` URL read and `viewFromSearch` are gone, because the URL lost to a saved view and the switch does the job. `resolveView` takes the saved view, then the demo's pin, then the brand's first view.

**The fork's `navigate(-1)` bug does not apply to `main`.** The fork's `EnrollmentShell.tsx` and `Admin.tsx` call the browser's history. On `main`, `EnrollmentShell` uses `usePatientBack`, which undoes the last step and only then steps the portal's own history, and that history never leaves its first entry (`portalRouter.test.ts`). There is no `Admin.tsx`, and `/admin` does not ship in client builds.

**`arx-demo-patient` is retired** once these are merged. It is not deleted. What it still holds and why it was not ported:
- Its own engine (`workflowMachine.ts`, `WorkflowEngine.ts`, `workflows/*.ts`): one machine per scenario, copy-pasted. `main` has the shared factory (rule 1).
- Branding admin (`Admin.tsx`, the `netlify/functions/admin-*` set, `brand-active`, `serve-upload`, the asset library and color picker): brand config is committed JSON, and `/admin` must not ship to clients.
- `standardPhaseNav.ts`: phases, pills, Back and jump replay lists. The journey metadata, the ladders and the trigger rows replace them. The "Not needed" pills for PA appeal and financial assistance were not carried over.
- `DemoConfigurator.tsx`: the header picker, the Demo Lab and Reset All cover it. Its three behavior toggles were stored and never read.
- `triggerEvents.ts`: replaced by `engine/workflow/triggers.ts`.
- Vendored `components/ui/*`: `client/ui` is the one kit.
- Standard behavior `main` does not have, left out because it was not on the list: the patient-side address, date and delivery confirmation events, the PA-approved text and code re-check for Standard, the "order in pharmacy" wording, the tracker split into Preparing, In transit and Delivered with a hold on Delivered, and a sample first-dose video loaded from YouTube.
- Docs (`ARCHITECTURE*.md`, `CONSISTENCY_*.md`, `PROMPTING_GUIDE.md`), `package-lock.json`, `deno.lock`, and `dist/`: out of date or against the repo rules.

**Findings, not fixed.**
- `DemoShell.tsx` is 885 lines, over the 600 limit.
- About one full test run in three reports 109 of 110 test files with no failure. Two jsdom render files drop out. Repeated runs are green and the cause is not found.
- `main`'s `CoA_HCP_Enroll` test checked a ladder the jump menu did not use. The dispatch now matches the test.
- The three bugs the Skip browser sweep found on `main` are fixed (tag `patient-view/23-main-bugs`). `OrderTracker.tsx` ran `useBridge()` after two early returns and crashed on a Reset or demo switch off the retail tracker. `RESET` merged old fork picks into a demo that picks none, so "CoAssist Copay" after "Denied PA Bridge" ran the denied path. `HcpSite.tsx` stayed on its product page when the shell sent the submit. Each has a test that fails without the fix.

**Needs a browser check.** Everything above reads classes and text in jsdom, not pixels.
- The "Patient view" switch beside the picker on a few brands, including one with `fidelity: "exact"`.
- The patient view's three columns (rail 280 px, phone, "Behind the scenes" 340 px) on a laptop-width window, and `StepExplainer` in the brand's colors on a dark shell.
- The new screens in the phone frame: the intake, the BI tracker, "Staying on track", the refill and re-verification screens, and the status rows' step-row colors under an exact-fidelity brand.
- The boxed two-factor screens, the SMS tap cue, and the phone-number entry.
- Next, Back and jump end to end for Standard, including the phone following a Trigger panel step (`forceNav`).
- The first-dose guide sample, and a brand that sets an education video.
- Every demo of the other nine scenarios through the rail. The matrix proves the patient portal is the only tab, not that each demo plays.
- Skip: all 22 demos were driven with Next and Skip and finish, bar `HCP Enrollment` (the rail ends at consent, as the scenario does). `iAssist Buy and Bill, Free Product` finishes since the PAP approval got its row. No brand demo picks a denied DTP, so that ladder is covered by tests only. Not seen in a browser: Back and Reset after Skip outside Standard, and swiping the web demos' lock screen open.

## Short answers

**Simplify what?** Four things drive most of the complexity: customer variants kept as diverged branches, six near-identical workflow machines, three vendored copies of every portal UI kit, and a brand system whose live source of truth is per-site Netlify Blobs.

**Separate brand admin app?** Yes, but split it by contract, not by building a second full app yet. Committed brand JSON becomes the source of truth. The demo reads it at build time. Admin becomes an optional tool that writes that JSON, and it never ships on client-facing sites.

**Was Blobs the wrong choice?** Right primitive for uploaded images. Wrong source of truth for brand config. Per-site isolation is what forced the Promote feature and most of the redirect workarounds.

**Keep one Netlify site per client.** That gives clean deploys and an isolated share URL. Point every site at `main` and select the brand with a `BRAND` environment variable. Branches remain for short-lived feature work only.

**Better way to manage workflows?** Keep XState. Separate workflows (the platform choreography across apps) from scenarios (outcome variants on one workflow). One machine per workflow, scenarios passed in as data. CoAssist DTP, Copay, and DME become three scenarios of one workflow. See section 2.

## 1. Client variants live in branches instead of config

Context: each client gets its own Netlify site pulling a specific branch. The sales team demos from it, and sometimes the client receives the URL. That model is sound and stays. The issue is what sits on the branches.

| Branch | Ahead of main | Reality |
|---|---|---|
| Celldex, Edding, Hikma, MoonLake, PharmaEssentia | 0 | Branch in name only. No code difference from `main`, so these sites can point at `main` today. |
| wf2-PAP, wf3-coassist, wf3-coassist-v2, wf4-iassist, WF5-PrES-PAP, WF-All-Field-Portal, All-Field-Portal, builtin-brand-uploads-fix | 0 | Fully merged. Safe to delete. |
| Boehringer | 16 | Hand-edited copy across 32 files (Assistivan to Jascayd, dosage, patient name). Behind main by 88 commits. |
| Dexcom | 8 | Real feature work: new `CoA_DME` workflow (798 lines), `resetToStage.ts`, 9 new patient pages, +355 lines in `DemoShell`. |
| TG-Therapeutics | 4 | Copies the whole CRM into `portals/client/` (about 7,000 lines) to scope it to iAssist flows. |

Problems:

- Dexcom and TG hold features `main` lacks. A refactor off `main` will collide with them. Merge or port both first, or the refactor starts with known drift.
- Dexcom has 18 `.fuse_hidden*` junk files committed, about 9,000 lines of dead workflow copies. Remove them before merging.
- Boehringer proves brand copy is hardcoded. Brand and drug names still appear in about 12 source files (`CopayEnroll`, `provider/index`, `PADenied`, `samplePatients`, `caseWizardStore`, and others).
- Six remote `ai_main_*` branches look like generated leftovers.

**Fix:** keep one Netlify site per client, but point every site at `main`.

- Client identity becomes data: a brand JSON, plus a scenario file for patient name, drug, dosage, and sample data.
- Each site sets `BRAND=<slug>`. The build bundles that brand and scenario.
- Per-client behavior becomes config, for example an `enabledFlows` list. Dexcom shows `CoA_DME`. TG shows the iAssist flows and the scoped CRM view. This replaces the 7,000-line CRM copy in `portals/client/`.
- Do not serve all brands from one site by hostname or query string. A client could reach another client's brand. Separate sites keep isolation and a clean share URL.
- Changing a client's brand costs one redeploy. For a sales demo that is acceptable, and it removes the need for Promote.
- Branches stay for short-lived feature work and merge back. Long-lived client branches are what caused the drift (Boehringer is 88 commits behind).

## 2. Workflows: strong engine, copy-paste authoring

What works: XState as the single source of truth, delayed transitions, snapshot undo, a registry. `ARCHITECTURE.md` is accurate on this.

What hurts:

- `createEvent` is copy-pasted into 6 files. So is `INITIAL_WORKFLOW_DATA`.
- `coaCopay.ts` differs from `coaDtp.ts` by 99 of 719 lines. Its own header says it "started as a direct copy." `iAssistPap.ts` differs from `iAssist.ts` by 195 of 585.
- Per-workflow knowledge is spread across about 15 files through `flowType ===` checks: `DemoShell` (15), CRM `Index` (9), `WorkflowEngine` (9), `DeliveryDate` (6), provider (5), `DeliveryAddress` (5), plus many more. Adding a workflow touches six places in `ARCHITECTURE.md`'s own checklist, and Dexcom adds more (`resetToStage`).
- `README.md` says `PrES_PAP` reuses PAP steps end to end and `CoA_Copay` runs the same stages as DTP. Those are config differences carried by whole files.

**Fix: separate workflows from scenarios.**

The current `FlowType` list mixes two ideas. A **workflow** is a platform choreography: which apps take part (CRM, Patient, Provider, Field, iAssist), which app starts, the stage spine, and which app owns each interaction. A **scenario** is a variant that runs on that choreography: different outcomes and content, same apps and same spine.

The code already shows this. `CoA_DME` handles three coverage outcomes inside one machine, driven by `pharmacyBenefitStatus` and `medicalBenefitStatus`. `Fax_QS_PA_Approved` and `Fax_PAP_Audit` already share one machine. `CoA_Copay` is 86% `CoA_DTP`.

Proposed shape (the grouping below is my read of the current flows; confirm it):

| Workflow | Scenarios |
|---|---|
| Standard (fax) | PA approved (the machine also supports PA denied) |
| PAP | Fax PAP with 90-day audit, PrES (provider e-sign intake, legacy but supported) |
| CoAssist | DTP cash pay, Copay, DME (pharmacy covered, medical covered, no coverage) |
| iAssist | PA approved, PA denied with appeal (uses the Rules app) |

PrES is a scenario of the PAP workflow, not a workflow of its own. Its story: BI returns no coverage, the patient goes to the PES to apply for assistance, gets enrolled in the free-drug program, and the Rx goes to the pharmacy while the patient's tracker shows it processed, sent, and delivered. The only difference from Fax PAP is the intake (the provider e-signs instead of faxing). No PA is involved, so intake changes the opening screens and nothing else. Mark it `legacy: true` in its definition: keep it working and tested, label it in the picker, and invest no new features.

Build it in three layers:

1. **Workflow definition** (one per workflow): participating apps, entry app, stage spine and labels, route table per app, and the events each app can send. This is the platform-interaction model.
2. **Scenario** (small data object, many per workflow): outcome choices (BI result, PA approve or deny, pricing path, terminal state), extra or skipped stages, and content overrides. Scenarios do not contain state-machine code.
3. **One machine per workflow**, built by a shared factory. The scenario enters as XState `input` and guards read it from context. Where a scenario needs extra states (DME provider transfer, appeal), add them as state fragments that the factory includes only for that scenario.

### Findings from building the test harness (17 Oct 2026)

Driving every flow headless showed things the first pass missed:

- **The machines do not own the timing.** `ARCHITECTURE.md` said delayed transitions live in XState. They do not. BI completion, PA approve or deny, and appeal filing are `setTimeout` effects in `portals/crm/pages/Index.tsx`. The CRM component also picks the outcome (for example, which DME scenario, or deny instead of approve for `iAssist_PAP`). That is scenario logic living in UI code. There are 51 `setTimeout` calls across the portals. This is the strongest argument for the scenario model: outcomes and timers move into scenario data and machine `after` transitions.
- **Undo is inconsistent.** `CoA_DTP`, `CoA_Copay`, and `CoA_DME` ignore `UNDO`. The other five flows restore the previous step.
- **Pinned as-is, confirm intent.** After `DELIVER_RX`, the CoAssist flows stay on `/order-tracker` on purpose (a code comment in `derivePatientRoute` says so), and the iAssist approval flow does the same. The Fax and PAP flows go to `/medication-delivered`. The iAssist appeal flow stays on `/pa-approved` through delivery, which nothing explains.
- **Rules portal state lives outside the machine.** The iAssist Appeal scenario is the only one that uses the Rules tab. The story: the PA is denied and the CRM says a letter was sent to the provider (`statusLabel: "Letter sent"`, which is not true). The presenter opens Rules, builds a rule, and activates it. The appeal then files itself and gets approved. Today the rule's "active" flag is `appealRuleActive` in `rulesPortalStore` (a separate Zustand store). A CRM React effect watches it and dispatches `INITIATE_APPEAL` after 2.5 seconds. So the one cross-app interaction in this scenario bypasses XState: reset, undo, and persistence each treat it separately, and the machine accepts `INITIATE_APPEAL` with no rule at all. The golden-path test for this scenario skips the rule step for that reason.
- **Four missing `WorkflowData` fields** in five machines were fixed (they started as `undefined`).

The tests cover the machines and route logic only. They do not cover the React timers above. After those move into the machines, the same event lists can run with no UI.

### Ordering and automation rules

Real causal rules need to live in the workflow definition once and apply to every scenario. The example: the BI result decides whether a PA is required, so the PA cannot start until BI returns. In an automated workflow like CoAssist, the system fires BI at enrollment and fires the PA the moment BI says one is required. The delays that make this look like automation are pacing only, not logic.

What the code does today (probe run on 17 Oct 2026, limited to two checks):

- Right after `ENROLL`, no flow accepts `SUBMIT_PA`. The basic order holds.
- After BI reports no coverage, `CoA_DTP` and `CoA_Copay` still accept `SUBMIT_PA`. The Fax, DME, iAssist, and PrES machines do not. The same rule is enforced in some machines and not others.
- The iAssist machines put BI and PA in flight at the same instant, on `ENROLL`. A recent TG commit did that on purpose ("BI and PA both start waiting-for-response on eRx submit"). The real behavior is sequential: both start automatically, BI first, then the PA once BI returns. The machine does not model that order.
- Who fires BI and PA lives in CRM React effects, tied to which tab is open, not to the workflow.

Fix: declare two kinds of rule in the workflow definition, and let the factory generate the machine behavior:

1. **Preconditions.** An event is only allowed when its condition holds. Example: `SUBMIT_PA` requires `biStatus === "complete"` and `biOutcome.paRequired`. The scenario supplies the BI outcome, so the same rule covers DTP, Copay, DME, and the rest.
2. **Automation triggers.** When X happens and a condition holds, fire Y after a delay. Example: on BI complete with `paRequired`, fire `SUBMIT_PA` after 1.5 seconds. Each workflow marks steps as `system` (fires itself, as in CoAssist) or `agent` (waits for a person, as when an agent opens a tab). This replaces the React `setTimeout` effects.

Same precondition, two triggers. The cause is the **intake channel**, a workflow property:

| Intake channel | Workflows | Why | PA trigger after BI says a PA is required |
|---|---|---|---|
| `erx` | CoAssist, iAssist | The HCP already submitted everything in the enrollment application (eRx). | The system initiates the PA submission automatically (`system`). |
| `fax` | Fax intake (standard) | The fax lacks the information needed for the PA. | Manual. An email asks the provider to submit, and the provider's submission in the Provider portal sets PA submitted (`COMPLETE_PROVIDER_PA`). |

The channel defaults from the workflow and a scenario may override it (PrES uses `esign`; it never reaches a PA, because BI returns no coverage). Model the channel once and derive the trigger from it, so a new eRx workflow gets the automatic PA without anyone remembering to wire it. One `paSubmission` step module reads `workflow.intake`.

Decision (17 Oct 2026): for iAssist, BI starts first and the PA starts automatically once BI returns with "PA required". The CRM shows the PA as not started while BI runs. This replaces today's behavior, where both are in flight at `ENROLL`. The iAssist golden-path fixtures change with it, as an intentional re-record. If BI says no PA is required, no PA starts.

One generic invariant test then runs over every scenario: each precondition rejects its event at every point where it does not hold. New scenarios inherit the check for free.

### iAssist Appeal: apps as part of the scenario

The Rules app takes part in one scenario only. Model it as a scenario property, not a global tab:

- The scenario lists its participating apps (`apps: [..., "rules"]`). The shell shows the Rules tab only for scenarios that include it.
- Rule activation becomes a machine event (for example `ACTIVATE_RULE`, sent by the Rules app). The machine records active rules in its context. An `after` transition files the appeal when a rule is active and the PA is denied. `rulesPortalStore.appealRuleActive` goes away.
- The false "Letter sent" label is scenario content on purpose (the gap the rule closes). Store it as a named scenario field so no one "fixes" it.
- Two headless tests: no rule means the case stays at PA Denied; rule activated means the appeal files and is approved.
- The "new rule" form stays inline in the Rules app. Per rule 6, make it a step module only if a second scenario needs it.

### Screen order

The workflow definition owns screen order for every app. Today the patient route comes from one long `if` chain in `derivePatientRoute` (`WorkflowEngine.ts`).

- Order is state-driven, not a wizard. The route is recomputed from state on every change, which is what makes reset-to-stage and undo land on the right screen. Express it as an ordered list of rules: a screen plus the condition that selects it. The first match wins.
- Step modules contribute their screens per app (for example the patient payment page and the CRM payment card). The workflow's step order sets priority. Generate the route function from that list.
- A scenario can add, skip, or replace entries. PrES (`esign` intake) swaps the opening screens. CoAssist Copay with mail order skips the pharmacy pick. DME scenario 2 ends on the provider-transfer screens.
- The same list drives the CRM stage cards and stage bar, the Provider screens, and the patient routes.
- The golden-path fixtures record the patient route at every step. The generated function must reproduce them exactly, except for the intentional iAssist change.

### Hamburger menu: a fourth owner of screen order

The patient portal's menu (`portals/patient/components/Header.tsx`, `buildNavLinks`) is a hand-written list per flow. It disagrees with what the flows actually do. Measured on 17 Oct 2026 by comparing each menu with the screens the golden paths visit (a screen a presenter reaches but cannot jump to is the clearest gap):

- **CoA_DME:** 6 menu entries, 16 screens visited. Ten are missing, including the network pharmacy pick, the cash-offer SMS, delivery, and the order tracker. The menu only covers the provider-transfer scenario.
- **Fax PAP:** 9 screens visited but not in the menu (SMS and OTP, the PAP update SMS and code, delivery, tracker, delivered).
- **CoA_DTP:** missing `/pa-denied` and `/delivery-payment` (the denial and cash-offer path). **CoA_Copay** shares DTP's menu, so it lacks its own copay screens and lists screens its path skips.
- **iAssist (both):** no entry of their own. They fall through to the generic menu, which lists Phone Verification, Consent, Signature, and "Copay Enrollment". None of those screens exist in the iAssist flows.
- **CoAssist menus list "Medication Delivered"**, which those flows never reach by design (they end on the order tracker). The group title says "CoA Direct-to-Patient Order" for Copay too.
- Any item added to the PA-approved SMS and one-time-code step (now skipped when the patient is in the app) is still listed.

Fix: the menu is generated from the same ordered screen list as the route. Each screen entry carries a section, a label, the scenarios it applies to, and its condition. The menu shows the screens the running scenario can reach, grouped by section, and highlights the one the state currently selects. Add a test: every screen a scenario's golden paths visit appears in that scenario's menu, and every menu entry is reachable by some path (or is marked manual-only).

### Step modules

Scenarios share steps, such as payment, pharmacy selection, address and ship date, and enrollment with SMS and OTP. Make each shared step a **step module**. A scenario adds modules to a workflow in order.

A module bundles:

- **Machine fragment:** states and events. Payment: `cashOfferSent`, `PATIENT_PAYS`, `VERIFY_PAYMENT`, `paymentVerified`.
- **Screens per app:** the patient payment page and the CRM stage card. Inputs such as price and pharmacy name arrive as props from the scenario. Payment is representative only. No real payment provider is called.
- **Metadata:** stage label, events that feed Field emails, entry and exit points.

Example: DTP cash pay runs consent, BI, cash offer, payment, ship date, fulfillment. DME scenario 2 runs consent, BI, provider transfer, and stops. DME scenario 3 reuses payment. Today that logic is copied.

Rules:

1. Each module declares what it needs and what it sets. Payment needs a selected pharmacy and a price, and sets `paymentVerified`. A test fails if a scenario orders modules wrongly.
2. Branching belongs to the scenario. A small decision step (for example, the BI result) picks the next module. Modules never know what follows them.
3. Extract a module only when two or more scenarios use it. One-off steps stay inline until a second scenario needs them.

These rules are also recorded in `CLAUDE.md` so every future change follows them.

What this removes:

- `createEvent` and `INITIAL_WORKFLOW_DATA` copies (6 each).
- The `flowType ===` checks in about 15 files. UI reads `workflow` and `scenario` instead.
- Separate files for `coaCopay`, `coaDme`, `coaDtp`. Roughly 2,300 lines become one machine plus three scenario objects (estimate).

What it adds:

- The picker becomes two selectors (workflow, then scenario). Persisted state and undo snapshots key on both.
- Each scenario doubles as a test: a list of events that must reach a named terminal state. Run it headless on every change. That catches the cross-app drift the `CONSISTENCY_*` docs try to prevent by hand.
- `README` scenario descriptions and the reset-to-stage menu can be generated from the same definitions.

Tradeoff: a workflow machine with many scenarios has more states than any one of today's machines. Keep it readable by building states from fragments, not by adding more `if` branches inside shared states.

Migration order: CoAssist first (three files into one, and the strongest evidence), then iAssist (two files), then Fax intake. Do not drop XState. The parallel regions, delayed transitions and undo are the reasons to have it.

### Journeys: components, forks, and demos (design, 18 Oct 2026)

Branch `feature/journeys`. This extends the step modules above with exits, and adds forks and a brand-level list of demos.

**The need.** A demo is a scripted story. Sales also needs to show a different branch of that story without leaving the demo. The CoA_DME coverage outcomes started the refactor, and they are the proof the pattern works. Today it is built by hand and only for DME: three CRM buttons (`dmeSelectedScenario` in React state), a replay (`resetDmeToBiRunning`), and an array of stage cards per outcome in `crm/pages/Index.tsx`. The iAssist and Fax flows have separate hand-written ladders (`coassistLadders.ts`, `iassistLadders.ts`, `faxLadders.ts`) and a stage list per flow in `DemoShell.tsx`. The "scenario" lists in `coassist/rules.ts` (17 of 38 rules) and `coassist/screens.ts` (most entries) are `flowType ===` in data form.

**Vocabulary.**

- **Component:** a step module (rules 3 to 6 in CLAUDE.md) that also declares named **exits**, such as `covered`, `no_coverage`, `approved`, `transferred`.
- **Journey:** a scenario seen as a chain of components. Each exit names the component that follows.
- **Fork:** a point where a journey has a default branch and named alternatives. Each fork declares who chooses: `story` (the scenario fixes it), `presenter` (picked live, like the DME BI buttons), or `patient` (picked in the app, like the pricing option).
- **Demo:** an entry in the brand file's `demos` list. It names a flow, a label, a description, and the fork choices to start with. It is what the client selects in the dropdown.

**Component contract.** Screens per app, rules (the existing `Rule` type), `needs` and `sets` over `WorkflowData`, and exits. A component is active when its `needs` hold and its exit is not reached. The route stays a function of the data. Do not add a "current node" pointer: undo, reset, and persistence depend on state being derived, and the CoAssist rules say onboarding, BI, and PA are independent timelines. Components therefore belong to a lane (patient journey, case), and join conditions are `needs`.

**Forks.**

- A workflow declares its forks: id, label, chooser, and exits (id, label, and the data the exit sets). A scenario sets a default choice per fork (the story).
- The choice is stored in `workflowData.choices[forkId]`. It survives undo, reset, and reload. The rule that resolves the fork reads the choice. The UI no longer puts it on an event.
- `RESET` keeps the current choices and may carry new ones. The machine input accepts choices.
- Declaring a fork validates it: every scenario default and every demo choice must name a real fork and exit.

**Replay.** "Jump to stage" and "switch branch" are one operation: reset, replay the scenario's golden path up to a point, apply a choice. Rule 8 already requires an event list per scenario. That list should become the story, the ladder, and the test. Today the three ladder files and the stage lists in `DemoShell.tsx` duplicate it, and one has already drifted (a ladder sent `SHIP_RX` without `READY_RX`).

**Demos in the brand file.**

```json
"demos": [
  { "id": "pharmacy-covered", "flow": "CoA_DME",
    "label": "Pharmacy coverage, PA approved",
    "description": "Benefits investigation finds pharmacy coverage and a PA.",
    "choices": { "bi": "pharmacy_covered" } }
]
```

- `demos` replaces `enabledFlows`. There is no shim for a plain string. The first entry is where a new session starts.
- A demo can only select declared fork exits. It cannot build a path, so a bad edit cannot produce an illegal journey. The brand test checks each flow and each choice.
- Labels move from `flowOptions.ts` to the brand file, so each client sees its own wording.
- Selecting a demo switches to its flow. If the running flow's choices differ from the demo's, it resets with the demo's choices. Otherwise it keeps the progress, as the flow dropdown does today.

**The Reset menu** in the shell toolbar holds "Reset All" and the stage-jump list. Reset All must restart the selected demo with its choices, not the scenario default.

**What this replaces over time:** the DME replay functions in `resetToStage.ts`, the per-flow ladder files, the stage lists in `DemoShell.tsx`, the CRM scenario buttons and per-outcome stage arrays, and the scenario-id lists in rules and screens.

**Spike scope (this branch).**

1. Declared forks and `choices` in the engine, with the DME BI fork as the first one. Golden-path fixtures unchanged.
2. `demos` in every brand file. Dexcom lists the three coverage outcomes. The dropdown reads `demos`.
3. The CRM BI buttons write the choice to the machine, and `dmeSelectedScenario` goes away.

Not in the spike: extracting components, generating ladders, other forks (DTP and Copay BI result, iAssist PA outcome), or hiding presenter controls.

**Open questions.**

- Should Reset All and the stage-jump list be hidden or reduced when a brand lists demos?
- Do the DTP and Copay BI result and the iAssist PA outcome become forks next?

## 3. Portals are vendored copies glued with a regex

The portals began as separate repos and were copied in.

- `crm`, `patient`, and `analytics` each contain 49 shadcn primitives. Spot checks show them byte-identical. That is 147 files for one UI kit. `use-toast.ts` is also identical in all three.
- `vite.config.ts` rewrites `@/` imports with a regex `transform` plugin (`portalAliasPlugin`) so each portal resolves its own files first. It also needs five extra aliases mirrored in `tsconfig.json`. This is fragile and hard to debug.
- `scripts/sync-portals.sh` and `setup-portals.mjs` expect sibling repos (`arx-prototype-crm` and others). The `crm` portal's `Index.tsx` is 3,780 lines. Confirm whether those repos are still the source of truth. If not, delete both scripts.
- Bridge hook files (`useDemoState`, `usePatientCase`, and others) exist per portal only to re-export shared hooks.

**Fix:** one `client/ui/` kit, one `@/` alias, a codemod to rewrite portal imports, then delete the Vite plugin and sync scripts. Move per-portal code under `client/portals/<name>/` with no local `components/ui`.

### Oversized files

| File | Lines |
|---|---|
| `portals/crm/pages/Index.tsx` | 3,780 (now 464, see the CRM refactor below) |
| `portals/provider/index.tsx` | 3,269 (about 30 inline components) |
| `portals/field/index.tsx` | 2,201 |
| `portals/analytics/pages/Index.tsx` | 1,600 |
| `shell/DemoShell.tsx` | 1,516 |
| `engine/WorkflowEngine.ts` | 1,119 |

### CRM refactor (steps 1 to 8, tags `refactor/67` to `refactor/74`)

Plan: `docs/plans/PROMPT_CRM_REFACTOR.md`. Every file in `portals/crm/` is now under 600 lines (`Index.tsx` 464, `CaseHome.tsx` 567). The Client tab holds no copy of CRM code.

What changed:

- **Buttons come from the machine.** `stages/actions.ts` asks `snapshot.can(event)`. One headless test per scenario replays the golden path against it.
- **One record view.** PA and appeal results draw from `stages/records.ts` through one `RecordStageView`.
- **Stage list from the workflow.** Each workflow has a `stages.ts` (catalog plus rules, like `screens.ts`). The CRM keeps one builder per variant in `stages/builders/`. The four VIEW_STAGE effects are one effect that reads the stage map. The reset effect reads the flow from the workflow data, not the demo store.
- **No page flags.** `crmFlags` is gone. The page reads `scenarioFacts`. `crm.noFlags.test.ts` guards it.
- **Page split.** Tab strip, enrollment form, one view per stage kind, case home, and three modals are components. The pharmacy modal owns its picks, `CaseHome` owns its tab state.
- **Names.** Payer, provider, patient first name and clinical history read one source each. `crm.noNames.test.ts` allows names only in `payerFacts.ts`, `clinicalFacts.ts` and `caseData.ts`.
- **Fulfilment Center.** Items and message text are in `fulfilment/items.ts`, the columns are components, and colors read `--crm-*`. The Application Update item asks the machine for `SEND_PAP_SMS`.

Still open:

- The three facts files still hold a payer, a prior therapy and a pharmacy by name. Moving them into `brand.json` needs a brand schema change (Step 10 above).
- The consent item reads `patientCase.consentStatus` from the mock API, not the machine.
- `WorkflowEngine.ts` still holds `ADVANCED_DIABETES_SUPPLY_FACTS` and an `isCoverageFlow` copy.

Needs a browser check (no automated test sees layout):

- Case home tabs (Copay in Buy and Bill), opening and closing stage tabs, reset with a stage tab open.
- BI and PA 3 second waits, Appeals and Provider Transfer reveals, in each workflow.
- Triage pharmacy modal, Pharmacy Status, Cash Offer.
- The Missing Information tab, the Cash Offer stage in retail DTP, the Triage stage in PAP flows (step 3 changes), and the CoA DTP denied rail now reading "Payer: Commercial" (step 4).
- Fulfilment Center on the CRM and Client tabs, with the brand colors on the Client tab.

Split these along existing seams (stages in CRM, EHR shell and steps in provider). Test coverage today is three `utils.spec.ts` files. Add tests for the workflow definitions and `derivePatientRoute`; those give the best return.

## 4. State and persistence

- One XState actor plus six Zustand stores (`demo`, `patient`, `caseWizard`, `field`, `presPap`, `rulesPortal`), each persisting to `sessionStorage` under its own key.
- `sessionStorage` is touched in 10 files. `DemoShell` (14 calls) and `actorSingleton` (12) handle it by hand.
- `patientStore` carries a comment that a brand save must also write into the persisted store. Brand and patient data are coupled when they should not be.

**Fix:** one persistence helper with a versioned key and a single "reset everything" path. Move patient identity and sample data into the scenario file so it stops depending on brand state.

## 5. Brand administration

Footprint today: about 2,000 client lines (`Admin.tsx` plus `pages/admin/*`, `activeBrandCache`, `applyBrandCssVars`, `assetUrl`, `brandFilter`), about 850 function lines across 14 files, 12 redirect rules in `netlify.toml`, and 14 uploaded images committed in `public/uploads`.

What is already in place: three brands are committed as JSON, plus an `active-brand.json` fallback. What is not: those files are only a fallback. The live source of truth is Netlify Blobs. Every page load fetches `/.netlify/functions/brand-active` and blocks rendering for up to 3 seconds. Hardcoded brand copy also remains in about 12 source files, so the JSON does not yet control what the client sees.

The demo itself needs one brand JSON. Everything else is admin tooling.

**Separate it.** Reasons:

- Different users, release cadence, and risk. A demo runner should not ship an editor.
- **Security gap, made worse by client sharing:** `/admin` is reachable on every deployed site, including URLs given to clients. I found no auth check in the admin function code. `admin-branding`, `admin-brands`, `admin-assets`, and `admin-upload` are open writes. Only `admin-promote-receive` checks a secret. Unless Netlify site protection covers it, anyone with the URL can overwrite the live brand. Confirm this first.
- The boot path blocks on a network fetch before the app loads.

**How:**

1. Define a versioned brand schema (JSON Schema or Zod).
2. Finish the move: every brand and drug string comes from the brand JSON or scenario file. Remove the hardcoded names.
3. Demo reads `brands/<slug>.json` chosen by `BRAND` at build time. No function and no boot fetch.
4. Strip `/admin` and the admin functions from client-facing builds. Gate on an env flag at minimum.
5. Later, if non-developers need to edit brands, build admin as its own authenticated site that opens a pull request or writes JSON to a shared store.

Do steps 1 to 4 in the refactor. Defer step 5 until there is a clear need.

## 6. Was Netlify Blobs the wrong choice?

Blobs fits the data: small JSON, a few images, rare writes, no queries. The problem is the side effects, and the code comments document them.

- Stores are scoped per environment. That is why Promote exists: `admin-promote`, `admin-promote-receive`, `admin-promote-targets`, `promoteTargets`, `PROMOTE_TARGETS`, `PROMOTE_SECRET`, one secret per site.
- Local work needs `netlify dev`, not `vite`. Plain `pnpm dev` has no `/api`.
- Production quirks needed `force = true` on every rule, splat redirects instead of named params, raw `/.netlify/functions/...` paths that bypass the redirects, a custom `resolveAssetUrlsDeep` rewrite, and a regex that accepts two URL shapes (`admin-brand-detail.ts`). A rewrite that works locally and fails in production is a sign the platform is fighting the design.
- Brand images are stored twice: Blobs and `public/uploads`, plus `builtinUploads` to bridge them.

Options, simplest first:

| Option | Fits when | Tradeoff |
|---|---|---|
| **Git JSON plus `public/brands/<slug>/`, selected by `BRAND` per site** | Developers edit brands, one Netlify site per client. Default recommendation. | Needs a redeploy per brand change. Removes Promote, redirects, boot fetch, and most functions. |
| Shared hosted store (one Blobs site, object storage, or a DB) with a read-only public endpoint | Non-developers edit brands live | One store for all sites, so no Promote. Needs real auth. |
| Keep per-site Blobs | Not recommended | Keeps every cost listed above. |

## 7. Tooling and docs cleanup

- `build:server` points to `vite.config.server.ts`, which does not exist. `start` points to `dist/server/node-build.mjs`, never produced. `tsconfig.json` includes a missing `shared` folder. Remove all three.
- Three lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `deno.lock`). Keep pnpm only.
- Electron and `electron-builder` ship as devDependencies. If the desktop build is unused, drop it and `public/electron.js`.
- `netlify-cli` as a devDependency is heavy; consider a global install.
- `err.log`, `out.log`, and `client/portals/client/` (untracked) are clutter.
- Docs: 11 files. `CONSISTENCY_*` (4 files) and `ARCHITECTURE_ORDER_STORE.md` describe an architecture that no longer exists and say so in their own banners. Keep `README.md`, `ARCHITECTURE.md`, and a short brand guide. Archive the rest.

## Suggested order

1. **Freeze and merge.** Port Dexcom (`CoA_DME`) and TG (iAssist changes) into `main`. Delete the `.fuse_hidden*` files and the 8 merged branches. Confirm admin auth.
2. **Mechanical cleanup (low risk).** One UI kit, delete the alias plugin and sync scripts, fix dead scripts and lockfiles, prune docs.
3. **Brand as data.** Schema, JSON per brand, move hardcoded copy and patient data to brand and scenario files. Add `BRAND` and `enabledFlows`. Repoint each client's Netlify site at `main`. Retire long-lived client branches. Strip `/admin` from client builds.
4. **Workflow factory.** Build `WorkflowDefinition`, migrate `coaCopay` first (smallest diff from `coaDtp`), then the rest. Add tests as you go.
5. **Split the giants.** CRM, provider, field, `DemoShell`.
6. **Brand admin app.** Only if live editing by non-developers is still needed.

## Open questions

- Are the `arx-prototype-*` source repos still being edited? That decides whether sync scripts live or die.
- Who edits brands today, and how often? That decides step 6 and the storage option.
- Is the Electron build used?
- Does Netlify site protection (password or SSO) already cover client URLs?
- Which clients need workflows or screens that others should not see? That sets the `enabledFlows` defaults.

## No phone-number step

- **What changed.** The first enrollment code goes to the number on file. The phone-number screen, its route, its skin slot and its catalog entries are gone in both views. The text-message tap sends `VERIFY_SMS` (now "patient tapped the text") and opens the code screen. The code screen shows the last four digits from the patient store, eight boxes, Resend code (a demo action, no event) and "Wrong number? Call us at <number>". The number is the assigned pharmacy's phone, else `DEFAULT_PHARMACY_PHONE` (`portals/patient/lib/enrollmentCode.ts`). The brand's `support.phone` is not used. Tags `refactor/77` to `refactor/80`.
- **Needs a browser check.** In each workflow, the text-message tap lands on the code screen in the Full view and the Patient view, and Back from the code screen returns to the text. The support number shows 866-930-4146 at enrollment, and the assigned pharmacy's number in the three APA scenarios. The PrES attestation page and the provider PRES flow still bundle `VERIFY_SMS` and `VERIFY_OTP`, and `PesConsent` keeps its cell phone form field. Neither was changed.

## PA step stops on the decision (patient view)

- **What changed.** In the Standard journey, "Prior authorization check" is done once the PA is submitted (`paStatus` is not `none`). "PA decision" is still done only on `approved`. So the rail stops on "PA decision" after the provider's submission, and the second Next sends the decision. Next already sent the submission and the decision as two separate rows, so no engine or Trigger row changed. A denial still ends on "PA decision". No other workflow has a journey. Tags `patient-view/26` to `patient-view/28`.
- **Not covered by a Next test.** The Standard scenario has no denied branch, so Next cannot reach a denial. The journey test covers the rail after a direct `DENY_PA`.
- **Needs a browser check.** In the Standard scenario and the PrES demo: Next on "Prior authorization check" moves the highlight to "PA decision", the "Behind the scenes" panel shows its text, and the phone does not change. The second Next waits the 3 second reveal, then the case moves to Triage. Back from "PA decision" returns to the check. There is no denied demo to check.

## Patient view journeys (five primary flows)

- **Which flows have a journey.** Standard (`Fax_QS_PA_Approved`), `CoA_DTP`, `CoA_Copay` (with the Bridge demos), `iAssist_PA_Approved`, and `iAssist_PAP`. Together they are 47 of the 93 demos in `brands/*/brand.json`. Every other flow keeps the toggle and the stage rail. `Fax_PAP_Audit` and `CoA_Coverage` are next in line. Legacy scenarios are untouched.
- **How a new flow gets one.** Write one file, `workflows/<name>/journey.ts`, and set `journey` on the workflow definition, or on the scenario when the workflow runs many flows (CoAssist, iAssist). Read it through `journeyFor`. Give each step its own `done` marker. Use `when` for a step that applies only on one fork pick or patient pick. Take steps that two flows tell the same way from `workflows/shared/journeySteps.ts`. The rail test (`journey.rail.test.ts`) and the names guard (`journey.noNames.test.ts`) cover the new flow with no edit. Add one test per flow that pins the highlight after each Next and Skip.
- **What the rail test checks.** It plays every scenario and every brand demo (with its own recipe) with Next and Skip. Each press moves the highlight one step. No step is done before its marker. The walk ends on the last step, or holds on the PA decision for a denial. Back lands on the step before.
- **Shared changes.** With a journey, Skip stops after the patient event that finishes the current step. Steps can carry `when`, and a scenario can carry its own `journey`. The guided Next no longer treats the ship date or the infusion date as optional. On the last stage, Next waits for a patient step the ladder still has. The CoAssist ladder has a Bridge branch, and the iAssist appeal ladder runs to delivery and turns the appeal rule on.
- **Known gaps.** "Patient enrolled" (Standard) finishes on the same event as "Consent" and has no marker of its own (`SHARED_MARKER` in the rail test). "Diagnosis" and "Treatment plan" (Standard) have no marker and are done from the start (`ALWAYS_DONE`). The Bridge steps read the `pa` and `appeal` fork picks, because a demo's recipe is not in the case data. The iAssist payment steps join the rail at a self-pay pick.
- **Browser checks, all flows.** Nothing in this work was run in a browser. For each flow, check:
  - Standard: the highlight at each Next and Skip, the PA decision on a denial, the 3 second reveals for coverage and the PA decision, and Back from Consent and from the PA decision.
  - `CoA_DTP`: approved and denied (cash offer), and the phone route at each step.
  - `CoA_Copay`: the same, then the Bridge demos in eRx and fax versions. Watch the timer ticks for the appeal and the Bridge text, the second shipment's tracker, and Back across the reset. Check whether a retail copay pick still shows address and ship date steps.
  - `iAssist_PA_Approved`: the payment steps appear at a self-pay pick and stay off for retail.
  - `iAssist_PAP`: Next turns on the appeal rule, the appeal files after its delay, and the infusion date comes from the patient before the pharmacy fills.
  - Everywhere: the "Behind the scenes" panel on each phase change, and a flow with no journey still shows the stage rail.
