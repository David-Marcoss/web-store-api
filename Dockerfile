
FROM node:v26.12.0-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --include=dev && npm cache clean --force

COPY . .

RUN npm run prisma:generate
RUN npm run build

WORKDIR /app


ENV NODE_ENV=production

CMD ["npm", "run", "start:prod"]
