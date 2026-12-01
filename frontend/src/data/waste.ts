import { CUSTOM_PRIMARY_KEY, parseCustomFactor } from "@/lib/custom-factor";
import { factorDenominator } from "@/lib/numbers";
import { EMISSION_FACTORS, type EmissionFactor } from "@/data/protocol";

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
export const CUSTOM_WASTE_SUBCATEGORY = "Other / custom";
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

const CUSTOM_OPTION = CUSTOM_WASTE_SUBCATEGORY;

export const WASTE_SUBCATEGORIES: Record<string, readonly string[]> = {
  "Mixed industrial": ["General factory waste", "Process sludge", "Off-spec product", CUSTOM_OPTION],
  "Paper and cardboard": ["Office paper", "Packaging cardboard", "Cartons", CUSTOM_OPTION],
  Plastic: ["Packaging plastic", "Process plastic", CUSTOM_OPTION],
  Metal: ["Ferrous scrap", "Non-ferrous scrap", CUSTOM_OPTION],
  Organic: ["Food waste", "Garden waste", CUSTOM_OPTION],
  Hazardous: ["Used oil", "Chemical waste", "Contaminated materials", "Batteries", CUSTOM_OPTION],
  Construction: ["Inert rubble", "Wood", "Mixed construction", CUSTOM_OPTION],
  Wastewater: ["Domestic effluent", "Industrial effluent", CUSTOM_OPTION],
  "Biomedical waste": [
    "Yellow — infectious, anatomical, or soiled",
    "Red — contaminated recyclable",
    "White — sharps",
    "Blue — glass and metal implants",
    "Cytotoxic",
    CUSTOM_OPTION,
  ],
  "E-waste": ["IT and telecom equipment", "Electrical equipment", "Lamps", CUSTOM_OPTION],
  "Radioactive waste": ["Solid radioactive", "Liquid radioactive", "Sealed sources", CUSTOM_OPTION],
  [CUSTOM_WASTE_CATEGORY]: [],
};

