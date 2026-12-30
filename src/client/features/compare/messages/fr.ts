/**
 * Les textes de la comparaison, en français : la référence des autres langues. Les réponses, elles,
 * sont dans src/project/comparison.ts : une phrase d'ici ne cite donc ni un chiffre, ni un service
 * qu'une correction du tableau rendrait faux. Onetime Secret y restera : c'est à lui qu'on nous compare.
 */
export function compareFr() {
  return {
    title: "Quel service choisir pour envoyer un mot de passe\u00a0?",
    intro:
      "Voici Onetime Secret et d'autres services du même genre, dont le nôtre. Vous n'avez pas à nous croire sur parole\u00a0: chaque réponse mène à la page où nous l'avons lue. Choisissez-en un autre que le nôtre si vos fichiers sont très gros, si le lien doit durer plusieurs semaines ou s'ouvrir plusieurs fois, ou s'il vous faut un service que des experts indépendants ont contrôlé. Avec le nôtre, votre destinataire peut réessayer si la connexion coupe pendant l'ouverture, et vous pouvez {check}.",
    /** Le lien de l'introduction, vers la page qui dit comment faire. */
    check: "vérifier que ce que vous recevez correspond bien au code source du site, qui est public",
    table: {
      /** `{date}` : le jour de la lecture. */
      caption: "Réponses vérifiées le {date}",
      corner: "Question",
      kind: "Ce que c'est",
    },
    elsewhere: { title: "À connaître aussi", body: "Ces services ne sont pas dans le tableau, mais l'un d'eux peut vous convenir." },
    method: {
      title: "Comment nous les avons comparés",
      body: [
        "Pour chaque service, nous avons lu le site, la documentation et, quand il est public, le code source. Nous n'avons testé aucun des autres.",
        "Une limite vaut pour tous ces services\u00a0: la messagerie par laquelle vous envoyez le lien le voit passer, et pourrait l'ouvrir s'il n'a pas de phrase de passe.",
      ],
    },
    correction: {
      title: "Vous voyez une erreur\u00a0?",
      /** `{email}` : l'adresse de contact. */
      body: "Si un service a changé, ou si nous avons mal lu, écrivez à {email}. Nous vérifierons, puis nous corrigerons le tableau.",
    },
  };
}

export type CompareMessages = ReturnType<typeof compareFr>;
