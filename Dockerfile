FROM node:22-slim AS builder

WORKDIR /app
COPY package.json bun.lock* package-lock.json* ./
RUN npm ci --include=dev || npm install

COPY . .
RUN npm run build

FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src ./src
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json
COPY --from=builder /app/demo_samples ./demo_samples
COPY --from=builder /app/data ./data

EXPOSE 3000
CMD ["npm", "run", "start"]
