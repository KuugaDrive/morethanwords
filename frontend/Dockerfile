FROM node:22-alpine

WORKDIR /app

# Instal dependensi terlebih dahulu agar cache layer Docker efisien
COPY package.json package-lock.json* ./
RUN npm install

# Salin seluruh source code frontend
COPY . .

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]
