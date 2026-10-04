FROM oven/bun:1
WORKDIR /app
COPY nexogram-source.tar.gz /tmp/nexogram-source.tar.gz
RUN tar -xzf /tmp/nexogram-source.tar.gz -C /app && rm /tmp/nexogram-source.tar.gz && \
    echo "---- DATABASE GUARD SOURCE ----" && \
    (grep -RFn -C 12 "Database is not configured" /app --exclude-dir=node_modules || true) && \
    echo "---- END DATABASE GUARD SOURCE ----"
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_AUTH_DOMAIN
ARG VITE_FIREBASE_PROJECT_ID
ARG VITE_FIREBASE_APP_ID
ENV VITE_FIREBASE_API_KEY=$VITE_FIREBASE_API_KEY
ENV VITE_FIREBASE_AUTH_DOMAIN=$VITE_FIREBASE_AUTH_DOMAIN
ENV VITE_FIREBASE_PROJECT_ID=$VITE_FIREBASE_PROJECT_ID
ENV VITE_FIREBASE_APP_ID=$VITE_FIREBASE_APP_ID
RUN bun install --frozen-lockfile && bun run build
ENV NODE_ENV=production
EXPOSE 8080
CMD ["sh", "-c", "if [ -n \"$DATABASE_URL\" ]; then echo DATABASE_URL_RUNTIME_PRESENT; else echo DATABASE_URL_RUNTIME_MISSING; fi; exec bun run start"]
