// ── 启动 ──────────────────────────────────────────────────────────────────

activeCat = localStorage.getItem('ddl-cat') || 'daily';
if (!CATS.some(c => c.id === activeCat)) activeCat = 'daily';

applyAppearance(currentAppearance);
watchScroll();

// 先把上次的列表画出来，再去管认证和网络。
// 认证本身可能要刷新 token（走网络），不该让首屏等它。
const warmStart = primeFromCache();
render();
if (!warmStart) showLoading(true);   // 真没东西可看才转圈

// ── Service Worker ───────────────────────────────────────────────────────
// 注册放在最后，不抢首屏的资源。updateViaCache:'none' 保证 sw.js 本身
// 永远走网络取，否则改了策略也推不下去。
//
// 新版装好会立刻接管（sw.js 里 skipWaiting + clients.claim），可页面上
// 跑着的仍然是旧的那份 JS —— 旧代码配新数据是会出事的（改日期存法那次，
// 没更新的设备上所有日期都变成了 8:59）。所以一换控制权就重新加载一次，
// 保证代码和数据永远是同一代。
let swReg = null;

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;   // 第一次安装不用刷
    reloading = true;
    takeNewVersion();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'})
      .then(reg => { swReg = reg; return reg.update(); })
      .catch(e => console.warn('SW 注册失败', e));
  });
}

function takeNewVersion() {
  // 正在填东西就等一等，别把写一半的内容刷没了
  const busy = ['add-sheet', 'edit-sheet', 'more-sheet']
    .some(id => document.getElementById(id)?.classList.contains('show'));
  if (busy) { setTimeout(takeNewVersion, 1500); return; }
  location.reload();
}

// 加到主屏的 app 常常在后台挂好几天，不会再执行一次上面的注册，
// 也就永远发现不了新版。回到前台时主动问一次。
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && swReg) swReg.update().catch(() => {});
});

// 手机上应用常常挂在后台好几天，回到前台时日期已经变了 ——
// 重算一遍归属，否则「还剩 1 天」会一直停在昨天的结论上。
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !currentUser) return;
  render();
  reconcileBuckets();
  flushUnsynced();      // 后台挂着的时候可能有没存上的
});

// 抽屉打开时按 Esc 关掉
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  ['add-sheet', 'edit-sheet', 'more-sheet'].forEach(id => {
    document.getElementById(id).classList.remove('show');
  });
});

// ── 登录状态 ──────────────────────────────────────────────────────────────
// 只处理服务端强制下线（token 过期/被撤销）。
// 登录由 handleAuth 直接处理，页面加载由 initSession 处理。

sb.auth.onAuthStateChange(async (event, session) => {
  if (event === 'SIGNED_OUT') {
    if (!currentUser) return;                 // handleLogout 已经处理过了
    currentUser = null; tasks = []; sessionLoaded = false;
    switchTab('login');
    showAuthOverlay(true);
    showLoading(false);
    render();
    return;
  }

  // 刷新 token 失败会走 SIGNED_OUT；成功的话静默更新就行
  if (event === 'TOKEN_REFRESHED' && session?.user) {
    currentUser = session.user;
    return;
  }

  // 改完密码 Supabase 会发 USER_UPDATED
  if (event === 'USER_UPDATED' && session?.user) {
    currentUser = session.user;
  }
});

// ── 初始 session 恢复（页面加载时唯一入口）────────────────────────────────

(async function initSession() {
  try {
    const {data: {session}} = await sb.auth.getSession();
    if (session && session.user) {
      currentUser = session.user;
      showAuthOverlay(false);
      if (!sessionLoaded) {
        sessionLoaded = true;
        await loadTasks();
      }
    } else {
      showAuthOverlay(true);
      showLoading(false);
    }
  } catch (e) {
    console.error('initSession error', e);
    showAuthOverlay(true);
    showLoading(false);
  }
})();
