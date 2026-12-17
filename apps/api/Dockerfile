# Munaxa Work — the API service.
#
# Multi-stage so the runtime image carries no compiler, no source and no dev dependency: the
# smaller the image, the smaller the set of things that can be exploited inside it.
#
# The GitHub Packages credential arrives as a build secret rather than a build argument. An ARG is
# recorded in the image history, so a token passed that way is readable by anybody who can pull the
# image — which for a private registry is a wider set than the people who were given the token.
#
# Build from the repository root, not from this directory:
#   docker build -f apps/api/Dockerfile -t munaxa-work-api:<git-sha> .

# One base for every stage, pinned by digest, so the runtime, migrate and build stages carry the same
# operating system and a rebuild of the same commit starts from the same bytes. This is the base
# Munaxa Identity ships (identity apps/api/Dockerfile, identity#20): node:22-alpine (Node 22.23.5,
# Alpine 3.24.4) as published on 11 Nov 2026, with zlib raised to 1.4-r0.
#
# Why: the b490b25 images were built FROM the floating `node:22-alpine` tag, which resolved to an
# image with zlib 1.3.2-r1, and ECR rates that CVE-2026-4738 CRITICAL (munaxa-work/api:b490b25,
# 1 CRITICAL). The finding is in the operating-system package, not in any Node dependency: Node
# bundles its own zlib, and no npm package in the lockfile is involved. Alpine's aports secfixes
# list the fix in zlib 1.4-r0 (main/zlib/APKBUILD, 3.24-stable). No official node:22-alpine digest
# carried the fix when this was written; when one does, move the pin to it and drop the upgrade.
#
# The version is exact, not `>=`, so the image is reproducible: if Alpine replaces 1.4-r0 the build
# fails here, loudly. apk verifies the package signature against the keys in the pinned image;
# nothing else is added or upgraded. .github/scripts/verify-image.sh checks the result.
# Base moved 17 Dec 2026 to node:22-alpine3.24 (Node 22.24.0, Alpine 3.24.4, published 9 Dec 2026): the CI scan
# (Grype) reports CVE-2026-143941, -143942, -143943 and -143948 (HIGH) in Node 22.23.5, fixed in 22.24.0.
# The alpine3.24 tag keeps the same Alpine release (plain node:22-alpine moved to Alpine 3.25), so the package pins below still apply.
FROM node:22-alpine3.24@sha256:c61d3350ca158f233d0089b94230c2225bbad04cf25d7c7b9f7dd1a113ff8a75 AS base
# OpenSSL is raised to 3.5.10-r0 (1 Dec 2026, Alpine v3.24/main; fixes CVE-2026-107493, -107494, -121482, -124709 and -84786) on the same terms: the pinned image ships libssl3 and libcrypto3
# 3.5.9-r0, which the CI image scan of 20 Nov 2026 (Grype) reports with 4 HIGH findings
# (CVE-2026-88823, CVE-2026-95691, CVE-2026-95692, CVE-2026-107496), all fixed in Alpine's 3.5.9-r1
# (aports 3.24-stable main/openssl/APKBUILD secfixes). Exact versions; the loop fails the build if
# Alpine replaces any of them.
# The split is the point: `apk list -I <name>` prints `<name>-<version> <arch> ...` and $1 is the first word.
# BusyBox is raised to 1.37.0-r32 on the same terms (2 Dec 2026): the CI scan (Grype) reports CVE-2026-140044 HIGH
# in busybox, busybox-binsh and ssl_client 1.37.0-r31, fixed in 1.37.0-r32.
# Moved to 1.37.0-r34 (17 Dec 2026): Alpine replaced r32 in v3.24/main, so the r32 pin no longer resolves; r34 keeps
# the CVE-2026-140044 fix and adds CVE-2026-38754 (r33) and CVE-2026-38753 (r34) (aports 3.24-stable main/busybox secfixes).
# BusyBox is a MINIMUM since 18 Dec 2026 (was exact): Alpine rebuilt busybox three times in two weeks (r32, r34, r35)
# and drops the old build each time, so an exact pin broke the build twice. `>=1.37.0-r35` still guarantees
# CVE-2026-140044 (r32), -38754 (r33), -38753 (r34), CVE-2025-60876, CVE-2026-124747, -38755 (r35) are fixed
# (aports 3.24-stable main/busybox secfixes), takes later fixes automatically, and the check below still fails the
# build if anything older is installed.
# hadolint ignore=SC2046
RUN apk add --no-cache 'zlib=1.4-r0' 'libssl3=3.5.10-r0' 'libcrypto3=3.5.10-r0' \
      'busybox>=1.37.0-r35' 'busybox-binsh>=1.37.0-r35' 'ssl_client>=1.37.0-r35' && \
    for want in zlib=1.4-r0 libssl3=3.5.10-r0 libcrypto3=3.5.10-r0; do \
      name="${want%%=*}" && set -- $(apk list -I "$name" 2>/dev/null) && installed="${1#"$name"-}" && \
      if [ "$installed" != "${want#*=}" ]; then \
        echo "$name is '$installed', expected ${want#*=}" >&2; exit 1; \
      fi; \
    done && \
    for want in busybox=1.37.0-r35 busybox-binsh=1.37.0-r35 ssl_client=1.37.0-r35; do \
      name="${want%%=*}" && set -- $(apk list -I "$name" 2>/dev/null) && installed="${1#"$name"-}" && \
      case "$(apk version -t "$installed" "${want#*=}")" in '='|'>') ;; \
        *) echo "$name is '$installed', expected ${want#*=} or later" >&2; exit 1 ;; esac; \
    done

