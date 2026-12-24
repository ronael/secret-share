import type { CompareMessages } from "./fr";

/** Les textes de la comparaison, en anglais. */
export function compareEn(): CompareMessages {
  return {
    title: "Which service should you use to send a password?",
    intro:
      "We run one of them. So that you can check what we say, every answer links to the page where we read it. If you need to send very large files, keep a link for weeks, open it several times or rely on an independent audit, pick another one than ours. Ours can resume an opening that was cut off, and anyone can compare the site with its code.",
    table: {
      caption: "Answers read on {date}",
      corner: "Question",
      kind: "What it is",
    },
    elsewhere: { title: "Also worth knowing", body: "These services aren't in the table, but one of them may suit you." },
    method: {
      title: "How we did it",
      body: [
        "We read these services' websites, documentation and public code. We didn't try anything on them, open an account or create a secret.",
        "When a cell says “Not found”, we looked that day and didn't find it. “Whoever has the link” includes the messaging app you send it through.",
      ],
    },
    correction: {
      title: "See a mistake?",
      body: "If a service has changed, or if we misread something, write to {email}. We'll reopen the page and correct the answer.",
    },
  };
}
