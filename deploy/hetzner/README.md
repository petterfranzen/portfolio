# The portfolio on Hetzner, as static files

**A plan, and off.** The portfolio runs as described in [`../README.md`](../README.md).
The names and the port here are the old plan's, and need new ones before use.
The games are no longer part of it: their address is https://games.marblehouse.tech,
and what `sites.conf` and `static-deploy.sh` still say about them is left over.

The static sites run on the flight-tracker VM, beside the app, behind the same
cloudflared tunnel. Nothing new listens on a public port.

```
browser ─► Cloudflare ─► existing tunnel ─► cloudflared on the VM
                                              ├─ flight.…          ─► 127.0.0.1:8080  flight-tracker (as today)
                                              └─ sectionnine.dev   ─► 127.0.0.1:8081  nginx ─► /srv/sites/portfolio/current
```

| File | What it is |
|---|---|
| `sites.conf` | nginx, loopback only. The portfolio gets the same rules and headers as the container's `nginx.conf` / `security-headers.conf`; the games get basic hardening without a strict CSP (some use WebAssembly). Any other Host gets no answer. |
| `static-deploy.sh` | The forced command for the sites CI key. `deploy <site> <sha> <sha256>` takes a gzipped tar on stdin, checks size, checksum and entries (no absolute paths, no `..`, no links), unpacks it into its own release directory, swaps the `current` symlink, and puts the previous release back if nginx doesn't answer 200. `rollback <site>` and `status` too. Keeps 5 releases. |
| `setup.sh` | One-time server setup (below). |
| `test/run.sh` | Tests `static-deploy.sh` against a temp directory and a stand-in web server. |
| `../../.github/workflows/deploy-hetzner.yml` | Builds and deploys when started by hand, once `SITES_DEPLOY` is `true`. |

## Petter's steps (about 15 minutes)

1. **Make a deploy key** on your own machine, kept only for this:
   `ssh-keygen -t ed25519 -N '' -C sites-ci -f sites-ci`
2. **On the Hetzner VM**, from a checkout of this repo (`git clone https://github.com/petterfranzen/portfolio`):
   `sudo portfolio/deploy/hetzner/setup.sh "$(cat sites-ci.pub)"`
   It installs nginx on 127.0.0.1:8081, the deploy script, the site folders,
   and adds the key to `deploy`'s `authorized_keys`, forced to that script.
3. **Cloudflare, Zero Trust → Networks → Tunnels → the flight-tracker tunnel → Public hostnames**, add:
   - `sectionnine.dev` → `http://127.0.0.1:8081`
   - `www.sectionnine.dev` → `http://127.0.0.1:8081`
   (`hq.sectionnine.dev` stays as it is.)
4. **GitHub, portfolio → Settings → Environments → new environment `sites`**, then its secrets:
   - `SITES_SSH_KEY`: the private key `sites-ci`
   - `SITES_KNOWN_HOSTS`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`: the same values as flight-tracker's `DEPLOY_KNOWN_HOSTS` and Access service token
   and repository variables `SITES_SSH_HOSTNAME` (the same SSH hostname flight-tracker's deploy uses) and `SITES_DEPLOY` = `true`.
5. Start the "Deploy to Hetzner" workflow by hand (Actions, Run workflow). Check https://sectionnine.dev.

Then delete `sites-ci` and `sites-ci.pub` from your machine.

## By hand on the VM

```bash
sudo -u deploy env SSH_ORIGINAL_COMMAND=status /opt/sites/bin/static-deploy.sh
sudo -u deploy env SSH_ORIGINAL_COMMAND="rollback portfolio" /opt/sites/bin/static-deploy.sh
curl -sI -H 'Host: sectionnine.dev' http://127.0.0.1:8081/
```
