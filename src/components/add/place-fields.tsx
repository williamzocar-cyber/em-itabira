"use client";

import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import {
  Controller,
  type FieldError,
  type UseFormReturn,
} from "react-hook-form";
import { CategoryIcon } from "@/components/places/category-icon";
import { Button } from "@/components/ui/button";
import { routing } from "@/i18n/routing";
import type { PlaceDraft } from "@/lib/places/create";
import { FAIXA_PRECO_TYPES, PLACE_CATEGORIES } from "@/lib/places/schema";
import { cn } from "@/lib/utils";
import { HoursEditor } from "./hours-editor";
import { OptionGroup } from "./option-group";

/**
 * Form sections shared by the add-place wizard (SPEC 8.5) and the edit page (SPEC 6.5).
 * Each section works on the same react-hook-form instance.
 */

const LocationPicker = dynamic(
  () =>
    import("@/components/map/location-picker").then((m) => m.LocationPicker),
  {
    ssr: false,
    loading: () => <div className="h-[50dvh] min-h-72 rounded-xl bg-muted" />,
  },
);

export const fieldClass =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3 aria-invalid:border-destructive";

type Form = UseFormReturn<PlaceDraft>;

/** Validation messages are keys under Add.validation, e.g. "tooLong:500". */
export function useFieldMessage() {
  const t = useTranslations("Add");
  return (error: FieldError | undefined) => {
    if (!error?.message) return undefined;
    const [key, max] = error.message.split(":");
    return t(`validation.${key}` as "validation.nameLength", {
      max: Number(max),
    });
  };
}

function ErrorText({
  id,
  children,
}: {
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );
}

export function LocationFields({
  form,
  help,
  autoLocate,
  onAddressEdited,
}: {
  form: Form;
  help: string;
  autoLocate: boolean;
  onAddressEdited: () => void;
}) {
  const t = useTranslations("Add");
  const message = useFieldMessage();
  const { register, setValue, watch, formState } = form;
  const lng = watch("lng");
  const lat = watch("lat");

  return (
    <section className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{help}</p>
      <LocationPicker
        value={{ lng, lat }}
        onChange={(point) => {
          setValue("lng", point.lng, { shouldDirty: true });
          setValue("lat", point.lat, { shouldDirty: true });
        }}
        label={t("location.pin")}
        locateLabel={t("location.useMine")}
        autoLocate={autoLocate}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="address" className="text-sm font-medium">
          {t("location.address")}
        </label>
        <input
          id="address"
          className={cn(fieldClass, "h-11")}
          aria-invalid={formState.errors.address ? true : undefined}
          aria-describedby="address-hint"
          {...register("address", { onChange: onAddressEdited })}
        />
        <p id="address-hint" className="text-xs text-muted-foreground">
          {message(formState.errors.address) ?? t("location.addressHint")}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="city" className="text-sm font-medium">
          {t("location.city")}
        </label>
        <input
          id="city"
          className={cn(fieldClass, "h-11")}
          {...register("city", { onChange: onAddressEdited })}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="bairro" className="text-sm font-medium">
            {t("location.bairro")}
          </label>
          <input
            id="bairro"
            className={cn(fieldClass, "h-11")}
            aria-invalid={formState.errors.bairro ? true : undefined}
            {...register("bairro", { onChange: onAddressEdited })}
          />
          {formState.errors.bairro && (
            <ErrorText>{message(formState.errors.bairro)}</ErrorText>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cep" className="text-sm font-medium">
            {t("location.cep")}
          </label>
          <input
            id="cep"
            className={cn(fieldClass, "h-11")}
            inputMode="numeric"
            aria-invalid={formState.errors.cep ? true : undefined}
            {...register("cep", { onChange: onAddressEdited })}
          />
          {formState.errors.cep && (
            <ErrorText>{message(formState.errors.cep)}</ErrorText>
          )}
        </div>
      </div>
    </section>
  );
}

export function BasicsFields({
  form,
  showPrivateHome,
  children,
}: {
  form: Form;
  showPrivateHome: boolean;
  children?: React.ReactNode;
}) {
  const t = useTranslations("Add");
  const tCat = useTranslations("Categories");
  const message = useFieldMessage();
  const { register, formState } = form;
  const errors = formState.errors;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="name" className="text-sm font-medium">
          {t("basics.name")}
        </label>
        <input
          id="name"
          className={cn(fieldClass, "h-11")}
          placeholder={t("basics.namePlaceholder")}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "name-error" : undefined}
          {...register("name")}
        />
        {errors.name && (
          <ErrorText id="name-error">{message(errors.name)}</ErrorText>
        )}
      </div>

      <OptionGroup
        legend={t("basics.category")}
        registration={register("category")}
        error={message(errors.category as FieldError | undefined)}
        options={PLACE_CATEGORIES.map((c) => ({
          value: c,
          label: tCat(c),
          icon: <CategoryIcon category={c} />,
        }))}
      />

      {showPrivateHome && (
        <div className="flex flex-col gap-1">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-primary"
              {...register("not_private_home")}
            />
            <span className="font-medium">{t("basics.notPrivateHome")}</span>
          </label>
          <p className="text-xs text-muted-foreground">
            {t("basics.notPrivateHomeHint")}
          </p>
          {errors.not_private_home && (
            <ErrorText>{message(errors.not_private_home)}</ErrorText>
          )}
        </div>
      )}
      {children}
    </section>
  );
}

