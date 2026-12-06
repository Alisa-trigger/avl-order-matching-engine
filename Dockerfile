FROM node:20-bookworm
RUN apt-get update && apt-get install -y g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
RUN g++ -O2 -std=c++17 main.cpp -o engine
ENV PORT=10000
EXPOSE 10000
CMD ["node", "server.js"]
