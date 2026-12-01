import type { Payload } from "payload";

/**
 * Category 5 waste fields. Lists stay aligned with frontend/src/data/waste.ts.
 * Existing activity rows stay valid: new fields are optional and treatment is never invented.
 */

export const WASTE_CATEGORIES = [
  "Mixed industrial",
  "Paper and cardboard",
  "Plastic",
  "Metal",
  "Organic",
  "Hazardous",
  "Construction",
  "Wastewater",
  "Biomedical waste",
  "E-waste",
  "Radioactive waste",
  "Other / Custom waste",
] as const;

export const CUSTOM_WASTE_CATEGORY = "Other / Custom waste";
export const TREATMENT_NOT_REPORTED = "Not reported / Unknown";

export const TREATMENT_METHODS = [
  "Landfill",
  "Recycling",
  "Incineration",
  "Composting",
  "Anaerobic digestion",
  "Wastewater treatment",
  "Other disposal operations",
  TREATMENT_NOT_REPORTED,
] as const;

export const TREATMENT_STATUSES = ["Treated", "Sent to vendor", "Stored on site", TREATMENT_NOT_REPORTED] as const;

export const WASTE_FACTOR_RULES: Record<string, { treatments: string[]; categories: string[] }> = {
  "c5-landfill": {
    treatments: ["Landfill"],
    categories: ["Mixed industrial", "Paper and cardboard", "Plastic", "Organic", "Construction"],
  },
  "c5-recycle": {
    treatments: ["Recycling"],
    categories: ["Paper and cardboard", "Plastic", "Metal", "Construction"],
  },
  "c5-incineration": {
    treatments: ["Incineration"],
    categories: ["Mixed industrial", "Paper and cardboard", "Plastic", "Organic"],
  },
};

const SUBCATEGORIES: Record<string, string[]> = {
  "Mixed industrial": ["General factory waste", "Process sludge", "Off-spec product", "Other / custom"],
  "Paper and cardboard": ["Office paper", "Packaging cardboard", "Cartons", "Other / custom"],
  Plastic: ["Packaging plastic", "Process plastic", "Other / custom"],
  Metal: ["Ferrous scrap", "Non-ferrous scrap", "Other / custom"],
  Organic: ["Food waste", "Garden waste", "Other / custom"],
  Hazardous: ["Used oil", "Chemical waste", "Contaminated materials", "Batteries", "Other / custom"],
  Construction: ["Inert rubble", "Wood", "Mixed construction", "Other / custom"],
  Wastewater: ["Domestic effluent", "Industrial effluent", "Other / custom"],
  "Biomedical waste": [
    "Yellow — infectious, anatomical, or soiled",
    "Red — contaminated recyclable",
    "White — sharps",
    "Blue — glass and metal implants",
    "Cytotoxic",
    "Other / custom",
  ],
  "E-waste": ["IT and telecom equipment", "Electrical equipment", "Lamps", "Other / custom"],
  "Radioactive waste": ["Solid radioactive", "Liquid radioactive", "Sealed sources", "Other / custom"],
};

type WasteDoc = Record<string, unknown>;

function text(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asValues(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, entry == null ? "" : String(entry)]));
}

function legacyCategory(wasteType: string) {
  const trimmed = wasteType.trim();
  if ((WASTE_CATEGORIES as readonly string[]).includes(trimmed)) return { category: trimmed, subcategory: "", custom: "" };
  for (const [category, options] of Object.entries(SUBCATEGORIES)) {
    if (options.includes(trimmed)) return { category, subcategory: trimmed, custom: "" };
  }
  return { category: CUSTOM_WASTE_CATEGORY, subcategory: "", custom: trimmed };
}

export function wasteFactorCompatible(category: string, treatment: string, factorCode: string) {
  if (!category || !treatment || treatment === TREATMENT_NOT_REPORTED || !factorCode) return false;
  if (factorCode.startsWith("custom-")) return true;
  const rule = WASTE_FACTOR_RULES[factorCode];
  if (!rule) return false;
  return rule.categories.includes(category) && rule.treatments.includes(treatment);
}

export function wasteFieldError(field: string, value: unknown, sibling: WasteDoc) {
  if (Number(sibling.categoryId) !== 5) return true;
  const textValue = text(value).trim();
  if (!textValue) return true;
  if (field === "wasteCategory" && !(WASTE_CATEGORIES as readonly string[]).includes(textValue)) {
    return "Choose a waste category from the list";
  }
  if (field === "wasteSubcategory") {
    const category = text(sibling.wasteCategory);
    const options = SUBCATEGORIES[category] ?? [];
    if (options.length && !options.includes(textValue)) return "Choose a subcategory for this waste category";
  }
  if (field === "treatmentMethod" && !(TREATMENT_METHODS as readonly string[]).includes(textValue)) {
    return "Choose a treatment method from the list";
  }
  if (field === "treatmentStatus" && !(TREATMENT_STATUSES as readonly string[]).includes(textValue)) {
    return "Choose a treatment status from the list";
  }
  if (field === "vendorEmail" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(textValue)) {
    return "Enter a valid vendor email";
  }
  if (field === "quantity") {
    const amount = Number(textValue.replace(/,/g, ""));
    if (!Number.isFinite(amount) || amount < 0) return "Quantity must be a number that is not negative";
  }
  if (field === "unit" && !["Tonnes", "Kilograms", "Cubic metres"].includes(textValue)) {
    return "Choose Tonnes, Kilograms, or Cubic metres";
  }
  if (field === "factorCode") {
    const treatment = text(sibling.treatmentMethod).trim();
    const category = text(sibling.wasteCategory).trim();
    if (!treatment || treatment === TREATMENT_NOT_REPORTED) return true;
    if (!wasteFactorCompatible(category, treatment, textValue)) {
      return "This emission factor does not match the waste category and treatment method";
    }
  }
  return true;
}