/** Published factors already in the catalog. New waste streams are not given invented factors. */
export const WASTE_FACTOR_RULES: Record<string, { treatments: readonly string[]; categories: readonly string[] }> = {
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

export function subcategoriesFor(category: string) {
  return [...(WASTE_SUBCATEGORIES[category] ?? [])];
}

export function isReportedTreatment(treatment: string | undefined) {
  const value = treatment?.trim() ?? "";
  return Boolean(value) && value !== TREATMENT_NOT_REPORTED;
}

export function needsCustomWaste(values: Record<string, string>) {
  return values.wasteCategory === CUSTOM_WASTE_CATEGORY || values.wasteSubcategory === CUSTOM_WASTE_SUBCATEGORY;
}

export function wasteTypeLabel(values: Record<string, string>) {
  if (needsCustomWaste(values) && values.customWasteType?.trim()) return values.customWasteType.trim();
  if (values.wasteSubcategory?.trim() && values.wasteSubcategory !== CUSTOM_WASTE_SUBCATEGORY) return values.wasteSubcategory.trim();
  if (values.wasteCategory?.trim()) return values.wasteCategory.trim();
  return values.wasteType?.trim() ?? "";
}

export function resolveLegacyWasteType(wasteType: string) {
  const trimmed = wasteType.trim();
  if ((WASTE_CATEGORIES as readonly string[]).includes(trimmed)) return { category: trimmed, subcategory: "", custom: "" };
  for (const [category, options] of Object.entries(WASTE_SUBCATEGORIES)) {
    if (options.includes(trimmed)) return { category, subcategory: trimmed, custom: "" };
  }
  return { category: CUSTOM_WASTE_CATEGORY, subcategory: "", custom: trimmed };
}

export function hydrateWasteValues(values: Record<string, string>): Record<string, string> {
  const hasWaste = ["wasteType", "wasteCategory", "wasteSubcategory", "customWasteType"].some((key) => values[key]?.trim());
  if (!hasWaste) return values;
  const next = { ...values };
  if (!next.wasteCategory?.trim() && next.wasteType?.trim()) {
    const resolved = resolveLegacyWasteType(next.wasteType);
    next.wasteCategory = resolved.category;
    if (resolved.subcategory && !next.wasteSubcategory?.trim()) next.wasteSubcategory = resolved.subcategory;
    if (resolved.custom && !next.customWasteType?.trim()) next.customWasteType = resolved.custom;
  }
  const label = wasteTypeLabel(next);
  if (label) next.wasteType = label;
  return next;
}

export function wasteHydrationPatch(values: Record<string, string>) {
  const next = hydrateWasteValues(values);
  if (next === values) return null;
  const patch: Record<string, string> = {};
  for (const [key, value] of Object.entries(next)) {
    if ((values[key] ?? "") !== value) patch[key] = value;
  }
  return Object.keys(patch).length ? patch : null;
}

export function wasteValuesAfterChange(values: Record<string, string>, fieldId: string, nextValue: string) {
  const draft = hydrateWasteValues({ ...values, [fieldId]: nextValue });
  if (fieldId === "wasteCategory") {
    const options = subcategoriesFor(draft.wasteCategory);
    if (draft.wasteSubcategory && !options.includes(draft.wasteSubcategory)) draft.wasteSubcategory = "";
    if (!needsCustomWaste(draft)) draft.customWasteType = "";
  }
  if (fieldId === "wasteSubcategory" && draft.wasteSubcategory !== CUSTOM_WASTE_SUBCATEGORY) {
    draft.customWasteType = "";
  }
  draft.wasteType = wasteTypeLabel(draft);
  return draft;
}

function ruleFor(factor: EmissionFactor) {
  if (factor.wasteCategories?.length && factor.treatments?.length) {
    return { categories: factor.wasteCategories, treatments: factor.treatments };
  }
  return WASTE_FACTOR_RULES[factor.id] ?? null;
}

export function wasteUnitCompatible(unit: string, factor: EmissionFactor) {
  const per = factorDenominator(factor.unit);
  const activity = unit.trim().toLowerCase();
  if (!activity || !per) return false;
  const massFactor = per === "t" || per.startsWith("tonne") || per === "kg" || per.startsWith("kilogram");
  const volumeFactor = per.includes("m3") || per.includes("m³") || per.includes("cubic");
  const massUnit = activity === "t" || activity.startsWith("tonne") || activity === "kg" || activity.startsWith("kilogram");
  const volumeUnit = activity.includes("cubic") || activity.includes("m3") || activity.includes("m³");
  if (massFactor) return massUnit;
  if (volumeFactor) return volumeUnit;
  return true;
}

export function isWasteFactorCompatible(
  factor: EmissionFactor,
  values: Record<string, string>,
  options?: { ignoreMissingUnit?: boolean },
) {
  const hydrated = hydrateWasteValues(values);
  if (!isReportedTreatment(hydrated.treatmentMethod) || !hydrated.wasteCategory?.trim()) return false;
  if (factor.id.startsWith("custom-")) {
    if (factor.wasteCategory && factor.wasteCategory !== hydrated.wasteCategory) return false;
    if (factor.treatmentMethod && factor.treatmentMethod !== hydrated.treatmentMethod) return false;
  } else {
    const rule = ruleFor(factor);
    if (!rule) return false;
    if (!rule.categories.includes(hydrated.wasteCategory)) return false;
    if (!rule.treatments.includes(hydrated.treatmentMethod)) return false;
  }
  if (options?.ignoreMissingUnit && !hydrated.unit?.trim()) return true;
  return wasteUnitCompatible(hydrated.unit, factor);
}

export function findWasteFactor(factorId: string, values: Record<string, string>, catalog: EmissionFactor[] = EMISSION_FACTORS) {
  if (!factorId) return undefined;
  if (factorId.startsWith("custom-")) {
    return parseCustomFactor(values[CUSTOM_PRIMARY_KEY], factorId, 5) ?? catalog.find((row) => row.id === factorId);
  }
  return catalog.find((row) => row.id === factorId) ?? EMISSION_FACTORS.find((row) => row.id === factorId);
}

export function factorsForWasteItem(values: Record<string, string>, catalog: EmissionFactor[] = EMISSION_FACTORS, itemId?: string) {
  const hydrated = hydrateWasteValues(values);
  const merged = [...catalog];
  if (itemId) {
    const custom = parseCustomFactor(hydrated[CUSTOM_PRIMARY_KEY], `custom-${itemId}`, 5);
    if (custom && !merged.some((row) => row.id === custom.id)) merged.push(custom);
  }
  const ignoreMissingUnit = !hydrated.unit?.trim();
  return merged.filter((row) => isWasteFactorCompatible(row, hydrated, { ignoreMissingUnit }));
}

export function wasteCalculationGaps(values: Record<string, string>, factor?: EmissionFactor) {
  const hydrated = hydrateWasteValues(values);
  const gaps: string[] = [];
  if (!hydrated.wasteCategory?.trim()) gaps.push("Waste category");
  if (needsCustomWaste(hydrated) && !hydrated.customWasteType?.trim()) gaps.push("Custom waste type");
  if (!hydrated.unit?.trim()) gaps.push("Unit");
  if (!isReportedTreatment(hydrated.treatmentMethod)) gaps.push("Treatment method");
  const matchesWaste = Boolean(factor) && isWasteFactorCompatible(factor as EmissionFactor, hydrated, { ignoreMissingUnit: true });
  if (!matchesWaste || (hydrated.unit?.trim() && factor && !wasteUnitCompatible(hydrated.unit, factor))) {
    gaps.push("Compatible emission factor");
  }
  return gaps;
}
