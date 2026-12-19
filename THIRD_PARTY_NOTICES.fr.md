# Composants tiers

[English](THIRD_PARTY_NOTICES.md) · Français

Le site servi contient du code et des polices écrits par d'autres. Voici lesquels, sous quelle licence, et où trouver le texte de chaque licence. Les outils qui ne servent qu'à construire ou à tester (TypeScript, esbuild, Tailwind CSS, Vitest, Wrangler) ne sont pas livrés au navigateur et ne figurent pas ici.

| Composant | Ce qui est livré | Licence | Titulaire |
| --- | --- | --- | --- |
| [React](https://github.com/facebook/react) (`react`, `react-dom`, `scheduler`) | Le code de l'interface | MIT | Meta Platforms, Inc. and affiliates |
| [Motion](https://github.com/motiondivision/motion) (`motion`, `motion-dom`, `motion-utils`) | Les animations | MIT | Motion B.V. (2024) |
| `framer-motion`, inclus par Motion | Les animations | MIT | Framer B.V. (2018) |
| [Tabler Icons](https://github.com/tabler/tabler-icons) | Les tracés des icônes, recopiés dans `src/client/design-system/Icon.tsx` | MIT | Paweł Kuna (2020-2026) |
| [Geist et Geist Mono](https://github.com/vercel/geist-font) | Les deux polices, jeu de caractères latin | SIL Open Font License 1.1 | The Geist Project Authors (2024) |

La construction publie ces licences avec le site : `assets/app.js.LEGAL.txt` reprend les mentions légales des bibliothèques incluses dans le script, et `assets/fonts/LICENSE.txt` le texte complet de la licence des polices.

## Texte de la licence MIT

Il s'applique à React, Motion, framer-motion et Tabler Icons, chacun avec sa propre mention de copyright, rappelée dans le tableau ci-dessus.

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Licence des polices

Geist et Geist Mono sont distribuées sous la [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/). Le texte complet accompagne les fichiers de police dans `assets/fonts/LICENSE.txt`, tel que le fournit le paquet `@fontsource-variable/geist`.
