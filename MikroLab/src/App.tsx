import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { 
  Router, Server, Monitor, Settings, Play, Download, 
  Save, Plus, Trash2, X, Activity, Link2, Search,
  Terminal, Shield, Network, Zap, Cloud, CheckCircle2, 
  XCircle, AlertCircle, Wifi, Laptop, HelpCircle, ChevronRight, HardDrive, RefreshCw,
  Power, RotateCcw, FileText, Copy, Sliders, Eye, Code, Maximize2, Minimize2,
  CornerDownLeft, Command, Layers, Radio, Check, Edit3, BookOpen
} from 'lucide-react';

const DEVICE_TYPES = {
  ROUTER: { 
    id: 'router', 
    name: 'MikroTik Router', 
    icon: Router, 
    color: 'text-cyan-400', 
    border: 'border-cyan-500/50', 
    bg: 'bg-cyan-500/10', 
    interfaces: ['ether1', 'ether2', 'ether3', 'ether4', 'ether5', 'sfp1'] 
  },
  SWITCH: { 
    id: 'switch', 
    name: 'Managed Switch', 
    icon: Network, 
    color: 'text-emerald-400', 
    border: 'border-emerald-500/50', 
    bg: 'bg-emerald-500/10', 
    interfaces: Array.from({ length: 8 }, (_, i) => `ether${i + 1}`) 
  },
  AP: { 
    id: 'ap', 
    name: 'Access Point', 
    icon: Wifi, 
    color: 'text-purple-400', 
    border: 'border-purple-500/50', 
    bg: 'bg-purple-500/10', 
    interfaces: ['ether1', 'wlan1'] 
  },
  PC: { 
    id: 'pc', 
    name: 'Desktop PC', 
    icon: Monitor, 
    color: 'text-slate-300', 
    border: 'border-slate-500/50', 
    bg: 'bg-slate-500/10', 
    interfaces: ['ether1'] 
  },
  LAPTOP: { 
    id: 'laptop', 
    name: 'Laptop', 
    icon: Laptop, 
    color: 'text-indigo-300', 
    border: 'border-indigo-500/50', 
    bg: 'bg-indigo-500/10', 
    interfaces: ['ether1', 'wlan1'] 
  },
  SERVER: { 
    id: 'server', 
    name: 'Local Server', 
    icon: HardDrive, 
    color: 'text-amber-400', 
    border: 'border-amber-500/50', 
    bg: 'bg-amber-500/10', 
    interfaces: ['ether1', 'ether2'] 
  },
  CLOUD: { 
    id: 'cloud', 
    name: 'Internet Cloud', 
    icon: Cloud, 
    color: 'text-blue-400', 
    border: 'border-blue-500/50', 
    bg: 'bg-blue-500/10', 
    interfaces: ['ether1'] 
  }
};

const BOOT_SEQUENCE = [
  "Powering on hardware components...",
  "Initializing CPU & Memory Controller...",
  "RouterBOOT booter 7.11 (c) 2026 MikroLab Inc.",
  "CPU frequency: 880 MHz, Cores: 4",
  "Memory size: 512 MB DDR3",
  "Loading RouterOS Kernel v7.11...",
  "Initializing network interface drivers...",
  "Mounting NAND filesystem (OK)...",
  "Loading system configurations...",
  "Starting system services: dhcp, dns, ssh, winbox...",
  "Applying firewall and NAT rules...",
  "MikroTik RouterOS Ready!"
];

const createDefaultConfig = (type, id) => {
  const t = DEVICE_TYPES[type.toUpperCase()] || DEVICE_TYPES.ROUTER;
  const shortId = id.split('-')[1] || Math.floor(Math.random() * 1000);
  
  return {
    identity: type === 'router' ? `Router-${shortId}` : `${t.name.split(' ')[0]}-${shortId}`,
    powerState: 'on', // 'off' | 'booting' | 'on'
    bootProgress: 100,
    bootLogs: [...BOOT_SEQUENCE],
    user: { name: 'admin', password: '' },
    interfaces: t.interfaces.map(name => ({ 
      name, 
      disabled: false, 
      running: true, 
      comment: '',
      mac: `00:0C:29:${Math.floor(Math.random()*89+10)}:${Math.floor(Math.random()*89+10)}:${Math.floor(Math.random()*89+10)}` 
    })),
    ipAddresses: [], // { id, address: '192.168.88.1/24', network: '192.168.88.0', interface: 'ether1', disabled: false }
    routes: [],      // { id, dstAddress: '0.0.0.0/0', gateway: '192.168.1.1', distance: 1, disabled: false }
    dns: { servers: ['8.8.8.8', '1.1.1.1'], allowRemoteRequests: true },
    pools: [{ id: 'pool-1', name: 'dhcp-pool1', ranges: '192.168.88.10-192.168.88.100' }],
    dhcpServer: [],  // { id, name, interface, pool, disabled: false }
    bridges: [],     // { id, name: 'bridge1', ports: ['ether2', 'ether3'] }
    firewall: {
      nat: [
        { id: 'nat-1', chain: 'srcnat', action: 'masquerade', outInterface: 'ether1', comment: 'Default WAN NAT' }
      ],
      filter: []
    }
  };
};

const parseCIDR = (cidrString) => {
  if (!cidrString || !cidrString.includes('/')) return { ip: cidrString || '0.0.0.0', mask: 32 };
  const [ip, maskStr] = cidrString.split('/');
  return { ip, mask: parseInt(maskStr, 10) || 32 };
};

const ipToLong = (ip) => {
  if (!ip) return 0;
  return ip.split('.').reduce((acc, octet) => (acc << 8) + (parseInt(octet, 10) || 0), 0) >>> 0;
};

const longToIp = (long) => {
  return [ (long >>> 24) & 255, (long >>> 16) & 255, (long >>> 8) & 255, long & 255 ].join('.');
};

const getNetworkAddress = (cidr) => {
  try {
    const { ip, mask } = parseCIDR(cidr);
    const maskLong = mask === 0 ? 0 : ~((1 << (32 - mask)) - 1);
    const networkLong = ipToLong(ip) & maskLong;
    return longToIp(networkLong);
  } catch (e) { return "0.0.0.0"; }
};

const isIpInSubnet = (ipToCheck, subnetCidr) => {
  try {
    const checkLong = ipToLong(ipToCheck.split('/')[0]);
    const { ip: subIp, mask } = parseCIDR(subnetCidr);
    const maskLong = mask === 0 ? 0 : ~((1 << (32 - mask)) - 1);
    const subLong = ipToLong(subIp) & maskLong;
    return (checkLong & maskLong) === subLong;
  } catch (e) { return false; }
};

const getConnectedNeighbors = (deviceId, state) => {
  const neighbors = [];
  state.edges.forEach(edge => {
    if (edge.sourceId === deviceId) {
      neighbors.push({ 
        edgeId: edge.id, 
        deviceId: edge.targetId, 
        localPort: edge.sourcePort, 
        remotePort: edge.targetPort 
      });
    }
    if (edge.targetId === deviceId) {
      neighbors.push({ 
        edgeId: edge.id, 
        deviceId: edge.sourceId, 
        localPort: edge.targetPort, 
        remotePort: edge.sourcePort 
      });
    }
  });
  return neighbors;
};

