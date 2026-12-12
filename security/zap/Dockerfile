# Disposable test image; never use deployment credentials or production data.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=dast-local-placeholder \
    SUPABASE_SERVICE_ROLE_KEY=dast-local-placeholder \
    STRIPE_SECRET_KEY=sk_test_placeholder \
    ANTHROPIC_API_KEY=dast-placeholder \
    ENABLE_DEV_SEED_ACCOUNT=false
RUN npm run build && chown -R node:node /app/.next
ENV NODE_ENV=production
USER node
CMD ["npm","run","start","--","--hostname","0.0.0.0","--port","3000"]
