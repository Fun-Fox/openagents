FROM node:20-alpine

WORKDIR /app

ARG NEXT_PUBLIC_API_URL=https://workspace-endpoint.openagents.org
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
# Self-hosted / preview deployments on their own domain (see
# lib/openagents-auth-context.tsx and lib/auth-redirects.ts).
ARG NEXT_PUBLIC_FIRST_PARTY_HOSTNAMES=
ENV NEXT_PUBLIC_FIRST_PARTY_HOSTNAMES=${NEXT_PUBLIC_FIRST_PARTY_HOSTNAMES}
ARG NEXT_PUBLIC_INLINE_LOGIN=
ENV NEXT_PUBLIC_INLINE_LOGIN=${NEXT_PUBLIC_INLINE_LOGIN}
# The user guide the Help menu opens; blank means the public guide.
ARG NEXT_PUBLIC_DOCS_URL=
ENV NEXT_PUBLIC_DOCS_URL=${NEXT_PUBLIC_DOCS_URL}
# Plaintext entry devices and the CLI use, when it differs from the browser one
# (self-hosted: HTTPS on :8443 for people, :8088 for devices). Blank hides the
# CLI hint in the pairing panel.
ARG NEXT_PUBLIC_DEVICE_ENDPOINT=
ENV NEXT_PUBLIC_DEVICE_ENDPOINT=${NEXT_PUBLIC_DEVICE_ENDPOINT}

# Install dependencies
COPY package.json package-lock.json ./
RUN npm config set registry https://registry.npmmirror.com && npm ci

# Copy application code
COPY . .

# Build
RUN npm run build

# Run
EXPOSE 3000
CMD ["npm", "start"]
