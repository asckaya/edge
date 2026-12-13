// Stash iOS footer.
//
// Stash's resolver is fake-ip only and has no enable/listen switch, so the
// block below carries just the fields stash documents.

import { DNS_LOCAL_SERVER, FAKE_IP_RANGE } from "../../src/utils/shared-constants";

export const configStashFooter = `
mode: rule

dns:
  fake-ip-range: ${FAKE_IP_RANGE}
  default-nameserver:
    - ${DNS_LOCAL_SERVER}
  nameserver:
    - ${DNS_LOCAL_SERVER}
    - https://doh.pub/dns-query
  proxy-server-nameserver:
    - ${DNS_LOCAL_SERVER}
  nameserver-policy:
    "rule-set:advertising": rcode://success
  fake-ip-filter:
    - 'rule-set:fake-ip-filter'
`;
