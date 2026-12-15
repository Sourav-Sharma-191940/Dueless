"use client";

import { useRef, useState, type DragEvent } from "react";
import { CheckCircle2, CircleAlert, FileUp, Upload } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, IconTile } from "@/shared/ui/primitives";
import { FormModal } from "@/shared/ui/FormModal";
import { DialogFooter } from "@/shared/ui/dialog";
import { Field, FormGrid, FormRow, FormSelect, Input, Textarea } from "@/shared/ui/form";
import { Progress } from "@/shared/ui/Progress";
import { applyApiError } from "@/shared/lib/api/form-errors";
import { ApiError } from "@/shared/lib/api/types";
import { cn } from "@/shared/lib/utils";
import { ACCEPTED_EXTENSIONS, ACCEPT_ATTRIBUTE, MAX_UPLOAD_MB, documentCategories, formatBytes } from "../constants";
import { useUploadDocument } from "../hooks";
import type { DocumentRecord } from "../types";

const schema = z.object({
  name: z.string().trim().max(200, "Keep it under 200 characters."),
  category: z.string().min(1, "Select a category."),
  expiresOn: z.string(),
  notes: z.string().max(2000, "Keep it under 2000 characters."),
});
type Values = z.infer<typeof schema>;
const FIELDS = ["name", "category", "expiresOn", "notes"] as const;

/** A problem with the chosen file that can be seen before anything is sent. */
function problemWith(file: File): string | null {
  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!ACCEPTED_EXTENSIONS.includes(extension)) {
    return `This file type is not supported. Use ${ACCEPTED_EXTENSIONS.map((e) => e.slice(1).toUpperCase()).join(", ")}.`;
  }
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `The file is larger than ${MAX_UPLOAD_MB} MB.`;
  return null;
}

/** Choose a file, describe it, and upload it. Pass `loanId` or `policyId` to attach it to that record. */
export function UploadModal({
  onClose,
  loanId,
  policyId,
  defaultCategory = "",
}: {
  onClose: () => void;
  loanId?: string;
  policyId?: string;
  defaultCategory?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [done, setDone] = useState<DocumentRecord | null>(null);
  const upload = useUploadDocument();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", category: defaultCategory, expiresOn: "", notes: "" },
  });

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    setFile(chosen);
    setFileError(problemWith(chosen));
  };
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  };

  const onSubmit = (values: Values) => {
    if (!file) return setFileError("Choose a file to upload.");
    const problem = problemWith(file);
    if (problem) return setFileError(problem);
    upload.mutate(
      {
        file,
        input: {
          name: values.name || undefined,
          category: values.category,
          expiresOn: values.expiresOn || null,
          notes: values.notes,
          loan: loanId,
          insurancePolicy: policyId,
          filename: file.name,
          sizeBytes: file.size,
        },
      },
      {
        onSuccess: setDone,
        onError: (error) => {
          const aboutFile = error instanceof ApiError && (error.details?.filename ?? error.details?.sizeBytes ?? error.details?.file);
          if (aboutFile) setFileError(aboutFile[0]);
          else applyApiError(error, setError, FIELDS, "Couldn't upload the document.");
        },
      },
    );
  };

  return (
    <FormModal
      title="Upload document"
      subtitle={loanId ? "Add a file to this loan." : policyId ? "Add a file to this policy." : "Add a file to your document vault."}
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      {done ? (
        <div className="flex min-h-82.5 flex-col items-center justify-center text-center">
          <IconTile tone="emerald" className="size-13.5 rounded-full">
            <CheckCircle2 size="1.75rem" />
          </IconTile>
          <strong className="mt-3.5 text-lg">Document uploaded</strong>
          <p className="mt-1.5 mb-4.5 max-w-82.5 text-xs leading-4 text-muted-foreground">
            {done.name} is stored in your {done.storageProvider === "gdrive" ? "Google Drive" : "document vault"}.
          </p>
          <Button onClick={onClose}>Done</Button>
        </div>
      ) : (
        <>
          <div
            className={cn(
              "flex min-h-32.5 flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-muted p-4 text-center transition sm:min-h-35.5",
              dragging && "border-primary-accent bg-primary-soft",
              fileError && "border-destructive bg-destructive-soft",
            )}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
          >
            <IconTile className="mb-2">
              <FileUp size="1.5rem" />
            </IconTile>
            <strong className="text-xs">{file ? file.name : "Drag and drop your document here"}</strong>
            <small className="mt-0.75 mb-2.5 text-2xs text-subtle-foreground">
              {file
                ? formatBytes(file.size)
                : `PDF, images, Word, Excel, text · Maximum ${MAX_UPLOAD_MB} MB`}
            </small>
            <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={upload.isPending}>
              {file ? "Choose another file" : "Browse files"}
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT_ATTRIBUTE}
              aria-label="Choose a file"
              hidden
              onChange={(event) => choose(event.target.files?.[0])}
            />
          </div>
          {fileError && (
            <div role="alert" className="mt-1.75 flex items-center gap-1.5 text-2xs text-destructive">
              <CircleAlert size="0.9375rem" />
              {fileError}
            </div>
          )}
          {upload.isPending && (
            <div className="mt-2.5 grid gap-1.5" role="status">
              <div className="flex justify-between text-2xs text-muted-foreground">
                <span>Uploading {file?.name}…</span>
              </div>
              <Progress value={100} label="Uploading" className="animate-pulse" />
            </div>
          )}
          <FormGrid className="mt-4">
            <Field label="Document name" optional error={errors.name?.message}>
              <Input placeholder="Defaults to the file name" {...register("name")} />
            </Field>
            <FormRow>
              <Field label="Category" required error={errors.category?.message}>
                <FormSelect invalid={!!errors.category} {...register("category")}>
                  <option value="">Select category</option>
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
              <Textarea placeholder="Add any helpful context..." {...register("notes")} />
            </Field>
            {errors.root && (
              <p role="alert" className="rounded-sm bg-destructive-soft p-2.5 text-xs text-destructive">
                {errors.root.message}
              </p>
            )}
          </FormGrid>
          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={upload.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={upload.isPending}>
              <Upload size="1rem" />
              {upload.isPending ? "Uploading..." : "Upload document"}
            </Button>
          </DialogFooter>
        </>
      )}
    </FormModal>
  );
}
