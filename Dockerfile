# Le service sans Cloudflare, en image : Node, dist/server et les licences. Ni terminal, ni gestionnaire de
# paquets, ni outil de construction n'y entrent. Mode d'emploi : docs/self-hosting.fr.md.
#
# Les deux images de départ sont nommées par leur empreinte : ce que désigne une étiquette peut changer,
# pas elle. Ce qui entre dans la construction est dans .dockerignore.

# On construit sur la machine où l'on est, pour n'importe quelle autre : ce qui en sort n'est que du JavaScript.
FROM --platform=$BUILDPLATFORM node:24.24.0-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS build
WORKDIR /source
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# Le commit d'où l'on construit, pour que le pied des pages le donne : il n'y a pas de dépôt git ici pour le dire.
ARG SOURCE_COMMIT
RUN node scripts/build.mjs && mkdir --mode=700 /data

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe
WORKDIR /app
# Ces fichiers sont à root : le service peut les lire, pas les changer.
COPY --from=build /source/dist/server /source/LICENSE /source/THIRD_PARTY_NOTICES.md ./
# Les données : un volume neuf reprend ce dossier, et son propriétaire avec lui.
COPY --from=build --chown=65532:65532 /data /data
ENV PATH=/nodejs/bin DATA_DIR=/data BIND_ADDRESS=0.0.0.0
USER 65532:65532
EXPOSE 8787
HEALTHCHECK --interval=1m --start-period=30s --start-interval=1s CMD ["node", "main.mjs", "health"]
CMD ["main.mjs"]
