// PJAX ソフト遷移: 内部リンクではページ全体を読み直さず body の中身だけ差し替える。
// #radio-audio と #radio-player-bar (＋水面/エフェクトの canvas) は差し替え範囲の外に
// 残すため、ラジオ再生は遷移しても途切れない。
//
// このスクリプトは <head> で同期読み込みするのが前提。ページ固有 inline スクリプトが
// 張る setInterval / setTimeout / document・window リスナーを記録して遷移時に解除する
// ため、inline スクリプトより先にタイマー/リスナーのラッパーを仕込む必要がある。
(function () {
    if (!window.history || !window.DOMParser || !window.fetch) return;
    history.scrollRestoration = 'manual';

    // 差し替えずに残す要素 (再生中の audio、プレイヤーバー、水面/机/エフェクト canvas)
    var PRESERVE_IDS = ['radio-audio', 'radio-player-bar', 'theme-water-canvas', 'theme-desks', 'fx-canvas', 'water-debug'];

    // ---- ページ固有タイマー/リスナーの記録と後始末 ----
    var trackDepth = 0;
    var initialTracking = true; // 初回ロード中 (inline + defer 実行) は記録対象
    var pageTimeouts = new Set();
    var pageIntervals = new Set();
    var pageListeners = []; // {target, type, handler, options}
    var pjaxInit = false;   // PJAX 初期化中は DOMContentLoaded 登録を即時実行に振り替える
    var domReadyQueue = [];

    // 初回ロード中は解析中 (readyState=loading) の inline スクリプトだけを記録対象にする。
    // defer の共有 JS は readyState=interactive で走るため記録されず、常駐リスナーは残る。
    function tracking() {
        return trackDepth > 0 || (initialTracking && document.readyState === 'loading');
    }

    window.__anTrack = function (fn) {
        trackDepth++;
        try { return fn(); } finally { trackDepth--; }
    };

    var origSetTimeout = window.setTimeout;
    var origSetInterval = window.setInterval;
    var origClearTimeout = window.clearTimeout;
    var origClearInterval = window.clearInterval;

    function wrapCallback(cb) {
        if (typeof cb !== 'function') return cb;
        return function () {
            // チェーンするタイマー (タイピング等) も同じページのものとして記録する
            trackDepth++;
            try { return cb.apply(this, arguments); } finally { trackDepth--; }
        };
    }

    window.setTimeout = function (cb, delay) {
        var args = Array.prototype.slice.call(arguments, 2);
        if (!tracking()) return origSetTimeout.apply(window, [cb, delay].concat(args));
        var id = origSetTimeout.apply(window, [function () {
            pageTimeouts.delete(id);
            wrapCallback(cb).apply(null, args);
        }, delay]);
        pageTimeouts.add(id);
        return id;
    };
    window.setInterval = function (cb, delay) {
        var args = Array.prototype.slice.call(arguments, 2);
        if (!tracking()) return origSetInterval.apply(window, [cb, delay].concat(args));
        var wrapped = wrapCallback(cb);
        var id = origSetInterval.apply(window, [function () { wrapped.apply(null, args); }, delay]);
        pageIntervals.add(id);
        return id;
    };
    window.clearTimeout = function (id) { pageTimeouts.delete(id); return origClearTimeout.call(window, id); };
    window.clearInterval = function (id) { pageIntervals.delete(id); return origClearInterval.call(window, id); };

    function wrapAddEventListener(target) {
        var origAdd = target.addEventListener;
        var origRemove = target.removeEventListener;
        target.addEventListener = function (type, handler, options) {
            if (pjaxInit && type === 'DOMContentLoaded' && typeof handler === 'function') {
                domReadyQueue.push(handler);
                return;
            }
            if (tracking() && typeof handler === 'function') {
                pageListeners.push({ target: target, type: type, handler: handler, options: options });
            }
            return origAdd.call(target, type, handler, options);
        };
        target.removeEventListener = function (type, handler, options) {
            pageListeners = pageListeners.filter(function (l) {
                return !(l.target === target && l.type === type && l.handler === handler);
            });
            return origRemove.call(target, type, handler, options);
        };
    }
    var origDocAdd = document.addEventListener;
    var origWinAdd = window.addEventListener;
    wrapAddEventListener(document);
    wrapAddEventListener(window);

    function cleanupPage() {
        pageTimeouts.forEach(function (id) { origClearTimeout.call(window, id); });
        pageIntervals.forEach(function (id) { origClearInterval.call(window, id); });
        pageTimeouts.clear();
        pageIntervals.clear();
        pageListeners.forEach(function (l) {
            var capture = !!(l.options && (l.options === true || l.options.capture));
            l.target.removeEventListener(l.type, l.handler, capture);
        });
        pageListeners = [];
        if (typeof window.stopTelemetry === 'function') window.stopTelemetry();
    }

    // 初回ロード分の記録は DOMContentLoaded で打ち切る。
    // このハンドラは head で最初に登録されるため、共有 JS の初期化ハンドラより先に走り、
    // radio / effects 等の常駐リスナーは記録対象にならない。
    origDocAdd.call(document, 'DOMContentLoaded', function () {
        initialTracking = false;
        // body 末尾の共有 JS も読込済みとして記録する (再読込すると const 再宣言で落ちる)
        document.querySelectorAll('script[src]').forEach(function (s) {
            loadedScripts.add(scriptKey(s.getAttribute('src')));
        });
        // 初期ページの <head> 内 <style> はページ固有としてタグ付けし、遷移時に差し替える
        document.head.querySelectorAll('style').forEach(function (s) { s.setAttribute('data-pjax-style', ''); });
        if (!history.state || !history.state.anPjax) {
            history.replaceState({ anPjax: 1, scroll: window.scrollY }, '', location.href);
        }
    });

    // ---- 外部スクリプトの読込管理 (読込済みは再読込しない) ----
    var loadedScripts = new Set();
    function scriptKey(src) {
        try { return new URL(src, location.href).pathname; } catch (e) { return src; }
    }
    document.querySelectorAll('script[src]').forEach(function (s) {
        loadedScripts.add(scriptKey(s.getAttribute('src')));
    });
    function loadScript(src) {
        var key = scriptKey(src);
        if (loadedScripts.has(key)) return Promise.resolve();
        return new Promise(function (resolve, reject) {
            var el = document.createElement('script');
            el.src = src;
            el.onload = function () { loadedScripts.add(key); resolve(); };
            el.onerror = function () { reject(new Error('script load failed: ' + src)); };
            document.head.appendChild(el);
        });
    }

    function isPageUrl(u) {
        if (u.origin !== location.origin) return false;
        if (u.pathname === '/legacy-moved.html') return false;
        return u.pathname === '/' || u.pathname.endsWith('/') || u.pathname.endsWith('.html');
    }

    // ---- head の同期 (title / meta description / ページ固有 style / 不足 stylesheet) ----
    function syncHead(doc, baseUrl) {
        var newTitle = doc.querySelector('title');
        var titleEl = document.querySelector('title');
        if (newTitle && titleEl) {
            titleEl.textContent = newTitle.textContent;
            var i18nKey = newTitle.getAttribute('data-i18n');
            if (i18nKey) titleEl.setAttribute('data-i18n', i18nKey);
            else titleEl.removeAttribute('data-i18n');
        }
        document.title = doc.title;

        var newDesc = doc.querySelector('meta[name="description"]');
        var descEl = document.querySelector('meta[name="description"]');
        if (newDesc && descEl) descEl.setAttribute('content', newDesc.getAttribute('content') || '');
        else if (newDesc && !descEl) document.head.appendChild(document.importNode(newDesc, true));
        else if (!newDesc && descEl) descEl.remove();

        document.head.querySelectorAll('style[data-pjax-style]').forEach(function (s) { s.remove(); });
        doc.head.querySelectorAll('style').forEach(function (s) {
            var clone = document.importNode(s, true);
            clone.setAttribute('data-pjax-style', '');
            document.head.appendChild(clone);
        });

        var haveCss = new Set();
        document.head.querySelectorAll('link[rel="stylesheet"]').forEach(function (l) { haveCss.add(l.href); });
        doc.head.querySelectorAll('link[rel="stylesheet"]').forEach(function (l) {
            var abs = new URL(l.getAttribute('href'), baseUrl).href;
            if (!haveCss.has(abs)) {
                var clone = document.importNode(l, true);
                clone.setAttribute('href', abs);
                document.head.appendChild(clone);
            }
        });
    }

    // ---- body の差し替えとページ初期化 ----
    function swapAndInit(doc, baseUrl) {
        cleanupPage();

        var preserved = [];
        PRESERVE_IDS.forEach(function (id) {
            var el = document.getElementById(id);
            if (el) preserved.push(el);
        });

        // 実行対象スクリプトを文書順に収集 (head の CDN → body の順)
        var scriptQueue = [];
        doc.querySelectorAll('script').forEach(function (s) {
            var type = (s.getAttribute('type') || '').toLowerCase();
            if (type === 'application/json') return; // SSI blob は DOM に置くだけ
            if (s.src) scriptQueue.push({ src: new URL(s.getAttribute('src'), baseUrl).href });
            else if (s.textContent.trim()) scriptQueue.push({ code: s.textContent });
        });

        // body の中身を差し替え (audio / プレイヤーバー等は残す)
        Array.prototype.slice.call(document.body.childNodes).forEach(function (n) {
            if (preserved.indexOf(n) === -1) n.remove();
        });
        Array.prototype.slice.call(doc.body.childNodes).forEach(function (n) {
            if (n.nodeType === 1) {
                if (PRESERVE_IDS.indexOf(n.id) !== -1) return;
                if (n.tagName === 'SCRIPT') {
                    var type = (n.getAttribute('type') || '').toLowerCase();
                    if (type !== 'application/json') return; // 実行は scriptQueue 側で行う
                }
            }
            document.body.appendChild(document.importNode(n, true));
        });
        document.body.className = doc.body.className;
        if (typeof window.applySiteTheme === 'function' && typeof window.getSiteTheme === 'function') {
            window.applySiteTheme(window.getSiteTheme());
        }
        syncHead(doc, baseUrl);

        // スクリプトを順に実行。inline は間接 eval で実行する:
        // トップレベル let/const がグローバル字句環境を汚さず再訪時も再宣言エラーにならず、
        // function 宣言はグローバル化されて onclick 属性から呼べる。
        pjaxInit = true;
        window.__anPjaxNav = true;
        var chain = Promise.resolve();
        scriptQueue.forEach(function (item) {
            chain = chain.then(function () {
                if (item.src) return loadScript(item.src);
                window.__anTrack(function () {
                    try { (0, eval)(item.code); }
                    catch (e) { console.error('[PJAX inline script]', e); }
                });
            });
        });
        return chain.then(function () {
            // inline が登録した DOMContentLoaded ハンドラを登録順に実行
            var queue = domReadyQueue;
            domReadyQueue = [];
            queue.forEach(function (fn) {
                window.__anTrack(function () {
                    try { fn(); } catch (e) { console.error('[PJAX DOMContentLoaded]', e); }
                });
            });
            if (typeof window.__anInitPage === 'function') window.__anInitPage();
            if (typeof window.applyI18n === 'function') window.applyI18n();
            document.dispatchEvent(new CustomEvent('an-pjax'));
        }).finally(function () {
            pjaxInit = false;
            window.__anPjaxNav = false;
        });
    }

    var domReady = document.readyState !== 'loading';
    origDocAdd.call(document, 'DOMContentLoaded', function () { domReady = true; });
    var navToken = 0;
    // 現在表示中のページ (hash を除く)。同一ページ内のアンカー移動と
    // ページ遷移を popstate で見分けるために使う
    var currentPageKey = location.pathname + location.search;
    function navigate(url, push, restoreScroll) {
        var token = ++navToken;
        // 離れるページのスクロール位置を現在の history state に保存
        if (push) {
            history.replaceState({ anPjax: 1, scroll: window.scrollY }, '', location.href);
        }
        fetch(url, { credentials: 'same-origin' }).then(function (r) {
            if (!r.ok) throw new Error('bad response: ' + r.status);
            return r.text();
        }).then(function (html) {
            if (token !== navToken) return;
            var doc = new DOMParser().parseFromString(html, 'text/html');
            if (!doc.body || !doc.querySelector('#radio-player-bar')) throw new Error('unexpected page');
            // 依存スクリプトの読込失敗時は現在のページを壊さず通常遷移へ
            var deps = [];
            doc.querySelectorAll('script[src]').forEach(function (s) { deps.push(new URL(s.getAttribute('src'), url).href); });
            var chain = Promise.resolve();
            deps.forEach(function (src) { chain = chain.then(function () { return loadScript(src); }); });
            return chain.then(function () {
                if (token !== navToken) return;
                var dest = new URL(url, location.href);
                currentPageKey = dest.pathname + dest.search;
                if (push) history.pushState({ anPjax: 1, scroll: 0 }, '', url);
                return swapAndInit(doc, url).then(function () {
                    if (token !== navToken) return;
                    var u = new URL(url, location.href);
                    if (restoreScroll != null) {
                        window.scrollTo(0, restoreScroll);
                    } else if (u.hash) {
                        var target = document.getElementById(decodeURIComponent(u.hash.slice(1)));
                        if (target) target.scrollIntoView();
                        else window.scrollTo(0, 0);
                    } else {
                        window.scrollTo(0, 0);
                    }
                });
            });
        }).catch(function () {
            if (token === navToken) location.href = url;
        });
    }

    origDocAdd.call(document, 'click', function (e) {
        if (!domReady) return; // 初回ロード完了前は通常遷移に任せる (defer 実行との競合回避)
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target.closest && e.target.closest('a[href]');
        if (!a || a.hasAttribute('download')) return;
        if (a.target && a.target !== '_self') return;
        var u;
        try { u = new URL(a.href, location.href); } catch (err) { return; }
        if (!isPageUrl(u)) return;
        if (u.pathname === location.pathname && u.search === location.search) {
            if (u.hash) {
                // 戻るボタンでこの位置へ帰れるよう、現在位置を今の history entry に保存する。
                // スクロール自体はブラウザのアンカー移動に任せる
                history.replaceState({ anPjax: 1, scroll: window.scrollY }, '', location.href);
                return;
            }
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        e.preventDefault();
        navigate(u.href, true, null);
    });

    origWinAdd.call(window, 'popstate', function (e) {
        // 同一ページ内のアンカー移動でも popstate は発火する (state は null)。
        // その場合はページ差し替えをせず、アンカー先へスクロールするだけにする
        if (location.pathname + location.search === currentPageKey) {
            if (location.hash) {
                var target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
                if (target) target.scrollIntoView();
            } else if (e.state && typeof e.state.scroll === 'number') {
                window.scrollTo(0, e.state.scroll);
            } else {
                window.scrollTo(0, 0);
            }
            return;
        }
        var scroll = e.state && typeof e.state.scroll === 'number' ? e.state.scroll : 0;
        navigate(location.href, false, scroll);
    });
})();
