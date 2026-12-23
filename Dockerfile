FROM node:24-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates ffmpeg fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATABASE_PATH=/data/star90.sqlite
COPY --chown=node:node package.json package-lock.json ./
RUN --mount=type=secret,id=npm_ca if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi; npm ci --omit=dev && mkdir -p /data && chown node:node /data
RUN --network=none --mount=type=bind,target=/src cp -R /src/*.js /src/migrations /src/public /src/materials /src/knowledge ./ && chown -R node:node *.js migrations public materials knowledge \
    && runuser -u node -- env DATABASE_PATH=:memory: node --input-type=module -e "import './marketing-routes.js'; import {frame} from './studio-render.js'; import {execFileSync} from 'node:child_process'; execFileSync('ffmpeg',['-version']); const png=await frame({brand:'STAR 90',base:'#102030',accent:'#ffcc55',attention:'Teste',desire:'Marca',action:'Ação'},0,'post'); console.log('PNG',png.length)" \
    && runuser -u node -- node --input-type=module < /src/scripts/check-start.mjs
USER node
EXPOSE 3000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>{if(!r.ok)process.exitCode=1}).catch(()=>process.exitCode=1)"
CMD ["node", "piloto-render.js"]