export function ContactFields({ form }: { form: Form }) {
  const t = useTranslations("Add");
  const tOpen = useTranslations("Open");
  const message = useFieldMessage();
  const { register, control, watch, formState } = form;
  const unknown = t("contact.unknown");
  const errors = formState.errors;

  const contactInput = (
    id: "whatsapp" | "telefone" | "instagram" | "website" | "cnpj",
    inputMode?: "tel" | "text" | "numeric" | "url",
  ) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {t(`contact.${id}`)}
      </label>
      <input
        id={id}
        className={cn(fieldClass, "h-11")}
        inputMode={inputMode}
        aria-invalid={errors[id] ? true : undefined}
        aria-describedby={errors[id] ? `${id}-error` : undefined}
        {...register(id)}
      />
      {errors[id] && (
        <ErrorText id={`${id}-error`}>{message(errors[id])}</ErrorText>
      )}
    </div>
  );

  return (
    <section className="flex flex-col gap-6">
      {contactInput("whatsapp", "tel")}
      {contactInput("telefone", "tel")}
      {contactInput("instagram", "text")}
      {contactInput("website", "url")}
      {contactInput("cnpj", "numeric")}
      <div className="flex flex-col gap-1">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3">
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-primary"
            {...register("delivery")}
          />
          <span className="font-medium">{t("contact.delivery")}</span>
        </label>
      </div>
      <OptionGroup
        legend={t("contact.faixa_preco")}
        registration={register("faixa_preco")}
        options={FAIXA_PRECO_TYPES.map((v) => ({
          value: v,
          label: v === "unknown" ? unknown : v,
        }))}
      />
      <OptionGroup
        legend={t("contact.hours")}
        registration={register("hours_type")}
        columns={1}
        options={[
          { value: "always", label: tOpen("always") },
          { value: "custom", label: t("hours.custom") },
          { value: "unknown", label: unknown },
        ]}
      />
      {watch("hours_type") === "custom" && (
        <Controller
          control={control}
          name="hours"
          render={({ field }) => (
            <HoursEditor value={field.value} onChange={field.onChange} />
          )}
        />
      )}
      {formState.errors.hours && (
        <ErrorText>{message(formState.errors.hours as FieldError)}</ErrorText>
      )}
    </section>
  );
}

export function DetailsFields({
  form,
  children,
}: {
  form: Form;
  children?: React.ReactNode;
}) {
  const t = useTranslations("Add");
  const tLocale = useTranslations("LocaleSwitcher");
  const locale = useLocale();
  const message = useFieldMessage();
  const { register, getValues, formState } = form;
  const errors = formState.errors;
  const otherLocales = routing.locales.filter((l) => l !== locale);
  // Show the other languages straight away if they already have text (edit page).
  const [showOthers, setShowOthers] = useState(() =>
    otherLocales.some(
      (l) => (getValues(`directions.${l}`) ?? "").trim() !== "",
    ),
  );

  return (
    <section className="flex flex-col gap-5">
      {[locale, ...(showOthers ? otherLocales : [])].map((l) => {
        const error = errors.directions?.[l];
        return (
          <div key={l} className="flex flex-col gap-1.5">
            <label htmlFor={`directions-${l}`} className="text-sm font-medium">
              {l === locale
                ? t("details.directions")
                : t("details.inLanguage", { language: tLocale(`names.${l}`) })}
            </label>
            <textarea
              id={`directions-${l}`}
              lang={l}
              rows={3}
              maxLength={520}
              placeholder={
                l === locale ? t("details.directionsPlaceholder") : undefined
              }
              className={cn(fieldClass, "py-2")}
              aria-invalid={error ? true : undefined}
              {...register(`directions.${l}`)}
            />
            {error && <ErrorText>{message(error)}</ErrorText>}
          </div>
        );
      })}
      {!showOthers && (
        <Button
          type="button"
          variant="ghost"
          className="h-11 self-start"
          onClick={() => setShowOthers(true)}
        >
          {t("details.otherLanguages")}
        </Button>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="notes" className="text-sm font-medium">
          {t("details.notes")}
        </label>
        <textarea
          id="notes"
          rows={3}
          maxLength={1020}
          className={cn(fieldClass, "py-2")}
          aria-invalid={errors.notes ? true : undefined}
          {...register("notes")}
        />
        {errors.notes && <ErrorText>{message(errors.notes)}</ErrorText>}
      </div>
      {children}
    </section>
  );
}
