import assert from "node:assert/strict";
import { blankValues, fieldsFor, itemLabel } from "@/data/fields";
import { EMISSION_FACTORS } from "@/data/protocol";
import {
  TREATMENT_METHODS,
  WASTE_CATEGORIES,
  factorsForWasteItem,
  hydrateWasteValues,
  wasteValuesAfterChange,
} from "@/data/waste";
import { wasteActivityBeforeValidate } from "../../../backend/src/lib/waste-activity";
import { calculateInventory, calculateItem } from "@/lib/calculate";
import { stateFromPayload } from "@/lib/collections-map";
import { CUSTOM_PRIMARY_KEY, mergeCustomFactors, serializeCustomFactor } from "@/lib/custom-factor";
import type { ActivityItem, InventoryState } from "@/lib/inventory-types";
import { factorsReady } from "@/lib/validate-activity";

const legacy = ["Mixed industrial", "Paper and cardboard", "Plastic", "Metal", "Organic", "Hazardous", "Construction", "Wastewater"];
for (const name of legacy) {
  assert.ok(WASTE_CATEGORIES.includes(name as (typeof WASTE_CATEGORIES)[number]), `kept ${name}`);
}
for (const name of ["Biomedical waste", "E-waste", "Radioactive waste", "Other / Custom waste"]) {
  assert.ok(WASTE_CATEGORIES.includes(name as (typeof WASTE_CATEGORIES)[number]), `added ${name}`);
}
for (const name of ["Landfill", "Recycling", "Incineration", "Composting", "Anaerobic digestion", "Wastewater treatment", "Other disposal operations", "Not reported / Unknown"]) {
  assert.ok(TREATMENT_METHODS.includes(name as (typeof TREATMENT_METHODS)[number]), name);
}

const biomedical = fieldsFor(5, "waste-type", hydrateWasteValues({ wasteCategory: "Biomedical waste" }));
const sub = biomedical.find((field) => field.id === "wasteSubcategory");
assert.ok(sub?.options?.includes("Yellow — infectious, anatomical, or soiled"));
assert.equal(biomedical.some((field) => field.id === "customWasteType"), false);

const custom = fieldsFor(5, "supplier-specific", hydrateWasteValues({ wasteCategory: "Other / Custom waste" }));
assert.equal(custom.some((field) => field.id === "wasteSubcategory"), false);
assert.ok(custom.some((field) => field.id === "customWasteType"));

const otherSub = fieldsFor(5, "average-data", hydrateWasteValues({ wasteCategory: "Plastic", wasteSubcategory: "Other / custom" }));
assert.ok(otherSub.some((field) => field.id === "customWasteType"));

const edited = wasteValuesAfterChange({ wasteType: "Metal", quantity: "11.28", unit: "Tonnes" }, "wasteSubcategory", "Ferrous scrap");
assert.equal(edited.wasteCategory, "Metal");
assert.equal(edited.wasteSubcategory, "Ferrous scrap");
assert.equal(edited.wasteType, "Ferrous scrap");
assert.equal(edited.treatmentMethod ?? "", "");

const preserved = hydrateWasteValues({ wasteType: "Paper and cardboard", quantity: "2.4", unit: "Tonnes" });
assert.equal(preserved.wasteCategory, "Paper and cardboard");
assert.equal(preserved.wasteType, "Paper and cardboard");
assert.equal(itemLabel(preserved), "Paper and cardboard");

function wasteItem(id: string, values: Record<string, string>, factorId = ""): ActivityItem {
  return { id, factorId, secondaryFactorId: "", values: { ...blankValues(5), ...values } };
}

const kims = [
  wasteItem("bio", { wasteCategory: "Biomedical waste", quantity: "279.133535", unit: "Tonnes" }),
  wasteItem("ewaste", { wasteCategory: "E-waste", quantity: "1.28", unit: "Tonnes" }),
  wasteItem("radio", { wasteCategory: "Radioactive waste", quantity: "0.025", unit: "Tonnes" }),
];

for (const item of kims) {
  const once = hydrateWasteValues(item.values);
  assert.deepEqual(hydrateWasteValues(once), once);
  assert.equal(item.values.treatmentMethod, "");
  assert.equal(item.factorId, "");
  const result = calculateItem(5, "waste-type", item);
  assert.equal(result.complete, false);
  assert.equal(result.factor, undefined);
  assert.ok(result.missing.includes("Treatment method"));
  assert.ok(result.missing.includes("Compatible emission factor"));
  assert.ok(result.steps[0]?.startsWith("Incomplete data"));
  assert.equal(result.tco2e, 0);
  assert.equal(factorsForWasteItem(item.values).length, 0);
}

const paper = wasteItem(
  "paper",
  { wasteCategory: "Paper and cardboard", wasteSubcategory: "Cartons", quantity: "2", unit: "Tonnes", treatmentMethod: "Landfill" },
  "c5-landfill",
);
const paperResult = calculateItem(5, "waste-type", paper);
assert.equal(paperResult.complete, true);
assert.equal(paperResult.tco2e, 0.934);
assert.equal(paperResult.factor?.unit, "kg CO2e / tonne");
assert.equal(paperResult.factor?.source, "DEFRA");

