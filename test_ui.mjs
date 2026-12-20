import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('./internal/plugin/web/app.js', import.meta.url), 'utf8');
const base = '/v0/management/plugins/cpa-plugin-set-proxies';
const initial = () => ({configured:true, management_key_set:true, auto_interval_minutes:0, excludes:['saved.json'], phase:'idle', stage:'', done:0, total:0, summary:{pending:0}, rows:[], results:[]});
const ready = () => ({...initial(), phase:'ready', plan_id:'plan-1', summary:{pending:5}, rows:[{name:'a.json', current_endpoint:'old:80', proposed_endpoint:'new:80', action:'assign', reason:'needs live proxy'}]});
const pageURL = 'https://cpa.example/v0/resource/plugins/cpa-plugin-set-proxies/ui';
const bridgeContext = (overrides = {}) => ({
  version:1,
  mode:'full-web',
  pluginId:'cpa-plugin-set-proxies',
  managementBase:'/v31415/api/v2/cpamp/v8/management',
  pluginConfigUrl:'/v31415/api/v2/cpamp/v8/management/config/plugins/configs/cpa-plugin-set-proxies',
  pluginRouteBase:'/v31415/api/v2/cpamp/v8/management/plugin-routes/cpa-plugin-set-proxies',
  runtimeGeneration:101,
  artifactSha256:'a'.repeat(64),
  headers:{'X-CPA-Plugin-Generation':'101', 'X-CPA-Plugin-SHA256':'a'.repeat(64)},
  managementRoutes:[
    {method:'GET', path:base + '/state'},
    {method:'POST', path:base + '/settings'},
    {method:'POST', path:base + '/scan'},
    {method:'POST', path:base + '/apply'},
    {method:'POST', path:base + '/cancel'},
  ],
  credentials:'omit',
  capabilities:['config', 'plugin-routes', 'host-request'],
  bridgeRevision:1,
  ...overrides,
});
function browserGlobals(location = pageURL) {
  const posted = [];
  const parent = {
    postMessage(data, targetOrigin) { posted.push({data, targetOrigin}); },
  };
  const globals = {URL, location:new URL(location), parent};
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) Object.defineProperty(globals, name, {get() { throw new Error('Browser storage accessed: ' + name); }});
  globals.fetch = () => { throw new Error('Direct fetch must not be called'); };
  globals.window = globals;
  return {globals, parent, posted};
}
function readBridge(setup, location = pageURL) {
  const {globals, parent} = browserGlobals(location);
  const context = vm.createContext(globals);
  const vmWindow = vm.runInContext('window', context);
  setup?.(globals, parent, vmWindow);
  const start = source.indexOf("const pluginID = 'cpa-plugin-set-proxies';");
  assert.notEqual(start, -1);
  vm.runInContext(source.slice(start, source.indexOf('\nconst cpampHost', start)), context);
  const bridge = vm.runInContext('readHostBridge()', context);
  return bridge ? {id:bridge.id} : null;
}
function harness({context:initialBridgeContext = null, location = pageURL} = {}) {
  const elements = new Map(), requests = [], timers = new Map(), intervals = new Map(), events = new Map();
  const {globals, parent, posted} = browserGlobals(location);
  let nextTimer = 0, nextElement = 0;
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value:'', checked:false, disabled:false, hidden:false, textContent:'', children:[], open:false, attributes:new Map(),
      getAttribute(name) { return this.attributes.get(name) ?? null; },
      setAttribute(name, value) { this.attributes.set(name, String(value)); },
      addEventListener(name, handler) { this[name] = handler; },
      replaceChildren(...children) { this.children = children; },
      append(child) { this.children.push(child); },
      showModal() { this.open = true; },
      close() { this.open = false; },
      focus() { this.focused = true; },
    });
    return elements.get(id);
  };
  const h = {element, requests, timers, intervals, posted, parent, state:initial(), status:200, postStatus:202, error:'Invalid JSON', bridgeContext:initialBridgeContext};
  const reply = async (path, options) => {
    requests.push({path, ...options});
    if (h.reply) return h.reply(path, options);
    const status = options.method === 'GET' ? h.status : h.postStatus;
    return {status, data:status >= 400 ? {error:h.error} : options.method === 'GET' ? structuredClone(h.state) : undefined};
  };
  let vmWindow;
  const makeFacade = () => ({
    version:1,
    getBridgeContext(callerWin) {
      assert.equal(callerWin, vmWindow);
      return h.bridgeContext;
    },
    async request(callerWin, req) {
      assert.equal(callerWin, vmWindow);
      assert.equal(req.target, 'route');
      assert.equal(req.timeoutMs, 30000);
      if (req.method === 'GET') {
        assert.equal(req.headers, undefined);
        assert.equal(req.body, undefined);
      } else {
        assert.deepEqual(JSON.parse(JSON.stringify(req.headers)), {'Content-Type':'application/json'});
        assert.equal(typeof req.body, 'string');
      }
      const res = await reply(req.path, {method:req.method, body:req.body, headers:req.headers, req});
      return {
        ok:res.status >= 200 && res.status < 300,
        status:res.status,
        statusText:'',
        etag:null,
        contentType:res.data === undefined ? null : 'application/json',
        headers:{},
        body:res.data === undefined ? '' : typeof res.data === 'string' ? res.data : JSON.stringify(res.data),
        errorCode:null,
      };
    },
  });
  if (initialBridgeContext) parent.__CPAMP_PLUGIN_HOST__ = makeFacade();
  Object.assign(globals, {
    document:{getElementById:element, createElement:() => element('created-' + ++nextElement)},
    setTimeout:(fn, delay) => { const id = ++nextTimer; fn.delay = delay; timers.set(id, fn); return id; },
    clearTimeout:id => timers.delete(id),
    setInterval:(fn, delay) => { const id = ++nextTimer; intervals.set(id, {fn, delay}); return id; },
    clearInterval:id => intervals.delete(id),
    addEventListener:(name, handler) => {
      if (!events.has(name)) events.set(name, []);
      events.get(name).push(handler);
    },
  });
  Object.defineProperty(globals.document, 'cookie', {get() { throw new Error('Cookies read'); }, set() { throw new Error('Cookies written'); }});
  globals.window = globals;
  h.context = vm.createContext(globals);
  vmWindow = vm.runInContext('window', h.context);
  h.ready = vm.runInContext(source, h.context);
  h.fireEvent = async (name, event = {}) => {
    for (const handler of events.get(name) || []) await handler(event);
  };
  h.postHostContext = async (bridge = h.bridgeContext, overrides = {}) => {
    await h.fireEvent('message', {
      origin:globals.location.origin,
      source:parent,
      data:{type:'cpamp:plugin-host-context', version:1, bridge},
      ...overrides,
    });
  };
  h.checkBridge = async () => {
    assert.equal(intervals.size, 1);
    for (const {fn, delay} of intervals.values()) { assert.equal(delay, 1000); await fn(); }
  };
  h.connect = async (nextContext = bridgeContext(), facade = makeFacade()) => {
    h.bridgeContext = nextContext;
    parent.__CPAMP_PLUGIN_HOST__ = facade;
    await h.postHostContext(nextContext);
  };
  h.detach = async () => {
    h.bridgeContext = null;
    delete parent.__CPAMP_PLUGIN_HOST__;
    await h.postHostContext(null);
  };
  h.tick = async () => {
    assert.equal(timers.size, 1);
    const [id, fn] = timers.entries().next().value;
    timers.delete(id); await fn();
  };
  return h;
}
function hostRequests(h) {
  for (const request of h.requests) {
    assert.ok(request.path.startsWith(base + '/'));
    assert.equal(request.headers?.Authorization, undefined, 'plugin never handles authentication headers');
    assert.ok(['GET', 'POST'].includes(request.method));
  }
}

