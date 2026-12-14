import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WORKFLOW_DEFINITIONS, journeyFor } from "@/workflows/definitions";

/**
 * Guard: no journey names a drug, a payer, a provider, a pharmacy, or the client. Names come from the brand and the case.
 * It reads the words every journey shows (labels and explainers, for every flow that has one) and the source of every
 * `journey.ts`. The names come from the brand files, plus the representative payers and pharmacies the demo data uses.
 */
const ROOT = path.resolve(__dirname, "../../..");
const brandNames = fs
  .readdirSync(path.join(ROOT, "brands"))
  .flatMap((slug) => {
    const file = path.join(ROOT, "brands", slug, "brand.json");
    if (!fs.existsSync(file)) return [];
    const b = JSON.parse(fs.readFileSync(file, "utf8"));
    return [b.name, b.program?.name, b.program?.drugDisplayName, b.manufacturer?.name].filter((n): n is string => typeof n === "string" && n.length >= 4 && !/^(your|brand|template)/i.test(n));
  });
const NAMES = new RegExp(`\\b(${[...new Set([...brandNames, "Accredo", "AssistRx", "BlueCross", "CVS", "Walgreens", "FutureScripts", "Ofev", "Keanu", "Advanced Diabetes"])].map((n) => n.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")).join("|")})\\b`, "i");

const flows = WORKFLOW_DEFINITIONS.flatMap((d) => Object.keys(d.scenarios)).filter((f) => journeyFor(f as any));

describe("journeys: no names in what they say", () => {
  it("covers every flow with a journey", () => {
    expect(flows.length).toBeGreaterThan(0);
  });
  it("catches a brand name and a payer name", () => {
    expect(NAMES.test("sent to Assistivan")).toBe(true);
    expect(NAMES.test("the BlueCross plan")).toBe(true);
    expect(NAMES.test("the payer reviews it")).toBe(false);
  });
  for (const flow of flows) {
    it(`${flow}: labels and explainers`, () => {
      const text = journeyFor(flow as any)!.flatMap((p) => [p.name, p.note ?? "", ...p.steps.flatMap((s) => [s.label, s.explainer])]);
      expect(text.filter((t) => NAMES.test(t))).toEqual([]);
    });
  }

  const files = (dir: string): string[] =>
    fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "__tests__" ? [] : files(`${dir}/${e.name}`)) : e.name === "journey.ts" ? [`${dir}/${e.name}`] : []));
  it("no journey.ts source line names one (comments aside)", () => {
    const hits = files("client/workflows").flatMap((file) =>
      fs.readFileSync(path.join(ROOT, file), "utf8").split("\n").map((text, i) => ({ file, line: i + 1, text })).filter((h) => !/^\s*(\/\/|\/\*|\*)/.test(h.text) && NAMES.test(h.text)),
    );
    expect(hits.map((h) => `${h.file}:${h.line}  ${h.text.trim()}`)).toEqual([]);
  });
});