const resolveRoutePath = (deviceId, targetIp, state, visited = new Set(), trace = []) => {
  if (visited.has(deviceId)) {
    return { success: false, reason: 'Routing Loop Detected!', trace };
  }
  visited.add(deviceId);

  const device = state.nodes.find(n => n.id === deviceId);
  if (!device) return { success: false, reason: 'Device Offline or Removed', trace };

  const config = device.data.config;
  
  // Power check
  if (config.powerState !== 'on') {
    return { success: false, reason: `Device ${config.identity} is powered OFF`, trace };
  }

  trace.push({ deviceId, identity: config.identity, ip: targetIp });

  // 1. Is target assigned directly on one of this device's interfaces?
  const localMatch = config.ipAddresses.find(ip => !ip.disabled && ip.address.split('/')[0] === targetIp);
  if (localMatch) {
    const iface = config.interfaces.find(i => i.name === localMatch.interface);
    if (iface?.disabled) {
      return { success: false, reason: `Interface ${iface.name} on ${config.identity} is disabled`, trace };
    }
    return { success: true, hops: trace.length - 1, trace };
  }

  // 2. Search Routing Table (Connected routes first, then Static)
  let bestRoute = null;
  let longestMatch = -1;

  const routingTable = [
    ...config.ipAddresses.filter(ip => !ip.disabled).map(ip => ({ 
      dstAddress: `${getNetworkAddress(ip.address)}/${parseCIDR(ip.address).mask}`, 
      gateway: null, 
      interface: ip.interface,
      type: 'connected'
    })),
    ...config.routes.filter(r => !r.disabled).map(r => ({ ...r, type: 'static' }))
  ];

  for (const route of routingTable) {
    if (isIpInSubnet(targetIp, route.dstAddress)) {
      const maskLength = parseCIDR(route.dstAddress).mask;
      if (maskLength > longestMatch) {
        longestMatch = maskLength;
        bestRoute = route;
      }
    }
  }

  if (!bestRoute) {
    return { success: false, reason: `No route to ${targetIp} on ${config.identity}`, trace };
  }

  // Verify outbound interface is enabled
  let exitInterface = bestRoute.interface;
  let nextHopIp = bestRoute.gateway;

  if (bestRoute.type === 'connected') {
    nextHopIp = targetIp;
  } else {
    // Resolve interface for next hop gateway
    const gwRoute = routingTable.find(r => r.type === 'connected' && isIpInSubnet(bestRoute.gateway, r.dstAddress));
    if (!gwRoute) {
      return { success: false, reason: `Gateway ${bestRoute.gateway} unreachable from ${config.identity}`, trace };
    }
    exitInterface = gwRoute.interface;
  }

  const ifaceObj = config.interfaces.find(i => i.name === exitInterface);
  if (ifaceObj?.disabled) {
    return { success: false, reason: `Outbound interface ${exitInterface} is disabled on ${config.identity}`, trace };
  }

  // 3. Traversal over Layer 1 physical cable link
  const neighbors = getConnectedNeighbors(deviceId, state);
  const link = neighbors.find(n => n.localPort === exitInterface);

  if (!link) {
    return { success: false, reason: `No physical cable attached to ${exitInterface} on ${config.identity}`, trace };
  }

  const nextDevice = state.nodes.find(n => n.id === link.deviceId);
  if (!nextDevice || nextDevice.data.config.powerState !== 'on') {
    return { success: false, reason: `Link peer on port ${link.remotePort} is offline or powered off`, trace };
  }

  // Verify remote port is enabled
  const remoteIface = nextDevice.data.config.interfaces.find(i => i.name === link.remotePort);
  if (remoteIface?.disabled) {
    return { success: false, reason: `Remote interface ${link.remotePort} on ${nextDevice.data.config.identity} is disabled`, trace };
  }

  return resolveRoutePath(nextDevice.id, targetIp, state, visited, trace);
};

const simulatePing = (sourceId, targetIp, state) => {
  const outResult = resolveRoutePath(sourceId, targetIp, state, new Set(), []);
  if (!outResult.success) return outResult;

  // Find target node that owns targetIp
  const targetNode = state.nodes.find(n => 
    n.data.config.ipAddresses.some(ip => !ip.disabled && ip.address.split('/')[0] === targetIp)
  );

  if (!targetNode) {
    return { success: false, reason: 'Request Timed Out (Destination host not responding)', trace: outResult.trace };
  }

  // Find source device IP to check return path
  const sourceNode = state.nodes.find(n => n.id === sourceId);
  const sourceIpObj = sourceNode.data.config.ipAddresses.find(ip => !ip.disabled);
  
  if (!sourceIpObj) {
    return { success: false, reason: 'Source device has no active IP address configured to receive replies', trace: outResult.trace };
  }

  const sourceIp = sourceIpObj.address.split('/')[0];
  const returnResult = resolveRoutePath(targetNode.id, sourceIp, state, new Set(), []);

  if (!returnResult.success) {
    return { success: false, reason: `Request Timed Out (Return path failed: ${returnResult.reason})`, trace: outResult.trace };
  }

  return {
    success: true,
    rtt: (outResult.hops + returnResult.hops) * 3 + Math.floor(Math.random() * 4 + 1),
    hops: outResult.hops,
    trace: outResult.trace
  };
};

const tokenizeCommand = (cmd) => cmd.trim().split(/\s+/).filter(t => t.length > 0);

const findClosestCommand = (word, candidates) => {
  if (!word || candidates.length === 0) return null;
  let closest = null;
  let minDistance = 99;

  candidates.forEach(cand => {
    const dist = levenshtein(word.toLowerCase(), cand.toLowerCase());
    if (dist < minDistance && dist <= 3) {
      minDistance = dist;
      closest = cand;
    }
  });
  return closest;
};

const levenshtein = (a, b) => {
  const matrix = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[a.length][b.length];
};

