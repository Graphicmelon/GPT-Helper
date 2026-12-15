import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
const bundle = await build({entryPoints:['src/content.js'],bundle:true,write:false,format:'iife',loader:{'.css':'text'}});
const tick = () => new Promise(r=>setTimeout(r,20));
async function setup({fail=false, count=3, shellRows=false}={}) {
 const deleted=[], requests=[];
 const items=count===3 ? [{id:'a',title:'TEST A'},{id:'b',title:'TEST B'},{id:'keep',title:'KEEP'}] : Array.from({length:count},(_,i)=>({id:String(i),title:`TEST ${i}`}));
 const nativeHTML = `<aside id="sidebar"><nav id="history"><header><h2>最近的对话</h2><button id="native-menu">原生菜单</button></header>${items.map(item=>`<div data-history-item${shellRows ? ' data-sidebar-cycle-item' : ''}><a href="/c/${item.id}" style="padding-left:10px"><span class="truncate">${item.title}</span></a><button class="native-row-menu">原生行菜单</button></div>`).join('')}</nav><button data-testid="accounts-profile-button">原生账号菜单</button></aside><main><h1>原生聊天页面</h1><textarea id="composer">保留的草稿</textarea></main>`;
 const dom=new JSDOM('<!doctype html><body>'+nativeHTML+'</body>',{url:'https://chatgpt.com/c/demo-1',runScripts:'dangerously'}),w=dom.window;
 w.AbortSignal=AbortSignal;w.AbortController=AbortController;w.matchMedia=()=>({matches:true});
 w.chrome={runtime:{onMessage:{addListener(){}}}};
 w.fetch=async function(url,opts){
  requests.push(url);
  assert.ok(this===undefined||this===w,'fetch must not be bound to API client');
  if(url.includes('/session'))return Response.json({accessToken:'test'});
  if(url.includes('/conversations?'))return Response.json({items:[...items],total:items.length});
  if(opts.method==='PATCH'){
   const id=url.split('/').pop();deleted.push(id);
   if(fail&&id==='a')return Response.json({success:false});
   const index=items.findIndex(item=>item.id===id);if(index>=0)items.splice(index,1);
   return Response.json({success:true});
  }
  assert.fail('Unexpected request: ' + url);
 };
 w.eval(bundle.outputFiles[0].text);
 const root=w.document.getElementById('gpt-helper-root').shadowRoot;
 const q=s=>root.querySelector(s)||w.document.getElementById('gpt-helper-actions').shadowRoot.querySelector(s)||w.document.querySelector(s);
 q('#manage').click();
 return {dom,w,q,deleted,requests};
}
test('native sidebar confirmation deletes selected IDs and preserves native rows and composer',async()=>{
 const ui=await setup(),{q,deleted,dom}=ui;
 try{
  assert.equal(q('#manage svg').getAttribute('aria-hidden'),'true');
  assert.equal(q('#manage svg').getAttribute('viewBox'),'0 0 18 18');
  assert.equal(q('#manage').getAttribute('aria-label'),'批量管理');
  const first=q('.gph-native-link');q('a[href="/c/a"]').click();q('a[href="/c/b"]').click();
  assert.equal(q('.gph-native-link'),first);assert.equal(q('#selection .reel').style.transform,'translateY(-40px)');
  q('#delete-selected').click();assert.equal(q('.action-bar').dataset.phase,'confirm');assert.deepEqual(deleted,[]);
  q('#confirm-back').click();assert.equal(q('.action-bar').dataset.phase,'idle');assert.deepEqual(deleted,[]);
  q('#delete-selected').click();q('#delete-selected').click();
  assert.equal(q('#eta').textContent,'');
  await new Promise(r=>setTimeout(r,800));
  assert.deepEqual(deleted,['a','b']);assert.match(q('#status').textContent,/2 \/ 2/);
  assert.equal(q('.action-bar').dataset.phase,'done');
  assert.match(q('#history').textContent,/KEEP/);assert.doesNotMatch(q('#history').textContent,/TEST/);assert.equal(q('#composer').value,'保留的草稿');
  assert.equal(q('#retry').hidden,true);
 }finally{dom.window.close();}
});
test('native selection changes update confirmation and Escape cancels without requests',async()=>{
 const ui=await setup(),{q,dom,deleted}=ui;
 try{
  q('#select-visible').click();q('#delete-selected').click();
  assert.equal(q('#delete-selected').getAttribute('aria-label'),'确认删除 3 个对话');
  q('.gph-native-link').click();assert.equal(q('#delete-selected').getAttribute('aria-label'),'确认删除 2 个对话');
  q('#delete-selected').dispatchEvent(new ui.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(q('.action-bar').dataset.phase,'idle');assert.deepEqual(deleted,[]);
 }finally{dom.window.close();}
});
test('stop prevents queued requests, keeps undeleted rows and automatically leaves management',async()=>{
 const {q,dom,deleted}=await setup();
 try{
  q('#select-visible').click();q('#delete-selected').click();q('#delete-selected').click();await tick();
  assert.match(q('#eta').textContent,/^0:\d{2}$/);
  q('#stop-delete').click();
  assert.equal(q('#eta').textContent,'');
  await new Promise(r=>setTimeout(r,750));
  assert.deepEqual(deleted,['a']);assert.match(q('#result-label').textContent,/已停止/);assert.match(q('#history').textContent,/TEST B/);
  await new Promise(r=>setTimeout(r,3050));assert.equal(q('#sidebar').querySelector('#gpt-helper-root').classList.contains('gph-mode'),false);
 }finally{dom.window.close();}
});
test('uncertain failure remains visible; retry reconciles list then requires another confirmation',async()=>{
 const {q,dom,deleted,requests}=await setup({fail:true});
 try{
  q('#select-visible').click();q('#delete-selected').click();q('#delete-selected').click();await tick();
  assert.deepEqual(deleted,['a']);assert.equal(q('.gph-failed a').getAttribute('href').split('/').pop(),'a');assert.equal(q('#retry').hidden,false);
  assert.equal(q('.action-bar').dataset.phase,'done');assert.match(q('#report').textContent,/未明确确认/);
  q('#retry').click();await tick();assert.equal(q('.action-bar').dataset.phase,'confirm');assert.deepEqual(deleted,['a']);
  assert.equal(requests.filter(url=>url.includes('/conversations?')).length,1);
  q('#confirm-back').click();assert.deepEqual(deleted,['a']);
 }finally{dom.window.close();}
});
test('rolling counter supports more than 99 selections without capping actual deletion count',async()=>{
 const {q,dom}=await setup({count:105});
 try{
  q('#select-visible').click();q('#delete-selected').click();
  assert.equal(q('#delete-selected').getAttribute('aria-label'),'确认删除 105 个对话');
  assert.equal(q('#selection .number').children.length,3);
  assert.equal(q('#selection .number').getAttribute('aria-hidden'),'true');
  assert.equal(q('#selection .spoken-count').textContent,'105');
 }finally{dom.window.close();}
});
test('native navigation is intercepted only in management and original controls are restored',async()=>{
 const {q,dom,w,requests}=await setup();
 try{
  const link=q('.gph-native-link'),nativeMenu=q('.native-row-menu');
  assert.equal(requests.length,0,'mount must use native rows without fetching a second list');
  const selected=new w.MouseEvent('click',{bubbles:true,cancelable:true});link.dispatchEvent(selected);
  assert.equal(selected.defaultPrevented,true);assert.equal(link.getAttribute('role'),'checkbox');assert.equal(link.getAttribute('aria-checked'),'true');
  assert.equal(nativeMenu.hasAttribute('inert'),true);
  q('#done').click();await new Promise(r=>setTimeout(r,250));
  assert.equal(link.hasAttribute('role'),false);assert.equal(link.hasAttribute('aria-checked'),false);assert.equal(nativeMenu.hasAttribute('inert'),false);
  assert.equal(link.style.paddingLeft,'10px');assert.equal(q('#native-menu').isConnected,true);
  let prevented;
  link.addEventListener('click',event=>{prevented=event.defaultPrevented;event.preventDefault();},{once:true});
  link.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));assert.equal(prevented,false);
 }finally{dom.window.close();}
});
test('native infinite loading and React sidebar replacement reconnect controls without duplicating history',async()=>{
 const {q,dom,w}=await setup();
 try{
  q('.gph-native-link').click();
  const added=w.document.createElement('div');added.setAttribute('data-history-item','');added.innerHTML='<a href="/c/later"><span class="truncate">滚动加载的新对话</span></a>';
  q('#history').append(added);await new Promise(r=>setTimeout(r,100));
  assert.equal(added.querySelectorAll('.gph-marker').length,1);added.querySelector('a').click();
  assert.equal(q('#selection .reel').style.transform,'translateY(-40px)');
  const newSidebar=q('#sidebar').cloneNode(true);
  newSidebar.querySelectorAll('[data-gph-owned]').forEach(node=>node.remove());
  q('#sidebar').replaceWith(newSidebar);await new Promise(r=>setTimeout(r,120));
  assert.equal(w.document.querySelectorAll('#gpt-helper-root').length,1);assert.equal(w.document.querySelectorAll('#gpt-helper-actions').length,1);
  assert.equal(newSidebar.querySelectorAll('.gph-marker').length,4);assert.equal(newSidebar.querySelectorAll('a[href*="/c/"]').length,4);
  assert.equal(newSidebar.querySelector('a[href="/c/a"]').getAttribute('aria-checked'),'true');
 }finally{dom.window.close();}
});
test('does not create a replacement sidebar when the native sidebar is absent',async()=>{
 const dom=new JSDOM('<!doctype html><body><main>Only the original conversation</main></body>',{url:'https://chatgpt.com/c/demo',runScripts:'dangerously'}),w=dom.window;
 try{
  w.chrome={runtime:{onMessage:{addListener(){}}}};w.fetch=()=>{throw Error('no request expected');};
  w.eval(bundle.outputFiles[0].text);
  assert.equal(w.document.querySelector('#gpt-helper-root'),null);assert.equal(w.document.querySelector('.launcher'),null);
  assert.equal(w.document.querySelector('main').textContent,'Only the original conversation');
 }finally{w.close();}
});
test('history rendered as an aside mounts actions in the outer sidebar rather than its scrolling list',async()=>{
 const dom=new JSDOM('<!doctype html><body><div id="stage-slideover-sidebar"><aside id="history"><header><h2>Chats</h2></header><a href="/c/native-id">Native chat</a></aside></div><main>Original</main></body>',{url:'https://chatgpt.com/c/native-id',runScripts:'dangerously'}),w=dom.window;
 try{
  w.chrome={runtime:{onMessage:{addListener(){}}}};w.fetch=()=>{throw Error('no list request expected');};
  w.eval(bundle.outputFiles[0].text);
  assert.equal(w.document.getElementById('gpt-helper-actions').parentElement.id,'stage-slideover-sidebar');
  assert.equal(w.document.querySelectorAll('#history a').length,1);
 }finally{w.close();}
});

