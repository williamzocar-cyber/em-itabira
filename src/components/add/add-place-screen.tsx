"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { HandHeart } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { PageShell } from "@/components/page-shell";
import { PhotoPicker } from "@/components/photos/photo-uploader";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth/auth-provider";
import { enqueue } from "@/lib/offline/queue";
import { uploadPlacePhoto } from "@/lib/photos/upload";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft-store";
import { reverseGeocode } from "@/lib/geocode";
import {
  CreatePlaceError,
  draftSchema,
  emptyDraft,
  findDuplicates,
  STEP_FIELDS,
  createPlace,
  type CreateErrorKey,
  type PlaceDraft,
} from "@/lib/places/create";
import { placePath } from "@/lib/places/api";
import { cn } from "@/lib/utils";
import {
  BasicsFields,
  DetailsFields,
  ContactFields,
  LocationFields,
} from "./place-fields";

const DRAFT_KEY = "em-itabira.add-place-draft";
const STEP_NAMES = ["location", "basics", "contact", "details"] as const;

interface StoredDraft {
  values: PlaceDraft;
  step: number;
}
type Duplicates = Awaited<ReturnType<typeof findDuplicates>>;

export function AddPlaceScreen() {
  const t = useTranslations("Auth");
  const tAdd = useTranslations("Add");
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <PageShell title={tAdd("title")}>
        <p className="text-muted-foreground">{t("callbackWorking")}</p>
      </PageShell>
    );
  }
  if (!user) {
    return (
      <PageShell title={tAdd("title")}>
        <p>{t("requiredToAdd")}</p>
        <Link
          href={{ pathname: "/login", query: { next: "/add" } }}
          className={cn(buttonVariants(), "h-11 self-start px-6")}
        >
          {t("title")}
        </Link>
      </PageShell>
    );
  }
  return <AddPlaceWizard userId={user.id} />;
}

