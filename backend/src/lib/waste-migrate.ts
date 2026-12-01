import type { Payload } from "payload";
import { WASTE_FACTOR_RULES, wasteActivityBeforeValidate, wasteActivityChanged } from "./waste-activity";

type WasteDoc = Record<string, unknown>;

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
