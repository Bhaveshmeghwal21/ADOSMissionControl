# Run Mission Control yourself

Mission Control has no backend and no accounts. Running your own copy means
running one Next.js server; everything the app stores (paired nodes, flight
history, logs, signing keys, settings) stays in each operator's browser.

You do not need your own copy to fly. The desktop app and the hosted page at
[command.altnautica.com](https://command.altnautica.com) are the same app.
Run your own when you want a web GCS on your own network that can reach
plain-HTTP agents, a pinned version, or a copy served only on your tailnet.

## From a checkout

Requires Node 20 or newer.

```bash
npm ci
npm run build
npm run start      # serves http://localhost:4000
```

`npm run dev` and `npm run demo` (simulated drones) also serve on port 4000.

## With Docker

A multi-stage `Dockerfile` ships at the repo root (Node 22 alpine, Next.js
standalone output, unprivileged user, port 4000).

```bash
docker build -t ados-mission-control .

docker run -d \
  -p 4000:4000 \
  --restart unless-stopped \
  --name mission-control \
  ados-mission-control
```

`NEXT_PUBLIC_*` values are baked into the client bundle at build time: pass
them as `--build-arg` to `docker build` (the Dockerfile declares each as `ARG`
plus `ENV`), and as `-e` to `docker run` when server code reads them too.

## Configuration

Every variable is optional.

| Variable | When it is read | Purpose |
|----------|-----------------|---------|
| `ADOS_LOCAL_ROUTES` | runtime | Set to `off` to refuse the server routes that act on the server's own network (the `/api/lan-pair/*` agent proxy and the MCP activity feed). Set it on any copy reached by a public name. |
| `ADOS_LOCAL_ROUTE_HOSTS` | runtime | Comma-separated extra host names those routes accept. By default they accept only loopback names, private IP literals and `*.local` names; add your tailnet name here (for example `gcs.example-tailnet.ts.net`) to use them through `tailscale serve`. |
| `NEXT_PUBLIC_ADOS_REGISTRY_URL` | build | Extension registry and the "What's new" feed. Default `https://registry.altnautica.com`. |
| `NEXT_PUBLIC_CESIUM_ION_TOKEN` | build | Cesium Ion token for 3D terrain and imagery in the planner and simulator. Without it the 3D view uses its default terrain. |
| `NEXT_PUBLIC_DEMO_MODE` | build | `true` starts with simulated drones. |
| `GROQ_API_KEY` | runtime | Enables AI PID tuning suggestions. |
| `GITHUB_TOKEN` | runtime | Raises the PX4 release lookup rate limit. |

## Reaching agents from your copy

- Served over plain HTTP on your LAN (`http://<host>:4000`), your copy reaches
  agents on that network directly, and through its `/api/lan-pair/*` proxy
  when the browser cannot.
- Served over HTTPS, the browser reaches only HTTPS agent addresses: agents
  published on your tailnet at `https://<node>.<tailnet>.ts.net`.

## Serving it over Tailscale

On the machine running Mission Control (with Tailscale installed and logged
in, and HTTPS certificates enabled in your tailnet's DNS settings):

```bash
tailscale serve --bg 4000
```

The copy is then at `https://<machine>.<tailnet>.ts.net` for every device on
your tailnet, and nowhere else. The standalone server binds IPv4, so point any
other proxy or tunnel at `127.0.0.1:4000` rather than `localhost:4000`.

The Drone Agent accepts browser requests from any `https://*.ts.net` origin,
so a copy served this way talks to agents on the same tailnet with no extra
configuration. Put each node on the tailnet from its **Remote access** page
(in Mission Control, its own dashboard, or `ados remote tailscale connect`),
then add it by its `https://<node>.<tailnet>.ts.net` address.

## Updating

Pull, rebuild, restart. Operator data lives in each browser, so a new build
or a new container loses nothing; Settings → Data exports a backup file if you
want one before an upgrade.