const executeRouterOSCommand = (cmdStr, node, globalState) => {
  const config = JSON.parse(JSON.stringify(node.data.config)); // Deep clone
  const tokens = tokenizeCommand(cmdStr);
  let output = '';
  let error = null;

  if (tokens.length === 0) return { config, output, error };

  const getArg = (key) => {
    const found = tokens.find(t => t.startsWith(`${key}=`));
    return found ? found.split('=')[1]?.replace(/^["']|["']$/g, '') : null;
  };

  try {
    const rawCmd = cmdStr.trim();

    // 1. Help System (?)
    if (rawCmd.endsWith('?') || tokens.includes('?')) {
      output = `RouterOS v7 Syntax Context Help:\n`;
      output += `  /system identity set name=<name>       - Set device identity\n`;
      output += `  /interface print                       - List all hardware interfaces\n`;
      output += `  /interface set <name> disabled=no|yes   - Enable/Disable port\n`;
      output += `  /ip address add address=<ip/prefix> interface=<name>\n`;
      output += `  /ip address print                      - Show IP addresses\n`;
      output += `  /ip route add dst-address=<cidr> gateway=<ip>\n`;
      output += `  /ip route print                        - Show routing table\n`;
      output += `  /ip dhcp-server add interface=<name>   - Enable DHCP Server\n`;
      output += `  /ip dns set servers=<ip1,ip2>          - Configure DNS resolvers\n`;
      output += `  /tool ping <ip>                        - Send ICMP echo requests\n`;
      output += `  /export                                - Export running script\n`;
      return { config, output, error };
    }

    // 2. Ping Tool
    if (tokens[0] === 'ping' || tokens[0] === '/tool ping' || (tokens[0] === '/tool' && tokens[1] === 'ping')) {
      const target = tokens[tokens[0] === '/tool' ? 2 : 1];
      if (!target) throw new Error("expected target IP address\nSyntax: /tool ping <192.168.1.1>");

      const pingRes = simulatePing(node.id, target, globalState);
      if (pingRes.success) {
        output = `  SEQ HOST                                     SIZE TTL TIME  STATUS\n`;
        output += `    0 ${target.padEnd(40)} 56  64  ${pingRes.rtt}ms  ok\n`;
        output += `    1 ${target.padEnd(40)} 56  64  ${pingRes.rtt + 1}ms  ok\n`;
        output += `    sent=2 received=2 packet-loss=0% min-rtt=${pingRes.rtt}ms`;
      } else {
        output = `  SEQ HOST                                     SIZE TTL TIME  STATUS\n`;
        output += `    0 ${target.padEnd(40)} timeout (${pingRes.reason.toLowerCase()})\n`;
        output += `    sent=1 received=0 packet-loss=100%`;
      }
      return { config, output, error };
    }

    // 3. Script Export
    if (tokens[0] === 'export' || tokens[0] === '/export') {
      output = `# RouterOS v7.11 Script Export - Generated by MikroLab by KazuDev\n`;
      output += `/system identity set name="${config.identity}"\n`;
      config.interfaces.forEach(i => {
        if (i.disabled) output += `/interface set [ find name=${i.name} ] disabled=yes\n`;
        if (i.comment) output += `/interface set [ find name=${i.name} ] comment="${i.comment}"\n`;
      });
      config.ipAddresses.forEach(i => {
        output += `/ip address add address=${i.address} interface=${i.interface}\n`;
      });
      config.routes.forEach(r => {
        output += `/ip route add dst-address=${r.dstAddress} gateway=${r.gateway}\n`;
      });
      if (config.dns.servers.length > 0) {
        output += `/ip dns set servers=${config.dns.servers.join(',')}\n`;
      }
      return { config, output, error };
    }

    // Command route classification
    const fullCmd = tokens.join(' ').toLowerCase();

    // SYSTEM IDENTITY
    if (fullCmd.startsWith('/system identity') || fullCmd.startsWith('system identity')) {
      if (tokens.includes('set')) {
        const name = getArg('name');
        if (!name) throw new Error("syntax error: missing 'name' parameter (e.g. name=CoreRouter)");
        config.identity = name;
        output = `Identity updated to "${name}"`;
      } else {
        output = `name: "${config.identity}"`;
      }
      return { config, output, error };
    }

    // INTERFACE MANAGEMENT
    if (fullCmd.startsWith('/interface') || fullCmd.startsWith('interface')) {
      if (tokens.includes('print')) {
        output = `Flags: R - RUNNING; X - DISABLED\n #    NAME                   TYPE       ACTUAL-MAC         COMMENT\n`;
        config.interfaces.forEach((iface, idx) => {
          const flags = `${iface.running ? 'R' : ' '}${iface.disabled ? 'X' : ' '}`;
          output += ` ${idx} ${flags} ${iface.name.padEnd(22)} ether      ${iface.mac}  ${iface.comment || ''}\n`;
        });
      } else if (tokens.includes('set')) {
        const targetName = tokens[tokens.indexOf('set') + 1];
        const iface = config.interfaces.find(i => i.name === targetName);
        if (!iface) throw new Error(`interface '${targetName}' not found`);

        const disabledArg = getArg('disabled');
        const commentArg = getArg('comment');

        if (disabledArg !== null) iface.disabled = (disabledArg === 'yes');
        if (commentArg !== null) iface.comment = commentArg;
        output = `Interface '${targetName}' updated.`;
      } else {
        throw new Error("expected 'print' or 'set'");
      }
      return { config, output, error };
    }

    // IP ADDRESS MANAGEMENT
    if (fullCmd.startsWith('/ip address') || fullCmd.startsWith('ip address')) {
      if (tokens.includes('add')) {
        const address = getArg('address');
        const iface = getArg('interface');

        if (!address || !address.includes('/')) throw new Error("invalid address format! Example: address=192.168.10.1/24");
        if (!iface) throw new Error("missing interface parameter! Example: interface=ether1");

        const targetIface = config.interfaces.find(i => i.name === iface);
        if (!targetIface) throw new Error(`interface '${iface}' does not exist on this device`);

        config.ipAddresses.push({
          id: `ip-${Date.now()}`,
          address,
          network: getNetworkAddress(address),
          interface: iface,
          disabled: false
        });
        output = `IP address ${address} added to ${iface}`;
      } else if (tokens.includes('print')) {
        output = `Flags: X - DISABLED, D - DYNAMIC\n #   ADDRESS            NETWORK         INTERFACE\n`;
        config.ipAddresses.forEach((ip, idx) => {
          const flags = ip.disabled ? 'X' : ' ';
          output += ` ${idx} ${flags} ${ip.address.padEnd(18)} ${ip.network.padEnd(15)} ${ip.interface}\n`;
        });
        if (config.ipAddresses.length === 0) output += ` (no IP addresses configured)`;
      } else if (tokens.includes('remove')) {
        const num = parseInt(tokens[tokens.indexOf('remove') + 1], 10);
        if (isNaN(num) || !config.ipAddresses[num]) throw new Error("no such item index");
        config.ipAddresses.splice(num, 1);
        output = `IP Address index ${num} removed.`;
      } else {
        throw new Error("expected 'add', 'print', or 'remove'");
      }
      return { config, output, error };
    }

    // IP ROUTE MANAGEMENT
    if (fullCmd.startsWith('/ip route') || fullCmd.startsWith('ip route')) {
      if (tokens.includes('add')) {
        const dst = getArg('dst-address') || '0.0.0.0/0';
        const gw = getArg('gateway');
        if (!gw) throw new Error("missing 'gateway' parameter! Example: gateway=192.168.1.254");

        config.routes.push({
          id: `rt-${Date.now()}`,
          dstAddress: dst,
          gateway: gw,
          distance: 1,
          disabled: false
        });
        output = `Route to ${dst} via ${gw} added.`;
      } else if (tokens.includes('print')) {
        output = `Flags: A - ACTIVE, C - CONNECTED, S - STATIC, X - DISABLED\n #      DST-ADDRESS        GATEWAY         DISTANCE\n`;
        let idx = 0;
        config.ipAddresses.forEach(ip => {
          output += ` ${idx} ADC  ${(ip.network + '/' + parseCIDR(ip.address).mask).padEnd(18)} ${ip.interface.padEnd(15)} 0\n`;
          idx++;
        });
        config.routes.forEach(r => {
          output += ` ${idx} A S  ${r.dstAddress.padEnd(18)} ${r.gateway.padEnd(15)} 1\n`;
          idx++;
        });
      } else {
        throw new Error("expected 'add' or 'print'");
      }
      return { config, output, error };
    }

    // Unknown Command Error Assistant
    const validCommands = ['/system identity', '/interface', '/ip address', '/ip route', '/ip dns', '/tool ping', '/export'];
    const suggestion = findClosestCommand(tokens[0], validCommands);
    
    let errMessage = `Unknown command or syntax: '${tokens[0]}'\n`;
    errMessage += `      ${'^'.repeat(tokens[0].length)}\n`;
    if (suggestion) {
      errMessage += `Did you mean: ${suggestion} ?\n`;
    }
    errMessage += `Type '?' for available RouterOS v7 commands.`;
    throw new Error(errMessage);

  } catch (err) {
    error = err.message;
  }

  return { config, output, error };
};

const CLIHighlightInput = ({ value, onChange, onKeyDown, inputRef }) => {
  const renderTokens = () => {
    if (!value) return <span className="text-slate-500">Type RouterOS command...</span>;
    const parts = value.split(' ');
    return parts.map((part, idx) => {
      let colorClass = 'text-slate-100';
      if (part.startsWith('/') || idx === 0) colorClass = 'text-cyan-400 font-bold';
      else if (part.includes('=')) {
        const [k, v] = part.split('=');
        return (
          <span key={idx} className="mr-1.5">
            <span className="text-emerald-400">{k}=</span>
            <span className="text-amber-300">{v || ''}</span>
          </span>
        );
      } else if (part === '?') colorClass = 'text-yellow-400 font-bold';

      return <span key={idx} className={`${colorClass} mr-1.5`}>{part}</span>;
    });
  };

  return (
    <div className="relative flex-1 flex items-center font-mono">
      <div className="absolute inset-0 pointer-events-none whitespace-pre flex items-center text-sm">
        {renderTokens()}
      </div>
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
        className="w-full bg-transparent text-transparent caret-cyan-400 font-mono text-sm outline-none shadow-none z-10"
        spellCheck="false"
        autoComplete="off"
      />
    </div>
  );
};

const RouterOSTerminal = ({ node, globalState, updateNode, onClose }) => {
  const [input, setInput] = useState('');
  const [history, setHistory] = useState([
    { type: 'output', text: `  MikroLab RouterOS Terminal Engine v7.11\n  Type '?' for help or 'ping 8.8.8.8' to test connectivity.` }
  ]);
  const [cmdHistory, setCmdHistory] = useState([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [fontSize, setFontSize] = useState(14);
  const [theme, setTheme] = useState('routeros'); // 'routeros' | 'matrix' | 'dark'

  const endRef = useRef(null);
  const inputRef = useRef(null);
  const config = node.data.config;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!input.trim()) {
        setHistory(h => [...h, { type: 'prompt', text: `[${config.user.name}@${config.identity}] > ` }]);
        return;
      }

      setCmdHistory(h => [input, ...h]);
      setHistoryIdx(-1);

      const currentPrompt = `[${config.user.name}@${config.identity}] > ${input}`;
      const { config: newConf, output, error } = executeRouterOSCommand(input, node, globalState);

      if (JSON.stringify(newConf) !== JSON.stringify(config)) {
        updateNode(node.id, newConf);
      }

      setHistory(h => [
        ...h,
        { type: 'prompt', text: currentPrompt },
        ...(error ? [{ type: 'error', text: error }] : []),
        ...(output ? [{ type: 'output', text: output }] : [])
      ]);
      setInput('');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (historyIdx < cmdHistory.length - 1) {
        const nextIdx = historyIdx + 1;
        setHistoryIdx(nextIdx);
        setInput(cmdHistory[nextIdx]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx > 0) {
        const nextIdx = historyIdx - 1;
        setHistoryIdx(nextIdx);
        setInput(cmdHistory[nextIdx]);
      } else if (historyIdx === 0) {
        setHistoryIdx(-1);
        setInput('');
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      // Auto-complete suggestion stub
      if (input.startsWith('/i')) setInput('/interface ');
      else if (input.startsWith('/ip a')) setInput('/ip address ');
      else if (input.startsWith('/ip r')) setInput('/ip route ');
    }
  };

  const themeClasses = {
    routeros: 'bg-[#030712] text-slate-200 border-cyan-500/30',
    matrix: 'bg-black text-green-400 border-green-500/30',
    dark: 'bg-slate-950 text-slate-100 border-slate-700/50'
  }[theme];

  return (
    <div className={`w-[520px] h-full flex flex-col border-l shadow-2xl z-40 relative font-mono transition-colors ${themeClasses}`}>
      
      {/* Terminal Top Bar */}
      <div className="p-3 bg-slate-900/90 border-b border-white/10 flex justify-between items-center shrink-0">
        <div className="flex items-center gap-2">
          <Terminal size={18} className="text-cyan-400" />
          <span className="font-bold text-white text-sm">[{config.user.name}@{config.identity}]</span>
          <span className={`text-[10px] px-2 py-0.5 rounded uppercase font-bold ${config.powerState === 'on' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
            {config.powerState}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Font size toggle */}
          <button 
            onClick={() => setFontSize(s => s >= 18 ? 12 : s + 2)} 
            className="p-1 hover:bg-white/10 rounded text-xs text-slate-400 hover:text-white"
            title="Toggle Font Size"
          >
            {fontSize}px
          </button>
          
          {/* Theme switcher */}
          <button 
            onClick={() => setTheme(t => t === 'routeros' ? 'matrix' : t === 'matrix' ? 'dark' : 'routeros')} 
            className="p-1 hover:bg-white/10 rounded text-slate-400 hover:text-white"
            title="Switch Terminal Theme"
          >
            <Eye size={16} />
          </button>

          <button onClick={onClose} className="p-1 hover:bg-white/10 rounded text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Terminal Screen Container */}
      <div 
        className="flex-1 overflow-y-auto p-4 leading-relaxed relative cursor-text select-text"
        style={{ fontSize: `${fontSize}px` }}
        onClick={() => inputRef.current?.focus()}
      >
        {config.powerState !== 'on' ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-3">
            <Power size={32} className="animate-pulse text-red-400" />
            <p className="text-sm font-sans">Device is currently powered {config.powerState.toUpperCase()}</p>
            <p className="text-xs text-slate-600 font-sans">Turn power ON from WinBox or Control Panel to access RouterOS CLI.</p>
          </div>
        ) : (
          <>
            {history.map((line, idx) => (
              <div key={idx} className="whitespace-pre-wrap break-words mb-1">
                {line.type === 'prompt' && <span className="font-bold text-slate-100">{line.text}</span>}
                {line.type === 'output' && <span className="opacity-90">{line.text}</span>}
                {line.type === 'error' && <span className="text-red-400 font-semibold">{line.text}</span>}
              </div>
            ))}

            <div className="flex items-center mt-2">
              <span className="font-bold mr-2 text-cyan-400 whitespace-nowrap">
                [{config.user.name}@{config.identity}] &gt;
              </span>
              <CLIHighlightInput
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                inputRef={inputRef}
              />
            </div>
          </>
        )}
        <div ref={endRef} />
      </div>
    </div>
  );
};

const WinBoxGUI = ({ node, updateNode, globalState }) => {
  const [activeTab, setActiveTab] = useState('interfaces');
  const [newIp, setNewIp] = useState({ address: '', interface: 'ether1' });
  const [newRoute, setNewRoute] = useState({ dstAddress: '0.0.0.0/0', gateway: '' });
  const config = node.data.config;

  const handlePowerToggle = () => {
    const nextState = config.powerState === 'on' ? 'off' : 'on';
    updateNode(node.id, { ...config, powerState: nextState });
  };

  const handleAddIp = () => {
    if (!newIp.address.includes('/')) return;
    const updatedIps = [
      ...config.ipAddresses,
      {
        id: `ip-${Date.now()}`,
        address: newIp.address,
        network: getNetworkAddress(newIp.address),
        interface: newIp.interface,
        disabled: false
      }
    ];
    updateNode(node.id, { ...config, ipAddresses: updatedIps });
    setNewIp({ address: '', interface: 'ether1' });
  };

  const handleAddRoute = () => {
    if (!newRoute.gateway) return;
    const updatedRoutes = [
      ...config.routes,
      {
        id: `rt-${Date.now()}`,
        dstAddress: newRoute.dstAddress,
        gateway: newRoute.gateway,
        distance: 1,
        disabled: false
      }
    ];
    updateNode(node.id, { ...config, routes: updatedRoutes });
    setNewRoute({ dstAddress: '0.0.0.0/0', gateway: '' });
  };

  return (
    <div className="w-[480px] bg-[#0A0F1D] border-l border-white/10 flex flex-col h-full z-30 font-sans">
      
      {/* Header Bar */}
      <div className="p-4 bg-gradient-to-r from-cyan-950/60 to-slate-900 border-b border-white/10 flex justify-between items-center">
        <div>
          <h3 className="text-white font-bold text-base flex items-center gap-2">
            <Sliders size={18} className="text-cyan-400" /> WinBox v7.11 - {config.identity}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">RouterOS Configuration Panel</p>
        </div>

        <button 
          onClick={handlePowerToggle} 
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-md ${
            config.powerState === 'on' 
              ? 'bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30' 
              : 'bg-green-500/20 text-green-400 border border-green-500/30 hover:bg-green-500/30'
          }`}
        >
          <Power size={14} /> {config.powerState === 'on' ? 'Power OFF' : 'Power ON'}
        </button>
      </div>

      {/* Tabs Bar */}
      <div className="flex border-b border-white/10 bg-slate-950 px-2 pt-2 gap-1 overflow-x-auto text-xs font-medium">
        {['interfaces', 'addresses', 'routes', 'dns', 'system'].map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-3 py-2 rounded-t-lg transition-colors capitalize ${
              activeTab === tab ? 'bg-[#0A0F1D] text-cyan-400 border-t border-x border-cyan-500/30 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Tab Content Body */}
      <div className="flex-1 overflow-y-auto p-4 text-xs text-slate-300">
        
        {/* INTERFACES TAB */}
        {activeTab === 'interfaces' && (
          <div className="space-y-3">
            <h4 className="font-bold text-slate-200 text-sm mb-2">Interface List</h4>
            <div className="border border-white/10 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-900 text-slate-400 font-semibold border-b border-white/10">
                  <tr>
                    <th className="p-2">Status</th>
                    <th className="p-2">Name</th>
                    <th className="p-2">MAC Address</th>
                    <th className="p-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {config.interfaces.map(i => (
                    <tr key={i.name} className="hover:bg-white/5">
                      <td className="p-2">
                        <span className={`inline-block w-2 h-2 rounded-full ${!i.disabled ? 'bg-green-400 shadow-[0_0_6px_#4ADE80]' : 'bg-red-500'}`} />
                      </td>
                      <td className="p-2 font-mono font-bold text-slate-200">{i.name}</td>
                      <td className="p-2 font-mono text-slate-400">{i.mac}</td>
                      <td className="p-2">
                        <button
                          onClick={() => {
                            const updated = config.interfaces.map(item => item.name === i.name ? { ...item, disabled: !item.disabled } : item);
                            updateNode(node.id, { ...config, interfaces: updated });
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${i.disabled ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}
                        >
                          {i.disabled ? 'Enable' : 'Disable'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ADDRESSES TAB */}
        {activeTab === 'addresses' && (
          <div className="space-y-4">
            <div className="bg-slate-900/60 p-3 rounded-xl border border-white/10 space-y-2">
              <h5 className="font-bold text-slate-200">Add New IP Address</h5>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="192.168.88.1/24"
                  value={newIp.address}
                  onChange={(e) => setNewIp({ ...newIp, address: e.target.value })}
                  className="flex-1 bg-black/50 border border-white/10 rounded px-2 py-1 text-slate-100 font-mono text-xs outline-none focus:border-cyan-500"
                />
                <select
                  value={newIp.interface}
                  onChange={(e) => setNewIp({ ...newIp, interface: e.target.value })}
                  className="bg-black/50 border border-white/10 rounded px-2 py-1 text-slate-100 text-xs outline-none"
                >
                  {config.interfaces.map(i => <option key={i.name} value={i.name}>{i.name}</option>)}
                </select>
                <button onClick={handleAddIp} className="px-3 py-1 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded">
                  Add
                </button>
              </div>
            </div>

            <div className="border border-white/10 rounded-lg overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-900 text-slate-400 font-semibold border-b border-white/10">
                  <tr>
                    <th className="p-2">IP / CIDR</th>
                    <th className="p-2">Network</th>
                    <th className="p-2">Interface</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {config.ipAddresses.map((ip, idx) => (
                    <tr key={idx} className="hover:bg-white/5">
                      <td className="p-2 font-mono text-cyan-300 font-bold">{ip.address}</td>
                      <td className="p-2 font-mono text-slate-400">{ip.network}</td>
                      <td className="p-2 font-mono text-slate-200">{ip.interface}</td>
                    </tr>
                  ))}
                  {config.ipAddresses.length === 0 && (
                    <tr><td colSpan={3} className="p-4 text-center text-slate-500 italic">No IP addresses assigned</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ROUTES TAB */}
        {activeTab === 'routes' && (
          <div className="space-y-4">
            <div className="bg-slate-900/60 p-3 rounded-xl border border-white/10 space-y-2">
              <h5 className="font-bold text-slate-200">Add Static Route</h5>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Dst: 0.0.0.0/0"
                  value={newRoute.dstAddress}
                  onChange={(e) => setNewRoute({ ...newRoute, dstAddress: e.target.value })}
                  className="flex-1 bg-black/50 border border-white/10 rounded px-2 py-1 text-slate-100 font-mono text-xs outline-none"
                />
                <input
                  type="text"
                  placeholder="Gateway IP"
                  value={newRoute.gateway}
                  onChange={(e) => setNewRoute({ ...newRoute, gateway: e.target.value })}
                  className="flex-1 bg-black/50 border border-white/10 rounded px-2 py-1 text-slate-100 font-mono text-xs outline-none"
                />
                <button onClick={handleAddRoute} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded">
                  Add
                </button>
              </div>
            </div>

            <div className="border border-white/10 rounded-lg overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-900 text-slate-400 font-semibold border-b border-white/10">
                  <tr>
                    <th className="p-2">Dst Address</th>
                    <th className="p-2">Gateway</th>
                    <th className="p-2">Distance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono">
                  {config.ipAddresses.map((ip, idx) => (
                    <tr key={`c-${idx}`} className="hover:bg-white/5 opacity-80">
                      <td className="p-2 text-emerald-400">{getNetworkAddress(ip.address)}/{parseCIDR(ip.address).mask}</td>
                      <td className="p-2 text-slate-400">{ip.interface} (Connected)</td>
                      <td className="p-2">0</td>
                    </tr>
                  ))}
                  {config.routes.map((r, idx) => (
                    <tr key={`s-${idx}`} className="hover:bg-white/5">
                      <td className="p-2 text-cyan-300">{r.dstAddress}</td>
                      <td className="p-2 text-amber-300">{r.gateway}</td>
                      <td className="p-2">{r.distance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SYSTEM IDENTITY TAB */}
        {activeTab === 'system' && (
          <div className="space-y-4">
            <div className="bg-slate-900/60 p-4 rounded-xl border border-white/10 space-y-3">
              <h5 className="font-bold text-slate-200">System Identity</h5>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={config.identity}
                  onChange={(e) => updateNode(node.id, { ...config, identity: e.target.value })}
                  className="flex-1 bg-black/50 border border-white/10 rounded px-3 py-1.5 text-white font-mono text-xs outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div className="bg-slate-900/60 p-4 rounded-xl border border-white/10 space-y-3">
              <h5 className="font-bold text-slate-200">Administrator User</h5>
              <div className="space-y-2">
                <div>
                  <label className="text-[10px] text-slate-400">Username</label>
                  <input
                    type="text"
                    value={config.user.name}
                    onChange={(e) => updateNode(node.id, { ...config, user: { ...config.user, name: e.target.value } })}
                    className="w-full bg-black/50 border border-white/10 rounded px-3 py-1.5 text-white font-mono text-xs outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

const PatchCableModal = ({ sourceNode, targetNode, onConnect, onClose }) => {
  const [srcPort, setSrcPort] = useState(sourceNode.data.config.interfaces[0]?.name || 'ether1');
  const [tgtPort, setTgtPort] = useState(targetNode.data.config.interfaces[0]?.name || 'ether1');

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-[#0D1527] border border-cyan-500/30 rounded-2xl p-6 w-[440px] shadow-2xl space-y-5">
        <div className="flex justify-between items-center border-b border-white/10 pb-3">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Link2 className="text-green-400" size={20} /> Patch Physical Cable
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white"><X size={20} /></button>
        </div>

        <div className="space-y-4">
          <div className="bg-slate-900/80 p-3 rounded-xl border border-white/5 space-y-1">
            <p className="text-xs font-bold text-cyan-400">{sourceNode.data.config.identity}</p>
            <label className="text-[10px] text-slate-400">Source Interface Port:</label>
            <select 
              value={srcPort} 
              onChange={(e) => setSrcPort(e.target.value)}
              className="w-full bg-black/60 border border-white/10 rounded-lg p-2 text-xs text-white outline-none"
            >
              {sourceNode.data.config.interfaces.map(i => <option key={i.name} value={i.name}>{i.name} ({i.disabled ? 'Disabled' : 'UP'})</option>)}
            </select>
          </div>

          <div className="bg-slate-900/80 p-3 rounded-xl border border-white/5 space-y-1">
            <p className="text-xs font-bold text-purple-400">{targetNode.data.config.identity}</p>
            <label className="text-[10px] text-slate-400">Target Interface Port:</label>
            <select 
              value={tgtPort} 
              onChange={(e) => setTgtPort(e.target.value)}
              className="w-full bg-black/60 border border-white/10 rounded-lg p-2 text-xs text-white outline-none"
            >
              {targetNode.data.config.interfaces.map(i => <option key={i.name} value={i.name}>{i.name} ({i.disabled ? 'Disabled' : 'UP'})</option>)}
            </select>
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <button onClick={onClose} className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold">
            Cancel
          </button>
          <button 
            onClick={() => onConnect(srcPort, tgtPort)} 
            className="flex-1 py-2 bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-400 hover:to-emerald-500 text-white rounded-xl text-xs font-bold shadow-lg"
          >
            Connect Cable
          </button>
        </div>
      </div>
    </div>
  );
};

const TopologyNode = ({ node, isSelected, onSelect, edges, onConnectStart, isConnectingMode }) => {
  const device = DEVICE_TYPES[node.type.toUpperCase()] || DEVICE_TYPES.ROUTER;
  const Icon = device.icon;
  const config = node.data.config;

  const isPoweredOn = config.powerState === 'on';

  return (
    <div
      className={`absolute flex flex-col items-center justify-center p-3 rounded-2xl transition-all duration-200 
        ${device.bg} backdrop-blur-md border 
        ${isSelected ? 'border-cyan-400 shadow-[0_0_30px_rgba(0,229,255,0.4)] z-30 scale-105' : `${device.border} z-10`} 
        ${isConnectingMode ? 'cursor-crosshair ring-2 ring-green-400 animate-pulse' : 'cursor-grab active:cursor-grabbing'}`}
      style={{ left: node.position.x, top: node.position.y, width: 140, height: 120, transform: 'translate(-50%, -50%)' }}
      onMouseDown={(e) => { if (!isConnectingMode) onSelect(node.id, e); }}
      onClick={(e) => {
        e.stopPropagation();
        if (isConnectingMode) onConnectStart(node.id);
        else onSelect(node.id, e, true);
      }}
    >
      {/* Power Status LED */}
      <div className={`absolute top-2 right-2 w-2.5 h-2.5 rounded-full ${
        isPoweredOn ? 'bg-green-400 shadow-[0_0_8px_#4ADE80]' : 'bg-red-500 shadow-[0_0_8px_#EF4444]'
      }`} />

      <Icon size={40} className={`mb-1 ${device.color} ${isPoweredOn ? 'drop-shadow-[0_0_8px_rgba(255,255,255,0.3)]' : 'opacity-40'}`} strokeWidth={1.5} />
      
      <span className="text-xs font-bold text-slate-100 truncate w-full text-center">{config.identity}</span>
      
      <div className="flex flex-col w-full items-center mt-1">
        {config.ipAddresses?.length > 0 ? (
          <span className="text-[9px] font-mono text-cyan-300 truncate w-full text-center bg-black/60 px-1.5 py-0.5 rounded border border-cyan-500/20">
            {config.ipAddresses[0].address}
          </span>
        ) : (
          <span className="text-[9px] text-slate-500 italic">No IP Configured</span>
        )}
      </div>
    </div>
  );
};

const EdgeLine = ({ source, target, isSelected, edge }) => {
  const dx = target.position.x - source.position.x;
  const dy = target.position.y - source.position.y;
  const dist = Math.sqrt(dx * dx + dy * dy);

  if (dist < 80) return null;

  return (
    <g>
      <line
        x1={source.position.x} y1={source.position.y}
        x2={target.position.x} y2={target.position.y}
        stroke={isSelected ? "#00E5FF" : "#10B981"}
        strokeWidth={isSelected ? 4 : 2}
        strokeOpacity={0.8}
        className="transition-all duration-300"
      />
      {/* Port badges */}
      <text 
        x={source.position.x + dx * 0.25} 
        y={source.position.y + dy * 0.25} 
        fill="#A7F3D0" 
        fontSize="10" 
        fontFamily="monospace"
        className="select-none bg-black/80 px-1 rounded"
      >
        {edge.sourcePort}
      </text>
      <text 
        x={source.position.x + dx * 0.75} 
        y={source.position.y + dy * 0.75} 
        fill="#A7F3D0" 
        fontSize="10" 
        fontFamily="monospace"
        className="select-none bg-black/80 px-1 rounded"
      >
        {edge.targetPort}
      </text>
    </g>
  );
};

export default function App() {
  // Global Topology State
  const [nodes, setNodes] = useState([
    { 
      id: 'node-1', 
      type: 'router', 
      position: { x: window.innerWidth / 2 - 220, y: window.innerHeight / 2 - 50 }, 
      data: { config: createDefaultConfig('router', 'node-1') } 
    },
    { 
      id: 'node-2', 
      type: 'pc', 
      position: { x: window.innerWidth / 2 + 180, y: window.innerHeight / 2 - 50 }, 
      data: { config: createDefaultConfig('pc', 'node-2') } 
    }
  ]);
  const [edges, setEdges] = useState([]);

  // Active UI Controls
  const [selectedId, setSelectedId] = useState(null);
  const [draggingNode, setDraggingNode] = useState(null);
  const [connectSource, setConnectSource] = useState(null);
  const [patchModalTarget, setPatchModalTarget] = useState(null);
  const [panelMode, setPanelMode] = useState('terminal'); // 'terminal' | 'winbox'

  const canvasRef = useRef(null);

  // Dragging Handlers
  const handleNodeMouseDown = (id, e, isClick = false) => {
    if (connectSource) return;
    if (!isClick) {
      const node = nodes.find(n => n.id === id);
      const rect = canvasRef.current.getBoundingClientRect();
      setDraggingNode({ id, offsetX: e.clientX - rect.left - node.position.x, offsetY: e.clientY - rect.top - node.position.y });
    }
    setSelectedId(id);
  };

  const handleMouseMove = useCallback((e) => {
    if (!draggingNode || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left - draggingNode.offsetX;
    const y = e.clientY - rect.top - draggingNode.offsetY;
    setNodes(prev => prev.map(n => n.id === draggingNode.id ? { ...n, position: { x, y } } : n));
  }, [draggingNode]);

  const handleMouseUp = useCallback(() => setDraggingNode(null), []);

  useEffect(() => {
    if (draggingNode) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [draggingNode, handleMouseMove, handleMouseUp]);

  // Topology Mutators
  const addNode = (type) => {
    const id = `node-${Date.now()}`;
    const newNode = {
      id,
      type,
      position: { x: window.innerWidth / 2 + (Math.random() * 80 - 40), y: window.innerHeight / 2 + (Math.random() * 80 - 40) },
      data: { config: createDefaultConfig(type, id) }
    };
    setNodes(prev => [...prev, newNode]);
    setSelectedId(id);
  };

  const updateNodeConfig = (id, newConfig) => {
    if (id === null) { setSelectedId(null); return; }
    setNodes(prev => prev.map(n => n.id === id ? { ...n, data: { config: newConfig } } : n));
  };

  const handleConnectStart = (targetId) => {
    if (!connectSource) {
      setConnectSource(targetId);
    } else {
      if (connectSource !== targetId) {
        setPatchModalTarget(targetId);
      } else {
        setConnectSource(null);
      }
    }
  };

  const finalizeCablePatch = (sourcePort, targetPort) => {
    if (!connectSource || !patchModalTarget) return;
    setEdges(prev => [
      ...prev,
      {
        id: `edge-${Date.now()}`,
        sourceId: connectSource,
        targetId: patchModalTarget,
        sourcePort,
        targetPort
      }
    ]);
    setConnectSource(null);
    setPatchModalTarget(null);
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    setNodes(prev => prev.filter(n => n.id !== selectedId));
    setEdges(prev => prev.filter(e => e.sourceId !== selectedId && e.targetId !== selectedId));
    setSelectedId(null);
  };

  // Preset Lab Loader
  const loadPresetLab = () => {
    const r1Id = `node-r1`;
    const pc1Id = `node-pc1`;

    const r1 = {
      id: r1Id,
      type: 'router',
      position: { x: window.innerWidth / 2 - 180, y: window.innerHeight / 2 },
      data: {
        config: {
          ...createDefaultConfig('router', r1Id),
          identity: 'Main-Router',
          ipAddresses: [
            { id: 'ip-1', address: '192.168.88.1/24', network: '192.168.88.0', interface: 'ether1', disabled: false }
          ]
        }
      }
    };

    const pc1 = {
      id: pc1Id,
      type: 'pc',
      position: { x: window.innerWidth / 2 + 180, y: window.innerHeight / 2 },
      data: {
        config: {
          ...createDefaultConfig('pc', pc1Id),
          identity: 'PC-Client',
          ipAddresses: [
            { id: 'ip-2', address: '192.168.88.10/24', network: '192.168.88.0', interface: 'ether1', disabled: false }
          ],
          routes: [
            { id: 'rt-1', dstAddress: '0.0.0.0/0', gateway: '192.168.88.1', distance: 1, disabled: false }
          ]
        }
      }
    };

    setNodes([r1, pc1]);
    setEdges([{ id: 'edge-preset', sourceId: r1Id, targetId: pc1Id, sourcePort: 'ether1', targetPort: 'ether1' }]);
    setSelectedId(r1Id);
  };

  const selectedNode = nodes.find(n => n.id === selectedId);

  return (
    <div className="flex h-screen w-full bg-[#050811] font-sans text-slate-300 overflow-hidden select-none">
      
      {/* Sidebar Tool Palette */}
      <div className="w-20 bg-[#0A101D]/90 backdrop-blur-xl border-r border-white/5 flex flex-col items-center py-6 gap-6 z-20 shadow-2xl">
        <div className="w-12 h-12 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-2xl flex items-center justify-center text-white shadow-[0_0_20px_rgba(0,229,255,0.4)]">
          <Activity size={26} strokeWidth={2.5} />
        </div>

        <div className="flex flex-col gap-2.5 w-full px-2.5 mt-2 border-t border-white/5 pt-5">
          <p className="text-[9px] text-center text-slate-500 font-bold tracking-widest uppercase">Devices</p>
          {Object.values(DEVICE_TYPES).map((device) => (
            <button
              key={device.id}
              onClick={() => addNode(device.id)}
              className="w-full aspect-square rounded-xl flex flex-col items-center justify-center gap-1 hover:bg-white/10 transition-all group border border-transparent hover:border-white/10"
              title={`Add ${device.name}`}
            >
              <device.icon size={22} className={`${device.color} opacity-80 group-hover:opacity-100 group-hover:scale-110 transition-transform`} strokeWidth={1.5} />
              <span className="text-[8px] font-medium text-slate-400 group-hover:text-slate-200">{device.name.split(' ')[0]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Interactive Topology Area */}
      <div className="flex-1 flex flex-col relative">
        
        {/* Top Navigation Bar */}
        <div className="h-16 border-b border-white/5 bg-[#0A101D]/80 backdrop-blur-md flex items-center justify-between px-8 z-20">
          <div className="flex items-center gap-4">
            <h1 className="text-xl font-bold text-white tracking-wide flex items-center gap-2">
              MikroLab <span className="text-cyan-400 font-light">by KazuDev</span>
            </h1>
            <span className="px-3 py-1 rounded-full text-[10px] font-bold bg-green-500/10 text-green-400 border border-green-500/20 flex items-center gap-1.5 uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span> RouterOS v7 Engine
            </span>
          </div>

          <div className="flex gap-3">
            <button onClick={loadPresetLab} className="flex items-center gap-2 text-xs font-bold text-cyan-400 hover:text-white px-3 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 transition-colors">
              <BookOpen size={14} /> Load Preset Lab
            </button>
            <button onClick={() => setNodes([])} className="flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-white px-3 py-1.5 rounded-lg hover:bg-white/5 transition-colors">
              <RotateCcw size={14} /> Clear Topology
            </button>
          </div>
        </div>

        {/* Interactive Canvas Grid */}
        <div
          ref={canvasRef}
          className="flex-1 relative overflow-hidden"
          onMouseDown={(e) => { if (e.target === canvasRef.current || e.target.tagName === 'svg') setSelectedId(null); }}
          style={{
            backgroundImage: `radial-gradient(circle, rgba(0, 229, 255, 0.08) 1.5px, transparent 1.5px)`,
            backgroundSize: '36px 36px'
          }}
        >
          {/* Cable Connection Lines */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none z-0">
            {edges.map(edge => {
              const src = nodes.find(n => n.id === edge.sourceId);
              const tgt = nodes.find(n => n.id === edge.targetId);
              if (!src || !tgt) return null;
              return <EdgeLine key={edge.id} source={src} target={tgt} isSelected={selectedId === edge.sourceId || selectedId === edge.targetId} edge={edge} />;
            })}
          </svg>

          {/* Device Nodes */}
          {nodes.map(node => (
            <TopologyNode
              key={node.id}
              node={node}
              isSelected={selectedId === node.id}
              onSelect={handleNodeMouseDown}
              edges={edges}
              isConnectingMode={connectSource !== null && connectSource !== node.id}
              onConnectStart={handleConnectStart}
            />
          ))}

          {/* Floating Context Control Bar */}
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-[#0A101D]/90 backdrop-blur-xl border border-white/10 p-2 rounded-2xl flex items-center gap-3 shadow-2xl z-30">
            {connectSource ? (
              <div className="flex items-center gap-3 px-5 py-1.5 text-xs text-green-400 font-medium">
                <Link2 size={16} className="animate-pulse" />
                Select target device to patch cable...
                <button onClick={() => setConnectSource(null)} className="ml-3 p-1 rounded-md hover:bg-white/10 text-slate-400 hover:text-white">
                  <X size={16} />
                </button>
              </div>
            ) : selectedNode ? (
              <>
                <div className="flex bg-black/40 p-1 rounded-xl border border-white/5">
                  <button
                    onClick={() => setPanelMode('terminal')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                      panelMode === 'terminal' ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' : 'text-slate-400'
                    }`}
                  >
                    <Terminal size={14} /> CLI Terminal
                  </button>
                  <button
                    onClick={() => setPanelMode('winbox')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                      panelMode === 'winbox' ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' : 'text-slate-400'
                    }`}
                  >
                    <Sliders size={14} /> WinBox GUI
                  </button>
                </div>

                <div className="w-px h-6 bg-white/10 mx-1" />

                <button
                  onClick={() => handleConnectStart(selectedId)}
                  className="px-4 py-1.5 rounded-xl flex items-center gap-1.5 text-xs font-bold bg-green-500/20 hover:bg-green-500/30 text-green-400 border border-green-500/30 transition-colors"
                >
                  <Link2 size={14} /> Patch Cable
                </button>

                <button
                  onClick={deleteSelected}
                  className="px-3 py-1.5 rounded-xl flex items-center gap-1.5 text-xs font-bold text-red-400 hover:bg-red-500/20 transition-colors"
                >
                  <Trash2 size={14} /> Delete
                </button>
              </>
            ) : (
              <div className="px-5 py-1.5 text-xs text-slate-500 font-medium flex items-center gap-2">
                <HelpCircle size={14} /> Select a device to configure RouterOS or patch cables
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Slide-out Terminal or WinBox Panel */}
      {selectedNode && (
        panelMode === 'terminal' ? (
          <RouterOSTerminal
            node={selectedNode}
            globalState={{ nodes, edges }}
            updateNode={updateNodeConfig}
            onClose={() => setSelectedId(null)}
          />
        ) : (
          <WinBoxGUI
            node={selectedNode}
            updateNode={updateNodeConfig}
            globalState={{ nodes, edges }}
          />
        )
      )}

      {/* Patch Cable Interface Selector Modal */}
      {patchModalTarget && (
        <PatchCableModal
          sourceNode={nodes.find(n => n.id === connectSource)}
          targetNode={nodes.find(n => n.id === patchModalTarget)}
          onConnect={finalizeCablePatch}
          onClose={() => { setConnectSource(null); setPatchModalTarget(null); }}
        />
      )}
    </div>
  );
}