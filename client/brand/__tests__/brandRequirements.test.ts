import { describe, it, expect } from "vitest";
import path from "node:path";
import { listBrandSlugs, resolveBrand } from "@/brand/resolve";
import { ALL_SCENARIOS } from "@/workflows/scenarios";
import { composeRecipe } from "@/engine/workflow/recipeOverride";
import { scenarioFacts } from "@/workflows/scenarioFacts";

/**
 * Some demos need content only the brand file holds. A brand that lists such a demo and lacks the content crashes the demo at run
 * time (a screen throws). This test fails at commit time instead. Add a rule here when a screen starts to throw on missing brand data.
 * Optional fields with a built-in fallback (copayOffer, transferPartner, specialtyPharmacy, dosages, paQuestions) are not rules.
 */
const BRANDS_DIR = path.join(process.cwd(), "brands");

interface Demo {
  id: string;
  flow: string;
  choices?: Record<string, string>;
  recipe?: unknown;
}

/** Whether the demo shows the HCP enrollment site (`hcpSite()` throws without the brand's `hcpSite`). Mirrors DemoShell and the web portal. */
function showsHcpSite(demo: Demo): boolean {
  const scenario = ALL_SCENARIOS.find((s) => s.flowType === demo.flow);
  if (!scenario) return false;
  const facts = scenarioFacts(demo.flow);
  const modules = (demo.recipe && scenario.recipe ? composeRecipe(scenario.recipe, demo.recipe as never) : scenario.recipe)?.modules ?? [];
  const variant = (v: string) => modules.some((m) => m.id === "enrollment" && m.props?.variant === v);
  const entry = demo.choices?.entry ?? scenario.choices?.entry;
  return variant("hcp") || variant("hcp_patient") || facts.isHcpEnrollment || facts.isHcpThenPatient || (facts.hasEngagementEntry && entry === "pres");
}

describe("brand content that demos need", () => {
  for (const slug of listBrandSlugs(BRANDS_DIR)) {
    const brand = resolveBrand(BRANDS_DIR, slug) as any; // follows "extends"
    const needsHcp = (brand.demos as Demo[]).filter(showsHcpSite);

    it(`${slug}: has hcpSite when a demo shows the HCP site${needsHcp.length ? ` (${needsHcp.map((d) => d.id).join(", ")})` : ""}`, () => {
      if (!needsHcp.length) return;
      expect(brand.hcpSite, `brands/${slug}/brand.json needs "hcpSite" for: ${needsHcp.map((d) => d.id).join(", ")}`).toBeDefined();
    });

    it(`${slug}: hcpSite, when set, can draw the HCP site`, () => {
      const site = brand.hcpSite;
      if (!site) return;
      expect(site.services.some((s: { enabled: boolean }) => s.enabled), "no enabled service").toBe(true);
      expect(site.diagnoses.length, "no diagnoses").toBeGreaterThan(0);
      expect(site.strengths.length, "no strengths").toBeGreaterThan(0);
      expect(site.submitted.trim().length).toBeGreaterThan(0);
    });
  }
});
