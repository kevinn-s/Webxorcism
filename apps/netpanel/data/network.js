/**
 * Placeholder starting state for the Network & Firewall panel.
 *
 * PLACEHOLDER DATA. The address, counters and rules below only exercise the UI: one built-in rule, one
 * built-in outbound rule and one custom rule (the only kind Delete can remove). The real Stage 1 and Stage 2
 * values (the server's address, the backdoor exceptions on ports 1337 and 4444, a firewall forced off) come
 * from the shared story file (design.md "One story file") through the stage hooks `store.seed()` and
 * `store.injectRule()`; this file then stays as the neutral default.
 *
 * @type {import('../core/net-model.js').NetState}
 */
export const INITIAL_NETWORK = {
  adapter: {
    enabled: true,
    ip: '192.168.1.20',
    speedMbps: 100,
    connectedSince: null,
    packetsSent: 0,
    packetsReceived: 0
  },
  link: { plugged: true },
  firewall: { on: true, blockAllExceptions: false, notifyOnBlock: true },
  rules: [
    {
      id: 'builtin-http',
      name: 'HTTP',
      port: 80,
      protocol: 'TCP',
      direction: 'Inbound',
      enabled: true,
      isBuiltIn: true,
      path: '/usr/sbin/apache2',
      description: 'Allows web browsers on other computers to reach the web server on this computer.'
    },
    {
      id: 'builtin-dns',
      name: 'DNS Client',
      port: 53,
      protocol: 'UDP',
      direction: 'Outbound',
      enabled: true,
      isBuiltIn: true,
      path: '',
      description: 'Allows this computer to look up host names on the network.'
    },
    {
      id: 'custom-sample',
      name: 'Sample Custom Rule',
      port: 8080,
      protocol: 'TCP',
      direction: 'Inbound',
      enabled: true,
      isBuiltIn: false,
      path: 'C:\\Program Files\\Sample\\sample.exe',
      description: 'Placeholder custom exception. Replaced by the stage data.'
    }
  ]
};
