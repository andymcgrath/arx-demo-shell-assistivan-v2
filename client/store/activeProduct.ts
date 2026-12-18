import { BRAND } from "@/brand";
import type { BrandAssets } from "@/brand/schema";
import { usePatientStore } from "./patientStore";

/**
 * The product the case is about. A brand has one program drug, and may add a `secondProduct`. The HCP picks one on the
 * iAssist Dashboard or the medication step. The pick sets `usePatientStore.drugName`, so every portal reads it from
 * one place and a reset clears it with the rest of the case.
 */
export interface Product {
  /** The short name, for example in "{name} Copay Program". */
  name: string;
  /** The full name with form or strength, for patient copy. */
  displayName: string;
  dosageForm: string;
  dosages?: string[];
  jcode?: string;
  cptCode?: string;
  assets: BrandAssets;
}

type Program = typeof BRAND.program;

/** The brand's products in order: the program drug first, then the second product when there is one. Pure, so tests can feed it a program. */
export function productsOf(program: Program): Product[] {
  const first: Product = {
    name: program.name,
    displayName: program.drugDisplayName || program.name,
    dosageForm: program.dosageForm ?? "",
    dosages: program.dosages,
    assets: program.assets ?? {},
  };
  const second = program.secondProduct;
  if (!second) return [first];
  return [
    first,
    {
      name: second.name,
      displayName: second.displayName ?? second.name,
      dosageForm: second.dosageForm,
      dosages: second.dosages ?? program.dosages,
      jcode: second.jcode,
      cptCode: second.cptCode,
      assets: second.assets ?? program.assets ?? {},
    },
  ];
}

export const PRODUCTS: Product[] = productsOf(BRAND.program);

export function productByDrugName(drugName: string | undefined, products: Product[] = PRODUCTS): Product {
  return products.find((p) => p.displayName === drugName) ?? products[0];
}

/** The product for a medication picker index. Index 1 is the second product when the brand has one. Anything else is the program drug. */
export function productAtMedicationIndex(index: number, products: Product[] = PRODUCTS): Product {
  return index === 1 && products[1] ? products[1] : products[0];
}

/** The active product, reactive. Use in components. */
export function useActiveProduct(): Product {
  return productByDrugName(usePatientStore((s) => s.drugName));
}

/** The active product, once. Use in plain functions such as stage builders. */
export function getActiveProduct(): Product {
  return productByDrugName(usePatientStore.getState().drugName);
}

/** Makes `product` the active one. Name, form and the shared drug name follow. */
export function setActiveProduct(product: Product): void {
  const { drugName, dosageForm, updateIdentity } = usePatientStore.getState();
  if (drugName === product.displayName && dosageForm === product.dosageForm) return;
  updateIdentity({ drugName: product.displayName, dosageForm: product.dosageForm });
}
