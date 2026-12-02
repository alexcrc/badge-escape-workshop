# Optional deployment scaffold. Use the workshop's provided image/build pipeline first.
# Resolve an approved tag/digest and target CPU architecture during workshop setup.
ARG WEB_IMAGE=public.ecr.aws/nginx/nginx-unprivileged:stable-alpine
FROM ${WEB_IMAGE}
COPY nginx.conf /etc/nginx/nginx.conf
COPY index.html styles.css game.js favicon.svg /usr/share/nginx/html/
EXPOSE 8080
# Skip image init scripts: this config and static content need no runtime rewriting.
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