function customFactorParts(raw: string) {
  if (!raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as { factor?: unknown; unit?: unknown; source?: unknown };
    const factor = text(parsed.factor).trim();
    const unit = text(parsed.unit).trim();
    if (!factor || !unit) return null;
    return { factor, unit, source: text(parsed.source).trim() || "User-entered" };
  } catch {
    return null;
  }
}

/** Copy legacy wasteType into category fields. Does not assign a treatment method. */
export function wasteActivityBeforeValidate(data: WasteDoc | undefined) {
  if (!data || Number(data.categoryId) !== 5) return data;
  const values = asValues(data.values);
  let wasteCategory = text(data.wasteCategory).trim() || values.wasteCategory?.trim() || "";
  let wasteSubcategory = text(data.wasteSubcategory).trim() || values.wasteSubcategory?.trim() || "";
  let customWasteType = text(data.customWasteType).trim() || values.customWasteType?.trim() || "";
  const legacy = values.wasteType?.trim() || "";
  if (!wasteCategory && legacy) {
    const resolved = legacyCategory(legacy);
    wasteCategory = resolved.category;
    if (!wasteSubcategory) wasteSubcategory = resolved.subcategory;
    if (!customWasteType) customWasteType = resolved.custom;
  }
  const treatmentMethod = text(data.treatmentMethod).trim() || values.treatmentMethod?.trim() || "";
  const treatmentStatus = text(data.treatmentStatus).trim() || values.treatmentStatus?.trim() || "";
  const vendorName = text(data.vendorName).trim() || values.treatmentProvider?.trim() || text(data.supplier).trim();
  const vendorEmail = text(data.vendorEmail).trim() || values.supplierEmail?.trim() || "";
  const quantity = text(data.quantity).trim() || values.quantity?.trim() || "";
  const unit = text(data.unit).trim() || values.unit?.trim() || "";
  const factorCode = text(data.factorCode).trim() || text(data.factorId).trim();
  const custom = customFactorParts(values.__customFactor || "");
  const nextValues = {
    ...values,
    wasteCategory,
    wasteSubcategory,
    customWasteType,
    treatmentMethod,
    treatmentStatus,
    treatmentProvider: vendorName,
    supplierEmail: vendorEmail,
    quantity,
    unit,
    wasteType: customWasteType || wasteSubcategory || wasteCategory || legacy,
  };
  return {
    ...data,
    wasteCategory,
    wasteSubcategory,
    customWasteType,
    treatmentMethod,
    treatmentStatus,
    vendorName,
    vendorEmail,
    quantity,
    unit,
    supplier: text(data.supplier).trim() || vendorName,
    factorCode,
    emissionFactorValue: custom?.factor ?? text(data.emissionFactorValue),
    emissionFactorUnit: custom?.unit ?? text(data.emissionFactorUnit),
    emissionFactorSource: custom?.source ?? text(data.emissionFactorSource),
    values: nextValues,
  };
}

export function wasteActivityChanged(before: WasteDoc, after: WasteDoc) {
  const keys = [
    "wasteCategory",
    "wasteSubcategory",
    "customWasteType",
    "treatmentMethod",
    "treatmentStatus",
    "vendorName",
    "vendorEmail",
    "emissionFactorValue",
    "emissionFactorUnit",
    "emissionFactorSource",
  ];
  return keys.some((key) => text(before[key]) !== text(after[key]));
}

export async function migrateWasteActivityRecords(payload: Payload) {
  const items = await payload.find({
    collection: "activity-items",
    where: { categoryId: { equals: 5 } },
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  });
  for (const doc of items.docs) {
    const current = doc as unknown as WasteDoc;
    const next = wasteActivityBeforeValidate(current);
    if (!next || !wasteActivityChanged(current, next)) continue;
    const data = { ...next };
    delete data.id;
    delete data.createdAt;
    delete data.updatedAt;
    await payload.update({ collection: "activity-items", id: doc.id, data: data as never, overrideAccess: true });
  }

  for (const [code, rule] of Object.entries(WASTE_FACTOR_RULES)) {
    const found = await payload.find({
      collection: "emission-factors",
      where: { code: { equals: code } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    });
    const doc = found.docs[0];
    if (!doc) continue;
    const hasCategories = Array.isArray(doc.wasteCategories) && doc.wasteCategories.length > 0;
    const hasTreatments = Array.isArray(doc.treatmentMethods) && doc.treatmentMethods.length > 0;
    if (hasCategories && hasTreatments) continue;
    await payload.update({
      collection: "emission-factors",
      id: doc.id,
      overrideAccess: true,
      data: {
        wasteCategories: [...rule.categories],
        treatmentMethods: [...rule.treatments],
      },
    });
  }
}
