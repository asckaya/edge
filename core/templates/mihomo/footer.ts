// Mihomo footer: DNS, profile, sniffer. Everything here is rule-set based —
// no geosite/geoip dat files are downloaded, so `geodata-mode`/`geox-url` stay out.

import { DNS_LOCAL_SERVER, FAKE_IP_RANGE } from "../../src/utils/shared-constants";

const DOMESTIC_DNS = `    - https://223.5.5.5/dns-query
    - https://1.12.12.12/dns-query`;

export const configMihomoFooter = `
mode: rule
find-process-mode: strict

dns:
  enable: true
  cache-algorithm: arc
  use-hosts: true
  use-system-hosts: true
  respect-rules: true
  listen: 0.0.0.0:1053
  ipv6: false
  default-nameserver:
    - ${DNS_LOCAL_SERVER}
    - 119.29.29.29
  enhanced-mode: fake-ip
  fake-ip-range: ${FAKE_IP_RANGE}
  fake-ip-filter-mode: blacklist
  fake-ip-filter:
    - 'rule-set:fake-ip-filter'
  nameserver-policy:
    "rule-set:advertising": rcode://success
{{TAILSCALE_NAMESERVER_POLICY}}    "+.arpa": "10.0.0.1"
    "rule-set:cn":
${DOMESTIC_DNS}
    "rule-set:private":
${DOMESTIC_DNS}
  nameserver:
    - https://dns.google/dns-query
    - https://cloudflare-dns.com/dns-query
  proxy-server-nameserver:
${DOMESTIC_DNS}
  direct-nameserver:
${DOMESTIC_DNS}
  direct-nameserver-follow-policy: true

profile:
  store-selected: true
  store-fake-ip: true

sniffer:
  enable: true
  override-destination: true
  parse-pure-ip: true
  force-dns-mapping: true
  sniff:
    TLS: { ports: [443, 8443] }
    HTTP: { ports: [80, 8080-8880], override-destination: true }
    QUIC: { ports: [443, 8443] }
  force-domain:
    - "+.netflix.com"
    - "+.nflxvideo.net"
    - "+.amazonaws.com"
    - "+.media.dssott.com"
  skip-domain:
    - "+.apple.com"
    - "Mijia Cloud"
    - "dlg.io.mi.com"
    - "+.oray.com"
    - "+.sunlogin.net"
    - "+.push.apple.com"
`;