test('host connection replaces plugin login, loads excludes once and preserves drafts', async () => {
  const h = harness(), $ = h.element;
  assert.equal(h.requests.length, 0, 'public page never obtains access by itself');
  assert.equal($('scan').disabled, true);
  assert.match($('status').textContent, /CPA.*管理面板/);
  await h.connect();
  assert.equal($('excludes').value, 'saved.json');
  $('excludes').value = 'draft.json';
  await $('refresh').onclick();
  assert.equal($('excludes').value, 'draft.json');
  assert.equal($('scan').disabled, false);
  assert.ok(!$('status').textContent.endsWith(' · '));
  hostRequests(h);
});

test('save posts settings and excludes, blank preserves URL, explicit clear, success clears secret input', async () => {
  const h = harness(), $ = h.element;
  await h.connect();
  $('url').value = 'https://example.com/secret';
  $('excludes').value = ' a.json \n\n b.json\r\n';
  await $('save').onclick();
  let post = h.requests.find(r => r.path.endsWith('/settings'));
  assert.deepEqual(JSON.parse(post.body), {webshare_url:'https://example.com/secret', excludes:['a.json', 'b.json'], clear_webshare_url:false, auto_interval_minutes:0});
  assert.equal($('url').value, '');
  assert.equal($('excludes').value, ' a.json \n\n b.json\r\n');
  await $('save').onclick();
  post = h.requests.filter(r => r.path.endsWith('/settings')).at(-1);
  assert.equal(JSON.parse(post.body).webshare_url, '');
  await $('clearURL').onclick();
  post = h.requests.filter(r => r.path.endsWith('/settings')).at(-1);
  assert.equal(JSON.parse(post.body).clear_webshare_url, true);
  $('url').value = 'keep-on-error'; h.postStatus = 400;
  await $('save').onclick();
  assert.equal($('url').value, 'keep-on-error');
  assert.match($('status').textContent, /请求无效/);
  hostRequests(h);
});

test('scan requires saved URL, sends only empty plugin request, disables settings and polls without overwriting drafts', async () => {
  const h = harness(), $ = h.element;
  h.state.configured = false; await h.connect();
  await $('scan').onclick();
  assert.equal(h.requests.filter(r => r.method === 'POST').length, 0);
  h.state.configured = true; await $('refresh').onclick();
  $('excludes').value = 'unsaved.json'; $('url').value = 'unsaved-secret';
  h.state.phase = 'scanning'; h.state.stage = 'probe';
  await $('scan').onclick();
  const scan = h.requests.find(r => r.path.endsWith('/scan'));
  assert.deepEqual(JSON.parse(scan.body), {});
  for (const id of ['url', 'excludes', 'save', 'clearURL', 'scan', 'apply']) assert.equal($(id).disabled, true, id);
  await h.tick();
  assert.equal($('excludes').value, 'unsaved.json');
  assert.equal($('url').value, 'unsaved-secret');
  h.state = ready(); await h.tick();
  assert.equal(h.timers.size, 0);
  assert.equal($('apply').disabled, false);
  assert.equal($('rows').children[0].className, 'assign');
  assert.equal($('empty').hidden, true);
  hostRequests(h);
});

test('apply polls backend results including unknown and unprocessed; browser never downloads or PATCHes credentials', async () => {
  const h = harness(), $ = h.element;
  h.state = {...ready(), probes:[
    {endpoint:'proxy:1080', alive:false, checked:true, duration_ms:15000, attempts:3, category:'timeout'},
    {endpoint:'other:1080', alive:false, checked:false, duration_ms:0, attempts:0, category:''},
  ]};
  await h.connect();
  assert.equal($('filterAssign').getAttribute('aria-pressed'), 'true');
  assert.match($('probeStats').textContent, /已检测 1 \/ 2 · 可用 0 · 失败 1/);
  assert.equal($('probeRows').children[0].children[4].textContent, '连接超时');
  assert.equal($('probeRows').children[1].children[1].textContent, '未完成');
  $('search').value = 'missing'; $('search').oninput();
  assert.equal($('rows').children.length, 0);
  assert.equal($('apply').textContent, '应用变更 · 5');
  $('apply').onclick(); assert.equal($('confirm').open, true);
  assert.match($('confirmDescription').textContent, /更新 5 个凭证.*完整计划.*不受当前筛选影响/);
  $('emptyReset').onclick();
  assert.equal($('search').value, '');
  assert.equal($('rows').children.length, 1);
  h.state.phase = 'applying'; h.state.stage = 'write';
  await $('confirmYes').onclick();
  const apply = h.requests.find(r => r.path.endsWith('/apply'));
  assert.deepEqual(JSON.parse(apply.body), {plan_id:'plan-1'});
  assert.equal($('apply').disabled, true);
  assert.equal(h.timers.size, 1);
  h.state.results = [{name:'a.json', status:'success'}, {name:'b.json', status:'conflict'}, {name:'c.json', status:'failed'}, {name:'d.json', status:'unknown', message:'untrusted detail'}];
  await h.tick();
  assert.match($('counts').textContent, /已处理 4 · 成功 1 · 冲突 1 · 失败 1 · 不确定 1 · 未处理 1/);
  assert.equal($('results').children.length, 4);
  assert.doesNotMatch($('results').children[3].textContent, /untrusted/);
  h.state.phase = 'completed'; await h.tick();
  assert.equal(h.timers.size, 0);
  assert.equal($('apply').disabled, true);
  assert.ok(h.requests.every(r => /\/(state|apply)$/.test(r.path)));
  hostRequests(h);
});

