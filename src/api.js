export class ChatGPTClient {
  constructor(fetcher = fetch) { this.fetch = (...args) => fetcher(...args); this.token = null; }
  async request(path, { method = 'GET', body, signal } = {}) {
    if (!this.token) {
      const session = await this.fetch('/api/auth/session', { credentials: 'include', signal: signal || AbortSignal.timeout(30000) });
      if (!session.ok) throw new Error(`登录状态读取失败 (${session.status})，请刷新 ChatGPT。`);
      this.token = (await session.json()).accessToken;
      if (!this.token) throw new Error('请先登录 ChatGPT，再打开助手。');
    }
    const response = await this.fetch(`/backend-api/${path}`, { method, credentials: 'include', headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45000)]) : AbortSignal.timeout(45000) });
    if (!response.ok) {
      if (response.status === 401) this.token = null;
      const hint = { 401: '登录已过期，请刷新页面', 403: '当前账号或工作区不允许此操作', 404: '会话不存在，或网页接口已变更', 429: '请求过于频繁，请稍后再试' }[response.status] || '请求失败';
      throw new Error(`${hint} (HTTP ${response.status})`);
    }
    if (response.status === 204) return {};
    return response.json();
  }
  async list(offset = 0, signal) {
    const data = await this.request(`conversations?offset=${offset}&limit=50&order=updated`, { signal });
    if (!Array.isArray(data.items)) throw new Error('会话列表接口格式已变更。');
    return data;
  }
  async remove(id, signal) {
    const response = await this.request(`conversation/${encodeURIComponent(id)}`, { method: 'PATCH', body: { is_visible: false }, signal });
    if (response.success !== true) throw new Error('删除接口未明确确认成功，请刷新会话列表核实；不会自动重试。');
  }
}
