import { publicUrl, assertPublicDns, readLimited } from './utilities.js';

export class DiscoveryError extends Error {}

// Only fixed, read-only MCP discovery messages. Never forward browser headers.
export async function discoverTools(input, fetcher = fetch) {
  const url = publicUrl(input);
  if (url.protocol !== 'https:' || url.port || !/^\/(?:[\w.-]+\/)*mcp\/?$/.test(url.pathname) || /[?#]/.test(input)) {
    throw new DiscoveryError('Use a public HTTPS endpoint ending in /mcp without parameters, or paste JSON.');
  }
  await assertPublicDns(url.hostname, fetcher);
  const signal = AbortSignal.timeout(9000);
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  async function send(method, id, params) {
    const response = await fetcher(url.href, {
      redirect: 'manual', method: 'POST', headers: { ...headers }, signal,
      body: JSON.stringify({ jsonrpc: '2.0', method, id, params })
    });
    if (!response.ok || !id || !/^application\/json\s*(;|$)/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel();
      if ([401, 403].includes(response.status)) throw new DiscoveryError('Authentication required. Use your own client and paste JSON.');
      if (!id && response.status === 202) return;
      throw new DiscoveryError('Unsupported response, redirect or stream. Paste tools/list JSON instead.');
    }
    let data;
    try { data = JSON.parse(await readLimited(response, 262144)); } catch { throw new DiscoveryError('Invalid or oversized MCP response. Paste JSON instead.'); }
    if (data?.jsonrpc !== '2.0' || data.id !== id || !data.result || data.error) throw new DiscoveryError('MCP discovery failed. Paste JSON instead.');
    if (id === 1) {
      const session = response.headers.get('mcp-session-id');
      if (session) {
        if (!/^[!-~]{1,256}$/.test(session)) throw new DiscoveryError('Unsupported MCP session. Paste JSON instead.');
        headers['mcp-session-id'] = session;
      }
    }
    return data.result;
  }
  const init = await send('initialize', 1, {
    protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'valoire-tools', version: '1' }
  });
  if (!['2025-06-18', '2025-03-26'].includes(init.protocolVersion) || !init.capabilities?.tools) {
    throw new DiscoveryError('Unsupported MCP version or missing tools capability. Paste JSON instead.');
  }
  headers['mcp-protocol-version'] = init.protocolVersion;
  await send('notifications/initialized');
  const result = await send('tools/list', 2, {});
  if (!Array.isArray(result.tools)) throw new DiscoveryError('Missing tools array. Paste JSON instead.');
  return { tools: result.tools, nextCursor: Boolean(result.nextCursor) };
}
