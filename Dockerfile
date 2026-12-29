# StayBoost — produktionsbuild (TanStack Start + Nitro, node-server)
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
# .env files are excluded from the build context (.dockerignore). Public
# frontend values can be passed with --build-arg; unset values use the
# defaults in src/lib/supabase-config.ts.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_GOGLAMPING_PROPERTY_SLUG
ARG VITE_PUBLIC_BOOKING_URL
ARG VITE_AUTH_CAPTCHA_ENABLED
ARG VITE_TURNSTILE_SITE_KEY
ENV NITRO_PRESET=node-server
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=build /app/.output ./.output
ENV PORT=3000 HOST=0.0.0.0
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