test('Recents dropdown sibling mounts compact management after native actions and opens management from the extension toolbar',async()=>{
 const dom=new JSDOM(`<!doctype html><body><aside id="sidebar"><div id="recent-toolbar"><div><button id="recents"><span>Recents</span></button></div><div id="native-actions"><button>⋯</button><button>Filter</button></div></div><nav id="history"><a href="/c/a">A</a></nav></aside></body>`,{url:'https://chatgpt.com/',runScripts:'dangerously'}),w=dom.window;
 w.fetch=()=>{throw Error('no request expected');};
 let message;
 try{
  w.chrome={runtime:{onMessage:{addListener(fn){message=fn;}}}};
  w.eval(bundle.outputFiles[0].text);
  const host=w.document.querySelector('#gpt-helper-root');
  assert.equal(host.parentElement.id,'recent-toolbar');
  assert.equal(host.previousElementSibling.id,'native-actions');
  assert.equal(w.document.querySelector('.gph-fallback-heading'),null);
  message({type:'GPT_HELPER_TOGGLE'});
  assert.equal(host.shadowRoot.querySelector('#manage').getAttribute('aria-pressed'),'true');
  host.shadowRoot.querySelector('#done').click();
  const toolbar=w.document.querySelector('#recent-toolbar');
  toolbar.outerHTML='<div id="replacement"><button>Recents</button><button>⋯</button></div>';
  await new Promise(r=>setTimeout(r,120));
  assert.equal(host.parentElement.id,'replacement');
  assert.equal(w.document.querySelectorAll('#gpt-helper-root').length,1);
 }finally{w.close();}
});

