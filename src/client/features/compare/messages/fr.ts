/**
 * Les textes de la comparaison, en français : la référence des autres langues. Les réponses, elles,
 * sont dans src/project/comparison.ts : une phrase d'ici ne cite donc ni un chiffre, ni un service
 * qu'une correction du tableau rendrait faux. Onetime Secret y restera : c'est à lui qu'on nous compare.
 */
export function compareFr() {
  return {
    title: "Quel service choisir pour envoyer un mot de passe\u00a0?",
    intro:
      "Nous avons comparé Onetime Secret et ses alternatives. L'une d'elles est la nôtre, alors chaque réponse mène à la page où nous l'avons lue. Prenez un autre service si vos fichiers sont très gros, si le lien doit durer plusieurs semaines ou s'ouvrir plusieurs fois, ou s'il vous faut un audit indépendant. Le nôtre permet de réessayer quand la connexion coupe pendant l'ouverture, et chacun peut {check}.",
    /** Le lien de l'introduction, vers la page qui dit comment faire. */
    check: "comparer le site à son code",
    table: {
      /** `{date}` : le jour de la lecture. */
      caption: "Réponses lues le {date}",
      corner: "Question",
      kind: "Ce que c'est",
    },
    elsewhere: { title: "À connaître aussi", body: "Ces services ne sont pas dans le tableau, mais l'un d'eux peut vous convenir." },
    method: {
      title: "Comment nous avons fait",
      body: [
        "Nous avons lu les sites, les documentations et le code public de ces services. Nous n'avons rien essayé chez eux, ni ouvert de compte, ni créé de secret.",
        "Quand une case dit «\u00a0Non trouvé\u00a0», nous avons cherché ce jour-\u2060là sans trouver. «\u00a0Ceux qui ont le lien\u00a0» comprend la messagerie par laquelle vous l'envoyez.",
      ],
    },
    correction: {
      title: "Vous voyez une erreur\u00a0?",
      /** `{email}` : l'adresse de contact. */
      body: "Si un service a changé, ou si nous avons mal lu, écrivez à {email}. Nous rouvrirons la page et corrigerons la réponse.",
    },
  };
}

export type CompareMessages = ReturnType<typeof compareFr>;
