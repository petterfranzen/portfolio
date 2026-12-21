# Where the portfolio runs

Live at https://www.pastabake.cloud, on the Hetzner server next to
flight-tracker.

```
merge to main ─► docker-publish.yml ─► ghcr.io image ─► the server pulls it ─► nginx on 127.0.0.1:8081 ─► Cloudflare tunnel
```

A merge is all it takes: agent-manager's sync on the server pulls the new image
within a few minutes. The compose file and the runbook are in
[agent-manager](https://github.com/petterfranzen/agent-manager)
(`deploy/portfolio/`, and "The portfolio on the Hetzner VM" in
`docs/RUNBOOK.md`).

- `docker-compose.yml` runs the same image anywhere else, for example at home.
  Nothing live uses it.
- `hetzner/` is the planned replacement: static files on the same server, for
  the move to sectionnine.dev on 3 January 2027. It is off until then.