test('unknown history heading does not create a floating fallback and late native heading reconnects',async()=>{
 const dom=new JSDOM('<!doctype html><body><aside id="sidebar"><nav id="history"><a href="/c/a">A</a></nav></aside></body>',{url:'https://chatgpt.com/',runScripts:'dangerously'}),w=dom.window;
 try{
  w.fetch=()=>{throw Error('no request expected');};
  w.chrome={runtime:{onMessage:{addListener(){}}}};w.eval(bundle.outputFiles[0].text);
  assert.equal(w.document.querySelector('#gpt-helper-root'),null);
  w.document.querySelector('#history').insertAdjacentHTML('beforebegin','<div id="toolbar"><button>Recents</button><button>⋯</button></div>');
  await new Promise(r=>setTimeout(r,100));
  assert.equal(w.document.querySelector('#gpt-helper-root').parentElement.id,'toolbar');
  w.document.querySelector('#sidebar').hidden=true;
  await new Promise(r=>setTimeout(r,100));
  assert.equal(w.document.querySelector('#gpt-helper-root'),null);
  w.document.querySelector('#sidebar').hidden=false;
  await new Promise(r=>setTimeout(r,100));
  assert.equal(w.document.querySelectorAll('#gpt-helper-root').length,1);
 }finally{w.close();}
});

