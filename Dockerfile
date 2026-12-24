FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY public public
COPY server server
COPY vendor vendor
ENV DB_FILE=/data/chessit.db
VOLUME /data
EXPOSE 3000
CMD ["node","--disable-warning=ExperimentalWarning","server/index.js"]