FROM base AS build
WORKDIR /app

# An optional trust anchor for build environments whose egress proxy re-terminates TLS — most
# corporate networks. Without it the failure is `SELF_SIGNED_CERT_IN_CHAIN` from every registry
# fetch, which reads like a broken network rather than a missing certificate.
#
# A secret mount rather than a COPY: the certificate is not sensitive, but mounting it keeps it out
# of the image layers, and a build that does not supply one is unaffected. Nothing here disables
# verification — the CA is *appended* to the trust bundle, which is the difference between trusting
# one more issuer and trusting everybody.
#
# Appended directly rather than through `update-ca-certificates`, which alpine does not ship:
# installing it would need the network this certificate exists to unblock. Node is handled
# separately via NODE_EXTRA_CA_CERTS because it carries its own CA store and ignores the system one.
RUN --mount=type=secret,id=ca_bundle \
    if [ -s /run/secrets/ca_bundle ]; then \
      cat /run/secrets/ca_bundle >> /etc/ssl/certs/ca-certificates.crt; \
      cp /run/secrets/ca_bundle /etc/ssl/certs/build-proxy.pem; \
    fi && \
    NODE_EXTRA_CA_CERTS="$([ -f /etc/ssl/certs/build-proxy.pem ] && echo /etc/ssl/certs/build-proxy.pem || true)" \
    corepack enable && \
    NODE_EXTRA_CA_CERTS="$([ -f /etc/ssl/certs/build-proxy.pem ] && echo /etc/ssl/certs/build-proxy.pem || true)" \
    corepack prepare pnpm@10.33.0 --activate

COPY . .

# `always-auth` is not optional and its absence is not obvious. GitHub Packages answers a tarball
# request with a 302 to a CDN, and without this pnpm drops the credential on the redirect — so
# metadata resolves, `npm view` works, and only the download fails, with a bare ERR_PNPM_FETCH_401
# that looks like a bad token rather than a dropped header.
#
# The credential is written and removed inside one RUN, so it is absent from the committed layer.
RUN --mount=type=secret,id=npm_token --mount=type=secret,id=ca_bundle \
    NODE_EXTRA_CA_CERTS="$([ -f /etc/ssl/certs/build-proxy.pem ] && echo /etc/ssl/certs/build-proxy.pem || true)" \
    sh -c 'set -e; \
      T="$(cat /run/secrets/npm_token)"; \
      printf "//npm.pkg.github.com/:_authToken=%s\n//npm.pkg.github.com/:always-auth=true\n" "$T" > /root/.npmrc; \
      pnpm install --frozen-lockfile; \
      rm -f /root/.npmrc'

