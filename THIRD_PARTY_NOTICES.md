# Third-party components

English · [Français](THIRD_PARTY_NOTICES.fr.md)

The site served contains code and fonts written by others. Here is which ones, under which license, and where to find the text of each license. Tools used only to build or test (TypeScript, esbuild, Tailwind CSS, Vitest, Wrangler) are not shipped to the browser and are not listed here.

| Component | What is shipped | License | Holder |
| --- | --- | --- | --- |
| [React](https://github.com/facebook/react) (`react`, `react-dom`, `scheduler`) | The interface code | MIT | Meta Platforms, Inc. and affiliates |
| [Motion](https://github.com/motiondivision/motion) (`motion`, `motion-dom`, `motion-utils`) | The animations | MIT | Motion B.V. (2024) |
| `framer-motion`, included by Motion | The animations | MIT | Framer B.V. (2018) |
| [Tabler Icons](https://github.com/tabler/tabler-icons) | The icon paths, copied into `src/client/design-system/Icon.tsx` | MIT | Paweł Kuna (2020-2026) |
| [Geist and Geist Mono](https://github.com/vercel/geist-font) | Both fonts, Latin character set | SIL Open Font License 1.1 | The Geist Project Authors (2024) |

The build publishes these licenses with the site: `assets/app.js.LEGAL.txt` holds the legal notices of the libraries included in the script, and `assets/fonts/LICENSE.txt` the full text of the fonts' license.

## MIT license text

It applies to React, Motion, framer-motion and Tabler Icons, each with its own copyright notice, given in the table above.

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

## Font license

Geist and Geist Mono are distributed under the [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/). The full text comes with the font files in `assets/fonts/LICENSE.txt`, as provided by the `@fontsource-variable/geist` package.
