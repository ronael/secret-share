import type { CompareMessages } from "./fr";

/** Les textes de la comparaison, en anglais. */
export function compareEn(): CompareMessages {
  return {
    title: "Which service should you use to send a password?",
    intro:
      "We compared Onetime Secret and its alternatives. One of them is ours, so every answer links to the page where we read it. Pick another service if your files are very large, if the link has to last for weeks or open several times, or if you need an independent audit. Ours lets you try again if the connection drops while you open the link, and anyone can {check}.",
    check: "compare the site with its code",
    table: {
      caption: "Answers checked on {date}",
      corner: "Question",
      kind: "What it is",
    },
    elsewhere: { title: "Also worth knowing", body: "These services aren't in the table, but one of them may suit you." },
    method: {
      title: "How we did it",
      body: [
        "We read each service's website, documentation and public code. We didn't test any of them, open an account or create a secret.",
        "When a cell says “Not found,” we looked that day and didn't find it. “Only people with the link” includes the messaging app you send it through.",
      ],
    },
    correction: {
      title: "See a mistake?",
      body: "If a service has changed, or if we misread something, write to {email}. We'll reopen the page and correct the answer.",
    },
  };
}
