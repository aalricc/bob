# BoB on Cloud Run: Node 22 + python3 (the RLM REPL runs `python3 -I -S`). Zero runtime npm deps.
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production
# Cloud Run sets PORT (8080). GEMINI_API_KEY comes from Secret Manager; GUIDES_DIR from the mounted bucket.
CMD ["node", "scripts/start.js"]
