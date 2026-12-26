FROM node:22-slim

WORKDIR /app

# Install dependencies first for better Docker layer caching
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

# Copy application source
COPY . .

# Build Vite frontend + PWA assets into /app/dist
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

# Run Express full-stack server (serves dist/, PWA files, and /api/* routes)
CMD ["npx", "tsx", "server.ts"]
