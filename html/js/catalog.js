// catalog.js — gadget / smartphone / infrastructure 共通カタログ描画
// 各ページは SSI で埋め込まれた JSON (config.json) を Catalog.init({...}) で渡す。
// ページ固有の差分は options で吸収する:
//   dataId       : JSON が入っている script 要素の id
//   itemsKey     : 一覧データのキー ('items' | 'devices' | 'services')
//   ids          : { title, desc, filters, grid, overlay, modal, content } の要素 id 群
//   card         : 'media' (画像カード) | 'service' (インフラ用テキストカード)
//   cardSpecRows : media カード内に挟む簡易スペック行 [[ラベル, キー], ...] (smartphone 用)
//   iconMode     : 'fa' (FontAwesome クラス文字列) | 'renderIcon' (script.js の変換層)
//   filterBtnClass: フィルターボタンへの追加クラス
//   specsHeading / markdownHeading / noLogLabel: モーダル内の見出し文言
//   onData       : データ読み込み直後のページ固有処理 (infrastructure のトポロジー反映)
// i18n: config 由来テキストは loc() 経由で *_en フィールドを拾う (i18n.js 未読込時は日本語)。
//       言語切替 ("an-langchange") でタイトル・説明・フィルター・カード・開いているモーダルを再描画する。
const Catalog = (() => {
    let cfg = null;
    let data = null;
    let activeFilter = 'all';
    let openItemId = null;

    const DEFAULT_STATUS_COLOR = 'bg-[#fca73f]/20 border-[#fca73f]/40 text-[#fca73f]';

    function init(options) {
        cfg = Object.assign({
            cardSpecRows: null,
            specsHeading: '// HARDWARE SPECIFICATIONS',
            markdownHeading: '// DETAILED LOG',
            noLogLabel: '// NO DETAILED LOG YET',
            iconMode: 'fa',
            filterBtnClass: '',
            onData: null
        }, options);
        document.addEventListener('DOMContentLoaded', load);
        document.addEventListener('an-langchange', () => { if (data) renderAll(); });
    }

    // config の *_en フィールドを拾う。i18n.js が無ければ従来通り元の値
    function loc(obj, field) {
        if (typeof window !== 'undefined' && typeof window.anLoc === 'function') {
            return window.anLoc(obj, field);
        }
        return obj ? obj[field] : undefined;
    }

    function locList(obj, field) {
        const v = loc(obj, field);
        return Array.isArray(v) ? v : (obj[field] || []);
    }

    function load() {
        try {
            const el = document.getElementById(cfg.dataId);
            if (!el) return;

            const text = el.textContent.trim();
            if (text.startsWith('<') || text.includes('<!DOCTYPE')) {
                console.error('[Catalog SSI Error] ' + cfg.dataId + ' の読み込みに失敗しました。');
                return;
            }

            data = JSON.parse(text);
            renderAll();
        } catch (e) {
            console.error('[Catalog Data Parse Error]', e);
        }
    }

    // 初回描画と言語切替時の再描画で共通。フィルター選択と開いているモーダルは保持する
    function renderAll() {
        if (cfg.ids.title && data.sectionTitle) {
            const titleEl = document.getElementById(cfg.ids.title);
            if (titleEl) titleEl.innerText = loc(data, 'sectionTitle');
        }
        if (cfg.ids.desc && data.description) {
            const descEl = document.getElementById(cfg.ids.desc);
            if (descEl) descEl.innerText = loc(data, 'description');
        }

        if (typeof cfg.onData === 'function') cfg.onData(data);

        renderFilters();
        renderItems();

        if (openItemId) {
            const content = document.getElementById(cfg.ids.content);
            const expanded = content
                ? Array.from(content.querySelectorAll('[id^="spec-detail-"]:not(.hidden)')).map(el => el.id)
                : [];
            open(openItemId).then(() => {
                expanded.forEach(id => {
                    const el = document.getElementById(id);
                    if (el && el.classList.contains('hidden')) toggleSpec(id);
                });
            });
        }
    }

    function allItems() {
        return data ? (data[cfg.itemsKey] || []) : [];
    }

    function iconHtml(icon) {
        // アイコンは sprite (renderIcon) に統一する。renderIcon が無い場合のみ FontAwesome クラスで描く
        if (typeof renderIcon === 'function') {
            return renderIcon(icon, 'w-4 h-4 fill-current');
        }
        return `<i class="${icon}"></i>`;
    }

    function renderFilters() {
        const container = document.getElementById(cfg.ids.filters);
        if (!container || !data.categories) return;

        container.innerHTML = data.categories.map(cat => `
            <button onclick="Catalog.filter('${cat.id}')" class="px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold transition flex items-center gap-2 ${cfg.filterBtnClass} ${activeFilter === cat.id ? 'bg-slate-900 text-[#fca73f] shadow-md' : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'}">
                ${iconHtml(cat.icon)}
                <span>${loc(cat, 'label')}</span>
            </button>
        `).join('');
    }

    function filter(catId) {
        activeFilter = catId;
        renderFilters();
        renderItems();
    }

    function tagsHtml(tags) {
        return (tags || []).map(t => `
            <span class="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/60 text-[10px] font-mono">#${t}</span>
        `).join('');
    }

    function renderItems() {
        const grid = document.getElementById(cfg.ids.grid);
        if (!grid || !data) return;

        const filtered = activeFilter === 'all'
            ? allItems()
            : allItems().filter(item => item.category === activeFilter);

        grid.innerHTML = filtered.map(item => cfg.card === 'service' ? serviceCard(item) : mediaCard(item)).join('');
    }

    // 画像付きカード (gadget / smartphone)
    function mediaCard(item) {
        let specBox = '';
        if (cfg.cardSpecRows) {
            specBox = `
                <div class="bg-slate-950/60 rounded-xl p-3 border border-slate-800 space-y-1 font-mono text-[11px]">
                    ${cfg.cardSpecRows.map(([label, key]) => `
                        <div class="flex justify-between"><span class="text-slate-500">${label}:</span><span class="text-slate-200 truncate pl-2">${loc(item, key) || '--'}</span></div>
                    `).join('')}
                </div>
            `;
        }

        return `
            <div onclick="Catalog.open('${item.id}')" class="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden backdrop-blur-md shadow-xl hover:border-[#fca73f]/50 transition duration-300 cursor-pointer flex flex-col justify-between group">
                <div>
                    <div class="h-48 bg-slate-950 relative overflow-hidden">
                        <img src="${item.image || '/heroImage/profile.webp'}" alt="${loc(item, 'name')}" class="w-full h-full object-cover group-hover:scale-105 transition duration-500">
                        <span class="absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border backdrop-blur-md ${item.statusColor || DEFAULT_STATUS_COLOR}">
                            ${loc(item, 'status')}
                        </span>
                    </div>

                    <div class="p-5 space-y-3">
                        <div>
                            <div class="text-[10px] font-mono text-[#fca73f] font-bold uppercase tracking-wider">${loc(item, 'model') || ''}</div>
                            <h2 class="text-lg font-bold font-mono text-white group-hover:text-[#fca73f] transition">${loc(item, 'name')}</h2>
                        </div>

                        ${specBox}

                        <p class="text-slate-400 text-xs line-clamp-2 font-sans pt-1 leading-relaxed">${loc(item, 'summary') || ''}</p>
                    </div>
                </div>

                <div class="p-5 pt-0 flex flex-wrap gap-1.5">
                    ${tagsHtml(locList(item, 'tags'))}
                </div>
            </div>
        `;
    }

    // テキストカード (infrastructure)
    function serviceCard(item) {
        return `
            <div onclick="Catalog.open('${item.id}')" class="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 backdrop-blur-md shadow-xl hover:border-[#fca73f]/50 transition duration-300 cursor-pointer flex flex-col justify-between group">
                <div class="space-y-4">
                    <div class="flex items-center justify-between">
                        <span class="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border backdrop-blur-md ${item.statusColor || DEFAULT_STATUS_COLOR}">
                            ${loc(item, 'status')}
                        </span>
                        <span class="text-[10px] font-mono text-slate-400 uppercase tracking-wider">${loc(item, 'type') || 'Container'}</span>
                    </div>

                    <div>
                        <h3 class="text-lg font-bold font-mono text-white group-hover:text-[#fca73f] transition">${loc(item, 'name')}</h3>
                        <p class="text-slate-400 text-xs line-clamp-2 font-sans mt-2 leading-relaxed">${loc(item, 'summary') || ''}</p>
                    </div>

                    ${item.ports && item.ports.length > 0 ? `
                        <div class="flex flex-wrap gap-1 font-mono text-[10px]">
                            <span class="text-slate-500 py-0.5 pr-1">PORTS:</span>
                            ${item.ports.map(p => `<span class="px-1.5 py-0.5 rounded bg-slate-950 text-[#fca73f] border border-slate-800">${p}</span>`).join('')}
                        </div>
                    ` : ''}
                </div>

                <div class="pt-4 mt-4 border-t border-slate-800 flex flex-wrap gap-1.5">
                    ${tagsHtml(locList(item, 'tags'))}
                </div>
            </div>
        `;
    }

    // SPECIFICATIONS (文字列 = 単純行 / オブジェクト = アコーディオン)
    function specsHtml(item) {
        return Object.entries(loc(item, 'specs') || {}).map(([k, v], idx) => {
            if (typeof v === 'string') {
                return `
                    <div class="flex justify-between py-2 border-b border-slate-200 text-xs font-mono">
                        <span class="text-slate-500">${k}:</span>
                        <span class="text-slate-900 font-bold">${v}</span>
                    </div>
                `;
            }

            if (typeof v === 'object' && v !== null) {
                const detailId = `spec-detail-${idx}`;
                const detailsList = Object.entries(v.details || {}).map(([subK, subV]) => `
                    <div class="flex flex-col sm:flex-row sm:justify-between py-1 text-[11px] font-mono text-slate-600 border-b border-slate-100 last:border-none gap-0.5 sm:gap-2">
                        <span class="text-slate-400 font-medium">• ${subK}:</span>
                        <span class="text-slate-800 font-semibold text-right">${subV}</span>
                    </div>
                `).join('');

                return `
                    <div class="border-b border-slate-200 py-1.5 font-mono text-xs">
                        <button onclick="Catalog.toggleSpec('${detailId}')" class="w-full flex items-center justify-between hover:bg-slate-50 p-1.5 rounded-lg transition text-left group">
                            <div class="flex items-center gap-2 min-w-0 pr-2">
                                <i id="${detailId}-icon" class="fa-solid fa-chevron-right text-[10px] text-[#fca73f] transition-transform duration-200 flex-shrink-0"></i>
                                <span class="text-slate-500 flex-shrink-0">${k}:</span>
                                <span class="text-slate-900 font-bold truncate">${v.summary || ''}</span>
                            </div>
                            <span class="text-[10px] font-bold text-[#fca73f] group-hover:underline flex-shrink-0">DETAILS</span>
                        </button>

                        <div id="${detailId}" class="hidden pl-6 pr-2 py-2 mt-1 bg-slate-50 rounded-xl space-y-0.5 border border-slate-200/80">
                            ${detailsList}
                        </div>
                    </div>
                `;
            }
            return '';
        }).join('');
    }

    function toggleSpec(detailId) {
        const detailEl = document.getElementById(detailId);
        const iconEl = document.getElementById(`${detailId}-icon`);
        if (!detailEl) return;

        detailEl.classList.toggle('hidden');
        if (iconEl) {
            iconEl.classList.toggle('rotate-90');
        }
    }

    // スタック内コンテナ一覧 (infrastructure の services のみが持つ)
    function containersHtml(item) {
        if (!Array.isArray(item.containers) || item.containers.length === 0) return '';

        return `
            <div class="bg-slate-900 rounded-2xl p-4 border border-slate-800 space-y-3 font-mono text-xs text-white shadow-inner">
                <div class="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span class="font-bold text-[#fca73f] uppercase">// STACK CONTAINERS (${item.containers.length})</span>
                    <span class="text-[10px] text-slate-400">RUNTIME NODES</span>
                </div>
                <div class="space-y-2.5">
                    ${item.containers.map(c => `
                        <div class="bg-slate-950/90 border border-slate-800/90 rounded-xl p-3 space-y-1.5">
                            <div class="flex items-center justify-between gap-2">
                                <div class="flex items-center gap-2 min-w-0">
                                    <span class="font-bold text-slate-100 truncate">${loc(c, 'name')}</span>
                                    ${loc(c, 'role') ? `<span class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[9px] flex-shrink-0">${loc(c, 'role')}</span>` : ''}
                                </div>
                                <span class="px-2 py-0.5 rounded text-[9px] font-bold border flex-shrink-0 ${c.statusColor || 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'}">
                                    ${loc(c, 'status')}
                                </span>
                            </div>
                            <div class="text-[10px] text-slate-400 truncate" title="${c.image}">
                                IMAGE: <span class="text-slate-300">${c.image}</span>
                            </div>
                            ${(c.ports && c.ports.length > 0) ? `
                                <div class="flex flex-wrap items-center gap-1 pt-1">
                                    <span class="text-[9px] text-slate-500">PORTS:</span>
                                    ${c.ports.map(p => `<span class="px-1.5 py-0.5 rounded bg-slate-900 text-[#fca73f] border border-slate-800 text-[9px]">${p}</span>`).join('')}
                                </div>
                            ` : ''}
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    // Markdown 記事 (HTML が返ってきた場合は描画しないガード付き)
    async function markdownSection(item) {
        if (!item.article) return '';

        try {
            const res = await fetch(item.article);
            if (!res.ok) return '';

            const mdText = await res.text();
            if (mdText.trim().startsWith('<') || mdText.includes('<!DOCTYPE')) {
                return `
                    <div class="pt-4 border-t border-slate-300">
                        <p class="text-xs font-mono text-slate-400 font-bold">${cfg.noLogLabel} (${item.article})</p>
                    </div>
                `;
            }

            return `
                <div class="pt-4 border-t border-slate-300">
                    <h3 class="text-xs font-mono font-bold text-[#fca73f] uppercase mb-3">${cfg.markdownHeading}</h3>
                    <article class="prose prose-slate max-w-none text-xs font-sans leading-relaxed bg-white p-4 rounded-xl border border-slate-300">
                        ${marked.parse(mdText)}
                    </article>
                </div>
            `;
        } catch (e) {
            console.warn('[Markdown Fetch Error]', e);
            return '';
        }
    }

    async function open(itemId) {
        const item = allItems().find(i => i.id === itemId);
        if (!item) return;
        openItemId = itemId;

        const content = document.getElementById(cfg.ids.content);
        const markdown = await markdownSection(item);

        if (cfg.card === 'service') {
            content.innerHTML = `
                <div class="space-y-5">
                    <div>
                        <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${item.statusColor}">${loc(item, 'status')}</span>
                        <h2 class="text-2xl font-bold font-mono text-slate-900 mt-2">${loc(item, 'name')}</h2>
                        <p class="text-xs font-mono text-slate-500">${loc(item, 'type') || 'Infrastructure Stack'}</p>
                    </div>

                    ${loc(item, 'summary') ? `<p class="text-slate-700 text-sm font-sans leading-relaxed">${loc(item, 'summary')}</p>` : ''}

                    ${containersHtml(item)}

                    ${markdown}
                </div>
            `;
        } else {
            content.innerHTML = `
                <div class="space-y-5">
                    <div class="h-48 rounded-2xl overflow-hidden border border-slate-300 shadow-md">
                        <img src="${item.image || '/heroImage/profile.webp'}" class="w-full h-full object-cover">
                    </div>

                    <div>
                        <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ${item.statusColor}">${loc(item, 'status')}</span>
                        <h2 class="text-2xl font-bold font-mono text-slate-900 mt-1">${loc(item, 'name')}</h2>
                        <p class="text-xs font-mono text-slate-500">${loc(item, 'model')}</p>
                    </div>

                    <p class="text-slate-700 text-sm font-sans leading-relaxed">${loc(item, 'summary') || ''}</p>

                    <div class="bg-white rounded-2xl p-4 border border-slate-300 space-y-1">
                        <h3 class="text-xs font-mono font-bold text-[#fca73f] uppercase mb-2">${cfg.specsHeading}</h3>
                        ${specsHtml(item)}
                    </div>

                    ${markdown}
                </div>
            `;
        }

        const overlay = document.getElementById(cfg.ids.overlay);
        const modal = document.getElementById(cfg.ids.modal);
        overlay.classList.remove('hidden');
        setTimeout(() => modal.classList.remove('translate-x-full'), 10);
    }

    function close() {
        openItemId = null;
        const overlay = document.getElementById(cfg.ids.overlay);
        const modal = document.getElementById(cfg.ids.modal);
        modal.classList.add('translate-x-full');
        setTimeout(() => overlay.classList.add('hidden'), 300);
    }

    return { init, filter, open, close, toggleSpec };
})();