test('apply eligibility is owned by backend state, not a consumed-plan browser guard', async () => {
  const h = harness(), $ = h.element;
  h.state = ready(); h.state.summary.pending = 0; await h.connect();
  assert.equal($('apply').disabled, true);
  h.state.summary.pending = 1; h.state.plan_id = ''; await $('refresh').onclick();
  assert.equal($('apply').disabled, true);
  h.state.plan_id = 'plan-1'; await $('refresh').onclick();
  await $('confirmYes').onclick();
  assert.equal($('apply').disabled, false, 'unchanged ready state remains authoritative');
});

test('explicit cancellation calls backend and polls cancelling state; host disconnect never cancels', async () => {
  const h = harness(), $ = h.element;
  h.state = {...ready(), phase:'applying'}; await h.connect();
  h.state.phase = 'cancelling'; await $('cancel').onclick();
  assert.deepEqual(JSON.parse(h.requests.find(r => r.path.endsWith('/cancel')).body), {});
  assert.equal($('cancel').disabled, true);
  assert.equal(h.timers.size, 1);
  h.state.phase = 'cancelled'; await h.tick();
  assert.equal(h.timers.size, 0);
  const cancels = h.requests.filter(r => r.path.endsWith('/cancel')).length;
  await h.detach();
  assert.equal(h.requests.filter(r => r.path.endsWith('/cancel')).length, cancels);
});

for (const mode of ['detach', '401', '403']) test(`${mode} clears UI, stops polling and never cancels backend task`, async () => {
  const h = harness(), $ = h.element;
  h.state = {...ready(), phase:'applying', results:[{name:'a.json', status:'success'}]};
  await h.connect();
  $('url').value = 'private-url'; $('managementKey').value = 'private-password';
  if (mode === 'detach') await h.detach();
  else { h.status = Number(mode); await h.tick(); }
  for (const id of ['url', 'excludes', 'managementKey']) assert.equal($(id).value, '');
  for (const id of ['rows', 'results']) assert.equal($(id).children.length, 0);
  assert.equal($('summary').textContent, '');
  assert.equal($('scan').disabled, true);
  assert.equal(h.timers.size, 0);
  assert.equal(vm.runInContext('host', h.context), null);
  const before = h.requests.length;
  await $('refresh').onclick();
  assert.equal(h.requests.length, before + (mode === 'detach' ? 0 : 1), 'refresh may reconnect to the existing bridge');
  assert.equal(h.requests.some(r => r.path.endsWith('/cancel')), false);
  h.status = 200;
  await h.connect();
  assert.equal(h.timers.size, 1, 'reconnecting resumes watching the backend task');
});

test('host disconnect during a state request cannot restore data or restart polling', async () => {
  const h = harness(), $ = h.element;
  await h.connect();
  let release;
  h.reply = () => new Promise(resolve => { release = resolve; });
  const pending = $('refresh').onclick();
  await h.detach();
  release({status:200, data:{...ready(), phase:'applying'}});
  await pending;
  assert.equal($('rows').children.length, 0);
  assert.equal($('scan').disabled, true);
  assert.equal(h.timers.size, 0);
});

test('errors never expose raw server text or secrets', async () => {
  const h = harness(), $ = h.element;
  await h.connect();
  h.reply = async () => ({status:500, data:{error:'private-key'}});
  await $('scan').onclick();
  assert.match($('status').textContent, /HTTP 500/);
  assert.doesNotMatch($('status').textContent, /private/);
  h.state = {...initial(), phase:'failed', error:'private-url'};
  h.reply = null; await $('refresh').onclick();
  assert.doesNotMatch($('status').textContent, /private/);
});

