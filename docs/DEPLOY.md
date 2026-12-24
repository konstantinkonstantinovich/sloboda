# Deployment

| Goal | Command |
| --- | --- |
| Play at home, no Docker | `npm start` |
| One container on your computer or home server | `docker compose up --build` |
| A public server with HTTPS | Docker Swarm, described below |

## One container

```bash
PUBLIC_URL=http://192.168.0.10:8000 docker compose up --build
```

`PUBLIC_URL` is the address of this computer on your network. A container cannot find it out by itself, and without it the invitation shows the address from the host's browser. Saved rooms stay in the `rooms` volume.

## Docker Swarm

The stack in `deploy/stack.yml` runs two services:

- `game`: the Node.js server, with rooms saved to the `rooms` volume.
- `caddy`: a reverse proxy that obtains and renews the HTTPS certificate.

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

### Updating

```bash
git pull
SITE=sloboda.example.com ./deploy/deploy.sh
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

Both services stay on the node with the label `sloboda=true`, because their volumes are local to it. To move them, copy the volumes and the label to another node.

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
| `TRUST_PROXY` | off, `1` in the stack | take the player's address from the reverse proxy; enable only behind one |
| `MAX_ROOMS` | `40`, `500` in the stack | how many rooms may exist at once |

Requests are limited per address: 600 a minute in total, 60 room lookups a minute and 20 new rooms in ten minutes.