test('app-shell binds full Recents toolbar, conversation navigation and entire native rows',async()=>{
 const dom=new JSDOM(`<!doctype html><body><div id="page-layout"><aside><div id="app-shell-sidebar"><nav aria-label="App navigation"><button>Home</button><button data-testid="profile-button">Profile</button></nav><div class="sidebar-navigation"><nav id="conversation-navigation" aria-label="Home"><div id="native-scroll" style="overflow-y:auto"><section id="projects"><div class="group/nav-section-title"><button>Projects</button></div><a href="/g/p/c/project">Project chat</a></section><section id="recents-section"><div id="recents-row" class="group/nav-section-title"><div><div><button><span>Recents</span></button></div></div><div id="chat-actions"><div class="w-0 opacity-0"><div><button aria-label="Chat sidebar options">⋯</button><button>Filter</button><button>New chat</button></div></div></div></div><div role="list"><div data-sidebar-cycle-item role="group"><div><div><a href="/c/a"><span data-thread-title>A</span></a></div></div><div><button id="row-menu">Chat actions</button><button>Pin chat</button></div></div></div></section></div></nav></div></div></aside><main><textarea>Draft</textarea></main></div></body>`,{url:'https://chatgpt.com/',runScripts:'dangerously'}),w=dom.window;
 try{
  const d=w.document,main=d.querySelector('main'),nativeRow=d.querySelector('[data-sidebar-cycle-item]'),menu=d.querySelector('#row-menu');
  w.fetch=()=>{throw Error('sidebar UI must not fetch or delete');};w.chrome={runtime:{onMessage:{addListener(){}}}};w.eval(bundle.outputFiles[0].text);
  const host=d.querySelector('#gpt-helper-root'),footer=d.querySelector('#gpt-helper-actions');
  assert.equal(host.parentElement.id,'recents-row');assert.equal(host.previousElementSibling.id,'chat-actions');
  assert.ok(d.querySelector('#chat-actions .gph-actions-reveal'));assert.equal(footer.parentElement.id,'conversation-navigation');assert.equal(d.querySelector('#page-layout').classList.contains('gph-sidebar'),false);
  assert.equal(d.querySelector('#projects .gph-marker'),null);assert.equal(nativeRow.classList.contains('gph-native-row'),true);
  host.shadowRoot.querySelector('#manage').click();
  assert.equal(d.querySelector('#native-scroll').classList.contains('gph-history-active'),true);assert.equal(d.querySelector('#recents-section').classList.contains('gph-history-active'),false);
  assert.equal(menu.hasAttribute('inert'),true);menu.click();
  assert.equal(nativeRow.querySelector('a').getAttribute('aria-checked'),'true');
  host.shadowRoot.querySelector('#done').click();
  assert.equal(menu.hasAttribute('inert'),false);assert.equal(d.querySelector('main'),main);assert.equal(main.querySelector('textarea').value,'Draft');
  assert.equal(d.querySelector('#native-scroll').classList.contains('gph-history-active'),false);
  d.querySelector('.sidebar-navigation').hidden=true;await new Promise(r=>setTimeout(r,100));
  assert.equal(d.querySelector('#gpt-helper-root'),null);assert.equal(d.querySelector('#gpt-helper-actions'),null);assert.equal(nativeRow.classList.contains('gph-shell-row'),false);
  d.querySelector('.sidebar-navigation').hidden=false;await new Promise(r=>setTimeout(r,100));
  assert.equal(d.querySelectorAll('#gpt-helper-root').length,1);assert.equal(d.querySelector('#gpt-helper-actions').parentElement.id,'conversation-navigation');
 }finally{w.close();}
});

