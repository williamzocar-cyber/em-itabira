import { CONTACT_EMAIL, DATA_CONTROLLER } from "@/lib/constants";

function EmailLink() {
  return (
    <a
      href={`mailto:${CONTACT_EMAIL}`}
      className="font-medium text-primary underline underline-offset-4"
    >
      {CONTACT_EMAIL}
    </a>
  );
}

/** Replaces {email} with a mail link and {controller} with the controller's name. */
function Inline({ text }: { text: string }) {
  return text.split(/(\{email\}|\{controller\})/).map((part, i) => {
    if (part === "{email}") return <EmailLink key={i} />;
    if (part === "{controller}") return DATA_CONTROLLER;
    return part;
  });
}

/**
 * Long texts from messages/*.json: paragraphs are separated by a blank line,
 * and a block whose lines all start with "- " becomes a bullet list.
 */
export function TextBlocks({ text }: { text: string }) {
  return text.split(/\n{2,}/).map((block, i) => {
    const lines = block.split("\n");
    if (lines.every((line) => line.startsWith("- "))) {
      return (
        <ul key={i} className="flex list-disc flex-col gap-2 ps-5">
          {lines.map((line, j) => (
            <li key={j}>
              <Inline text={line.slice(2)} />
            </li>
          ))}
        </ul>
      );
    }
    return (
      <p key={i}>
        <Inline text={block} />
      </p>
    );
  });
}

export function Section({
  id,
  title,
  body,
}: {
  id: string;
  title: string;
  body: string;
}) {
  return (
    <section aria-labelledby={`section-${id}`} className="flex flex-col gap-3">
      <h2 id={`section-${id}`} className="text-lg font-semibold">
        {title}
      </h2>
      <div className="flex flex-col gap-3 leading-relaxed text-foreground/90">
        <TextBlocks text={body} />
      </div>
    </section>
  );
}
