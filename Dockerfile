FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production
ENV PORT=4721
ENV AGENT_API_KEY=long-way-demo-key
EXPOSE 4721
CMD ["npm", "start"]
