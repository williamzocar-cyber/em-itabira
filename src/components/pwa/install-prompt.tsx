"use client";

import { Download, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const VISITS_KEY = "em-itabira.visits";
const DISMISSED_KEY = "em-itabira.install-dismissed";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // not critical
  }
}

/** Counts visits (one per browser session) and returns the total. */
function countVisit(): number {
  let visits = Number(read(VISITS_KEY) ?? "0");
  try {
    if (!window.sessionStorage.getItem(VISITS_KEY)) {
      window.sessionStorage.setItem(VISITS_KEY, "1");
      visits += 1;
      write(VISITS_KEY, String(visits));
    }
  } catch {
    // private mode: no counting
  }
  return visits;
}

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);

/**
 * Gentle "add to home screen" strip from the 2nd visit on, dismissable (SPEC 10).
 * Android/desktop Chrome: real install button. iPhone: Share → Add to Home Screen.
 */
export function InstallPrompt() {
  const t = useTranslations("Install");
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );
  const [dismissed, setDismissed] = useState(false);
  // Decided once in the browser: visit count, platform, already installed?
  const eligible = useSyncExternalStore(
    () => () => {},
    () => {
      eligibleCache ??=
        countVisit() >= 2 && read(DISMISSED_KEY) !== "1" && !isStandalone();
      return eligibleCache;
    },
    () => false,
  );
  const ios = useSyncExternalStore(
    () => () => {},
    isIos,
    () => false,
  );

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault(); // show our own, quieter invitation instead
      setDeferred(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!eligible || dismissed || (!deferred && !ios)) return null;

  const close = () => {
    write(DISMISSED_KEY, "1");
    setDismissed(true);
  };

  return (
    <aside
      aria-label={t("title")}
      className="pointer-events-auto flex items-start gap-3 rounded-xl bg-background/95 px-3 py-2 text-sm shadow-md"
    >
      <div className="flex flex-1 flex-col gap-1">
        <p className="font-medium">{t("title")}</p>
        <p className="text-muted-foreground">
          {ios && !deferred ? t("ios") : t("body")}
        </p>
        {deferred && (
          <Button
            className="h-11 self-start px-4"
            onClick={async () => {
              await deferred.prompt();
              await deferred.userChoice;
              close();
            }}
          >
            <Download aria-hidden="true" />
            {t("install")}
          </Button>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon-lg"
        className="size-11 shrink-0"
        onClick={close}
        aria-label={t("later")}
      >
        <X />
      </Button>
    </aside>
  );
}

let eligibleCache: boolean | undefined;
