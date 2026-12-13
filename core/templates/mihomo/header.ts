import {
	CLASH_API_PORT,
	EXTERNAL_UI_URL,
	MIXED_PORT,
	TUN_EXCLUDE_ADDRESSES,
} from "../../src/utils/shared-constants";

export const configMihomoHeader = `tun:
  enable: false
  stack: mips
  auto-route: true
  auto-redirect: true
  auto-detect-interface: true
  strict-route: true
  mtu: 9000
  gso: true
  gso-max-size: 65536
  udp-timeout: 300
  route-exclude-address:
${TUN_EXCLUDE_ADDRESSES.map((addr) => `    - ${addr}`).join("\n")}
  dns-hijack:
    - any:53
    - tcp://any:53
    - any:1053
    - tcp://any:1053
  loopback-address:
    - 10.7.0.1

ipv6: false
log-level: info
mixed-port: ${MIXED_PORT}
allow-lan: true
unified-delay: true
tcp-concurrent: true

external-controller: 0.0.0.0:${CLASH_API_PORT}
external-controller-cors:
  allow-origins:
    - "*"
  allow-private-network: true
secret: "{{SECRET}}"
external-ui: ./ui
external-ui-url: "${EXTERNAL_UI_URL}"
`;
