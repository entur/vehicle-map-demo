# Vehicle Map Demo

Web app to demonstrate usage of realtime vehicle data from Entur.

## Running locally

```
npm ci
cp .github/environments/config-dev.json public/bootstrap.json
npm run dev
```

Then open http://localhost:5173. `public/bootstrap.json` holds the API endpoints and is gitignored; edit your copy to point at another backend.

## Replaying a past day

The Replay tool (vehicles mode), or a link such as `?replay=2026-12-10T07:30Z&speed=5`, shows the vehicles as they were from that moment, five times as fast, from yggdrasil's [siri-vm-replay](https://github.com/entur/yggdrasil/tree/main/transit-data-query/siri-vm-replay). It runs in dev only and is not exposed yet, so locally the dev server proxies `/replay` to it:

```
kubectl -n girra port-forward svc/siri-vm-replay 4010:80   # the one in dev, on the dev cluster's context
```

and in `public/bootstrap.json`:

```
"vehicle-replay-subscriptions-endpoint": "/replay/subscriptions",
"vehicle-replay-graphql-endpoint": "/replay/graphql"
```

`REPLAY_URL=http://localhost:4011 npm run dev` points the proxy elsewhere. The days that can be replayed are those siri-vm-replay lists (`{ days }` on its `/graphql`). Without an endpoint configured there is no Replay tool, and a replay link shows the live feed. Once the Apigee proxy exists, dev's endpoints will be `wss://api.dev.entur.io/realtime/v2/vehicles-replay/subscriptions` and `https://api.dev.entur.io/realtime/v2/vehicles-replay/graphql`, and no proxy is needed.

The replay plays dev's archive, so point the live endpoints at `api.dev.entur.io` too when comparing the two: prod's feed has more operators and vehicles than dev's. A replayed vehicle's timetable is not shown yet, since the live API holds only today's ([yggdrasil#392](https://github.com/entur/yggdrasil/issues/392)).
