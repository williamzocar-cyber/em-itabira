"use client";

import { Camera, ImagePlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  PhotoError,
  uploadPlacePhoto,
  type PhotoErrorKey,
} from "@/lib/photos/upload";

function PhotoNotice() {
  const t = useTranslations("Photos");
  return (
    <div className="flex flex-col gap-1 text-xs">
      <p className="font-medium">{t("warning")}</p>
      <p className="text-muted-foreground">{t("privacy")}</p>
    </div>
  );
}

/** "Add a photo" on the place card (members only). */
export function PhotoUploader({
  placeId,
  userId,
}: {
  placeId: string;
  userId: string;
}) {
  const t = useTranslations("Photos");
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"uploaded" | PhotoErrorKey | null>(null);

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setResult(null);
    try {
      for (const file of Array.from(files).slice(0, 5)) {
        await uploadPlacePhoto(placeId, userId, file);
      }
      setResult("uploaded");
    } catch (error) {
      setResult(error instanceof PhotoError ? error.key : "generic");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  if (!open) {
    return (
      <Button
        variant="outline"
        className="h-11 px-4"
        onClick={() => setOpen(true)}
      >
        <Camera aria-hidden="true" />
        {t("add")}
      </Button>
    );
  }

  return (
    <div className="flex w-full flex-col gap-3 rounded-lg border p-3">
      <PhotoNotice />
      <label
        htmlFor={inputId}
        className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-input px-4 text-sm font-medium hover:bg-muted/60 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
      >
        <ImagePlus aria-hidden="true" className="size-4" />
        {busy ? t("processing") : t("choose")}
        <input
          id={inputId}
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          disabled={busy}
          onChange={(e) => onFiles(e.target.files)}
        />
      </label>
      {result && (
        <p
          role={result === "uploaded" ? "status" : "alert"}
          className={
            result === "uploaded"
              ? "text-sm text-primary"
              : "text-sm text-destructive"
          }
        >
          {t(result)}
        </p>
      )}
    </div>
  );
}

/** Photo choice inside the add-place wizard; files are uploaded after saving. */
export function PhotoPicker({
  files,
  onChange,
}: {
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const t = useTranslations("Photos");
  const inputId = useId();
  const previews = useMemo(
    () => files.map((f) => URL.createObjectURL(f)),
    [files],
  );
  useEffect(
    () => () => previews.forEach((url) => URL.revokeObjectURL(url)),
    [previews],
  );

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium">{t("add")}</h2>
      <PhotoNotice />
      {files.length > 0 && (
        <>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {t("selected", { count: files.length })}
          </p>
          <ul className="flex flex-wrap gap-2">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`} className="relative">
                {/* Local preview of a file that is not uploaded yet. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previews[index]}
                  alt=""
                  className="size-20 rounded-lg object-cover"
                />
                <button
                  type="button"
                  aria-label={t("remove")}
                  onClick={() => onChange(files.filter((_, i) => i !== index))}
                  className="absolute -end-2 -top-2 flex size-8 items-center justify-center rounded-full border bg-background shadow"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {files.length < 5 && (
        <label
          htmlFor={inputId}
          className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-input px-4 text-sm font-medium hover:bg-muted/60 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          <ImagePlus aria-hidden="true" className="size-4" />
          {t("choose")}
          <input
            id={inputId}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              onChange(
                [...files, ...Array.from(e.target.files ?? [])].slice(0, 5),
              );
              e.target.value = "";
            }}
          />
        </label>
      )}
      <p className="text-xs text-muted-foreground">{t("wizardHint")}</p>
    </section>
  );
}
