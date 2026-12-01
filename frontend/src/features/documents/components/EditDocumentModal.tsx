"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { applyApiError } from "@/shared/lib/api/form-errors";
import { documentCategories } from "../constants";
import { useUpdateDocument } from "../hooks";
import type { DocumentRecord } from "../types";

const schema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(200, "Keep it under 200 characters."),
  category: z.string().min(1, "Select a category."),
  expiresOn: z.string(),
  notes: z.string().max(2000, "Keep it under 2000 characters."),
});
type Values = z.infer<typeof schema>;
const FIELDS = ["name", "category", "expiresOn", "notes"] as const;

/** Edit a document's details. The file itself cannot be changed: delete it and upload another. */
export function EditDocumentModal({
  record,
  onClose,
  onSaved,
}: {
  record: DocumentRecord;
  onClose: () => void;
  onSaved: () => void;
}) {
  const update = useUpdateDocument();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: record.name,
      category: record.category,
      expiresOn: record.expiresOn ?? "",
      notes: record.notes,
    },
  });

  const onSubmit = (values: Values) =>
    update.mutate(
      { id: record.id, input: { ...values, expiresOn: values.expiresOn || null } },
      {
        onSuccess: onSaved,
        onError: (error) => applyApiError(error, setError, FIELDS, "Couldn't save the document."),
      },
    );

  return (
    <FormModal
      title="Edit document"
      subtitle={record.originalFilename}
      size="sm"
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <FormGrid>
        <Field label="Document name" required error={errors.name?.message}>
          <Input invalid={!!errors.name} {...register("name")} />
        </Field>
        <FormRow>
          <Field label="Category" required error={errors.category?.message}>
            <FormSelect invalid={!!errors.category} {...register("category")}>
              {documentCategories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </FormSelect>
          </Field>
          <Field label="Expiry date" optional error={errors.expiresOn?.message}>
            <Input type="date" invalid={!!errors.expiresOn} {...register("expiresOn")} />
          </Field>
        </FormRow>
        <Field label="Notes" optional error={errors.notes?.message}>
          <Textarea {...register("notes")} />
        </Field>
        {errors.root && (
          <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-xs text-destructive">
            {errors.root.message}
          </p>
        )}
      </FormGrid>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={update.isPending}>
          {update.isPending ? "Saving..." : "Save changes"}
        </Button>
      </DialogFooter>
    </FormModal>
  );
}
