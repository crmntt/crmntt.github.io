#!/bin/sh
# Ships the site to the VPS (carminatti.dev root: systemd crmntt-site.service, bun on 127.0.0.1:8745, code in /home/opc/crmntt-site).
# The shared ball count lives there in data/balls.json and is never touched by a deploy.
#   sh _tools/deploy.sh
set -e
cd "$(dirname "$0")/.."
bun _tools/build-pt.mjs
tar czf - index.html pt/index.html machine.js server.js robots.txt sitemap.xml vendor sounds \
  | ssh carminatti 'mkdir -p ~/crmntt-site && tar xzf - -C ~/crmntt-site && sudo systemctl restart crmntt-site && sleep 1 && systemctl is-active crmntt-site && curl -s 127.0.0.1:8745/api/balls && echo'
