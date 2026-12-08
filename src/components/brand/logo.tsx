import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

const PIN =
  "M50 8c-17.7 0-32 14-32 31.4C18 62.5 50 92 50 92s32-29.5 32-52.6C82 22 67.7 8 50 8z";
const DROP =
  "M50 24c-6 8.2-11 14.6-11 20.3a11 11 0 0 0 22 0C61 38.6 56 32.2 50 24z";

/**
 * The Em Itabira mark: a map pin with a water drop cut out of it. Drawn in
 * the current text colour, without a background tile; the app icons
 * (scripts/gen-icons.mjs) put the same drawing on a coloured tile.
 * Decorative: the control around it carries the label.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="8 6 84 88"
      aria-hidden="true"
      className={cn("shrink-0 text-primary", className)}
    >
      <path d={`${PIN} ${DROP}`} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** The name in the brand typeface (Readex Pro), for headers and the menu. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "font-brand text-2xl leading-none font-semibold tracking-tight",
        className,
      )}
    >
      {APP_NAME}
    </span>
  );
}

/** Mark + name, e.g. in page headers. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <LogoMark className="size-7" />
      <Wordmark />
    </span>
  );
}