function AddPlaceWizard({ userId }: { userId: string }) {
  const t = useTranslations("Add");
  const tAuth = useTranslations("Auth");
  const tErr = useTranslations("AddErrors");
  const tPhotos = useTranslations("Photos");
  const tOffline = useTranslations("Offline");
  const locale = useLocale();
  const queryClient = useQueryClient();

  const form = useForm<PlaceDraft>({
    resolver: zodResolver(draftSchema),
    defaultValues: emptyDraft(),
    mode: "onTouched",
  });
  const { formState, setValue, watch } = form;

  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [duplicates, setDuplicates] = useState<Duplicates | null>(null);
  const [duplicatesAccepted, setDuplicatesAccepted] = useState(false);
  const [submitError, setSubmitError] = useState<CreateErrorKey | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  // Photos stay in memory only (not in the draft); uploaded after the place is saved.
  const [photos, setPhotos] = useState<File[]>([]);
  const [photosFailed, setPhotosFailed] = useState(false);
  const [queuedWithPhotos, setQueuedWithPhotos] = useState(false);
  const addressEdited = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Restore a draft saved in IndexedDB (SPEC 8.5).
  useEffect(() => {
    loadDraft<StoredDraft>(DRAFT_KEY).then((stored) => {
      if (stored) {
        form.reset({ ...emptyDraft(), ...stored.values });
        setStep(Math.min(Math.max(stored.step, 0), STEP_NAMES.length - 1));
        setRestored(true);
        addressEdited.current = stored.values.address !== "";
      }
      setReady(true);
    });
  }, [form]);

  // Save the draft after every change (debounced).
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () =>
      saveDraft<StoredDraft>(DRAFT_KEY, { values: form.getValues(), step });
    const subscription = watch(() => {
      clearTimeout(timer);
      timer = setTimeout(save, 400);
    });
    save();
    return () => {
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [ready, step, watch, form]);

  const lng = watch("lng");
  const lat = watch("lat");

  // Suggest an address for the chosen point (not for the user's own position).
  useEffect(() => {
    if (!ready || step !== 0 || addressEdited.current) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      reverseGeocode({ lng, lat }, locale, controller.signal)
        .then((suggestion) => {
          if (!suggestion || addressEdited.current) return;
          setValue("address", suggestion.address);
          setValue("city", suggestion.city);
          setValue("country_code", suggestion.countryCode);
        })
        .catch(() => {});
    }, 800);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [ready, step, lng, lat, locale, setValue]);

  const goTo = useCallback((next: number) => {
    setStep(next);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => headingRef.current?.focus());
  }, []);

  async function next() {
    const valid = await form.trigger([...STEP_FIELDS[step]]);
    if (!valid) return;
    if (step === 1 && !duplicatesAccepted) {
      const category = form.getValues("category");
      if (category) {
        try {
          const found = await findDuplicates(lat, lng, category);
          if (found.length > 0) {
            setDuplicates(found);
            return;
          }
        } catch {
          // The check is only a hint: continue if it fails.
        }
      }
    }
    goTo(step + 1);
  }

  async function startOver() {
    await clearDraft(DRAFT_KEY);
    form.reset(emptyDraft());
    addressEdited.current = false;
    setRestored(false);
    setDuplicates(null);
    setDuplicatesAccepted(false);
    goTo(0);
  }

  // Offline: keep the place on the device and send it later (SPEC 8.5, 10).
  async function queueForLater(values: PlaceDraft) {
    await enqueue(userId, { kind: "create_place", draft: values });
    await clearDraft(DRAFT_KEY);
    setQueuedWithPhotos(photos.length > 0);
    setPhotos([]);
    setSavedId("queued");
  }

  const submit = form.handleSubmit(async (values) => {
    setSubmitError(null);
    if (!navigator.onLine) {
      await queueForLater(values);
      return;
    }
    try {
      const id = await createPlace(values);
      await clearDraft(DRAFT_KEY);
      let failed = false;
      for (const photo of photos) {
        try {
          await uploadPlacePhoto(id, userId, photo);
        } catch {
          failed = true;
        }
      }
      setPhotosFailed(failed);
      setPhotos([]);
      await queryClient.invalidateQueries({ queryKey: ["places"] });
      setSavedId(id);
    } catch (error) {
      if (error instanceof CreatePlaceError && error.key === "offline") {
        await queueForLater(values);
        return;
      }
      setSubmitError(error instanceof CreatePlaceError ? error.key : "generic");
    }
  });

  if (savedId) {
    return (
      <PageShell>
        <div className="flex flex-col items-start gap-4 py-6">
          <HandHeart aria-hidden="true" className="size-12 text-primary" />
          <h1 className="text-2xl font-semibold">{t("thanks.title")}</h1>
          <p>
            {savedId === "queued" ? tOffline("queuedPlace") : t("thanks.body")}
          </p>
          {savedId === "queued" && queuedWithPhotos && (
            <p className="text-sm text-muted-foreground">
              {tOffline("queuedPhotos")}
            </p>
          )}
          {photos.length === 0 && photosFailed && (
            <p role="alert" className="text-sm text-destructive">
              {tPhotos("uploadFailed")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Link
              href={
                savedId === "queued"
                  ? "/"
                  : { pathname: "/", query: { place: savedId } }
              }
              className={cn(buttonVariants(), "h-11 px-4")}
            >
              {t("thanks.viewPlace")}
            </Link>
            <Button
              variant="outline"
              className="h-11 px-4"
              onClick={() => {
                setSavedId(null);
                void startOver();
              }}
            >
              {t("thanks.addAnother")}
            </Button>
          </div>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <form onSubmit={submit} noValidate className="flex flex-col gap-6 pb-24">
        <header className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            {t("stepOf", { current: step + 1, total: STEP_NAMES.length })}
          </p>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-muted"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${((step + 1) / STEP_NAMES.length) * 100}%` }}
            />
          </div>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight outline-none"
          >
            {t("title")} · {t(`steps.${STEP_NAMES[step]}`)}
          </h1>
          {restored && (
            <p
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm"
            >
              {t("draftRestored")}
              <Button
                type="button"
                variant="ghost"
                className="h-9"
                onClick={startOver}
              >
                {t("startOver")}
              </Button>
            </p>
          )}
        </header>

        {step === 0 && ready && (
          <LocationFields
            form={form}
            help={t("location.help")}
            autoLocate={!restored}
            onAddressEdited={() => (addressEdited.current = true)}
          />
        )}

        {step === 1 && (
          <BasicsFields form={form} showPrivateHome>
            {duplicates && (
              <div
                role="alertdialog"
                aria-labelledby="dup-title"
                className="flex flex-col gap-3 rounded-xl border border-orange-600/40 bg-orange-600/5 p-4"
              >
                <h2 id="dup-title" className="font-semibold">
                  {t("duplicates.title")}
                </h2>
                <p className="text-sm">{t("duplicates.body")}</p>
                <ul className="flex flex-col gap-1">
                  {duplicates.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="truncate">{d.name}</span>
                      <a
                        href={`/${locale}${placePath(d)}`}
                        target="_blank"
                        rel="noopener"
                        className={cn(
                          buttonVariants({ variant: "outline" }),
                          "h-11 shrink-0 px-3",
                        )}
                      >
                        {t("duplicates.open")}
                      </a>
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  className="h-11"
                  onClick={() => {
                    setDuplicatesAccepted(true);
                    setDuplicates(null);
                    goTo(2);
                  }}
                >
                  {t("duplicates.continue")}
                </Button>
              </div>
            )}
          </BasicsFields>
        )}

        {step === 2 && <ContactFields form={form} />}

        {step === 3 && (
          <DetailsFields form={form}>
            <PhotoPicker files={photos} onChange={setPhotos} />
            {submitError && (
              <div role="alert" className="flex flex-col gap-2">
                <p className="text-sm text-destructive">{tErr(submitError)}</p>
                {submitError === "not_authenticated" && (
                  <Link
                    href={{ pathname: "/login", query: { next: "/add" } }}
                    className={cn(
                      buttonVariants({ variant: "outline" }),
                      "h-11 self-start px-4",
                    )}
                  >
                    {tAuth("title")}
                  </Link>
                )}
              </div>
            )}
          </DetailsFields>
        )}

        {/* Main actions in the lower half of the screen (SPEC 13). */}
        <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-xl gap-2">
            {step > 0 ? (
              <Button
                type="button"
                variant="outline"
                className="h-12 flex-1"
                onClick={() => goTo(step - 1)}
              >
                {t("back")}
              </Button>
            ) : (
              <Link
                href="/"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "h-12 flex-1",
                )}
              >
                {t("cancel")}
              </Link>
            )}
            {step < STEP_NAMES.length - 1 ? (
              // Separate keys: React must not turn this button into the submit button
              // during the click, or the same click would also submit the form.
              <Button
                key="next"
                type="button"
                className="h-12 flex-1"
                onClick={next}
                disabled={duplicates !== null}
              >
                {t("next")}
              </Button>
            ) : (
              <Button
                key="save"
                type="submit"
                className="h-12 flex-1"
                disabled={formState.isSubmitting}
              >
                {formState.isSubmitting ? t("saving") : t("save")}
              </Button>
            )}
          </div>
        </div>
      </form>
    </PageShell>
  );
}
