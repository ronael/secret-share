/**
 * Les textes de la comparaison, en français : la référence des autres langues. Les réponses, elles,
 * sont dans src/project/comparison.ts : une phrase d'ici ne cite donc ni un service, ni un chiffre
 * qu'une correction du tableau rendrait faux.
 */
export function compareFr() {
  return {
    title: "Quel service choisir pour envoyer un mot de passe\u00a0?",
    intro:
      "Nous tenons l'un de ces services. Pour que vous puissiez vérifier ce que nous en disons, chaque réponse mène à la page où nous l'avons lue. Si vous devez envoyer de très gros fichiers, garder un lien plusieurs semaines, l'ouvrir plusieurs fois ou vous appuyer sur un audit indépendant, prenez-\u2060en un autre que le nôtre. Le nôtre sait reprendre une ouverture coupée, et chacun peut comparer le site à son code.",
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
