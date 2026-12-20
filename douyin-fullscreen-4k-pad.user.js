// ==UserScript==
// @name         抖音网页一键全屏 + 4K硬件伪装
// @namespace    local.douyin.fs4k
// @version      1.7
// @description  平板触控优化：一键全屏、自动选择最高可用画质、竖屏底部评论、倍速和弹幕设置。
// @author       xiruoqiu
// @license      GPL-3.0-only
// @homepageURL  https://github.com/xiruoqiu/douyin-pad-userscript
// @supportURL   https://github.com/xiruoqiu/douyin-pad-userscript/issues
// @match        https://www.douyin.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 xiruoqiu
// 本程序依照 GNU 通用公共许可证第 3 版发布，具体条款见仓库中的 LICENSE。

(function () {
  if (window.self !== window.top) return;

  // 1. 在页面加载初期改写 JavaScript 读取到的设备信息。
  const defineProp = (obj, prop, value) => {
    try {
      Object.defineProperty(obj, prop, {
        get: () => value,
        configurable: true,
        enumerable: true
      });
    } catch (e) {}
  };

  defineProp(Navigator.prototype, 'hardwareConcurrency', 16);
  defineProp(Navigator.prototype, 'deviceMemory', 8);
  defineProp(Navigator.prototype, 'platform', 'MacIntel');
  defineProp(
    Navigator.prototype,
    'userAgent',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  );

  const P = '.douyin-player,.xgplayer,.basePlayerContainer';
  const Q = '.douyin-player-playclarity-setting,.xgplayer-playclarity-setting,[data-e2e="quality-selector"]';
  const R = '.douyin-player-playback-setting,.xgplayer-playback-setting,[class*="setting-playbackRatio"]';
  const D = '.danmu-setting-icon,.danmu-setting,.danmaku-setting,.danmaku-setting-btn,.danmu-setting-trigger,[data-e2e="danmaku-setting"],[data-e2e="danmu-setting"],[class*="danmuSettingIcon"],[class*="danmakuSettingIcon"],.danmu-setting-btn,.danmaku-setting-icon,[data-e2e="danmaku-setting-icon"],[data-e2e="danmu-setting-icon"],[title="弹幕设置"],[aria-label="弹幕设置"]';
  const BOX = '.danmu-setting-box,.danmaku-setting-box';
  const OPT = '.gear .virtual > .item,.gear > .virtual > div,.virtual .item,[role="option"],[role="menuitemradio"]';
  const AUTO = true; // 默认选择最高画质

  function score(s) {
    s = s.toUpperCase().replace(/\s/g, '');
    if (/自动|智能|会员|付费|开通|解锁|VIP|锁定/.test(s)) return 0;
    const p = s.match(/(4320|2160|1440|1080|720|540|480|360)P?/);
    const h = Number(p?.[1]) ||
      (/8K/.test(s) ? 4320 : /4K|UHD/.test(s) ? 2160 : /2K/.test(s) ? 1440 :
       /原画|超清|高清/.test(s) ? 1080 : /清晰/.test(s) ? 720 :
       /流畅/.test(s) ? 540 : /极速/.test(s) ? 360 : 0);
    return h ? h * 10 + (/HDR|高帧|60FPS|高码率/.test(s) ? 1 : 0) : 0;
  }

  function active() {
    let best = null, max = 0;
    for (const v of document.querySelectorAll('video')) {
      const r = v.getBoundingClientRect();
      const w = Math.min(innerWidth, r.right) - Math.max(0, r.left);
      const h = Math.min(innerHeight, r.bottom) - Math.max(0, r.top);
      if (w <= 0 || h <= 0) continue;
      const css = getComputedStyle(v);
      if (css.visibility === 'hidden' || css.opacity === '0') continue;
      const area = w * h * (v.paused ? 1 : 1.25);
      if (area > max) { best = v; max = area; }
    }
    return best;
  }

  // 默认有声。用户手动静音后，当前标签页换视频、切画质和刷新都继续静音。
  const sound = (() => {
    const key = 'dy.pad.manualMute';
    const VOLUME = '.douyin-player-volume,.xgplayer-volume,[data-e2e*="volume"],[aria-label*="静音"],[aria-label*="音量"],[title*="静音"],[title*="音量"]';
    let manual = false, current, src, attempted = false, waiting = false;
    let nativeTarget, nativeSrc, nativeUntil = 0, lastNonzero = 0.3;
    try { manual = sessionStorage.getItem(key) === '1'; } catch {}
    function remember(v) {
      if (!v) return;
      manual = v.muted || v.volume === 0;
      if (v.volume > 0) lastNonzero = v.volume;
      current = v;
      src = v.currentSrc;
      attempted = true;
      waiting = false;
      try { sessionStorage.setItem(key, manual ? '1' : '0'); } catch {}
    }
    function track(v, gesture = false) {
      if (!v || document.hidden || !v.closest(P + ',[data-e2e="feed-active-video"]')) return;
      if (v !== current || src !== v.currentSrc) {
        current = v;
        src = v.currentSrc;
        attempted = waiting = false;
      }
      if (v === nativeTarget && v.currentSrc === nativeSrc && Date.now() < nativeUntil) return;
      if (manual) {
        if (!v.muted) v.muted = true;
        return;
      }
      if (v.paused || v.ended) return;
      if (!v.muted && v.volume > 0) {
        lastNonzero = v.volume;
        waiting = false;
        return;
      }
      if (attempted && !(gesture && waiting)) return;
      attempted = true;
      waiting = false;
      try {
        if (!v.volume) v.volume = lastNonzero;
        v.muted = false;
        // 浏览器可能在取消静音时暂停自动播放。只恢复本次操作刚打断的播放。
        if (v.paused && !v.ended) {
          v.muted = true;
          waiting = true;
          v.play().catch(() => {});
        } else waiting = v.muted || !v.volume;
      } catch { waiting = true; }
    }
    function nativeControl(e) {
      if (!e.target.closest?.(VOLUME)) return false;
      nativeTarget = active();
      nativeSrc = nativeTarget?.currentSrc;
      nativeUntil = Date.now() + 1000;
      return true;
    }
    document.addEventListener('pointerdown', nativeControl, true);
    document.addEventListener('input', nativeControl, true);
    document.addEventListener('click', nativeControl, true);
    document.addEventListener('keydown', e => {
      if (e.key.toLowerCase() === 'm' && !e.target.closest?.('input,textarea,[contenteditable="true"]')) {
        nativeTarget = active();
        nativeSrc = nativeTarget?.currentSrc;
        nativeUntil = Date.now() + 600;
      }
    }, true);
    document.addEventListener('volumechange', e => {
      const v = e.target;
      if (v === nativeTarget && v.currentSrc === nativeSrc && Date.now() < nativeUntil && v === active()) {
        remember(v);
        nativeUntil = 0;
      }
      else if (v === current && manual && !v.muted && v === active()) track(v);
    }, true);
    for (const type of ['playing','play','loadedmetadata']) {
      document.addEventListener(type, e => {
        if (e.target.tagName === 'VIDEO' && e.target === active()) track(e.target);
      }, true);
    }
    function unlock(e) {
      if (!e.isTrusted || e.target.closest?.(VOLUME) || manual) return;
      if (e.composedPath().some(n => n.id === 'mute' || n.id === 'vol')) return;
      const v = active();
      if (v && (waiting || !attempted || v !== current)) track(v, true);
    }
    document.addEventListener('pointerup', unlock, true);
    document.addEventListener('click', unlock, true);
    return {track,remember};
  })();

  // 竖屏刷视频时，保留原评论组件，把播放器和评论栏上下排列。
  function portraitComments() {
    const commentPercent = 58; // 评论区占可见高度的百分比
    const portrait = matchMedia('(orientation: portrait)');
    const FEED = '[data-e2e="feed-active-video"]';
    const SIDE = '#videoSideCard,#videoSideBar';
    const TAB = '[data-tabkey="semiTabcomment"],[aria-controls="semiTabPanelcomment"]';
    const LIST = '[data-e2e="comment-list"],#semiTabPanelcomment,#merge-all-comment-container';
    const BUTTON = '[data-e2e="feed-comment-icon"]';
    const css = document.createElement('style');
    css.textContent = `
      @keyframes pad-comments-up {
        from { translate:0 100% }
        to { translate:0 0 }
      }
      [data-pad-part], [data-pad-part="sheet"] :is(#videoSideCard,#videoSideBar,#relatedVideoCard) {
        transition:none!important;
      }
      [data-pad-anchor] { position:relative!important }
      [data-pad-part="screen"]:not([data-pad-measure]),[data-pad-part="sheet"]:not([data-pad-measure]) {
        position:absolute!important; box-sizing:border-box!important;
        left:0!important; right:0!important; margin:0!important;
        min-width:0!important; width:100%!important; max-width:100%!important;
        min-height:0!important; max-height:none!important;
        transform:none!important; transition:none!important;
      }
      [data-pad-part="screen"]:not([data-pad-measure]) {
        top:var(--pad-start)!important; bottom:auto!important;
        height:var(--pad-video)!important; translate:none!important;
        background:#000; overflow:hidden!important;
      }
      [data-pad-part="screen"]:not([data-pad-measure]) :is(.basePlayerContainer,.playerContainer,.douyin-player,.xgplayer) {
        width:100%!important; height:100%!important; max-width:100%!important;
        max-height:100%!important; min-width:0!important; min-height:0!important;
        margin-inline:0!important; left:0!important; transform:none!important;
      }
      [data-pad-part="screen"]:not([data-pad-measure]) video {
        object-fit:contain!important; object-position:50% 50%!important;
        width:100%!important; height:100%!important;
        max-width:100%!important; max-height:100%!important;
        inset:0!important; margin:auto!important; transform:none!important;
      }
      [data-pad-part="sheet"]:not([data-pad-measure]) {
        top:calc(var(--pad-start) + var(--pad-video))!important; bottom:auto!important;
        height:var(--pad-comments)!important;
        border-radius:20px 20px 0 0; overflow:hidden!important;
        background:var(--semi-color-bg-0,#17181c); z-index:1001!important;
        padding-bottom:env(safe-area-inset-bottom,0px);
        overscroll-behavior:contain;
      }
      [data-pad-part="sheet"]:not([data-pad-measure]) :is(#videoSideCard,#videoSideBar,#relatedVideoCard) {
        box-sizing:border-box!important; width:100%!important; min-width:0!important;
        max-width:100%!important; height:100%!important; min-height:0!important;
        max-height:100%!important; inset:0!important; transform:none!important;
        margin:0!important; transition:none!important;
      }
      [data-pad-part="sheet"]:not([data-pad-measure]) [data-e2e="comment-list"] { overscroll-behavior-y:contain }
      @media (prefers-reduced-motion:no-preference) {
        [data-pad-part="sheet"] { animation:pad-comments-up .24s cubic-bezier(.2,.75,.25,1) both!important }
      }
    `;
    document.head.append(css);
    const view = window.visualViewport;
    const CLOSE = '[aria-label*="关闭评论"],[title*="关闭评论"],[data-e2e="comment-close"],[data-e2e="close-comment"],[data-e2e="comment-panel-close"],#relatedVideoCard .semi-tabs + div svg';
    let state, feed, raf, intent = 0, until = 0, dismissed, verify = false;
    const hadList = new WeakSet();
    const recognized = new WeakSet();
    const resize = new ResizeObserver(queue);
    const watch = new MutationObserver(changes => {
      for (const m of changes) {
        const t = m.target;
        if (m.type === 'attributes') {
          if (t === feed || t === state?.sheet || t === state?.screen ||
              t.matches(SIDE + ',#relatedVideoCard,' + TAB + ',' + LIST) ||
              (state?.body && t !== state.base && state.sheet.contains(t) && t.contains(state.body))) {
            verify = true;
            queue();
            return;
          }
        } else if (t === feed || t.closest(SIDE) || [...m.addedNodes,...m.removedNodes].some(n =>
            n.nodeType === 1 && (n.matches(SIDE) || n.querySelector(SIDE)))) {
          queue();
          return;
        }
      }
    });
    function queue() {
      if (!raf) raf = requestAnimationFrame(update);
    }
    function clear() {
      if (!state) return;
      const {base, screen, sheet} = state;
      state = null;
      resize.disconnect();
      base.removeAttribute('data-pad-anchor');
      for (const key of ['--pad-start','--pad-video','--pad-comments']) base.style.removeProperty(key);
      screen.removeAttribute('data-pad-part');
      sheet.removeAttribute('data-pad-part');
      // 恢复页面原来的尺寸约束，也通知按窗口大小缓存视频尺寸的播放器。
      const notify = () => {
        if (!state && screen.isConnected) window.dispatchEvent(new Event('resize'));
      };
      requestAnimationFrame(notify);
      setTimeout(notify, 320);
    }
    function closed(node) {
      if (node.hidden || node.inert || node.getAttribute('aria-hidden') === 'true') return true;
      if (/^0(?:px|%)?$/.test(node.style.width) || node.style.opacity === '0') return true;
      const s = getComputedStyle(node);
      return s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0' ||
        s.contentVisibility === 'hidden';
    }
    function visiblePath(node, end) {
      for (let n = node; n; n = n.parentElement) {
        if (closed(n)) return false;
        if (n === end) return true;
      }
      return false;
    }
    // 优先使用可见的评论内容。部分版本的侧栏外框没有高度，实际内容为绝对定位。
    function nativeOpen(root, side, card, body, tab) {
      const pair = state ? [state.screen,state.sheet] : [];
      try {
        for (const n of pair) n.setAttribute('data-pad-measure','');
        const area = root.getBoundingClientRect();
        for (const node of [body,tab,card,side]) {
          if (!node) continue;
          const r = node.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) continue;
          let left = Math.max(0, r.left, area.left), right = Math.min(innerWidth,r.right,area.right);
          for (let n = node.parentElement; n && n !== root; n = n.parentElement) {
            const st = getComputedStyle(n);
            if (st.display === 'contents' || st.overflowX === 'visible') continue;
            const bounds = n.getBoundingClientRect();
            left = Math.max(left, bounds.left);
            right = Math.min(right, bounds.right);
          }
          if (right - left >= 2) return true;
        }
        return false;
      } finally {
        for (const n of pair) n.removeAttribute('data-pad-measure');
      }
    }
    function commentSide(root) {
      if (dismissed?.root === root && dismissed.side.isConnected) return;
      for (const side of root.querySelectorAll(SIDE)) {
        if (closed(side)) continue;
        const visible = sel => Array.from(side.querySelectorAll(sel)).filter(n => visiblePath(n, side));
        const tabs = visible(TAB);
        const tab = tabs.find(n => n.getAttribute('aria-selected') === 'true') || tabs[0];
        if (tab?.getAttribute('aria-selected') === 'false') continue;
        const list = visible(LIST);
        const body = list.find(n => n.matches('[data-e2e="comment-list"]')) || list[0];
        const card = visible('#relatedVideoCard')[0];
        if (!body && (side.querySelector(LIST) || hadList.has(side))) {
          // 有些版本保留隐藏的旧列表，当前页则直接展示评论标题和输入框。
          if (!card || !/全部评论/.test(card.innerText.slice(0,260))) continue;
        }
        if (!body && !tab) {
          if (!card?.childElementCount) continue;
          const title = card.textContent.slice(0,260);
          if (!recognized.has(card) && Date.now() >= intent && !/全部评论|评论区|留下你的精彩评论/.test(title)) continue;
          if (card.querySelector('[role="tab"][aria-selected="true"]') && !/全部评论/.test(title)) continue;
        }
        if ((!state || verify || state.side !== side) && !nativeOpen(root,side,card,body,tab)) continue;
        if (body) hadList.add(side);
        if (card && (body || tab || Date.now() < intent)) recognized.add(card);
        verify = false;
        return {side,body};
      }
    }
    function update() {
      raf = 0;
      if (Date.now() < until) queue();
      const v = portrait.matches ? active() : null;
      const root = v?.closest(FEED) || null;
      if (feed !== root) {
        clear();
        watch.disconnect();
        feed = root;
        dismissed = null;
        if (root) watch.observe(root, {subtree:true,childList:true,attributes:true,
          attributeFilter:['aria-selected','aria-hidden','hidden','inert','data-e2e','style','class']});
      }
      if (!root) return clear();
      const found = commentSide(root);
      if (!found) return clear();
      const {side,body} = found;
      const player = [v?.closest('.playerContainer'),v?.closest('.basePlayerContainer'),v?.closest(P)]
        .find(el => el && root.contains(el) && !el.contains(side));
      if (!player) return clear();
      // 找出播放器和评论栏各自所在的分支，父容器仍由抖音管理。
      let base = player.parentElement;
      while (base && !base.contains(side)) base = base.parentElement;
      if (!base || !root.contains(base)) return clear();
      let screen = player, sheet = side;
      while (screen.parentElement !== base) screen = screen.parentElement;
      while (sheet.parentElement !== base) sheet = sheet.parentElement;
      if (screen === sheet || closed(sheet)) return clear();
      if (state && (state.screen !== screen || state.sheet !== sheet || state.base !== base || state.side !== side)) clear();
      const r = base.getBoundingClientRect();
      if (r.width < 120 || r.height < 160) return clear();
      const offset = view?.offsetTop || 0;
      const start = Math.max(0, offset - r.top);
      const height = Math.round(Math.min(r.bottom, offset + (view?.height || innerHeight)) - r.top - start);
      if (height < 120) return clear();
      if (!state) {
        state = {base,screen,sheet,side,body};
        if (getComputedStyle(base).position === 'static') base.setAttribute('data-pad-anchor','');
        screen.setAttribute('data-pad-part','screen');
        sheet.setAttribute('data-pad-part','sheet');
        resize.observe(base);
      }
      state.body = body;
      const comments = Math.round(height * commentPercent / 100);
      for (const [key, value] of [['--pad-start',Math.round(start)],['--pad-video',height-comments],['--pad-comments',comments]]) {
        if (base.style.getPropertyValue(key) !== value+'px') base.style.setProperty(key,value+'px');
      }
    }
    function recheck() {
      until = Date.now() + 550;
      verify = true;
      queue();
    }
    function dismiss() {
      if (!state) return;
      dismissed = {root:feed,side:state.side};
      intent = 0;
      clear();
      recheck();
    }
    // 不阻止抖音处理原生点击。关闭后，残留的评论节点不能再次抢占视频高度。
    let press;
    window.addEventListener('pointerdown', e => {
      const icon = e.target.closest?.(BUTTON);
      press = icon && portrait.matches ? {icon, open:!!state && feed.contains(icon), time:Date.now()} : null;
      if (press && !press.open) {
        dismissed = null;
        intent = Date.now() + 1800;
        recheck();
      }
    }, {capture:true, passive:true});
    window.addEventListener('pointercancel', () => { press = null; }, true);
    document.addEventListener('click', e => {
      if (!portrait.matches || !e.target.closest) return;
      const t = e.target;
      const icon = t.closest(BUTTON);
      if (icon) {
        const beganOpen = press && Date.now() - press.time < 1800 ? press.open : !!state;
        press = null;
        if (beganOpen && state && feed.contains(t)) return dismiss();
        dismissed = null;
        intent = Date.now() + 1600;
        return recheck();
      }
      if (t.closest(TAB)) {
        dismissed = null;
        intent = Date.now() + 1600;
        return recheck();
      }
      if (!state) return;
      if (state.sheet.contains(t) && !t.closest('[data-e2e="comment-list"],[contenteditable="true"],input,textarea')) {
        const button = t.closest('button,[role="button"],[aria-label],[title]');
        const name = button?.getAttribute('aria-label') || button?.title || button?.textContent?.trim();
        if (t.closest(CLOSE) || /^(关闭|收起评论|close|×|✕)$/i.test(name) ||
            (t.closest('#relatedVideoCard .semi-tabs + div') && t.querySelector('svg'))) return dismiss();
      }
      recheck();
    }, true);
    window.addEventListener('popstate', recheck);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') recheck(); },true);
    portrait.addEventListener('change', recheck);
    window.addEventListener('resize', queue);
    view?.addEventListener('resize', queue);
    view?.addEventListener('scroll', queue);
    document.addEventListener('fullscreenchange', recheck);
    document.addEventListener('playing', queue, true);
    setInterval(() => { if (!document.hidden && (portrait.matches || state)) queue(); }, 450);
    queue();
  }

  function mount() {
    if (document.getElementById('dy-pad-tools')) return;
    const style = document.createElement('style');
    style.textContent = `
      :is(${P}), :is(${P}) * { -webkit-tap-highlight-color:transparent!important }
    `;
    document.head.append(style);

    const host = document.createElement('div');
    host.id = 'dy-pad-tools';
    host.style.cssText = 'all:initial;position:fixed;inset:max(10px,env(safe-area-inset-top,0px)) auto auto 50%;transform:translateX(-50%);width:max-content;z-index:2147483647;pointer-events:none';
    const root = host.attachShadow({mode:'open'});
    root.innerHTML = `
      <style>
        *{box-sizing:border-box;color:white;font:16px/1.4 system-ui; -webkit-tap-highlight-color:transparent}
        [hidden]{display:none!important}
        nav,div{display:flex;gap:6px;justify-content:center;align-items:center;flex-wrap:wrap}
        button,section{background:#15171dec;border:1px solid #ffffff45;border-radius:16px;pointer-events:auto}
        button{min-height:44px;padding:7px 14px;touch-action:manipulation;cursor:pointer}
        nav button{width:108px;background:#101116ad}
        button:active,button.on{background:#126657}
        section{position:absolute;top:52px;left:50%;transform:translateX(-50%);width:min(94vw,410px);
          padding:14px;max-height:calc(100dvh - 96px);overflow:auto;overscroll-behavior:contain}
        small,p{display:block;color:#c8d4e0;font-size:14px;margin:8px 0}
        input{flex:1;min-width:80px;height:44px;accent-color:#58e1ce}
        #quality button,#rate button,#dmArea button,#dmSize button{flex:auto}
        #dmArea button,#dmSize button{padding:7px 9px}
        .dmLine{justify-content:space-between;margin-bottom:8px}
        #dmHide{min-width:72px}
        #dmValue{min-width:52px;text-align:right}
        #dmStatus{min-height:40px}
        #dmCancel{position:absolute;top:52px;left:50%;transform:translateX(-50%);width:min(320px,92vw)}
        #dmNote{margin-bottom:0}
      </style>
      <nav><button id="fs">全屏</button><button id="settings">播放设置</button></nav>
      <section id="panel" hidden>
        <div><strong>播放设置</strong><small id="size"></small><button id="close">关闭</button></div>
        <small>清晰度</small><div id="quality"></div>
        <small>倍速</small><div id="rate"></div>
        <small>音量</small><div><button id="mute">静音</button>
          <input id="vol" aria-label="音量" type="range" min="0" max="100"><output id="level"></output></div>
        <div><button id="dm">弹幕设置</button></div>
        <p id="msg" role="status"></p>
      </section>
      <section id="dmPanel" hidden aria-label="弹幕设置">
        <div class="dmLine"><button id="dmBack">返回</button><strong>弹幕设置</strong><button id="dmClose">关闭</button></div>
        <div class="dmLine"><span>隐藏弹幕</span><button id="dmHide" role="switch" aria-checked="false">关</button></div>
        <small>不透明度</small>
        <div><input id="dmAlpha" type="range" min="10" max="100" step="5" aria-label="弹幕不透明度"><output id="dmValue"></output></div>
        <small>显示区域 · 从顶部开始</small>
        <div id="dmArea"></div>
        <small>文字大小 · 适用于可识别的文字弹幕</small>
        <div id="dmSize"></div>
        <p id="dmStatus" role="status"></p>
        <div><button id="dmReset">恢复默认</button><button id="dmBind">绑定底栏图标</button></div>
        <p id="dmNote"></p>
      </section>
      <button hidden id="dmCancel">请点底栏弹幕设置图标 · 取消</button>`;
    const $ = id => root.getElementById(id);
    const panel = $('panel'), dmPanel = $('dmPanel');
    const full = () => document.fullscreenElement || document.webkitFullscreenElement;
    function pin() {
      const f = full();
      const parent = f && !f.matches('video,iframe') ? f : document.body;
      if (host.parentNode !== parent) parent.append(host);
      // 将工具条放入浏览器顶层，避开网页播放器的遮罩。
      if (host.showPopover) {
        try {
          if (!host.hasAttribute('popover')) host.setAttribute('popover', 'manual');
          if (!host.matches(':popover-open')) host.showPopover();
        } catch { host.removeAttribute('popover'); }
      }
      $('fs').textContent = f ? '退出全屏' : '全屏';
    }
    pin();
    for (const type of ['fullscreenchange','webkitfullscreenchange']) {
      document.addEventListener(type, pin);
    }
    $('fs').onclick = async () => {
      const el = document.documentElement;
      try {
        if (full()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else await (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
      } catch { open('请使用 Edge 的网页全屏模式，或重试。'); }
    };
    for (const type of ['click','dblclick','touchstart','touchend','pointerdown','pointerup']) {
      host.addEventListener(type, e => e.stopPropagation());
    }
    let video, key, since, done, trial, lastList;
    let selectedAt = 0, duration, pending = '';
    const player = () => video?.closest(P);
    const label = el => el.textContent.trim().replace(/\s+/g, ' ');
    function signal(el, enter) {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const types = enter ? ['mouseover','mouseenter'] : ['mouseout','mouseleave'];
      for (const type of types) {
        el.dispatchEvent(new MouseEvent(type, {
          view:window, bubbles:type === 'mouseover' || type === 'mouseout',
          clientX:r.left + r.width/2, clientY:r.top + r.height/2
        }));
      }
    }
    function close() {
      panel.hidden = dmPanel.hidden = true;
      cancelBind();
    }
    function open(msg = '') {
      close();
      tick();
      panel.hidden = false;
      $('msg').textContent = msg;
      lastList = null;
      tick();
    }
    $('settings').onclick = () => panel.hidden ? open() : close();
    $('close').onclick = close;
    function add(id, title, fn) {
      const b = document.createElement('button');
      b.textContent = title;
      b.onclick = fn;
      $(id).append(b);
      return b;
    }

    function choices() {
      const menu = player()?.querySelector(Q);
      const list = new Map();
      for (const el of menu?.querySelectorAll(OPT) || []) {
        const name = label(el);
        if (!name || name.length > 32 || el.matches('[disabled],[aria-disabled="true"],.disabled')) continue;
        if (!list.has(name)) list.set(name, el);
      }
      return list;
    }
    function select(name, manual) {
      if (video !== active() || (!video?.poster && !video?.closest('[data-aweme-id],[data-video-id]') && key !== video?.currentSrc)) return tick();
      const el = choices().get(name);
      if (!el) return open('画质列表已变化，请重新选择。');
      done = true;
      selectedAt = Date.now();
      duration = video.duration;
      if (!el.matches('.active,.selected,[aria-selected="true"],[aria-checked="true"]')) el.click();
      if (manual) $('msg').textContent = '已请求 ' + name + '，请稍后核对视频尺寸。';
    }
    function tick() {
      if (document.hidden) return;
      if (!host.isConnected || (host.showPopover && host.hasAttribute('popover') && !host.matches(':popover-open'))) pin();
      const v = active();
      const id = v?.closest('[data-aweme-id],[data-video-id]');
      const k = id?.dataset.awemeId || id?.dataset.videoId || v?.poster || v?.currentSrc;
      if (video === v && v && key !== k && !id && !v.poster &&
          Date.now() - selectedAt < 4500 && Math.abs(duration-v.duration) < 0.25) key = k;
      if (video !== v || key !== k) {
        close();
        pending = ''; selectedAt = 0;
        video = v; key = k; done = !AUTO; trial = 0; since = Date.now();
        lastList = null;
        $('msg').textContent = '';
      }
      syncLayer();
      sound.track(v);
      if (!v) {
        if (!panel.hidden) {
          $('quality').textContent = '请先播放视频';
          $('size').textContent = '';
        }
        return;
      }
      const age = Date.now() - since;
      const auto = !done && !v.paused && age > 600 && age < 10000;
      if (!auto && panel.hidden) return;
      const list = choices();
      if (!list.size && trial < 2 && age > 700 + trial * 2400) {
        const menu = player()?.querySelector(Q);
        if (menu) {
          trial++;
          signal(menu, true);
          setTimeout(() => signal(menu, false), 850);
        }
      }
      if (auto && list.size) {
        const top = [...list.keys()].sort((a,b) => score(b) - score(a))[0];
        if (score(top) && top === pending) select(top, false);
        pending = top;
      }
      if (panel.hidden) return;
      const signature = JSON.stringify([...list.keys()]);
      if (signature !== lastList) {
        lastList = signature;
        $('quality').replaceChildren();
        for (const name of list.keys()) add('quality', name, () => select(name, true));
        if (!list.size) $('quality').textContent = '暂未读取到画质';
        add('quality', '刷新', () => { trial = 0; lastList = null; tick(); });
      }
      $('size').textContent = v.videoWidth ? v.videoWidth + ' × ' + v.videoHeight : '';
      for (const b of $('rate').children) b.classList.toggle('on', parseFloat(b.textContent) === v.playbackRate);
      $('mute').textContent = v.muted || !v.volume ? '取消静音' : '静音';
      $('vol').value = v.muted ? 0 : Math.round(v.volume * 100);
      $('level').textContent = $('vol').value + '%';
    }
    for (const rate of [0.5,0.75,1,1.25,1.5,2]) {
      add('rate', rate + '×', () => {
        const v = active();
        if (v) v.playbackRate = rate;
        tick();
      });
    }
    $('mute').onclick = () => {
      const v = active();
      if (!v) return;
      v.muted = !(v.muted || !v.volume);
      if (!v.volume) v.volume = 0.3;
      sound.remember(v);
      tick();
    };
    $('vol').oninput = e => {
      const v = active();
      if (!v) return;
      const x = e.target.value / 100;
      try {
        v.volume = x;
        if (Math.abs(v.volume-x) > 0.01) throw new Error();
        v.muted = !x;
        sound.remember(v);
      } catch { $('msg').textContent = '请使用平板音量键。'; }
      tick();
    };
    // 独立弹幕面板。只在弹幕渲染层上应用样式，不改变抖音自己的弹幕开关。
    const prefsKey = 'dy.pad.dm.14';
    const defaults = {hide:false, alpha:100, area:100, size:0};
    const areas = [25,50,75,100], sizes = [0,16,20,24,28];
    const prefs = {...defaults};
    let binding = '', learning = false, learnTimer;
    try {
      const s = JSON.parse(localStorage.getItem(prefsKey) || '{}');
      prefs.hide = s.hide === true;
      if (Number.isInteger(s.alpha) && s.alpha >= 10 && s.alpha <= 100) prefs.alpha = s.alpha;
      if (areas.includes(s.area)) prefs.area = s.area;
      if (sizes.includes(s.size)) prefs.size = s.size;
      if (typeof s.binding === 'string' && s.binding.length < 16000) binding = s.binding;
    } catch {}
    const dmStyle = document.createElement('style');
    document.head.append(dmStyle);
    const LAYER = '.danmu,.danmaku-layer,.danmu-layer,xg-danmu,dy-danmu,.xgplayer-danmu,.douyin-player-danmu,[data-e2e="danmaku-layer"],[data-e2e="danmu-layer"]';
    const ITEMS = '.danmu-item,.danmaku-item,xg-danmu-item,dy-danmu-item,[data-e2e="danmaku-item"],[class*="danmuItem"],[class*="danmakuItem"]';
    const BAR = '.douyin-player-controls,.xgplayer-controls,dy-controls,xg-controls,.danmakuContainer,[data-e2e="danmaku-container"]';
    let marked = [];
    function syncLayer() {
      const p = video?.closest('.basePlayerContainer') || player();
      const layers = [];
      if (p && (!dmPanel.hidden || dmStyle.textContent)) {
        for (const el of p.querySelectorAll(LAYER)) {
          if (el.closest(BAR + ',' + BOX) || el.querySelector('video,textarea,input,button') ||
              layers.some(parent => parent.contains(el))) continue;
          layers.push(el);
          if (!el.hasAttribute('data-pad-dm-layer')) el.setAttribute('data-pad-dm-layer', '');
        }
      }
      for (const old of marked) if (!layers.includes(old)) old.removeAttribute('data-pad-dm-layer');
      marked = layers;
      if (!dmPanel.hidden) {
        const hasText = layers.some(el => el.querySelector(ITEMS));
        const note = !layers.length ? '暂未识别到弹幕层。请确认抖音已开启弹幕，或换一条有弹幕的视频。'
          : prefs.hide ? '弹幕已由脚本隐藏。' : !hasText && prefs.size ?
          '当前未识别到可调整字号的文字弹幕。' : '已识别弹幕层。若无弹幕，请检查抖音的弹幕开关。';
        if ($('dmStatus').textContent !== note) $('dmStatus').textContent = note;
      }
    }
    function renderDM(save = false) {
      const {hide,alpha,area,size} = prefs;
      $('dmHide').textContent = hide ? '开' : '关';
      $('dmHide').classList.toggle('on', hide);
      $('dmHide').setAttribute('aria-checked', String(hide));
      $('dmAlpha').value = alpha;
      $('dmValue').textContent = alpha + '%';
      for (const b of $('dmArea').children) b.classList.toggle('on', +b.value === area);
      for (const b of $('dmSize').children) b.classList.toggle('on', +b.value === size);
      const target = '[data-pad-dm-layer]';
      let css = '';
      if (hide) css += target + '{visibility:hidden!important;opacity:0!important;pointer-events:none!important}';
      else if (alpha < 100) css += target + '{opacity:' + alpha/100 + '!important}';
      if (area < 100) css += target + '{clip-path:inset(0 0 ' + (100-area) + '% 0)!important}';
      if (size) css += target + ' :is(' + ITEMS + '),' + target + ' :is(' + ITEMS + ') span{font-size:' + size + 'px!important}';
      dmStyle.textContent = css;
      $('dmNote').textContent = binding ? '已绑定底栏图标。点“解除绑定”可取消。' : '底栏图标点不开时，可手动绑定一次。';
      $('dmBind').textContent = binding ? '解除绑定' : '绑定底栏图标';
      if (save) {
        try { localStorage.setItem(prefsKey, JSON.stringify({...prefs,binding})); }
        catch { $('dmNote').textContent = '浏览器禁止保存，设置仅本页有效。'; }
      }
      syncLayer();
    }
    function cancelBind() {
      clearTimeout(learnTimer);
      learning = false;
      $('dmCancel').hidden = true;
    }
    function danmu() {
      close();
      tick();
      dmPanel.hidden = false;
      dmPanel.scrollTop = 0;
      renderDM();
    }
    $('dm').onclick = danmu;
    $('dmClose').onclick = close;
    $('dmBack').onclick = () => open();
    $('dmHide').onclick = () => { prefs.hide = !prefs.hide; renderDM(true); };
    $('dmAlpha').oninput = e => { prefs.alpha = +e.target.value; renderDM(true); };
    for (const n of areas) add('dmArea', n === 100 ? '全屏' : n + '%', () => {
      prefs.area = n; renderDM(true);
    }).value = n;
    for (const n of sizes) add('dmSize', n ? n + 'px' : '默认', () => {
      prefs.size = n; renderDM(true);
    }).value = n;
    $('dmReset').onclick = () => { Object.assign(prefs, defaults); renderDM(true); };
    $('dmBind').onclick = () => {
      if (binding) { binding = ''; renderDM(true); return; }
      close();
      learning = true;
      $('dmCancel').hidden = false;
      learnTimer = setTimeout(cancelBind, 15000);
    };
    $('dmCancel').onclick = () => danmu();
    // 只记住底栏矢量图标的形状，不记录屏幕坐标或网页内容。
    function iconOf(t) {
      let svg = t.closest('svg');
      if (!svg) {
        const r = t.getBoundingClientRect();
        if (r.width > 110 || r.height > 110) return;
        const icons = t.querySelectorAll('svg');
        if (icons.length === 1) svg = icons[0];
      }
      if (!svg || !svg.closest(BAR + ',' + P)) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width > 90 || rect.height > 90) return;
      const shape = [...svg.querySelectorAll('path,use')].map(n =>
        n.getAttribute('d') || n.getAttribute('href') || n.getAttribute('xlink:href') || ''
      ).join('|');
      if (shape.length > 3 && shape.length < 16000) return {svg, shape};
    }
    renderDM();

    // 只处理指定的三个触控入口，不拦截菜单里的选项、进度条或其他按钮。
    function trigger(t) {
      if (!t?.closest || t === host || t.closest(OPT + ',.xg-options-list,input,textarea,[contenteditable="true"]')) return;
      if (learning) return ['bind', t.closest('svg') || t];
      if (binding) {
        const chosen = iconOf(t);
        if (chosen?.shape === binding) return ['dm', t.closest('svg') || t];
      }
      const d = t.closest(D);
      if (d && !t.closest('[role="slider"],[role="switch"]')) {
        if (!t.closest(BOX) || d.matches(BOX) || t.closest('.danmu-setting-icon,.danmaku-setting-icon')) return ['dm', d];
      }
      const wrap = t.closest(BOX);
      if (wrap) {
        if (t.closest('[role="slider"],[role="switch"],[role="option"],input,textarea')) return;
        const r = wrap.getBoundingClientRect();
        if (r.width <= 90 && r.height <= 90) return ['dm', wrap];
        return;
      }
      if (!t.closest(P) && !t.closest(BAR)) return;
      for (let n = t, i = 0; n && i < 6; n = n.parentElement, i++) {
        if (n.matches(BAR + ',' + P)) break;
        const hint = n.getAttribute('title') || n.getAttribute('aria-label') || n.getAttribute('data-tooltip') || '';
        if (/弹幕设置|设置弹幕/.test(hint) || (n.childElementCount < 5 && /^弹幕设置$/.test(label(n)))) return ['dm', n];
      }
      const q = t.closest(Q);
      if (q) return ['quality', q];
      const r = t.closest(R);
      if (r) return ['rate', r];
      const icon = t.closest('xg-icon,dy-icon,button,[role="button"],.danmu-setting-btn');
      if (!icon) return;
      const text = icon.title || icon.getAttribute('aria-label') || label(icon);
      if (/^弹幕设置$/.test(text)) return ['dm', icon];
      if (/^倍速$/.test(text)) return ['rate', icon];
      if (/^(画质|清晰度)$/.test(text)) return ['quality', icon];
    }
    let tap, blocked;
    window.addEventListener('pointerdown', e => {
      tap = blocked = null;
      if (e.target === host) return;
      if (!panel.hidden || !dmPanel.hidden) close();
      if ((e.pointerType !== 'touch' && !learning) || !e.isPrimary) return;
      const hit = trigger(e.target);
      if (!hit) return;
      tap = {hit, x:e.clientX, y:e.clientY, id:e.pointerId};
      e.stopPropagation();
    }, true);
    window.addEventListener('pointercancel', () => { tap = null; }, true);
    window.addEventListener('pointerup', e => {
      if (!tap || e.pointerId !== tap.id) return;
      const {hit, x, y} = tap;
      tap = null;
      if (Math.hypot(e.clientX-x, e.clientY-y) > 14) return;
      e.stopPropagation();
      blocked = {node:hit[1], time:Date.now()};
      if (hit[0] === 'bind') {
        const chosen = iconOf(hit[1]);
        danmu();
        if (chosen) { binding = chosen.shape; renderDM(true); }
        else $('dmNote').textContent = '未识别到底栏图标，请重试并点图标中心，或使用顶部入口。';
      } else if (hit[0] === 'dm') danmu();
      else {
        open();
        const group = $(hit[0]);
        if (group.offsetTop + group.offsetHeight > panel.clientHeight) panel.scrollTop = group.offsetTop - 40;
        else panel.scrollTop = 0;
      }
    }, true);
    window.addEventListener('click', e => {
      if (blocked && Date.now() - blocked.time < 650 && e.isTrusted && blocked.node.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        blocked = null;
        return;
      }
      if (e.isTrusted && e.target !== host && !learning && trigger(e.target)?.[0] === 'dm') {
        e.preventDefault();
        e.stopPropagation();
        danmu();
      }
    }, true);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    tick();
    setInterval(tick, 400);
    portraitComments();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, {once:true});
  } else mount();
})();
