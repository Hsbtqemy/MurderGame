FROM node:22-alpine
WORKDIR /jeu
COPY package.json ./
COPY serveur ./serveur
COPY public ./public
COPY outils ./outils
COPY scenarios ./scenarios
ENV NODE_ENV=production HOTE=0.0.0.0 PORT=3000 DONNEES=/donnees NODE_OPTIONS=--max-old-space-size=160
USER node
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/sante || exit 1
CMD ["node", "serveur/index.js"]
