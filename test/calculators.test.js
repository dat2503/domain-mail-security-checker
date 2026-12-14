import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../src/index.js';
import { analyze, contextCost, compare, readNumber } from '../src/calculations.js';
import { discoverTools } from '../src/discovery.js';

const tool = { name: 'lookup', inputSchema: { type: 'object' } };
const large = { ...tool, name: '</script><img src=x>', description: 'café', title: 'Example' };
const tools = [tool, large];
test('compact UTF-8 sizes, ranking, pagination and common tools/list shapes', () => {
  for (const data of [tools, {tools}, {result: {tools}}, {result: tools}]) {
    const r = analyze(JSON.stringify(data, null, 4));
    assert.equal(r.count, 2);
    assert.equal(r.size, Buffer.byteLength(JSON.stringify(tools)));
    assert.equal(r.tokens, Math.ceil(r.size/4));
    assert.equal(r.schema, 34);
    assert.equal(r.rows[0].name, large.name);
    assert.equal(r.rows[0].descriptions, 5);
    assert.equal(r.rows[0].annotations, 1);
  }
  assert.equal(analyze(JSON.stringify({result:{tools, nextCursor:'more'}})).partial, true);
  assert.equal(analyze('[]').count, 0);
});

test('malformed, duplicate, oversized and deeply nested input fails safely', () => {
  for (const raw of ['no', 'null', '{}', '{"tools":[null]}', '💡'.repeat(70000), '[{"name":"a","inputSchema":{"type":"object","min":1e999}}]']) {
    assert.throws(() => analyze(raw));
  }
  for (const data of [[tool,tool], [{...tool,description:2}], [{name:'abc'}], [{...tool,inputSchema:{type:'object',required:'x'}}],
    [{...tool,nested:Array.from({length:60}).reduce(x=>[x],0)}], Array(501).fill(tool)]) {
    assert.throws(() => analyze(JSON.stringify(data)));
  }
});

test('numeric boundaries and measured token scenarios', () => {
  const input = { min:'0',max:'1000000',step:'1',labels:[{textContent:'Runs'}] };
  for (const value of ['','-1','1.5','1e999','NaN','1000001']) assert.throws(()=>readNumber({...input,value}));
  assert.equal(readNumber({...input,value:'1000000'}),1000000);
  assert.deepEqual(contextCost(1000,1000,5,3),[{total:1e6,cost:3},{total:5e6,cost:15}]);
  assert.equal(contextCost(1000000,1000000,1000,10000)[1].cost,1e13);
});

const v = { runs:2500, modules:8, weight:1, fee:9, allowance:10000, premium:25, margin:25, hours:2, rate:30,
  uptime:100, hourly:0.01786, cap:12, backup:3, ram:1, ramPrice:0.00000386, cpu:0.1, cpuPrice:0.00000772,
  volume:3, volumePrice:0.00000006, egress:5, egressPrice:0.05, base:5, included:5 };
test('Make allowance, premium, labor, capped compute, metered usage and break-even', () => {
  const r = compare(v);
  assert.equal(r.credits,20000);
  assert.equal(r.make,20.25);
  assert.equal(r.upper*12,310.5);
  assert.equal(r.hosts[0].total,75);
  assert.equal(r.hosts[0].upper,90);
  assert.equal(r.hosts[1].compute.toFixed(2),'12.72');
  for (const h of r.hosts) assert.ok(Math.abs(compare({...v,runs:h.threshold}).make - h.total)<1e-8);
  const idle = compare({...v,runs:0,uptime:0,hours:0});
  assert.equal(idle.make,9);
  assert.deepEqual(idle.hosts.map(h=>h.total),[3,8]);
  assert.equal(compare({...v,uptime:50}).hosts[0].compute,360*v.hourly);
  assert.equal(compare({...v,fee:0}).hosts[1].threshold,null);
  assert.equal(compare({...v,uptime:0,volume:100}).hosts[1].compute.toFixed(2),'15.80');
});

function mock(post, address='93.184.215.14') {
  return async (target, options) => {
    const url = new URL(target);
    if (url.hostname === 'cloudflare-dns.com') return Response.json({Status:0, Answer:url.searchParams.get('type')==='A'?[{type:1,data:address}]:[]});
    assert.equal(options.redirect,'manual');
    assert.equal(options.method,'POST');
    assert.equal(options.headers.authorization,undefined);
    return post(JSON.parse(options.body),options.headers);
  };
}
const endpoint = 'https://server.example.org/mcp';
test('MCP handshake sends session to same endpoint and returns first page only', async () => {
  const methods = [];
  const result = await discoverTools(endpoint,mock(({method,id},headers)=>{
    methods.push(method);
    if (id === 1) return Response.json({jsonrpc:'2.0',id,result:{protocolVersion:'2025-06-18',capabilities:{tools:{}}}}, {headers:{'mcp-session-id':'abc'}});
    assert.equal(headers['mcp-session-id'],'abc');
    assert.equal(headers['mcp-protocol-version'],'2025-06-18');
    return id ? Response.json({jsonrpc:'2.0',id,result:{tools,nextCursor:'private'}}) : new Response(null,{status:202});
  }));
  assert.deepEqual(methods,['initialize','notifications/initialized','tools/list']);
  assert.deepEqual(result,{tools,nextCursor:true});
});

test('reject private DNS, credentials, redirects, authentication, streams and oversized responses', async () => {
  let calls = 0;
  const blocked = mock(()=>{ calls++; },'10.0.0.1');
  for (const url of [endpoint,'http://server.example.org/mcp',endpoint+'?key=x','https://localhost/mcp','https://user:pw@host.org/mcp','https://127.0.0.1/mcp','https://tools.valoire.studio/mcp']) {
    await assert.rejects(discoverTools(url,blocked));
  }
  assert.equal(calls,0);
  for (const response of [new Response(null,{status:302}),new Response(null,{status:401}),new Response('',{headers:{'content-type':'text/event-stream'}}),Response.json('a'.repeat(262145))]) {
    await assert.rejects(discoverTools(endpoint,mock(()=>response)),/paste/i);
  }
});

test('calculator URLs, metadata, all navigation, discovery, robots and import boundaries', async () => {
  const base = 'https://tools.valoire.studio';
  const request = (path,opts) => handler.fetch(new Request(base+path,opts));
  const paths = ['/make-vs-n8n-calculator','/mcp-token-calculator'];
  for (const path of [...paths,'/','/website-security-audit','/url-to-markdown','/github-repo-health','/llms.txt','/sitemap.xml']) {
    const res = await request(path);
    assert.equal(res.status,200);
    const html = await res.text();
    for (const target of paths) assert.ok(html.includes(target));
    if (paths.includes(path)) {
      assert.ok(html.includes('rel="canonical" href="'+base+path+'"'));
      assert.ok(html.includes('property="og:url" content="'+base+path+'"'));
      assert.equal(JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1]).url,base+path);
      assert.doesNotMatch(html,/<script src|innerHTML/);
      assert.match(res.headers.get('content-security-policy'),/connect-src 'self'/);
    }
  }
  assert.equal(await (await request('/robots.txt')).text(),'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: '+base+'/sitemap.xml\n');
  const opts = {method:'POST',body:'{}',headers:{'content-type':'application/json'}};
  assert.equal((await request('/api/mcp-tools',opts)).status,403);
  opts.headers.origin = base;
  assert.equal((await request('/api/mcp-tools',opts)).status,400);
});
