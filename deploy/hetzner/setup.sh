#!/usr/bin/env bash
# One-time setup on the Hetzner box (the flight-tracker VM) for the static
# sites. Run as root from a checkout of this repo:
#
#   sudo deploy/hetzner/setup.sh '<the sites CI public key, one line>'
#
# Idempotent: running it again updates the config and script in place.
# What it does, and nothing else:
#   - installs nginx, listening on 127.0.0.1:8081 only (sites.conf), and drops
#     Ubuntu's default site so nothing listens on a public port;
#   - creates /srv/sites/{portfolio,games}, owned by the existing deploy user;
#   - installs static-deploy.sh as /opt/sites/bin/static-deploy.sh (root-owned);
#   - adds the sites CI key to deploy's authorized_keys, forced to that script
#     and restricted (no shell, no forwarding, no pty).
# Then add the two public hostnames to the tunnel (README.md).
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "run as root" >&2; exit 1; }
key="${1:-}"
[[ "$key" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ .*)?$ ]] || { echo "usage: $0 'ssh-ed25519 AAAA... sites-ci'" >&2; exit 64; }
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
user=deploy
id "$user" >/dev/null 2>&1 || { echo "no '$user' user: this expects the flight-tracker VM" >&2; exit 1; }

apt-get install -y nginx curl
rm -f /etc/nginx/sites-enabled/default
install -d -m 755 /etc/nginx/sites-headers
install -m 644 "$repo/security-headers.conf" /etc/nginx/sites-headers/security-headers.conf
install -m 644 "$here/sites.conf" /etc/nginx/sites-enabled/sites.conf

install -d -m 755 -o root -g root /opt/sites /opt/sites/bin
install -m 755 -o root -g root "$here/static-deploy.sh" /opt/sites/bin/static-deploy.sh
for site in portfolio games; do
  install -d -m 755 -o "$user" -g "$user" "/srv/sites/$site" "/srv/sites/$site/releases"
done

nginx -t
systemctl enable --now nginx
systemctl reload nginx

home="$(getent passwd "$user" | cut -d: -f6)"
auth="$home/.ssh/authorized_keys"
install -d -m 0700 -o "$user" -g "$user" "$home/.ssh"
[[ -e "$auth" ]] || install -m 0600 -o "$user" -g "$user" /dev/null "$auth"
line="command=\"/opt/sites/bin/static-deploy.sh\",restrict $key"
if ! grep -qF "/opt/sites/bin/static-deploy.sh" "$auth"; then
  printf '%s\n' "$line" >> "$auth"
  echo "added the sites key to $auth"
else
  echo "a sites key is already in $auth; edit it by hand to replace it"
fi

ss -ltnp | grep -q '127.0.0.1:8081' && echo "nginx is listening on 127.0.0.1:8081"
if ss -ltn | awk '{print $4}' | grep -Eq '^(0\.0\.0\.0|\[::\]|\*):(80|443)$'; then
  echo "WARNING: something listens on a public port 80/443; check 'ss -ltnp'" >&2
fi
echo "done. Next: the tunnel hostnames and the GitHub secrets (README.md)."