RUN pnpm --filter @work/api exec prisma generate --schema ../../prisma/schema.prisma && \
    pnpm turbo run build --filter @work/api

# --- migrate -----------------------------------------------------------------------------------
# The release job for the shared AWS stack (munaxa-platform infra/aws): `prisma migrate deploy` as
# the owner role, once per release, before the new API starts. Built from the stage above, which
# still holds the Prisma CLI and prisma/migrations; the runtime image below holds neither. The task
# receives DATABASE_MIGRATION_URL (the owner role) and never the runtime role's credentials.
FROM build AS migrate
ENV NODE_ENV=production
# The RDS roots, for scripts/bootstrap-tenant.mjs (node-postgres); see the runtime stage.
COPY deploy/aws/rds-ca-eu-central-1.crt /usr/local/share/ca-certificates/rds-ca-eu-central-1.crt
ENV NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/rds-ca-eu-central-1.crt
RUN addgroup -S work && adduser -S -G work work
WORKDIR /app/apps/api
# No package manager or Node tooling at run time. The service never runs npm, npx, corepack, yarn
# or pnpm, and the CI image scan of 20 Nov 2026 found HIGH advisories in exactly those: npm's
# bundled brace-expansion 2.0.2, ip-address 10.1.0, pacote and picomatch 4.0.3, and pnpm 10.33.0.
# Removed, not upgraded: what is not there cannot be exploited or flagged.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/pnpm /usr/local/bin/pnpx \
      /opt/yarn-v* /root/.cache/node /root/.npm
USER work
# Then the runtime role's standing grant (deploy/aws/runtime-grants.sql), as the same owner.
CMD ["sh", "-c", "export DATABASE_URL=\"$DATABASE_MIGRATION_URL\" && ./node_modules/.bin/prisma migrate deploy --schema ../../prisma/schema.prisma && exec ./node_modules/.bin/prisma db execute --schema ../../prisma/schema.prisma --file ../../deploy/aws/runtime-grants.sql"]

# --- prune: production dependencies only, for the runtime image ---------------------------------
FROM build AS prune

# Dev dependencies are removed with a production install rather than with `pnpm prune --prod` or
# `pnpm deploy`, both of which were tried first and both of which are wrong here.
#
# `pnpm deploy` deadlocks on pnpm 10.33: `--legacy` (which v10 demands for a non-injected workspace)
# enters the copy from the content-addressable store and then waits forever on nothing. A build that
# never returns is worse than one that fails, because CI has no failure to report.
#
# `pnpm prune --prod` returns promptly and looks correct — it reports the root devDependencies it
# removed and nothing else — but it also empties every *workspace project's* node_modules and does
# not put them back. The image builds, starts, and dies on the first `require` of a dependency,
# which is the worst possible place to find out. `pnpm install --prod` re-links every project in the
# workspace with production dependencies only, which is what was wanted all along.
#
# CI=true is required, not cosmetic: the install rebuilds the modules directory and without a TTY to
# confirm that it refuses with ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY.
#
# `rm -rf node_modules` before the install, and that is the part that matters. `pnpm install --prod`
# re-links each project's node_modules but does not garbage-collect the virtual store underneath, so
# vitest, eslint, turbo and the Nest CLI all survived into the shipped image — the manifest said
# production and the filesystem said otherwise. Removing the tree first makes the prod install
# materialise only what production actually resolves. Packages come from the build stage's
# content-addressable store, so this costs seconds, not a re-download.
#
# The generated Prisma client is set aside across it. Work generates it *into* the @prisma/client
# package inside pnpm's virtual store rather than into node_modules/.prisma, and the install
# re-materialises that store from the content-addressable cache — which would restore the pristine
# package and silently discard the generated client. That failure would not appear until the service
# tried its first query.
#
# Both halves are preserved, not just the package: `prisma generate` writes the emitted client to a
# `.prisma` directory *beside* `@prisma/client` inside the same store entry, and `@prisma/client`'s
# own entry point is a one-line re-export of `.prisma/client/default`. Carrying the package without
# its sibling produces `Cannot find module '.prisma/client/default'` — a package that is plainly
# installed, failing to load.
RUN --mount=type=secret,id=npm_token --mount=type=secret,id=ca_bundle \
    NODE_EXTRA_CA_CERTS="$([ -f /etc/ssl/certs/build-proxy.pem ] && echo /etc/ssl/certs/build-proxy.pem || true)" \
    CI=true \
    sh -c 'set -e; \
      T="$(cat /run/secrets/npm_token)"; \
      printf "//npm.pkg.github.com/:_authToken=%s\n//npm.pkg.github.com/:always-auth=true\n" "$T" > /root/.npmrc; \
      SRC=$(ls -d /app/node_modules/.pnpm/@prisma+client@*/node_modules); \
      cp -r "$SRC/@prisma/client" /tmp/prisma-client; \
      cp -r "$SRC/.prisma" /tmp/prisma-generated; \
      rm -rf node_modules apps/*/node_modules packages/*/node_modules packages/modules/*/node_modules; \
      pnpm install --prod --frozen-lockfile; \
      DST=$(ls -d /app/node_modules/.pnpm/@prisma+client@*/node_modules); \
      rm -rf "$DST/@prisma/client" "$DST/.prisma"; \
      cp -r /tmp/prisma-client "$DST/@prisma/client"; \
      cp -r /tmp/prisma-generated "$DST/.prisma"; \
      rm -rf /tmp/prisma-client /tmp/prisma-generated; \
      rm -f /root/.npmrc'