test('static UI has labelled dialog and controls, no CSP meta or obsolete embedded runner', () => {
  const html = readFileSync(new URL('./internal/plugin/web/index.html', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('./internal/plugin/ui.go', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /Content-Security-Policy|\/\*LOGIC\*\//);
  assert.doesNotMatch(ui, /logic\.js|LOGIC/);
  assert.doesNotMatch(source, /\.(?:setItem|removeItem|clear)\s*\(|\b(localStorage|sessionStorage|indexedDB)\b|document\.cookie|beforeunload|pagehide|\bfetch\s*\(/);
  assert.equal(existsSync(new URL('./internal/plugin/web/logic.js', import.meta.url)), false);
  assert.doesNotMatch(html, /id="(?:login|loginButton|logout|syncKey)"/);
  assert.doesNotMatch(source, /CPA Manager Plus|同步密钥|cli-proxy-auth/);
  assert.match(html, /label for="managementKey"/);
  assert.match(html, /id="managementKey" type="password" autocomplete="new-password"/);
  assert.match(source, /__CPAMP_PLUGIN_HOST__/);
  assert.match(html, /aria-labelledby="confirmTitle"/);
  assert.match(html, /关闭页面或退出不会中止任务/);
});

test('ready plan can be cancelled and cancel immediately explains a pending stop', async () => {
  const h = harness(), $ = h.element;
  h.state = ready(); await h.connect();
  assert.equal($('cancel').disabled, false);
  let release;
  h.reply = (path) => {
    assert.equal(path, base + '/cancel');
    return new Promise(resolve => { release = resolve; });
  };
  const stopping = $('cancel').onclick();
  assert.equal($('status').textContent, '正在停止，等待当前操作结束；已写入不会回滚');
  assert.equal($('cancel').disabled, true);
  assert.equal($('apply').disabled, true);
  assert.equal($('save').disabled, true);
  assert.equal(h.timers.size, 0);
  h.reply = null; h.state = {...initial(), phase:'cancelled', plan_id:''};
  release({status:200});
  await stopping;
  assert.equal($('status').textContent, '已取消');
  assert.equal($('cancel').disabled, true);
  assert.equal(h.requests.filter(r => r.path.endsWith('/cancel')).length, 1);
});

test('completed checks without replacements show a concise count while other states retain statistics', async () => {
  const h = harness(), $ = h.element;
  h.state = {...initial(), phase:'completed'};
  await h.connect();
  assert.equal($('resultPanel').hidden, false);
  assert.equal($('counts').textContent, '本轮无需替换代理');
  h.state.summary.pending = 1;
  await $('refresh').onclick();
  assert.equal($('counts').textContent, '已处理 0 · 成功 0 · 冲突 0 · 失败 0 · 不确定 0 · 未处理 1');
  h.state.summary.pending = 0;
  h.state.results = [{name:'a.json', status:'success'}];
  await $('refresh').onclick();
  assert.equal($('counts').textContent, '已处理 1 · 成功 1 · 冲突 0 · 失败 0 · 不确定 0 · 未处理 0');
  h.state.results = []; h.state.phase = 'applying';
  await $('refresh').onclick();
  assert.equal($('counts').textContent, '已处理 0 · 成功 0 · 冲突 0 · 失败 0 · 不确定 0 · 未处理 0');
});

test('ready with no pending changes explicitly says no changes and cannot apply an empty plan', async () => {
  const h = harness(), $ = h.element;
  h.state = {...ready(), plan_id:'', stage:'complete', summary:{pending:0}};
  await h.connect();
  assert.equal($('status').textContent, '无需变更 · 处理完成');
  assert.equal($('apply').disabled, true);
  assert.equal($('cancel').disabled, true);
  const before = h.requests.length;
  await $('confirmYes').onclick();
  assert.equal(h.requests.length, before);
  h.state = {...initial(), phase:'completed', stage:'complete'};
  await $('refresh').onclick();
  assert.equal($('status').textContent, '已完成 · 处理完成');
});

test('409 distinguishes a running task from an unavailable or expired plan', async () => {
  const h = harness(), $ = h.element;
  await h.connect(); h.postStatus = 409;
  h.error = 'Task already running'; await $('scan').onclick();
  assert.equal($('status').textContent, '已有任务正在运行，请等待完成或取消任务。');
  h.error = 'Plan unavailable or expired'; await $('scan').onclick();
  assert.equal($('status').textContent, '计划不可用或已过期，请重新扫描。');
});

test('state errors distinguish download, no live proxies, credential listing and read failures without duplicate failure labels', async () => {
  const h = harness(), $ = h.element;
  await h.connect();
  const failures = [
    ['Proxy download plan not found', '下载服务返回 HTTP 404：找不到链接指定的 Webshare 套餐（Plan not found）。请在当前套餐重新生成下载链接并保存。'],
    ['Proxy download HTTP 404', '代理下载服务返回 HTTP 404，未获得代理列表。'],
    ['Proxy download HTTP 403', '代理下载服务返回 HTTP 403，未获得代理列表。'],
    ['Proxy download HTTP 429', '代理下载服务返回 HTTP 429，未获得代理列表。'],
    ['Proxy download HTTP 503', '代理下载服务返回 HTTP 503，未获得代理列表。'],
    ['Proxy list empty', '下载成功，但下载服务返回了空代理列表。'],
    ['Proxy list format invalid', '下载成功，但内容中没有有效的 host:port:username:password 格式代理。'],
    ['Proxy download request invalid', '无法创建代理下载请求，请检查已保存的链接。'],
    ['Proxy download DNS failed', '服务器无法解析下载服务域名，请检查服务器 DNS。'],
    ['Proxy download TLS failed', '服务器无法验证下载服务的 TLS 证书，请检查服务器证书环境。'],
    ['Proxy download timed out', '服务器下载代理超时，请检查服务器到下载服务的连接。'],
    ['Proxy download network failed', '服务器下载代理时连接或读取失败，请检查服务器网络。'],
    ['Proxy download exceeds size limit', '下载内容超过 16 MiB 限制，已拒绝处理。'],
    ['No live proxies', '没有可用代理，请检查代理状态后重新扫描。'],
    ['Credential listing failed', '无法获取凭证列表，请重新扫描。'],
    ['Credential read failed', '无法读取凭证，请检查后重新扫描。'],
    ['Invalid credential listing', '凭证列表格式无效，请检查后重新扫描。'],
    ['Credential physical path changed', '凭证文件路径已变更，请重新扫描。'],
    ['Ambiguous credential filename', '凭证文件名存在歧义，请检查同名文件。'],
    ['Unable to create plan', '无法创建计划，请重新扫描。'],
    ['CPA management authentication failed', 'CPA 管理密码无效，请在设置中更换。'],
  ];
  for (const [error, expected] of failures) {
    h.state = {...initial(), phase:'failed', error};
    await $('refresh').onclick();
    assert.equal($('status').textContent, '任务失败 · ' + expected);
  }
  h.state = {...initial(), phase:'idle', error:''}; await $('refresh').onclick();
  assert.equal($('status').textContent, '空闲');
});

test('result details distinguish reads, changed files, changed proxies, auth failures and rejected writes', async () => {
  const h = harness(), $ = h.element;
  const results = [
    ['failed', 'Credential read failed', '无法读取凭证'],
    ['conflict', 'Credential file changed; scan again', '凭证文件已变更'],
    ['conflict', 'Proxy setting changed; scan again', '代理设置已变更'],
    ['failed', 'CPA management authentication failed', 'CPA 管理密码无效'],
    ['failed', 'CPA update rejected', 'CPA 拒绝更新凭证'],
    ['failed', 'CPA management rate limit reached', '速率限制'],
    ['failed', 'CPA management redirect refused', '已拒绝跟随'],
    ['failed', 'Invalid CPA listener configuration', 'CPA 监听配置无效'],
    ['unknown', 'Write result uncertain; scan again', '请复核并重新扫描'],
    ['success', 'Updated', '代理已更新'],
    ['unknown', 'private-url', '结果不确定，请复核'],
  ];
  h.state = {...initial(), phase:'completed', results:results.map(([status, message], i) => ({name:i + '.json', status, message}))};
  await h.connect();
  for (const [i, [, , expected]] of results.entries()) assert.ok($('results').children[i].textContent.includes(expected));
  assert.equal($('results').children.at(-1).textContent, '10.json：结果不确定，请复核');
  assert.doesNotMatch($('results').children.map(li => li.textContent).join(' '), /private-url/);
});

test('unknown or malformed errors use only HTTP or state/status fallback, including inherited object keys', async () => {
  const h = harness(), $ = h.element;
  await h.connect();
  for (const error of ['private-key https://private-url', 'Proxy download HTTP 404 https://private-url', 'Proxy download HTTP 999', 'Proxy download HTTP 40', 'constructor', '__proto__', {secret:'private-key'}, null]) {
    h.postStatus = 409; h.error = error;
    await $('scan').onclick();
    assert.equal($('status').textContent, '请求失败（HTTP 409），请刷新状态。');
    h.state = {...initial(), phase:'failed', error, results:[{name:'a.json', status:'failed', message:error}]};
    await $('refresh').onclick();
    assert.equal($('status').textContent, error ? '任务失败 · 请检查配置或重新扫描。' : '任务失败');
    assert.equal($('results').children[0].textContent, 'a.json：失败');
  }
  h.reply = async () => ({status:502, data:'private-parser-error'});
  await $('scan').onclick();
  assert.equal($('status').textContent, '请求失败（HTTP 502），请刷新状态。');
});

test('settings, progress, apply controls and results appear only in the relevant state', async () => {
  const h = harness(), $ = h.element;
  h.state = {...initial(), configured:false};
  await h.connect();
  assert.equal($('settings').open, true, 'first setup expands automatically');
  assert.equal($('apply').hidden, true);
  assert.equal($('cancel').hidden, true);
  assert.equal($('resultPanel').hidden, true);
  assert.equal($('progress').hidden, true);
  h.state.configured = true;
  await $('save').onclick();
  assert.equal($('settings').open, false, 'saved settings collapse');
  $('settings').open = true;
  $('url').value = 'draft';
  h.state.phase = 'scanning';
  await $('refresh').onclick();
  assert.equal($('settings').open, true, 'polling does not change disclosure state');
  assert.equal($('url').value, 'draft');
  assert.equal($('progress').hidden, false);
  assert.equal($('cancel').hidden, false);
  h.state = ready();
  await $('refresh').onclick();
  assert.equal($('apply').hidden, false);
  assert.equal($('resultPanel').hidden, true);
  assert.equal($('progress').hidden, true);
  h.state.phase = 'applying';
  await $('refresh').onclick();
  assert.equal($('resultPanel').hidden, false);
  await h.detach();
  assert.equal($('settings').open, false);
  assert.equal($('resultPanel').hidden, true);
  assert.equal($('progress').hidden, true);
  assert.equal($('apply').hidden, true);
  assert.equal($('refresh').hidden, false, 'refresh remains available to reconnect');
});

test('theme syncs from host html, same-origin parent (including explicit light without data-theme), and standalone media fallback', async () => {
  const css = readFileSync(new URL('./internal/plugin/web/style.css', import.meta.url), 'utf8');
  assert.match(css, /#cpa-set-proxies/);
  assert.doesNotMatch(css, /(^|\})\s*(:root|body|main|section|h1|h2|p|label|button|input)\s*\{/);

  const h = harness(), root = h.element('cpa-set-proxies');
  const syncTheme = vm.runInContext('syncTheme', h.context);
  let systemDark = true;
  h.context.window.matchMedia = () => ({matches:systemDark});
  h.context.document.body = {children:[root, {tagName:'SCRIPT'}]};
  root.parentElement = h.context.document.body;
  assert.equal(syncTheme(), 'dark', 'standalone follows system dark');
  systemDark = false;
  assert.equal(syncTheme(), 'light', 'standalone follows system light');

  systemDark = true;
  const parentDocEl = {'data-theme':'', getAttribute(k) { return this[k]; }};
  h.context.window.parent = {
    document:{documentElement:parentDocEl, body:{}},
    getComputedStyle:() => ({getPropertyValue:k => k === '--bg-primary' ? '#f0eee8' : ''}),
  };
  const props = new Map();
  root.style = {setProperty:(k, v) => props.set(k, v), removeProperty:k => props.delete(k)};
  assert.equal(syncTheme(), 'light', 'same-origin parent without data-theme is explicit light even when OS is dark');
  assert.equal(root.getAttribute('data-theme'), 'light');
  assert.equal(props.get('--bg-primary'), '#f0eee8');

  parentDocEl['data-theme'] = 'dark';
  assert.equal(syncTheme(), 'dark', 'same-origin parent dark theme');
  parentDocEl['data-theme'] = 'white';
  assert.equal(syncTheme(), 'light', 'same-origin parent white theme maps to light');

  h.context.document.documentElement = {
    'data-cpamp-plugin-host':'dark',
    'data-theme':'dark',
    getAttribute(k) { return this[k]; },
  };
  assert.equal(syncTheme(), 'dark', 'cpamp bridge dark theme');
  assert.equal(props.size, 0, 'cpamp bridge relies on injected stylesheet rather than inline style copies');

  h.context.document.documentElement['data-cpamp-plugin-host'] = 'light';
  h.context.document.documentElement['data-theme'] = 'white';
  await h.fireEvent('message', {
    origin:h.context.window.location.origin,
    source:h.context.window.parent,
    data:{type:'cpamp:plugin-theme', version:1, theme:'light'},
  });
  assert.equal(root.getAttribute('data-theme'), 'light', 'cpamp:plugin-theme postMessage triggers theme sync');
});


test('missing password opens settings; saving it preserves unrelated drafts and clears its input', async () => {
  const h = harness(), $ = h.element;
  h.state = {...ready(), management_key_set:false};
  await h.connect();
  assert.equal($('settings').open, true);
  assert.equal($('keyStatus').textContent, '未设置');
  assert.equal($('keyEditor').hidden, false);
  assert.equal($('cancelKey').hidden, true);
  assert.equal($('apply').disabled, true);
  $('url').value = 'draft-url'; $('excludes').value = 'draft.json';
  await $('saveKey').onclick();
  assert.equal(h.requests.filter(r => r.method === 'POST').length, 0);
  $('managementKey').value = ' new-cpa-secret ';
  h.state = initial();
  await $('saveKey').onclick();
  const request = h.requests.find(r => r.method === 'POST');
  assert.equal(request.path, base + '/settings');
  assert.deepEqual(JSON.parse(request.body), {management_key:'new-cpa-secret'});
  assert.equal($('url').value, 'draft-url');
  assert.equal($('excludes').value, 'draft.json');
  assert.equal($('managementKey').value, '');
  assert.equal($('keyEditor').hidden, true);
  assert.equal($('keyStatus').textContent, '已设置');
  h.state.phase = 'scanning'; await $('refresh').onclick();
  const before = h.requests.length;
  await $('editKey').onclick();
  await $('saveKey').onclick();
  assert.equal(h.requests.length, before, 'password changes are disabled during a task');
});

test('saved password stays hidden and is never sent by ordinary settings updates', async () => {
  const h = harness(), $ = h.element;
  await h.connect();
  assert.equal($('settings').open, false);
  assert.equal($('keyEditor').hidden, true);
  assert.equal($('managementKey').value, '');
  assert.equal($('editKey').textContent, '更换密码');
  $('editKey').onclick();
  assert.equal($('keyEditor').hidden, false);
  assert.equal($('managementKey').focused, true);
  $('managementKey').value = 'discarded-secret';
  $('cancelKey').onclick();
  assert.equal($('managementKey').value, '');
  assert.equal($('keyEditor').hidden, true);
  await $('save').onclick();
  const body = JSON.parse(h.requests.find(r => r.method === 'POST').body);
  assert.equal(Object.hasOwn(body, 'management_key'), false);
});

test('first setup saves the password with settings and clears both secret fields', async () => {
  const h = harness(), $ = h.element;
  h.state = {...initial(), configured:false, management_key_set:false};
  await h.connect();
  $('managementKey').value = 'new-cpa-secret';
  $('url').value = 'https://example.com/private';
  h.state = initial();
  await $('save').onclick();
  const body = JSON.parse(h.requests.find(r => r.method === 'POST').body);
  assert.equal(body.management_key, 'new-cpa-secret');
  assert.equal(body.webshare_url, 'https://example.com/private');
  assert.equal($('managementKey').value, '');
  assert.equal($('url').value, '');
  assert.equal($('keyEditor').hidden, true);
  assert.equal($('settings').open, false);
});

test('invalid password stays editable without resetting the panel connection or drafts', async () => {
  const h = harness(), $ = h.element;
  await h.connect();
  $('editKey').onclick();
  $('managementKey').value = 'wrong-password';
  $('url').value = 'url-draft'; $('excludes').value = 'draft.json';
  h.postStatus = 422; h.error = 'CPA management authentication failed';
  await $('saveKey').onclick();
  assert.match($('status').textContent, /管理密码无效/);
  assert.equal($('managementKey').value, 'wrong-password');
  assert.equal($('url').value, 'url-draft');
  assert.equal($('excludes').value, 'draft.json');
  assert.equal($('keyEditor').hidden, false);
  assert.equal($('saveKey').disabled, false);
  assert.equal($('scan').disabled, false);
  assert.equal(vm.runInContext('authenticated', h.context), true);
  h.postStatus = 502; h.error = 'Unable to verify CPA management password';
  await $('saveKey').onclick();
  assert.match($('status').textContent, /暂时无法验证管理密码/);
  assert.equal($('managementKey').value, 'wrong-password');
});

test('clearing the URL never submits an unfinished password change', async () => {
  const h = harness(), $ = h.element;
  await h.connect();
  $('editKey').onclick();
  $('managementKey').value = 'unfinished-secret';
  await $('clearURL').onclick();
  const body = JSON.parse(h.requests.find(r => r.method === 'POST').body);
  assert.equal(body.clear_webshare_url, true);
  assert.equal(Object.hasOwn(body, 'management_key'), false);
  assert.equal($('managementKey').value, 'unfinished-secret');
});

test('no bridge or unsupported bridge never grants access and a later host-context message can connect', async () => {
  const h = harness(), $ = h.element;
  assert.deepEqual(JSON.parse(JSON.stringify(h.posted)), [{data:{type:'cpamp:plugin-ready', version:1}, targetOrigin:'https://cpa.example'}]);
  await h.connect(bridgeContext(), {version:2, getBridgeContext:() => bridgeContext(), request:() => { throw new Error('unsupported bridge called'); }});
  assert.equal(h.requests.length, 0);
  assert.equal($('scan').disabled, true);
  await h.connect(bridgeContext({pluginRouteBase:null, capabilities:['config', 'host-request']}));
  assert.equal(h.requests.length, 0);
  assert.equal($('scan').disabled, true);
  await h.connect();
  assert.equal($('scan').disabled, false);
  await h.connect(bridgeContext(), {version:1, getBridgeContext:() => bridgeContext()});
  assert.equal($('scan').disabled, true);
});

test('initial network failure can retry through the host and never shows raw client errors', async () => {
  const h = harness(), $ = h.element;
  h.reply = async () => { throw new Error('private-key private-url'); };
  await h.connect();
  assert.match($('status').textContent, /网络请求失败/);
  assert.doesNotMatch($('status').textContent, /private/);
  assert.equal($('refresh').disabled, false);
  h.reply = null;
  await $('refresh').onclick();
  assert.equal($('excludes').value, 'saved.json');
  assert.equal($('scan').disabled, false);
});

test('stale POST completion cannot clear drafts from a replacement host', async () => {
  const h = harness(), $ = h.element;
  await h.connect();
  let release;
  h.reply = (path, options) => options.method === 'POST'
    ? new Promise(resolve => { release = resolve; })
    : Promise.resolve({status:200, data:initial()});
  const pending = $('save').onclick();
  await h.detach();
  await h.connect();
  $('url').value = 'new-host-draft'; $('managementKey').value = 'new-host-password';
  release({status:200});
  await pending;
  assert.equal($('url').value, 'new-host-draft');
  assert.equal($('managementKey').value, 'new-host-password');
  assert.equal($('scan').disabled, false);
});

test('malformed state data fails safely and a valid retry restores the UI', async () => {
  const h = harness(), $ = h.element;
  h.reply = async () => ({status:200, data:'private-response'});
  await h.connect();
  assert.equal($('status').textContent, '服务器返回格式无效，请刷新状态。');
  assert.equal($('scan').disabled, true);
  h.reply = null;
  await $('refresh').onclick();
  assert.equal($('scan').disabled, false);
});

test('readHostBridge validates CPAMP v2 facade and context strictly', () => {
  const valid = readBridge((g, p, vmWin) => {
    p.__CPAMP_PLUGIN_HOST__ = {version:1, getBridgeContext:w => (w === vmWin ? bridgeContext() : null), request:async () => ({})};
  });
  assert.ok(valid?.id);

  const invalidCases = [
    (g, p, vmWin) => { g.parent = vmWin; },
    () => {},
    (g, p) => { p.__CPAMP_PLUGIN_HOST__ = {version:2, getBridgeContext:() => bridgeContext(), request:async () => ({})}; },
    (g, p) => { p.__CPAMP_PLUGIN_HOST__ = {version:1, getBridgeContext:() => null, request:async () => ({})}; },
    (g, p) => { p.__CPAMP_PLUGIN_HOST__ = {version:1, getBridgeContext:() => bridgeContext({version:2}), request:async () => ({})}; },
    (g, p) => { p.__CPAMP_PLUGIN_HOST__ = {version:1, getBridgeContext:() => bridgeContext({pluginId:'other-plugin'}), request:async () => ({})}; },
    (g, p) => { p.__CPAMP_PLUGIN_HOST__ = {version:1, getBridgeContext:() => bridgeContext({pluginRouteBase:null}), request:async () => ({})}; },
    (g, p) => { p.__CPAMP_PLUGIN_HOST__ = {version:1, getBridgeContext:() => bridgeContext({capabilities:['config']}), request:async () => ({})}; },
    (g, p) => { p.__CPAMP_PLUGIN_HOST__ = {version:1, getBridgeContext:() => bridgeContext({capabilities:['config', 'plugin-routes']}), request:async () => ({})}; },
    (g) => { Object.defineProperty(g, 'parent', {get() { throw new Error('cross-origin'); }}); },
  ];
  for (const setup of invalidCases) assert.equal(readBridge(setup), null);
});

test('bridge connection auto-connects on load, never touches storage or fetch, and keeps server password independent', async () => {
  const h = harness({context:bridgeContext()}), $ = h.element;
  await h.ready;
  assert.equal($('scan').disabled, false);
  assert.equal($('excludes').value, 'saved.json');
  assert.equal($('managementKey').value, '', 'host connection never fills server password input');
  assert.equal(h.requests.filter(r => r.method === 'POST').length, 0);
  h.state.phase = 'scanning';
  await $('scan').onclick();
  const scan = h.requests.find(r => r.path.endsWith('/scan'));
  assert.deepEqual(JSON.parse(scan.body), {});
  assert.equal(h.timers.size, 1);
  assert.equal(h.intervals.size, 1, 'bridge watcher is separate from job polling');
  h.state = ready(); await h.tick();
  $('apply').onclick();
  await $('confirmYes').onclick();
  await $('cancel').onclick();
  hostRequests(h);
});

for (const event of ['message', 'focus', 'interval']) test(`${event} detects host revocation, clears sensitive UI and never cancels backend work`, async () => {
  const h = harness({context:bridgeContext()}), $ = h.element;
  await h.ready;
  h.state = {...ready(), phase:'applying', results:[{name:'a.json', status:'success'}]};
  await $('refresh').onclick();
  $('url').value = 'private-url'; $('managementKey').value = 'private-password';
  h.bridgeContext = null;
  if (event === 'interval') await h.checkBridge();
  else if (event === 'focus') await h.fireEvent('focus');
  else await h.postHostContext(null);
  for (const id of ['url', 'managementKey', 'excludes']) assert.equal($(id).value, '');
  for (const id of ['rows', 'results']) assert.equal($(id).children.length, 0);
  assert.equal($('summary').textContent, '');
  assert.equal($('scan').disabled, true);
  assert.equal(h.timers.size, 0);
  assert.equal(h.requests.some(r => r.path.endsWith('/cancel')), false);
  const count = h.requests.length;
  await h.checkBridge();
  assert.equal(h.requests.length, count, 'unchanged revocation does not retry');
  h.bridgeContext = bridgeContext({bridgeRevision:2});
  await h.checkBridge();
  assert.equal($('scan').disabled, true, 'backend is still applying');
  assert.equal(h.timers.size, 1, 'reconnection resumes watching existing backend job');
  hostRequests(h);
});

test('foreign-origin or wrong-source postMessages are ignored', async () => {
  const h = harness({context:bridgeContext()}), $ = h.element;
  await h.ready;
  $('url').value = 'draft';
  h.bridgeContext = null;
  await h.postHostContext(null, {origin:'https://evil.example'});
  await h.postHostContext(null, {source:{}});
  await h.postHostContext(null, {data:{type:'cpamp:plugin-host-context', version:2, bridge:null}});
  assert.equal($('url').value, 'draft');
  assert.equal($('scan').disabled, false);
});

for (const method of ['GET', 'POST']) for (const change of ['revoked', 'revision', 'generation']) test(`${method} discards stale response after bridge ${change} without relying on events`, async () => {
  const h = harness({context:bridgeContext()}), $ = h.element;
  await h.ready;
  let release;
  h.reply = () => new Promise(resolve => { release = resolve; });
  $('url').value = 'old-session-draft';
  const pending = method === 'GET' ? $('refresh').onclick() : $('save').onclick();
  assert.equal(typeof release, 'function');
  h.bridgeContext = change === 'revoked' ? null : change === 'revision' ? bridgeContext({bridgeRevision:2}) : bridgeContext({runtimeGeneration:202});
  release({status:200, data:{...ready(), phase:'applying'}});
  await pending;
  assert.equal($('scan').disabled, true);
  assert.equal($('rows').children.length, 0);
  assert.equal($('url').value, '');
  assert.equal(h.timers.size, 0);
  assert.equal(h.requests.some(r => r.path.endsWith('/cancel')), false);
  assert.equal(h.requests.filter(r => r.method === 'GET').length, method === 'GET' ? 2 : 1, 'stale POST must not trigger another state read');
  hostRequests(h);
});

test('stale bridge POST cannot clear replacement-session drafts or disconnect the new session', async () => {
  const h = harness({context:bridgeContext()}), $ = h.element;
  await h.ready;
  let release;
  h.reply = (path, options) => options.method === 'POST'
    ? new Promise(resolve => { release = resolve; })
    : Promise.resolve({status:200, data:initial()});
  $('url').value = 'old-draft';
  const pending = $('save').onclick();
  await h.connect(bridgeContext({bridgeRevision:2}));
  $('url').value = 'new-session-draft'; $('managementKey').value = 'new-server-password';
  release({status:200});
  await pending;
  assert.equal($('url').value, 'new-session-draft');
  assert.equal($('managementKey').value, 'new-server-password');
  assert.equal($('scan').disabled, false);
  hostRequests(h);
});

test('changed bridge revision is checked before a new request is sent', async () => {
  const h = harness({context:bridgeContext()});
  await h.ready;
  const before = h.requests.length;
  h.bridgeContext = bridgeContext({bridgeRevision:2});
  await h.element('scan').onclick();
  assert.equal(h.requests.length, before, 'old connection cannot send after bridge revision changed');
  assert.equal(h.element('scan').disabled, true);
  await h.fireEvent('focus');
  assert.equal(h.element('scan').disabled, false);
  hostRequests(h);
});

for (const code of ['unauthorized_caller', 'bridge_unavailable', 'route_revoked', 'runtime_changed']) test(`bridge error ${code} disconnects cleanly without leaking error text`, async () => {
  const h = harness({context:bridgeContext()}), $ = h.element;
  await h.ready;
  h.reply = async () => {
    const err = new Error('sensitive internal detail');
    err.code = code;
    throw err;
  };
  await $('scan').onclick();
  assert.equal($('scan').disabled, true);
  assert.doesNotMatch($('status').textContent, /sensitive/);
  assert.match($('status').textContent, code === 'runtime_changed' ? /运行时已更新/ : /宿主连接已失效/);
});

for (const status of [401, 403]) test(`bridge HTTP ${status} disconnects without automatic request loop`, async () => {
  const h = harness({context:bridgeContext()});
  await h.ready;
  h.status = status;
  await h.element('refresh').onclick();
  assert.equal(h.element('scan').disabled, true);
  const count = h.requests.length;
  await h.checkBridge(); await h.checkBridge();
  assert.equal(h.requests.length, count);
  h.status = 200;
  await h.element('refresh').onclick();
  assert.equal(h.element('scan').disabled, false);
  hostRequests(h);
});

test('automatic settings validate intervals and submit only on ordinary saves', async () => {
  const h = harness(), $ = h.element;
  await h.connect();
  assert.equal($('autoMinutes').disabled, true);
  $('autoEnabled').checked = true; $('autoMinutes').value = '';
  $('autoEnabled').onchange();
  assert.equal($('autoMinutes').value, '10');
  assert.equal($('autoMinutes').disabled, false);
  for (const value of ['3', '2000', '10.5', '', 'invalid']) {
    $('autoMinutes').value = value;
    const before = h.requests.length;
    await $('save').onclick();
    assert.equal(h.requests.length, before);
    assert.match($('status').textContent, /5–1440/);
  }
  for (const minutes of [10, 5, 1440, 27, 0]) {
    $('autoEnabled').checked = minutes > 0;
    $('autoMinutes').value = String(minutes || 10);
    h.state.auto_interval_minutes = minutes;
    await $('save').onclick();
    assert.equal(JSON.parse(h.requests.filter(r => r.method === 'POST').at(-1).body).auto_interval_minutes, minutes);
    assert.equal($('autoEnabled').checked, minutes > 0);
  }
  $('autoEnabled').checked = true; $('autoMinutes').value = '20';
  h.state.auto_interval_minutes = 20; await $('save').onclick();
  $('editKey').onclick(); $('managementKey').value = 'draft-secret';
  h.state.auto_interval_minutes = 0;
  await $('clearURL').onclick();
  assert.deepEqual(JSON.parse(h.requests.filter(r => r.method === 'POST').at(-1).body), {webshare_url:'', excludes:['saved.json'], clear_webshare_url:true});
  assert.equal($('managementKey').value, 'draft-secret');
  assert.equal($('autoEnabled').checked, false);
  assert.equal(h.timers.size, 0);
});

test('password-only and inline exclusion saves omit automatic interval drafts', async () => {
  const h = harness(), $ = h.element;
  h.state.auto_interval_minutes = 10; await h.connect();
  $('autoEnabled').checked = false; $('autoMinutes').value = '33';
  $('url').value = 'draft-url';
  $('editKey').onclick(); $('managementKey').value = 'new-secret';
  await $('saveKey').onclick();
  assert.deepEqual(JSON.parse(h.requests.filter(r => r.method === 'POST').at(-1).body), {management_key:'new-secret'});
  await vm.runInContext("toggleExclude('other.json')", h.context);
  assert.deepEqual(JSON.parse(h.requests.filter(r => r.method === 'POST').at(-1).body), {excludes:['saved.json', 'other.json']});
  assert.equal($('autoEnabled').checked, false);
  assert.equal($('autoMinutes').value, '33');
  assert.equal($('url').value, 'draft-url');
});

test('schedule times are formatted safely and disabled schedules retain last check', async () => {
  const h = harness(), $ = h.element;
  h.state = {...initial(), auto_interval_minutes:10, last_check_at:'2026-11-10T17:00:00Z', next_check_at:'2026-11-10T17:10:00Z'};
  await h.connect();
  assert.equal($('scheduleInfo').hidden, false);
  const formatted = value => vm.runInContext(`formatTimestamp(${JSON.stringify(value)})`, h.context);
  assert.equal($('scheduleInfo').textContent, `自动巡检：每 10 分钟 · 上次检查：${formatted(h.state.last_check_at)} · 下次检查：${formatted(h.state.next_check_at)}`);
  for (const invalid of ['secret<script>', '2026-99-99T17:00:00Z', '2026-11-10', 123, null]) {
    h.state.last_check_at = invalid; h.state.next_check_at = invalid;
    await $('refresh').onclick();
    assert.equal($('scheduleInfo').textContent, '自动巡检：每 10 分钟 · 上次检查：待运行');
    assert.equal(formatted(invalid), '');
  }
  h.state.auto_interval_minutes = 0; h.state.last_check_at = '2026-11-10T17:00:00Z';
  await $('refresh').onclick();
  assert.match($('scheduleInfo').textContent, /已关闭 · 上次检查：/);
  h.state.last_check_at = ''; await $('refresh').onclick();
  assert.equal($('scheduleInfo').hidden, true);
  assert.equal($('scheduleInfo').textContent, '');
});

for (const disconnect of ['detach', '401']) test(`automatic idle polling preserves all drafts and stops on ${disconnect}`, async () => {
  const h = harness(), $ = h.element;
  h.state.auto_interval_minutes = 10; await h.connect();
  assert.equal(h.timers.values().next().value.delay, 15000);
  $('url').value = 'draft-url'; $('excludes').value = 'draft.json';
  $('autoMinutes').value = '37';
  await h.tick();
  assert.equal($('autoMinutes').value, '37');
  $('autoEnabled').checked = false; $('autoEnabled').onchange();
  h.state.auto_interval_minutes = 20; await h.tick();
  assert.equal($('url').value, 'draft-url');
  assert.equal($('excludes').value, 'draft.json');
  assert.equal($('autoEnabled').checked, false);
  assert.equal($('autoMinutes').value, '37');
  h.state.phase = 'scanning'; await h.tick();
  assert.equal(h.timers.values().next().value.delay, 1200);
  if (disconnect === 'detach') await h.detach();
  else { h.status = 401; await h.tick(); }
  assert.equal(h.timers.size, 0);
  assert.equal($('scheduleInfo').hidden, true);
  assert.equal($('scheduleInfo').textContent, '');
  assert.equal($('autoEnabled').checked, false);
  assert.equal($('autoMinutes').value, '10');
});

test('outbound CPA authentication errors do not disconnect the panel session', async () => {
  const h = harness(), $ = h.element;
  h.state = {...initial(), phase:'failed', error:'CPA management authentication failed'};
  await h.connect();
  assert.equal($('saveKey').disabled, false);
  assert.equal($('refresh').disabled, false);
  assert.equal($('keyStatus').textContent, '需要更新');
  assert.equal($('settings').open, true);
  assert.equal($('keyEditor').hidden, false);
  assert.match($('status').textContent, /设置中更换/);
});
