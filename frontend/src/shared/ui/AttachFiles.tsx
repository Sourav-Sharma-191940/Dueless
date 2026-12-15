"use client";

import { useRef, useState, type DragEvent } from "react";
import { FileText, FileUp, X } from "lucide-react";
import { Button } from "@/shared/ui/primitives";
import { ACCEPT_ATTRIBUTE, MAX_UPLOAD_MB, fileProblem, formatBytes } from "@/shared/lib/files";
import { cn } from "@/shared/lib/utils";

/**
 * Pick files to attach to a record that is being created. It only holds the chosen files: the form
 * uploads them once the record exists, so it has an id to link them to.
 */
export function AttachFiles({
  files,
  onChange,
  disabled = false,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const add = (incoming: FileList | File[]) => {
    const accepted: File[] = [];
    const rejected: string[] = [];
    for (const file of Array.from(incoming)) {
      const problem = fileProblem(file);
      if (problem) rejected.push(problem);
      else if (
        ![...files, ...accepted].some(
          (known) => known.name === file.name && known.size === file.size,
        )
      ) {
        accepted.push(file);
      }
    }
    setProblems(rejected);
    if (accepted.length) onChange([...files, ...accepted]);
  };
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (!disabled) add(event.dataTransfer.files);
  };

  return (
    <div className="grid gap-2">
      <div
        className={cn(
          "flex flex-col items-center gap-1 rounded-lg border border-dashed border-border-strong bg-muted p-3.5 text-center transition",
          dragging && "border-primary-accent bg-primary-soft",
        )}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
      >
        <FileUp size="1.25rem" className="text-subtle-foreground" />
        <small className="text-2xs text-subtle-foreground">
          Drag files here · PDF, images, Word, Excel, text · up to {MAX_UPLOAD_MB} MB each
        </small>
        <Button
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          Browse files
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          aria-label="Choose files to attach"
          hidden
          onChange={(event) => {
            if (event.target.files) add(event.target.files);
            event.target.value = "";
          }}
        />
      </div>
      {problems.length > 0 && (
        <ul role="alert" className="grid gap-0.5 text-2xs text-destructive">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <ul className="grid gap-1.5">
          {files.map((file) => (
            <li
              key={`${file.name}-${file.size}`}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border px-2.5 py-1.5"
            >
              <FileText size="1rem" className="text-subtle-foreground" />
              <span className="grid min-w-0">
                <strong className="truncate text-xs">{file.name}</strong>
                <small className="text-2xs text-subtle-foreground">{formatBytes(file.size)}</small>
              </span>
              <Button
                variant="iconGhost"
                ariaLabel={`Remove ${file.name}`}
                disabled={disabled}
                onClick={() => onChange(files.filter((known) => known !== file))}
              >
                <X size="1rem" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
