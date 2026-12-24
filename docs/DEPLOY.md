# Deployment

| Goal | Command |
| --- | --- |
| Play at home, no Docker | `npm start` |
| One container on your computer or home server | `docker compose up --build` |
| A public server with a domain and HTTPS | `SITE=sloboda.example.com ./deploy/deploy.sh` |
| A server where ports 80 and 443 are taken | `HTTP_PORT=8090 ./deploy/deploy.sh` |

## One container

```bash
PUBLIC_URL=http://192.168.0.10:8000 docker compose up --build
```

`PUBLIC_URL` is the address of this computer on your network. A container cannot find it out by itself, and without it the invitation shows the address from the host's browser. Saved rooms stay in the `rooms` volume.

## Docker Swarm

`deploy/stack.yml` describes the `game` service: the Node.js server, with rooms saved to the `rooms` volume. The script adds one more file to open it to players:

- `SITE`: `stack.https.yml` with Caddy, a reverse proxy that obtains and renews the HTTPS certificate. It needs ports 80 and 443.
- `HTTP_PORT`: `stack.port.yml`, the game itself on any other port.

### First deployment

You need a Linux server with Docker, ports 80 and 443 open, and a domain whose DNS record points to that server.

```bash
docker swarm init
git clone https://github.com/konstantinkonstantinovich/sloboda.git
cd sloboda
SITE=sloboda.example.com ./deploy/deploy.sh
```

If the server has several addresses, `docker swarm init` asks for `--advertise-addr`. The script builds the image, runs the tests inside the build, marks this node as the one that holds the data, and deploys the stack. The game is then available at your domain.

To try it without a domain, use `SITE=:80` for plain HTTP or `SITE=localhost` for HTTPS with a local certificate.

### Another port

When another program already uses ports 80 and 443, open one more TCP port and give it to the game:

```bash
HTTP_PORT=8090 ./deploy/deploy.sh
```

The game is available at `http://<server address>:8090`. This is plain HTTP: the traffic, including the tokens that hold the seats, is not encrypted. That is acceptable for a game with friends, but HTTPS is better.

To get HTTPS, ask the owner of the server to forward a subdomain from the existing proxy to this port. For nginx:

```nginx
server {
    listen 443 ssl;
    server_name sloboda.example.com;
    # ssl_certificate and ssl_certificate_key as for the other sites
    location / {
        proxy_pass http://127.0.0.1:8090;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_buffering off;        # live updates must go out at once
        proxy_read_timeout 1h;
    }
}
```

Then deploy with `HTTP_PORT=8090 TRUST_PROXY=1 ./deploy/deploy.sh` and close port 8090 to the outside, so that nobody can bypass the proxy.

### Updating

```bash
git pull
SITE=sloboda.example.com ./deploy/deploy.sh   # or the same HTTP_PORT as before
```

The running game saves its rooms and stops, then the new version loads them. Players see a short "connection lost" message and return to their game by themselves. If the new version does not become healthy, Swarm goes back to the previous one.

### Useful commands

```bash
docker service ps sloboda_game          # state and history of the game service
docker service logs -f sloboda_game     # logs
docker service rollback sloboda_game    # previous version
curl https://sloboda.example.com/api/health
docker run --rm -v sloboda_rooms:/data -v "$PWD":/out alpine tar czf /out/rooms.tgz -C /data .   # backup
docker stack rm sloboda                 # stop everything; the volumes stay
```

### Several nodes

Nodes other than the one that built the image must download it from a registry:

```bash
docker login ghcr.io
REGISTRY=ghcr.io/your-name SITE=sloboda.example.com ./deploy/deploy.sh
```

Build for the architecture of the servers: on an Apple Silicon Mac add `PLATFORM=linux/amd64`.

The services stay on the node with the label `sloboda=true`, because their volumes are local to it. To move them, copy the volumes and the label to another node.

### Limits

- **One copy of the game.** Rooms live in the memory of a single process, so do not raise `replicas`: players would be split between copies. If the node fails, the game is down until it returns. Running several copies needs shared storage for rooms, for example Redis.
- **An update pauses the game** for a few seconds.

## Settings of the server

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8000` | port to listen on |
| `DATA_DIR` | none, `/data` in the image | folder for saved rooms; without it they live in memory only |
| `PUBLIC_URL` | none | address shown in invitations |
| `PRIVATE_ROOMS` | off, `1` in the stack | rooms are not listed, players join by link or code |
| `TRUST_PROXY` | off, `1` with `SITE` | take the player's address from the reverse proxy; enable only behind one |
| `MAX_ROOMS` | `40`, `500` in the stack | how many rooms may exist at once |

Requests are limited per address: 600 a minute in total, 60 room lookups a minute and 20 new rooms in ten minutes.
