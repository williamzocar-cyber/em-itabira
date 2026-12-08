"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { CategoryIcon } from "@/components/places/category-icon";
import { Button } from "@/components/ui/button";
import { DEFAULT_FILTERS, type PlaceFilters } from "@/lib/places/filters";
import { PLACE_CATEGORIES, type PlaceCategory } from "@/lib/places/schema";
import { cn } from "@/lib/utils";

function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-2 hover:bg-muted/60">
      <span className="text-sm">{children}</span>
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-primary"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

/** Filters (SPEC 8.3) in a native <dialog>: focus trap and Esc come for free. */
export function FiltersDialog({
  open,
  filters,
  onChange,
  onClose,
}: {
  open: boolean;
  filters: PlaceFilters;
  onChange: (filters: PlaceFilters) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Filters");
  const tCat = useTranslations("Categories");
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const set = (patch: Partial<PlaceFilters>) =>
    onChange({ ...filters, ...patch });
  const toggleCategory = (category: PlaceCategory) =>
    set({
      categories: filters.categories.includes(category)
        ? filters.categories.filter((c) => c !== category)
        : [...filters.categories, category],
    });

  return (
    <dialog
      ref={ref}
      aria-labelledby="filters-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // click on the backdrop
      }}
      className={cn(
        "m-0 mt-auto max-h-[90dvh] w-full max-w-none rounded-t-2xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/40",
        "md:m-auto md:max-w-lg md:rounded-2xl",
      )}
    >
      <div className="flex max-h-[90dvh] flex-col">
        <header className="flex items-center justify-between border-b px-4 py-2">
          <h2 id="filters-title" className="text-lg font-semibold">
            {t("title")}
          </h2>
          <Button
            variant="ghost"
            size="icon-lg"
            className="size-11"
            onClick={onClose}
            aria-label={t("close")}
          >
            <X />
          </Button>
        </header>

        <div className="flex flex-col gap-5 overflow-y-auto px-4 py-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold">
              {t("categories")}
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {PLACE_CATEGORIES.map((category) => {
                const active = filters.categories.includes(category);
                return (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleCategory(category)}
                    className={cn(
                      "flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-start text-sm [&_svg]:size-4 [&_svg]:shrink-0",
                      active
                        ? "border-primary bg-primary/10 font-medium text-primary"
                        : "hover:bg-muted/60",
                    )}
                  >
                    <CategoryIcon category={category} />
                    {tCat(category)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="flex flex-col">
            <legend className="mb-2 text-sm font-semibold">{t("other")}</legend>
            <Toggle
              checked={filters.openNow}
              onChange={(v) => set({ openNow: v })}
            >
              {t("openNow")}
            </Toggle>
            <Toggle
              checked={filters.verifiedOnly}
              onChange={(v) => set({ verifiedOnly: v })}
            >
              {t("verifiedOnly")}
            </Toggle>
            <Toggle
              checked={filters.includeClosed}
              onChange={(v) => set({ includeClosed: v })}
            >
              {t("includeClosed")}
            </Toggle>
          </fieldset>
        </div>

        <footer className="flex gap-2 border-t px-4 py-3">
          <Button
            variant="outline"
            className="h-11 flex-1"
            onClick={() => onChange(DEFAULT_FILTERS)}
          >
            {t("reset")}
          </Button>
          <Button className="h-11 flex-1" onClick={onClose}>
            {t("apply")}
          </Button>
        </footer>
      </div>
    </dialog>
  );
}