# TypeScript sources are dropped once they have been compiled. They are not secret, but an image is
# distributed more widely than a repository is, and nothing in a running service reads them.
RUN find /app/apps /app/packages -type d \( -name src -o -name test -o -name __tests__ \) -prune -exec rm -rf {} + && \
    find /app -name '*.tsbuildinfo' -delete && \
    rm -f /app/.npmrc

FROM base AS runtime
ENV NODE_ENV=production

# Amazon RDS's eu-central-1 root CAs (deploy/aws/rds-ca-eu-central-1.crt, AWS's regional trust
# bundle). node-postgres treats `sslmode=require` as `verify-full`, so on RDS, whose certificates
# chain to these private roots and not to anything in Node's store, every connection fails with
# SELF_SIGNED_CERT_IN_CHAIN. Appending them keeps full verification (chain and host name) rather
# than turning it off. Public certificates, not a secret.
COPY deploy/aws/rds-ca-eu-central-1.crt /usr/local/share/ca-certificates/rds-ca-eu-central-1.crt
ENV NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/rds-ca-eu-central-1.crt

# Never root. A container that is compromised should not also be privileged inside itself.
RUN addgroup -S work && adduser -S -G work work

# The workspace is copied whole, at the paths the build used. pnpm's node_modules is a tree of
# relative symlinks into node_modules/.pnpm; move a package and every link inside it dangles. With
# twenty workspace packages an explicit per-package copy list is a maintenance trap that fails at
# runtime rather than at build time, so the shape is preserved instead.
COPY --from=prune --chown=work:work /app /app

WORKDIR /app/apps/api
# No package manager or Node tooling at run time. The service never runs npm, npx, corepack, yarn
# or pnpm, and the CI image scan of 20 Nov 2026 found HIGH advisories in exactly those: npm's
# bundled brace-expansion 2.0.2, ip-address 10.1.0, pacote and picomatch 4.0.3, and pnpm 10.33.0.
# Removed, not upgraded: what is not there cannot be exploited or flagged.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/pnpm /usr/local/bin/pnpx \
      /opt/yarn-v* /root/.cache/node /root/.npm
USER work
EXPOSE 3000

# Readiness touches the database, because an API that cannot reach its tenant data is not ready
# however healthy the process is.
#
# `/health/ready`, deliberately without the `API_PREFIX`: the health controller is excluded from the
# global prefix and from versioning so a probe URL does not move when the API version does. The
# prefixed path is the one that 404s.
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/main.js"]
