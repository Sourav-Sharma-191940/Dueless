"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { AffixInput, Field, FormGrid } from "@/shared/ui/form";
import { applyApiError } from "@/shared/lib/api/form-errors";
import { formatDate } from "@/shared/lib/format";
import { useUpdateHolding } from "../hooks";
import type { Holding } from "../types";

const schema = z.object({
  value: z
    .string()
    .min(1, "Enter the current value.")
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), "Use a number with at most two decimal places."),
});
type Values = z.infer<typeof schema>;

/** The user's own figure for what a holding is worth today. Dueless has no price feed. */
export function ValueModal({ holding, onClose, onSaved }: { holding: Holding; onClose: () => void; onSaved: () => void }) {
  const update = useUpdateHolding();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { value: holding.currentValue !== null ? String(holding.currentValue) : "" },
  });
  const onSubmit = ({ value }: Values) =>
    update.mutate(
      { id: holding.id, input: { currentValue: Number(value) } },
      { onSuccess: onSaved, onError: (error) => applyApiError(error, setError, [], "Couldn't save the value.") },
    );
  return (
    <FormModal
      title="Update current value"
      subtitle={holding.valueAsOf ? `Last entered ${formatDate(holding.valueAsOf)}.` : "Enter what it is worth today, from your statement or app."}
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <FormGrid>
        <Field label={`Value of ${holding.name} today`} required error={errors.value?.message ?? errors.root?.message}>
          <AffixInput prefix="₹" type="number" min="0" step="0.01" inputMode="decimal" invalid={!!errors.value} placeholder="0.00" {...register("value")} />
        </Field>
        <p className="text-2xs text-muted-foreground">Dueless doesn&rsquo;t fetch prices, so gains are only as current as the value you enter.</p>
      </FormGrid>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={update.isPending}>
          {update.isPending ? "Saving..." : "Save value"}
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
