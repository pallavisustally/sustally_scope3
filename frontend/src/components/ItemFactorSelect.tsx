"use client";

import { useRouter } from "next/navigation";
import { useInventory } from "@/components/InventoryProvider";
import { factorsForCategory, type EmissionFactor } from "@/data/protocol";
import { factorsForWasteItem, hydrateWasteValues, isReportedTreatment } from "@/data/waste";
import { commuteModeLabel, factorsForCommuteItem } from "@/lib/commute-survey";
import { factorsForTravelItem } from "@/lib/business-travel";
import {
  CUSTOM_FACTOR_OPTION,
  factorOptionLabel,
} from "@/lib/custom-factor";
import { hybridFactorNeeds, methodNeedsFactor } from "@/lib/validate-activity";

export function ItemFactorSelect({
  categoryId,
  itemId,
  method,
  showErrors,
  compact,
}: {
  categoryId: number;
  itemId: string;
  method: string;
  showErrors?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const { state, factors, setItemFactor, setSecondaryFactor } = useInventory();
  const entry = state.entries[categoryId];
  const item = entry?.items.find((row) => row.id === itemId);
  if (!entry || !item || !methodNeedsFactor(categoryId, method)) return null;

  const wasteValues = categoryId === 5 ? hydrateWasteValues(item.values) : item.values;
  const catalog =
    categoryId === 7
      ? factorsForCommuteItem(method, item.values.mode || "", factors)
      : categoryId === 6
        ? factorsForTravelItem(method, item.values, factors)
        : categoryId === 5
          ? factorsForWasteItem(wasteValues, factors, item.id)
          : factorsForCategory(categoryId, factors);
  const selectedId = categoryId === 5 && !catalog.some((row) => row.id === item.factorId) ? "" : item.factorId;
  const rows =
    categoryId === 5
      ? catalog
      : selectedId && !catalog.some((row) => row.id === selectedId)
        ? [...catalog, ...factors.filter((row) => row.id === selectedId)]
        : catalog;
  const hybrid = method === "hybrid";
  const needs = hybrid ? hybridFactorNeeds(item) : { supplier: true, secondary: false };
  const openCustom = (slot: "supplier" | "secondary") => {
    router.push(`/activity/factors?cat=${categoryId}&item=${encodeURIComponent(itemId)}&slot=${slot}&custom=1`);
  };
  const factorLabel =
    categoryId === 7 && item.values.mode
      ? `Emission factor for ${commuteModeLabel(item.values.mode)}`
      : categoryId === 6 && item.values.mode
        ? `Emission factor for ${item.values.mode}`
        : categoryId === 5
          ? "Emission factor for this waste type and treatment"
          : hybrid
            ? "Supplier-specific emission factor"
            : "Emission factor";
  const wasteBlocked = categoryId === 5 && !isReportedTreatment(wasteValues.treatmentMethod);

  return (
    <div className="item-factor-block" data-compact={compact ? "true" : "false"}>
      {needs.supplier && !wasteBlocked ? (
        <FactorDropdown
          id={`${itemId}-factor`}
          label={factorLabel}
          value={selectedId}
          options={rows}
          compact={compact}
          invalid={Boolean(showErrors && !selectedId && (categoryId !== 5 || isReportedTreatment(wasteValues.treatmentMethod)))}
          onSelect={(factorId) => {
            if (categoryId === 5 && !rows.some((row) => row.id === factorId)) return;
            setItemFactor(categoryId, itemId, factorId);
          }}
          onCustom={() => openCustom("supplier")}
          emptyHint={
            categoryId === 5 && !rows.length
              ? "No published factor matches this waste type and treatment method. Enter your own, with its unit and source."
              : undefined
          }
        />
      ) : null}
      {wasteBlocked ? (
        <p className="field-note">
          Treatment is not reported, so no emission factor is applied. Leave it blank rather than guessing. This item stays incomplete and is not calculated as zero.
        </p>
      ) : null}
      {needs.secondary ? (
        <FactorDropdown
          id={`${itemId}-secondary-factor`}
          label="Secondary emission factor"
          value={item.secondaryFactorId}
          options={rows}
          compact={compact}
          invalid={Boolean(showErrors && !item.secondaryFactorId)}
          onSelect={(factorId) => setSecondaryFactor(categoryId, itemId, factorId)}
          onCustom={() => openCustom("secondary")}
        />
      ) : null}
    </div>
  );
}

function FactorDropdown({
  id,
  label,
  value,
  options,
  compact,
  invalid,
  onSelect,
  onCustom,
  emptyHint,
}: {
  id: string;
  label: string;
  value: string;
  options: EmissionFactor[];
  compact?: boolean;
  invalid?: boolean;
  onSelect: (factorId: string) => void;
  onCustom: () => void;
  emptyHint?: string;
}) {
  const selected = options.find((row) => row.id === value);
  return (
    <div className="field" data-invalid={invalid ? "true" : "false"}>
      <label htmlFor={id} className={compact ? "visually-hidden" : undefined}>
        {label}
        <span className="req" aria-hidden>
          *
        </span>
      </label>
      <select
        id={id}
        value={value}
        aria-invalid={invalid ? true : undefined}
        aria-required
        aria-label={compact ? label : undefined}
        onChange={(event) => {
          const next = event.target.value;
          if (next === CUSTOM_FACTOR_OPTION) {
            onCustom();
            return;
          }
          onSelect(next);
        }}
      >
        <option value="">Select emission factor</option>
        {options.map((row) => (
          <option key={row.id} value={row.id}>
            {factorOptionLabel(row, compact)}
          </option>
        ))}
        {value && !selected ? <option value={value}>{value}</option> : null}
        <option value={CUSTOM_FACTOR_OPTION}>Enter your own emission factor</option>
      </select>
      {selected ? (
        <p className="field-note">
          {selected.factor} {selected.unit}
          {selected.source ? ` · ${selected.source}` : ""}
          {selected.year ? ` (${selected.year})` : ""}
          {selected.region ? ` · ${selected.region}` : ""}
        </p>
      ) : emptyHint ? (
        <p className="field-note">{emptyHint}</p>
      ) : null}
      {invalid ? <p className="field-error">Select an emission factor, or enter your own.</p> : null}
    </div>
  );
}
