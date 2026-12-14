import { describe, expect, it } from "vitest";
import path from "node:path";
import { listBrandSlugs, resolveBrand } from "@/brand/resolve";
import type { BrandDemo, ViewId } from "@/brand/schema";
import { getPortals } from "@/shell/portals";
import { filterPortals, resolveView, shellPolicy } from "@/shell/view";

/**
 * The view matrix. A view is shell state, so every demo of every brand inherits the patient view with no demo of its own.
 * This reads the committed brand files, so a new brand or demo joins the matrix with no edit here.
 */
const BRANDS_DIR = path.join(__dirname, "../../..", "brands");

const brands = listBrandSlugs(BRANDS_DIR).map((slug) => ({ slug, brand: resolveBrand(BRANDS_DIR, slug) as { enabledViews?: ViewId[]; demos: BrandDemo[] } }));
const matrix = brands.flatMap(({ slug, brand }) => brand.demos.map((demo) => ({ slug, brand, demo })));

describe("the patient view, for every demo of every brand", () => {
  it("has demos to check", () => {
    expect(brands.length).toBeGreaterThan(5);
    expect(matrix.length).toBeGreaterThan(brands.length);
  });

  for (const { slug, brand, demo } of matrix) {
    it(`${slug} / ${demo.id}: the switch opens the patient view, and the shell shows the patient portal alone`, () => {
      // The switch saves the patient view in the session. It wins over the demo's pin, whatever the demo is.
      const view = resolveView({ enabledViews: brand.enabledViews, stored: "patient", pinned: demo.view });
      expect(view).toBe("patient");
      const policy = shellPolicy(view);
      expect(filterPortals(getPortals(demo.flow, demo.choices), policy).map((p) => p.id)).toEqual(["patient"]);
      expect(policy.singlePanel).toBe(true);
    });
  }

  it("leaves every demo's full view with more than the patient portal", () => {
    for (const { slug, demo } of matrix) {
      const ids = filterPortals(getPortals(demo.flow, demo.choices), shellPolicy("full")).map((p) => p.id);
      expect(ids.length, `${slug} / ${demo.id}`).toBeGreaterThan(1);
      expect(ids).toContain("patient");
    }
  });
});

describe("which view wins", () => {
  for (const { slug, brand } of brands) {
    it(`${slug}: the saved view beats the demo's pin, and an un-enabled view falls back`, () => {
      // The saved view (the switch) beats the pin, both ways.
      expect(resolveView({ enabledViews: brand.enabledViews, stored: "patient", pinned: "full" })).toBe("patient");
      expect(resolveView({ enabledViews: brand.enabledViews, stored: "full", pinned: "patient" })).toBe("full");
      // A brand that does not enable the patient view ignores a saved patient view and a pin to it.
      expect(resolveView({ enabledViews: ["full"], stored: "patient", pinned: "patient" })).toBe("full");
      // A brand that enables the patient view alone opens in it, whatever else asks.
      expect(resolveView({ enabledViews: ["patient"], stored: "full", pinned: "full" })).toBe("patient");
    });
  }
});
