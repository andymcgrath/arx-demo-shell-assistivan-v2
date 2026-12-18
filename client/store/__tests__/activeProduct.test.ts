import { describe, it, expect, beforeEach } from "vitest";
import { productsOf, productByDrugName, productAtMedicationIndex, setActiveProduct, getActiveProduct, PRODUCTS } from "../activeProduct";
import { usePatientStore, PATIENT_SEED } from "../patientStore";
import { useCaseWizardStore, MEDICATION_OPTIONS } from "../caseWizardStore";
import { MEDBV_RESULT, medbvDrug } from "@/portals/iassist/data/medbvResult";

const program = {
  name: "Alpha",
  drugDisplayName: "Alpha (generic)",
  description: "",
  dosageForm: "Tablet",
  dosages: ["10 mg"],
  assets: { logoColor: "/a.png", logoWhite: "/a-w.png" },
  colors: { brand: "#000000" },
};
const second = { name: "Beta", dosageForm: "Injection", jcode: "J1", cptCode: "96401" };

describe("productsOf", () => {
  it("returns only the program drug when the brand has no second product", () => {
    const p = productsOf(program);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ name: "Alpha", displayName: "Alpha (generic)", dosages: ["10 mg"] });
  });

  it("adds the second product and inherits what it leaves out", () => {
    const [, b] = productsOf({ ...program, secondProduct: second });
    expect(b).toMatchObject({ name: "Beta", displayName: "Beta", dosageForm: "Injection", dosages: ["10 mg"], jcode: "J1" });
    expect(b.assets.logoColor).toBe("/a.png");
  });

  it("uses the second product's own display name, dosages and logos when it sets them", () => {
    const [, b] = productsOf({
      ...program,
      secondProduct: { ...second, displayName: "Beta (x)", dosages: ["5 mg"], assets: { logoColor: "/b.png" } },
    });
    expect(b).toMatchObject({ displayName: "Beta (x)", dosages: ["5 mg"] });
    expect(b.assets.logoColor).toBe("/b.png");
  });

  it("finds a product by drug name and falls back to the program drug", () => {
    const products = productsOf({ ...program, secondProduct: second });
    expect(productByDrugName("Beta", products).name).toBe("Beta");
    expect(productByDrugName("Unknown", products).name).toBe("Alpha");
  });

  it("maps picker index 1 to the second product only when there is one", () => {
    const products = productsOf({ ...program, secondProduct: second });
    expect(productAtMedicationIndex(1, products).name).toBe("Beta");
    expect(productAtMedicationIndex(2, products).name).toBe("Alpha");
    expect(productAtMedicationIndex(1, productsOf(program)).name).toBe("Alpha");
  });
});

describe("active product follows the HCP's pick", () => {
  beforeEach(() => {
    usePatientStore.getState().reset();
    useCaseWizardStore.getState().resetCaseWizard();
  });

  it("starts on the program drug", () => {
    expect(usePatientStore.getState().drugName).toBe(PATIENT_SEED.drugName);
    expect(getActiveProduct()).toBe(PRODUCTS[0]);
  });

  it("setActiveProduct sets the shared drug name and form", () => {
    const last = PRODUCTS[PRODUCTS.length - 1];
    setActiveProduct(last);
    expect(usePatientStore.getState().drugName).toBe(last.displayName);
    expect(usePatientStore.getState().dosageForm).toBe(last.dosageForm);
  });

  it("picking the second medication switches the product when the brand has one, and reset restores it", () => {
    useCaseWizardStore.getState().setMedication({ medication: MEDICATION_OPTIONS[1] });
    expect(getActiveProduct()).toBe(PRODUCTS[1] ?? PRODUCTS[0]);
    useCaseWizardStore.getState().resetCaseWizard();
    expect(getActiveProduct()).toBe(PRODUCTS[0]);
  });

  it("picking a decoy drug leaves the program drug in place", () => {
    useCaseWizardStore.getState().setMedication({ medication: MEDICATION_OPTIONS[2] });
    expect(getActiveProduct()).toBe(PRODUCTS[0]);
  });

  it("eMedBV shows the active product's name and billing code", () => {
    const last = PRODUCTS[PRODUCTS.length - 1];
    setActiveProduct(last);
    expect(medbvDrug()).toBe(last.displayName);
    expect(MEDBV_RESULT.product.code).toBe(last.jcode ?? "J3590");
  });
});