test('unrecognized outer aside never mounts footer in the page layout',async()=>{
 const dom=new JSDOM('<!doctype html><body><div id="layout"><aside><h2>Recents</h2><a href="/c/a">A</a></aside><main>Original chat</main></div></body>',{url:'https://chatgpt.com/',runScripts:'dangerously'}),w=dom.window;
 try{
  w.fetch=()=>{throw Error('no request expected');};w.chrome={runtime:{onMessage:{addListener(){}}}};w.eval(bundle.outputFiles[0].text);
  const footer=w.document.querySelector('#gpt-helper-actions');
  assert.ok(!footer||footer.parentElement.tagName==='ASIDE');
  assert.equal(w.document.querySelector('#layout').classList.contains('gph-sidebar'),false);
 }finally{w.close();}
});

test('React className rewrites restore row geometry, checkbox selection and native row controls',async()=>{
 const {q,dom,w,requests}=await setup({shellRows:true});
 try{
  const row=q('[data-sidebar-cycle-item]'),link=row.querySelector('a'),marker=row.querySelector('.gph-marker');
  link.click();assert.equal(link.getAttribute('aria-checked'),'true');
  row.className='native-react-row';link.className='native-react-link';
  await tick();
  for(const name of ['gph-native-row','gph-shell-row','gph-managing','gph-selected']) assert.equal(row.classList.contains(name),true,name);
  assert.equal(row.classList.contains('native-react-row'),true);
  assert.equal(link.classList.contains('gph-native-link'),true);
  assert.equal(w.getComputedStyle(marker).left,'0px');
  assert.equal(link.getAttribute('aria-checked'),'true');
  assert.equal(row.querySelector('button').hasAttribute('inert'),true);
  assert.equal(row.querySelectorAll('.gph-marker').length,1);
  const click=new w.MouseEvent('click',{bubbles:true,cancelable:true});link.dispatchEvent(click);
  assert.equal(click.defaultPrevented,true);assert.equal(link.getAttribute('aria-checked'),'false');
  row.className='native-react-row';await tick();
  assert.equal(row.classList.contains('gph-managing'),true);
  q('#done').click();row.className='native-react-row';await tick();
  assert.equal(row.classList.contains('gph-native-row'),true);assert.equal(row.classList.contains('gph-managing'),false);
  assert.equal(row.querySelector('button').hasAttribute('inert'),false);
  assert.equal(link.hasAttribute('role'),false);assert.equal(requests.length,0);
 }finally{w.close();}
});

test('Recents archive row keeps the management button outside the shrinking heading',async()=>{
 const dom=new JSDOM(`<!doctype html><div id="app-shell-sidebar"><div class="sidebar-navigation">
 <nav><section><div data-sidebar-archive-motion="idle">
 <div><h2><button data-app-action-sidebar-section-toggle><span>Recents</span><span>Open</span></button></h2></div>
 <div id="actions"><div><div><button aria-label="Chat sidebar options"></button><button aria-label="New chat"></button></div></div></div></div>
 <div role="list"><a href="/c/a">A</a></div></section></nav></div></div>`,
 {url:'https://chatgpt.com/',runScripts:'dangerously'});
 const w=dom.window,d=w.document;
 try {
  w.chrome={runtime:{onMessage:{addListener(){}}}};
  w.fetch=()=>assert.fail("Unexpected request");w.eval(bundle.outputFiles[0].text);
  const row=d.querySelector('[data-sidebar-archive-motion]'),host=d.querySelector('#gpt-helper-root');
  assert.equal(host.parentElement,row);
  assert.equal(row.querySelector('.gph-heading-actions').id,'actions');
  assert.equal(row.querySelectorAll('#actions > .gph-actions-reveal button').length,2);
  host.shadowRoot.querySelector('#manage').click();
  assert.ok(row.classList.contains('gph-managing'));
  assert.equal(d.querySelector('a').getAttribute('role'),'checkbox');
  host.shadowRoot.querySelector('#done').click();
  assert.equal(row.classList.contains('gph-managing'),false);
 } finally {w.close();}
});
