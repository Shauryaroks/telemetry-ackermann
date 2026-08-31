FROM nginx:alpine
COPY index.html app.js core.js LOG_03.CSV /usr/share/nginx/html/
EXPOSE 80
