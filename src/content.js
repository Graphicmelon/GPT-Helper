import panelCSS from './panel.css';
import nativeCSS from './sidebar.css';
import { connectSidebar } from './sidebar.js';
import { ChatGPTClient } from './api.js';
import { deleteSequential, createCountdown } from './core.js';
if (!document.getElementById('gpt-helper-root')) mount();
function mount() {
  const style = document.createElement('style'); style.dataset.gphOwned = ''; style.textContent = nativeCSS; document.head.append(style);
  function makeHost(id, html) {
    const host = document.createElement('div'); host.id = id; host.dataset.gphOwned = '';
    const root = host.attachShadow({ mode: 'open' });
    const css = document.createElement('style'); css.textContent = panelCSS; root.append(css);
    const shell = document.createElement('div'); shell.className = 'panel native-ui'; shell.innerHTML = html; root.append(shell);
    return {host, root, shell};
  }
  const header = makeHost('gpt-helper-root', `<div class="section-head"><div class="normal-head"><button id="manage" aria-label="批量管理" aria-pressed="false"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M2.5 4.8l1.3 1.3L6.2 3.6M2.5 12.4l1.3 1.3 2.4-2.5M9 5h6.5M9 12.6h6.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg><span class="tip">批量管理</span></button></div><div class="manage-head"><span id="selection" role="status" aria-live="polite"></span><div class="head-actions"><label class="select-all"><input id="select-visible" type="checkbox"><span>全选</span></label><button id="done">完成</button></div></div></div>`);
  const footer = makeHost('gpt-helper-actions', `<footer class="foot"><div class="action-bar" data-phase="idle"><div class="delete-actions"><button id="delete-selected" disabled aria-describedby="delete-warning"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" style="flex: none"><path d="M2.75 4.25h10.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"></path><path d="M6 4.25V3.1c0-.47.38-.85.85-.85h2.3c.47 0 .85.38.85.85v1.15" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"></path><path d="M4.1 4.25l.6 8.15a1.7 1.7 0 001.7 1.6h3.2a1.7 1.7 0 001.7-1.6l.6-8.15" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"></path><path d="M6.75 7.1v4M9.25 7.1v4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"></path></svg><span id="delete-label"></span></button><button id="confirm-back" tabindex="-1">取消</button></div><div class="running-actions" hidden><div id="progress" role="progressbar" aria-label="删除进度" aria-valuemin="0"><div id="progress-fill"></div><div class="progress-text"><span id="progress-count"></span><span id="eta"></span></div></div><button id="stop-delete">停止</button></div><div class="result-actions" hidden role="status"><span class="result-icon"><svg viewBox="0 0 18 18" aria-hidden="true"><circle class="draw-circle" cx="9" cy="9" r="7.25" transform="rotate(-90 9 9)"/><path class="draw-check" pathLength="1" d="M5.9 9.2l2.2 2.2 4-4.4"/></svg></span><span id="result-label"></span><button id="retry" hidden>重试</button><button id="result-done" hidden>完成</button></div></div><p id="delete-warning" class="notice">删除后无法恢复，请先确认已保存需要保留的内容。</p><div id="status" class="status sr-only" role="status" aria-live="polite">请选择要删除的对话。</div><ul id="report" class="report" hidden></ul></footer>`);
  const $ = selector => header.root.querySelector(selector) || footer.root.querySelector(selector);
  const api = new ChatGPTClient();
  const state = {items:[],selected:new Set(),busy:false,controller:null,mode:false,phase:'idle',rowStates:new Map(),deleteIds:[],processed:0,exitTimer:null};
  const visible = () => state.items;
  const status = text => { $('#status').textContent = text; };
  let sidebar;
  const title = id => sidebar?.title(id) || id;
  function digits(node, value) {
    const chars = String(value).split('');
    while (node.children.length < chars.length) {
      const slot = document.createElement('span'); slot.className = 'digit';
      const reel = document.createElement('span'); reel.className = 'reel';
      for (let i = 0; i < 10; i++) { const n = document.createElement('span'); n.textContent = i; reel.append(n); }
      slot.append(reel); node.prepend(slot);
    }
    [...node.children].forEach((slot, index) => {
      const digit = chars[index - (node.children.length - chars.length)];
      slot.classList.toggle('collapsed', digit === undefined);
      slot.firstChild.style.transform = `translateY(-${Number(digit || 0) * 20}px)`;
    });
  }
  const selectionMarkup = '已选 <span class="number" aria-hidden="true"></span><span class="spoken-count"></span> 项';
  $('#delete-label').innerHTML = '<span class="label-variant label-empty">选择要删除的对话</span><span class="label-variant label-selected">删除<span class="number"></span>个对话</span><span class="label-variant label-confirm">确认删除<span class="number"></span>个</span>';
  function render() {
    const items = visible(), count = state.selected.size;
    const running = state.phase === 'running', done = state.phase === 'done', confirming = state.phase === 'confirm';
    for (const ui of [header,footer]) { ui.shell.classList.toggle('managing', state.mode); ui.shell.dataset.phase = state.phase; ui.host.classList.toggle('gph-mode', state.mode); }
    $('#manage').setAttribute('aria-pressed', String(state.mode));
    $('#manage').disabled = state.busy || done;
    if (!running && !done) {
      if (!$('#selection .number')) $('#selection').innerHTML = selectionMarkup;
      const spoken = $('#selection .spoken-count');
      if (spoken.textContent !== String(count)) spoken.textContent = String(count);
      digits($('#selection .number'), count);
    } else $('#selection').textContent = running ? '删除中，请保持页面打开' : '操作已结束';
    const all = $('#select-visible'); all.checked = items.length > 0 && items.every(item => state.selected.has(item.id));
    all.indeterminate = items.some(item => state.selected.has(item.id)) && !all.checked;
    all.disabled = state.busy || done; $('#done').disabled = state.busy || done;
    $('#delete-selected').disabled = state.busy || !count || done;
    $('.action-bar').dataset.phase = state.phase;
    $('.delete-actions').hidden = running || done; $('.running-actions').hidden = !running; $('.result-actions').hidden = !done;
    $('#delete-label').classList.toggle('has-selection', count > 0);
    $('#delete-label').style.width = `${count ? 76 + String(count).length * 9 : 112}px`;
    for (const node of footer.root.querySelectorAll('#delete-label .number')) digits(node,count);
    $('#delete-selected').setAttribute('aria-label', count ? `${confirming ? '确认删除' : '删除'} ${count} 个对话` : '选择要删除的对话');
    $('#confirm-back').tabIndex = confirming ? 0 : -1;
    if (running) {
      const total = state.deleteIds.length;
      $('#progress').setAttribute('aria-valuemax',total); $('#progress').setAttribute('aria-valuenow',state.processed);
      $('#progress-fill').style.transform = `scaleX(${total ? state.processed / total : 0})`;
      $('#progress-count').textContent = `${state.processed} / ${total}`;
    }
    sidebar?.update({mode:state.mode,phase:state.phase,selected:state.selected,states:state.rowStates});
  }
  async function run(work) {
    if (state.busy) return;
    state.busy = true; state.controller = new AbortController(); $('#report').hidden = true; $('#report').replaceChildren(); render();
    try { await work(state.controller.signal); }
    catch (error) { status(state.controller.signal.aborted ? '操作已停止，已提交的删除请求可能已生效。' : `操作失败：${error.message}`); }
    finally { state.busy = false; state.controller = null; render(); }
  }
  function escape() {
    if (state.phase === 'confirm') { state.phase = 'idle'; render(); $('#delete-selected').focus(); }
    else if (state.mode && !state.busy) exitMode();
  }
  for (const ui of [header,footer]) ui.root.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); escape(); } });
  chrome.runtime.onMessage.addListener(message => { if (message.type === 'GPT_HELPER_TOGGLE') { if (sidebar?.connected && !state.mode && !state.busy) $('#manage').click(); } });
  $('#select-visible').onchange = event => {
    for (const item of visible()) { if (event.target.checked) state.selected.add(item.id); else state.selected.delete(item.id); }
    if (state.phase === 'confirm') state.deleteIds = [...state.selected];
    if (!state.selected.size) state.phase = 'idle'; render();
  };
  function exitMode() {
    if (state.busy) return;
    clearTimeout(state.exitTimer); state.mode = false; render();
    state.exitTimer = setTimeout(() => {
      state.phase = 'idle'; state.selected.clear(); state.rowStates.clear(); state.deleteIds = []; render(); $('#manage').focus();
    },220);
  }
  $('#manage').onclick = () => {
    clearTimeout(state.exitTimer); state.selected.clear(); state.deleteIds = []; state.rowStates.clear(); state.mode = true; state.phase = 'idle';
    render(); $('#done').focus();
  };
  $('#done').onclick = exitMode; $('#result-done').onclick = exitMode;
  $('#confirm-back').onclick = () => { state.phase = 'idle'; render(); $('#delete-selected').focus(); };
  $('#stop-delete').onclick = () => { state.controller?.abort(); $('#eta').textContent = ''; $('#stop-delete').disabled = true; status('正在停止；已发出的请求可能已生效，请以接口结果为准。'); };
  const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
  async function startDeletion(ids) {
    if (state.busy || !ids.length) return;
    clearTimeout(state.exitTimer); state.deleteIds = [...ids]; state.phase = 'running'; state.processed = 0; $('#eta').textContent = '';
    const animationMs = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 420;
    state.rowStates.clear(); ids.forEach(id => state.rowStates.set(id,'queued')); $('#stop-delete').disabled = false;
    await run(async signal => {
      const countdown = createCountdown(animationMs);
      let requestMs = 0, lastSuccess = 0;
      const updateEta = () => {
        if (!state.processed || signal.aborted) return;
        const time = countdown(ids.length - state.processed, requestMs / state.processed, performance.now() - lastSuccess);
        if ($('#eta').textContent !== time) $('#eta').textContent = time;
      };
      const timer = setInterval(updateEta, 1000);
      const result = await deleteSequential(ids,async (id,s) => {
        state.rowStates.set(id,'active'); render();
        const started = performance.now();
        await api.remove(id,s);
        lastSuccess = performance.now();
        requestMs += lastSuccess - started;
        state.rowStates.set(id,'removed'); state.processed++; updateEta(); render(); await wait(animationMs);
      }, {signal,onResult:r => {
        if (r.ok) { state.selected.delete(r.id); sidebar.remove(r.id); state.items = state.items.filter(item => item.id !== r.id); }
        else {
          state.rowStates.set(r.id,'failed');
          const li = document.createElement('li'); li.textContent = `${title(r.id)}：${r.error}。请先核实。`; $('#report').append(li); $('#report').hidden = false;
        }
        render();
      }}).finally(() => clearInterval(timer));
      const failed = result.results.some(r => !r.ok), stopped = signal.aborted;
      for (const [id,value] of state.rowStates) if (value === 'queued' || value === 'active') state.rowStates.delete(id);
      state.phase = 'done'; $('.result-actions').classList.toggle('has-failure',failed); $('.result-actions').classList.toggle('stopped',stopped);
      $('#result-label').textContent = failed ? '删除未完成' : stopped ? `已停止，删除了 ${state.processed} 个` : `已删除 ${state.processed} 个对话`;
      $('#retry').hidden = !failed; $('#result-done').hidden = !failed;
      status(`删除完成 ${state.processed} / ${ids.length} 个。${result.remaining.length ? `剩余 ${result.remaining.length} 个未确认删除，请核实。` : ''}`);
      if (!failed) state.exitTimer = setTimeout(exitMode,2800);
    });
  }
  $('#delete-selected').onclick = () => {
    if (state.busy || !state.selected.size) return;
    if (state.phase === 'confirm') startDeletion([...state.deleteIds]);
    else { state.phase = 'confirm'; state.deleteIds = [...state.selected]; render(); }
  };
  $('#retry').onclick = () => run(async signal => {
    const targets = new Set(state.deleteIds.filter(id => state.selected.has(id)));
    let offset = 0; const present = new Set();
    do {
      const data = await api.list(offset,signal);
      if (!data.items.every(item => typeof item.id === 'string' && item.id)) throw new Error('列表包含无效会话标识，已停止核实。');
      data.items.forEach(item => present.add(item.id)); offset += data.items.length;
      if (!data.items.length || (Number.isFinite(data.total) ? offset >= data.total : data.items.length < 50)) break;
    } while (true);
    state.selected = new Set([...targets].filter(id => present.has(id))); state.deleteIds = [...state.selected]; state.rowStates.clear();
    state.phase = state.selected.size ? 'confirm' : 'idle';
    status(state.selected.size ? '已核实列表，请再次确认删除。' : '已核实列表，没有仍需删除的目标。');
  });
  sidebar = connectSidebar({header:header.host,footer:footer.host,onChange:items => { state.items = items; render(); },onToggle:id => {
    if (state.selected.has(id)) state.selected.delete(id); else state.selected.add(id);
    if (state.phase === 'confirm') state.deleteIds = [...state.selected]; if (!state.selected.size) state.phase = 'idle'; render();
  },onEscape:escape});
  render();
}
