
FROM node:26.12.0-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --include=dev && npm cache clean --force

COPY . .

RUN npm run prisma:generate && npm run build

ENV NODE_ENV=production

ENTRYPOINT ["sh", "/app/docker/entrypoint.sh"]
CMD ["npm", "run", "start:prod"]