const mismatched = calculateItem(5, "waste-type", { ...paper, factorId: "c5-recycle" });
assert.equal(mismatched.complete, false);
assert.ok(mismatched.steps[0]?.startsWith("Incomplete data"));
assert.equal(factorsForWasteItem(paper.values).some((row) => row.id === "c5-recycle"), false);
assert.equal(factorsForWasteItem(paper.values).some((row) => row.id === "c5-landfill"), true);

const biomedicalLandfill = factorsForWasteItem({
  wasteCategory: "Biomedical waste",
  quantity: "279.133535",
  unit: "Tonnes",
  treatmentMethod: "Incineration",
});
assert.equal(biomedicalLandfill.length, 0);

const volume = calculateItem(
  5,
  "average-data",
  wasteItem(
    "volume",
    { wasteCategory: "Wastewater", quantity: "40", unit: "Cubic metres", treatmentMethod: "Wastewater treatment" },
    "c5-landfill",
  ),
);
assert.equal(volume.complete, false);
assert.ok(volume.missing.includes("Compatible emission factor"));

const customFactor = serializeCustomFactor({
  factor: "0.4",
  unit: "kg CO2e / tonne",
  source: "Site study",
  year: "2024",
  region: "India",
  type: "Custom",
  wasteCategory: "Organic",
  treatmentMethod: "Composting",
});
const compost = wasteItem(
  "compost",
  {
    wasteCategory: "Organic",
    wasteSubcategory: "Food waste",
    quantity: "3",
    unit: "Tonnes",
    treatmentMethod: "Composting",
    [CUSTOM_PRIMARY_KEY]: customFactor,
  },
  "custom-compost",
);
const compostState: InventoryState = {
  sessionKey: "compost",
  companyName: "Plant",
  industry: "Manufacturing",
  year: "2024",
  hq: "India",
  boundary: "operational",
  categories: { 5: "included" },
  justifications: {},
  activeCategoryId: 5,
  entries: { 5: { method: "waste-type", items: [compost] } },
};
const compostCatalog = mergeCustomFactors(EMISSION_FACTORS, compostState);
assert.equal(factorsForWasteItem(compost.values, compostCatalog, compost.id).some((row) => row.id === "custom-compost"), true);
const compostResult = calculateItem(5, "waste-type", compost, { catalog: compostCatalog, reportingYear: "2024", hq: "India" });
assert.equal(compostResult.complete, true);
assert.equal(Number(compostResult.tco2e.toFixed(6)), 0.0012);
assert.equal(compostResult.factor?.source, "Site study");
assert.equal(compostResult.factor?.unit, "kg CO2e / tonne");

const wrongStamp = calculateItem(5, "waste-type", {
  ...compost,
  values: { ...compost.values, treatmentMethod: "Anaerobic digestion" },
}, { catalog: compostCatalog, reportingYear: "2024", hq: "India" });
assert.equal(wrongStamp.complete, false);

const state: InventoryState = {
  sessionKey: "kims",
  companyName: "KIMS Hospitals",
  industry: "Healthcare",
  year: "2024",
  hq: "India",
  boundary: "operational",
  categories: Object.fromEntries(Array.from({ length: 15 }, (_, index) => [index + 1, index + 1 === 5 ? "included" : "excluded"])),
  justifications: {},
  activeCategoryId: 5,
  entries: {
    5: { method: "waste-type", items: [paper, ...kims] },
  },
};
const inventory = calculateInventory(state);
const category = inventory.categories.find((row) => row.id === 5);
assert.ok(category);
assert.equal(category?.completeCount, 1);
assert.equal(category?.items.length, 4);
assert.equal(category?.tco2e, 0.934);
assert.equal(factorsReady(state.entries[5], 5), true);

const loaded = stateFromPayload({
  sessionKey: "legacy",
  items: [
    {
      id: "old-paper",
      categoryId: 5,
      method: "waste-type",
      factorCode: "c5-recycle",
      values: { wasteType: "Paper and cardboard", quantity: "0.198", unit: "Tonnes", treatmentMethod: "Recycling" },
    },
  ],
});
const legacyItem = loaded.entries[5]?.items[0];
assert.equal(legacyItem?.values.wasteCategory, "Paper and cardboard");
assert.equal(legacyItem?.values.wasteType, "Paper and cardboard");
assert.equal(legacyItem?.values.treatmentMethod, "Recycling");
assert.equal(legacyItem?.factorId, "c5-recycle");
const legacyResult = calculateItem(5, "waste-type", legacyItem!);
assert.equal(legacyResult.complete, true);

const migrated = wasteActivityBeforeValidate({
  categoryId: 5,
  values: { wasteType: "Biomedical waste", quantity: "279.133535", unit: "Tonnes" },
});
assert.equal(migrated?.wasteCategory, "Biomedical waste");
assert.equal(migrated?.quantity, "279.133535");
assert.equal(migrated?.treatmentMethod, "");
assert.equal(String((migrated?.values as Record<string, string>).treatmentMethod), "");

const untouched = wasteActivityBeforeValidate({
  categoryId: 1,
  item: "Steel",
  values: { item: "Steel", quantity: "10" },
});
assert.equal(untouched?.wasteCategory, undefined);

assert.equal(EMISSION_FACTORS.some((row) => row.id === "c5-landfill"), true);
console.log("waste activity tests passed");
