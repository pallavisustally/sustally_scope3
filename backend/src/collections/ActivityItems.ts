import type { CollectionConfig } from "payload";
import { isAdminOrInternal } from "../access";
import { wasteActivityBeforeValidate, wasteFieldError } from "../lib/waste-activity";

function check(field: string) {
  return (value: unknown, options: { siblingData: Record<string, unknown> }) => wasteFieldError(field, value, options?.siblingData ?? {});
}

export const ActivityItems: CollectionConfig = {
  slug: "activity-items",
  admin: { useAsTitle: "item", group: "Inventory", defaultColumns: ["item", "categoryId", "method", "quantity", "wasteCategory"] },
  access: {
    read: isAdminOrInternal,
    create: isAdminOrInternal,
    update: isAdminOrInternal,
    delete: isAdminOrInternal,
  },
  hooks: {
    beforeValidate: [
      ({ data }) => wasteActivityBeforeValidate((data ?? undefined) as Record<string, unknown> | undefined) as typeof data,
    ],
  },
  fields: [
    { name: "company", type: "relationship", relationTo: "companies", required: true },
    { name: "categoryId", type: "number", required: true },
    { name: "method", type: "text", required: true },
    { name: "clientItemId", type: "text" },
    { name: "factorCode", type: "text", validate: check("factorCode") },
    { name: "factorCodeSecondary", type: "text" },
    { name: "item", type: "text" },
    { name: "quantity", type: "text", validate: check("quantity") },
    { name: "unit", type: "text", validate: check("unit") },
    { name: "spend", type: "text" },
    { name: "supplier", type: "text" },
    { name: "wasteCategory", type: "text", validate: check("wasteCategory") },
    { name: "wasteSubcategory", type: "text", validate: check("wasteSubcategory") },
    { name: "customWasteType", type: "text" },
    { name: "treatmentMethod", type: "text", validate: check("treatmentMethod") },
    { name: "treatmentStatus", type: "text", validate: check("treatmentStatus") },
    { name: "vendorName", type: "text" },
    { name: "vendorEmail", type: "text", validate: check("vendorEmail") },
    { name: "emissionFactorValue", type: "text" },
    { name: "emissionFactorUnit", type: "text" },
    { name: "emissionFactorSource", type: "text" },
    { name: "values", type: "json" },
  ],
};
