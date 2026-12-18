/**
 * BRANDING CONFIGURATION
 *
 * Two layers:
 *
 *   MANUFACTURER: shown only in the Header and Footer
 *                 (platform name, logo, tagline, support, legal)
 *
 *   PROGRAM:      shown throughout the workflow pages
 *                 (drug name, drug logo, description, brand colors)
 *
 * Both come from the active brand, `brands/<BRAND>/brand.json`, bundled at build time.
 * PROGRAM.colors also drives the --arx-primary* CSS variables (see applyBrandCssVars).
 *
 * Logo variants:
 *   colors: transparent background, brand-colored (use on white or light backgrounds)
 *   white:  transparent background, all white (use on dark backgrounds)
 */
import { BRAND } from "@/brand";
import { applyBrandCssVars } from "@/lib/applyBrandCssVars";
import { withProgramDefaults } from "@/brand/program";
import { getActiveProduct } from "@/store/activeProduct";

const activeBrand = BRAND;

export const MANUFACTURER = {
  ...activeBrand.manufacturer,
  copyright: activeBrand.manufacturer.copyright.replace(
    "{{YEAR}}",
    String(new Date().getFullYear()),
  ),
};

/**
 * The program as the patient screens read it. The drug fields (`name`, `drugDisplayName`, `dosageForm`, `dosages`,
 * `assets`) follow the active product, so a case for the brand's second product reads as that product on every
 * screen (see client/store/activeProduct.ts). They are getters: read them at render time, not in a module constant.
 * Everything else is the brand's program as written.
 */
export const PROGRAM = (() => {
  const program = withProgramDefaults(activeBrand.program);
  const live = { ...program };
  Object.defineProperties(live, {
    name: { enumerable: true, get: () => getActiveProduct().name },
    drugDisplayName: { enumerable: true, get: () => getActiveProduct().displayName },
    dosageForm: { enumerable: true, get: () => getActiveProduct().dosageForm },
    dosages: { enumerable: true, get: () => getActiveProduct().dosages },
    assets: { enumerable: true, get: () => getActiveProduct().assets },
  });
  return live;
})();

export const CHATBOT_ICON = activeBrand.chatbotIcon;


// Push PROGRAM.colors into the --arx-primary* CSS variables. The favicon is set at build time
// (see brandFaviconPlugin in vite.config.ts).
if (typeof document !== "undefined") {
  applyBrandCssVars(PROGRAM.colors);
}
