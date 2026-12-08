"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  AdminError,
  countOutcomes,
  importPlaces,
  type ImportResult,
} from "@/lib/admin/api";
import {
  MAX_IMPORT_ROWS,
  readImportCsv,
  type ImportRow,
} from "@/lib/import/csv";

type State =
  | { step: "idle" }
  | { step: "checking" }
  | { step: "preview"; rows: ImportRow[]; results: ImportResult[] }
  | { step: "importing"; rows: ImportRow[]; results: ImportResult[] }
  | { step: "done"; added: number }
  | { step: "error"; message: string };

/** Admin bulk import from CSV (SPEC 14, Faz 8): dry run preview, then import. */
export function CsvImport() {
  const t = useTranslations("AdminImport");
  const tErr = useTranslations("AdminErrors");
  const queryClient = useQueryClient();
  const fileId = useId();
  const hintId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ step: "idle" });

  function reset() {
    if (fileInput.current) fileInput.current.value = "";
    setState({ step: "idle" });
  }

  async function check(file: File) {
    setState({ step: "checking" });
    let text: string;
    try {
      text = await file.text();
    } catch {
      setState({ step: "error", message: t("fileErrors.unreadable") });
      return;
    }
    const parsed = readImportCsv(text);
    if (!parsed.ok) {
      setState({
        step: "error",
        message:
          parsed.error === "missing_columns"
            ? t("fileErrors.missing_columns", {
                columns: parsed.missing.join(", "),
              })
            : t(`fileErrors.${parsed.error}`, { max: MAX_IMPORT_ROWS }),
      });
      return;
    }
    try {
      const results = await importPlaces(parsed.rows, true);
      setState({ step: "preview", rows: parsed.rows, results });
    } catch (error) {
      setState({
        step: "error",
        message: tErr(error instanceof AdminError ? error.key : "generic"),
      });
    }
  }

  async function runImport(rows: ImportRow[], results: ImportResult[]) {
    setState({ step: "importing", rows, results });
    try {
      const final = await importPlaces(rows, false);
      setState({ step: "done", added: countOutcomes(final).added });
      if (fileInput.current) fileInput.current.value = "";
      await queryClient.invalidateQueries({ queryKey: ["places"] });
    } catch (error) {
      setState({
        step: "error",
        message: tErr(error instanceof AdminError ? error.key : "generic"),
      });
    }
  }

  const preview =
    state.step === "preview" || state.step === "importing" ? state : null;
  const counts = preview ? countOutcomes(preview.results) : null;
  const skipped = preview?.results.filter((r) => r.outcome !== "added") ?? [];

  return (
    <section aria-labelledby="csv-import" className="flex flex-col gap-4">
      <h2 id="csv-import" className="text-lg font-semibold">
        {t("title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("intro")}</p>

      <div className="flex flex-col gap-2">
        <label htmlFor={fileId} className="text-sm font-medium">
          {t("fileLabel")}
        </label>
        <input
          ref={fileInput}
          id={fileId}
          type="file"
          accept=".csv,text/csv"
          aria-describedby={hintId}
          disabled={state.step === "checking" || state.step === "importing"}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void check(file);
          }}
          className="text-sm file:me-3 file:h-11 file:rounded-lg file:border file:bg-background file:px-3"
        />
        <p id={hintId} className="text-xs text-muted-foreground">
          {t("columns", { max: MAX_IMPORT_ROWS })} {t("license")}
        </p>
      </div>

      <div id="import-status" className="flex flex-col gap-3">
        {state.step === "checking" && (
          <p role="status" className="text-sm text-muted-foreground">
            {t("checking")}
          </p>
        )}
        {state.step === "error" && (
          <p role="alert" className="text-sm text-destructive">
            {state.message}
          </p>
        )}
        {state.step === "done" && (
          <p role="status" className="text-sm text-primary">
            {t("done", { count: state.added })}
          </p>
        )}

        {preview && counts && (
          <>
            <p role="status" className="text-sm font-medium">
              {t("summary", {
                add: counts.added,
                exists: counts.exists,
                duplicate: counts.duplicate,
                invalid: counts.invalid,
              })}
            </p>

            {skipped.length > 0 && (
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-semibold">{t("skippedTitle")}</h3>
                <ul className="flex max-h-72 flex-col divide-y overflow-y-auto rounded-xl border text-sm">
                  {skipped.map((r) => {
                    const name = preview.rows[r.row - 1]?.name ?? "";
                    return (
                      <li key={r.row} className="p-2">
                        <span className="font-medium">
                          {/* +1: the header is line 1 of the file. */}
                          {t("line", { line: r.row + 1 })}
                          {name && ` · ${name}`}
                        </span>
                        <br />
                        <span className="text-muted-foreground">
                          {r.outcome === "invalid"
                            ? t("outcome.invalid", {
                                reason: t(
                                  `reason.${r.reason ?? "invalid_value"}`,
                                ),
                              })
                            : t(
                                r.outcome === "exists"
                                  ? "outcome.exists"
                                  : "outcome.duplicate",
                                {
                                  match: r.match ?? "",
                                },
                              )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {counts.added > 0 ? (
                <Button
                  className="h-11 px-4"
                  disabled={state.step === "importing"}
                  onClick={() => void runImport(preview.rows, preview.results)}
                >
                  {state.step === "importing"
                    ? t("importing")
                    : t("confirm", { count: counts.added })}
                </Button>
              ) : (
                <p className="text-sm">{t("nothingToAdd")}</p>
              )}
              <Button
                variant="outline"
                className="h-11 px-4"
                disabled={state.step === "importing"}
                onClick={reset}
              >
                {t("cancel")}
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
