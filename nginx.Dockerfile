# Stage 1: Build Vite 6 frontend
FROM node:20-alpine AS frontend-builder

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# Stage 2: Nginx reverse proxy + static frontend with dynamic DOMAIN substitution
FROM nginx:alpine

# Copy built Vite assets
COPY --from=frontend-builder /app/frontend/build /usr/share/nginx/html

# Copy Nginx config template (substitutes ${DOMAIN} at container startup)
COPY nginx.conf /etc/nginx/nginx.conf.template

ENV DOMAIN=guardtheweights.duckdns.org

EXPOSE 80 443

CMD ["/bin/sh", "-c", "envsubst '${DOMAIN}' < /etc/nginx/nginx.conf.template > /etc/nginx/nginx.conf && exec nginx -g 'daemon off;'"]
