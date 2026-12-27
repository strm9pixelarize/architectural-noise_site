let configMain = null;
let configHeader = null;
let configFooter = null;
let configServerInfo = null;
let configSidemenuList = null;
let configProfile = null;
let configPartners = null;

let activeCategory = 'all';
let telemetryTimer = null;
let radioIntervalId = null;


/**
 * SVGスプライト（/icons/sprites.svg#id）を参照するアイコン描画関数
 * 巨大なインラインSVG辞書を撤廃し、スプライト参照用 <use> タグを出力
 */
function renderIcon(iconStr, defaultClass = 'w-6 h-6 fill-current inline-block flex-shrink-0') {
    if (!iconStr) return '';

    // png, jpg, webp などの画像ファイル指定の場合は img タグを返す
    if ((iconStr.includes('/') || iconStr.includes('.')) && !iconStr.toLowerCase().endsWith('.svg')) {
        return `<img src="${iconStr}" alt="icon" loading="lazy" class="w-3.5 h-3.5 object-contain flex-shrink-0">`;
    }

    // IDの抽出 (例: "/icons/azuracast.svg" -> "azuracast", "azuracast.svg" -> "azuracast", "fa-solid fa-sliders" -> "sliders")
    let key = iconStr.toLowerCase();
    if (key.includes('.svg')) {
        key = key.split('/').pop().replace('.svg', '');
    } else if (key.includes('fa-')) {
        const matches = key.match(/fa-([a-z0-9-]+)/g);
        if (matches) {
            key = matches[matches.length - 1].replace('fa-', '');
        }
    }

    return `<svg class="${defaultClass}"><use href="/icons/sprites.svg#${key}"></use></svg>`;
}

// ローディング画面を消す処理
// トップはイントロ終了まで、それ以外は最低1.5秒は表示する。初期化がそれより長くかかる環境では、終わるまで表示し続ける。
// どうしても終わらない場合の保険として、10秒で強制的に消す。
const LOADING_MIN_MS = 1500;
const LOADING_MAX_MS = 10000;
let loadingScreenHidden = false;

function hideLoadingScreen() {
    if (loadingScreenHidden) return;
    const loader = document.getElementById('loading-screen');
    if (!loader) return;
    if (loader.hasAttribute('data-intro') && !loader.dataset.introEnd && loader.style.display !== 'none') {
        loader.addEventListener('introready', hideLoadingScreen, { once: true });
        return;
    }
    loadingScreenHidden = true;
    if (loader.style.display === 'none') return;
    const wait = Math.max(0, Number(loader.dataset.introEnd || LOADING_MIN_MS) - performance.now());
    setTimeout(() => {
        loader.classList.add('opacity-0', 'pointer-events-none');
        setTimeout(() => {
            loader.classList.add('hidden');
            loader.dispatchEvent(new Event('introclosed'));
        }, 500);
    }, wait);
}

// 保険: 初期化が詰まってもローディング画面で止まり続けないようにする
setTimeout(hideLoadingScreen, LOADING_MAX_MS);

// プロフィール概要描画処理
function renderProfileSummary() {
    if (!configProfile) return;

    const setText = (id, text) => { const el = document.getElementById(id); if (el && text) el.innerText = text; };
    setText('profile-name', anLoc(configProfile, 'name'));
    if (configProfile.handle) setText('profile-handle', `@${configProfile.handle}`);
    setText('profile-title', anLoc(configProfile, 'title'));
    setText('profile-bio', anLoc(configProfile, 'bio'));
    const avatarEl = document.getElementById('profile-avatar');
    if (avatarEl && configProfile.avatar) avatarEl.src = configProfile.avatar;

    const skillsContainer = document.getElementById('profile-skills-preview');
    if (skillsContainer && configProfile.skills) {
        const allItems = configProfile.skills.flatMap(s => s.items).slice(0, 6);
        skillsContainer.innerHTML = allItems.map(item => `
            <span class="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/60 text-[10px] font-mono">#${item}</span>
        `).join('');
    }
}

// パートナー概要描画処理
function renderPartnersSummary() {
    const grid = document.getElementById('partners-summary-grid');
    if (!grid || !configPartners || !configPartners.partners) return;

    const displayItems = configPartners.partners.slice(0, 3);

    grid.innerHTML = displayItems.map(p => `
        <div class="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 backdrop-blur-md flex items-start gap-4 shadow-lg">
            <img src="${p.avatar || './heroImage/profile.jpg'}" alt="${anLoc(p, 'name')}" loading="lazy" class="w-14 h-14 rounded-xl object-cover border border-[#fca73f]/50 flex-shrink-0">
            <div class="space-y-1.5 min-w-0 flex-grow">
                <div class="flex items-center justify-between gap-2">
                    <h3 class="text-base font-bold text-white font-mono truncate">${anLoc(p, 'name')}</h3>
                    <span class="px-2 py-0.5 rounded text-[9px] font-mono font-bold bg-[#fca73f]/20 text-[#fca73f] border border-[#fca73f]/30">${anLoc(p, 'role')}</span>
                </div>
                <p class="text-slate-400 text-xs line-clamp-2 leading-relaxed">${anLoc(p, 'bio')}</p>
            </div>
        </div>
    `).join('');
}

// DOM構築後の初期化処理 (PJAX 遷移時にも router.js から再実行される)
function initPageFromBlobs() {
    function safeParseJSON(elementId, label) {
        const el = document.getElementById(elementId);
        if (!el) return null;
        
        const text = el.textContent.trim();
        if (text.startsWith('<') || text.includes('<!DOCTYPE')) {
            console.error(`[SSI Error] ${label} (${elementId}) の中身がJSONではなくHTMLになっています:`, text.substring(0, 100));
            return null;
        }

        try {
            return JSON.parse(text);
        } catch (e) {
            console.error(`[JSON Parse Error] ${label} のパースに失敗しました:`, e);
            return null;
        }
    }

    configMain         = safeParseJSON('data-main', '/config/config.json');
    configHeader       = safeParseJSON('data-header', '/config/config_header.json');
    configFooter       = safeParseJSON('data-footer', '/config/config_footer.json');
    configServerInfo   = safeParseJSON('data-server-info', '/serverInfo/info.json');
    configSidemenuList = safeParseJSON('data-sidemenu-list', 'sidemenu-list.json');
    configProfile      = safeParseJSON('data-profile', '/config/config_profile.json');
    configPartners     = safeParseJSON('data-partners', '/config/config_partners.json');

    // テレメトリ表示対象が SUB のときは、SSI のメイン静的情報で上書きしない
    if (typeof telemetryTarget !== 'undefined' && telemetryTarget === 'sub'
        && typeof subServerInfoCache !== 'undefined' && subServerInfoCache) {
        configServerInfo = subServerInfoCache;
    }

    // PJAX でインスペクタの無いページへ移ったら開閉状態をリセット
    if (!document.getElementById('inspector-modal')) {
        inspectorOpen = false;
        currentInspectorId = null;
    }

    if (configHeader) renderHeader();
    if (configFooter) renderFooter();
    if (configMain) renderMainContent();
    if (configServerInfo) renderServerInfo();
    if (configSidemenuList) renderSidemenuList();
    if (configProfile) renderProfileSummary();
    if (configPartners) renderPartnersSummary();

    setupDrawerSwipes();

    if (window.__anPjaxNav) {
        // PJAX でトップへ戻ったときはローディング画面を再生しない
        const loader = document.getElementById('loading-screen');
        if (loader) loader.classList.add('hidden');
        loadingScreenHidden = true;
    } else {
        hideLoadingScreen();
    }
}

// router.js のタイマー記録下で初期化し、ヒーロー/タイピングのタイマーを
// ページ離脱時に止められるようにする
window.__anInitPage = function () {
    if (typeof window.__anTrack === 'function') window.__anTrack(initPageFromBlobs);
    else initPageFromBlobs();
};
window.addEventListener('DOMContentLoaded', () => window.__anInitPage());

// ヘッダーナビゲーションの描画
function renderHeader() {
    if (!configHeader) return;

    const setText = (id, text) => { const el = document.getElementById(id); if (el && text) el.innerText = text; };
    setText('header-title', anLoc(configHeader, 'title'));
    setText('header-status', anLoc(configHeader, 'statusText'));
    setText('header-operator', anLoc(configHeader, 'operator'));
    setText('header-shortcut', configHeader.searchShortcut || '⌘K');

    const navContainer = document.getElementById('header-nav');
    if (!navContainer || !Array.isArray(configHeader.navLinks)) return;
    navContainer.innerHTML = configHeader.navLinks.map(link => {
        if (link.href === '#telemetry') {
            return `<a href="#telemetry" onclick="toggleSideMenu(); return false;" class="px-3 py-1.5 rounded-md hover:text-white hover:bg-white/10 transition">${anLoc(link, 'label')}</a>`;
        }
        return `<a href="${link.href}" class="px-3 py-1.5 rounded-md hover:text-white hover:bg-white/10 transition">${anLoc(link, 'label')}</a>`;
    }).join('');
}

// ドロワーの開閉関数（ハンバーガーアニメーション & SSE連携）
function toggleSideMenu() {
    const menu = document.getElementById('side-menu');
    const overlay = document.getElementById('side-menu-overlay');
    const menuBtn = document.getElementById('menu-btn');

    if (!menu || !overlay) return;

    menu.classList.toggle('translate-x-full');
    overlay.classList.toggle('hidden');

    if (menuBtn) {
        menuBtn.classList.toggle('active');
    }

    const isOpen = !menu.classList.contains('translate-x-full');

    // 💡 ドロワーオープン時に body のスクロールをロックし、二重スクロールバーを防止
    document.body.classList.toggle('overflow-hidden', isOpen);
    
    if (isOpen) {
        startTelemetry();
    } else {
        stopTelemetry();
    }
}

// 右側ドロワーを右スワイプで閉じられるようにする (スマホ向け)
// 対象は translate-x-full で開閉する右ドロワー全部。ドラッグ中は指に 1:1 追随し、
// 80px 超のドラッグ、または右向きフリック (30px 超 + 速度あり) で閉じる
const SWIPE_DRAWERS = [
    ['side-menu', 'toggleSideMenu'],
    ['inspector-modal', 'closeInspector'],
    ['log-modal', 'closeLogArticle'],
    ['gadget-modal', 'closeGadgetModal'],
    ['infra-modal', 'closeInfraModal'],
    ['device-modal', 'closeDeviceModal'],
];

function addSwipeToClose(menu, closeFnName) {
    if (!menu || menu.dataset.swipeReady) return;
    menu.dataset.swipeReady = '1';

    let startX = 0, startY = 0, dx = 0, dragging = false;
    let lastX = 0, lastT = 0, velocity = 0;

    menu.addEventListener('touchstart', (e) => {
        if (menu.classList.contains('translate-x-full')) return;
        const t = e.touches[0];
        startX = t.clientX; startY = t.clientY; dx = 0; dragging = false;
        lastX = t.clientX; lastT = performance.now(); velocity = 0;
    }, { passive: true });

    menu.addEventListener('touchmove', (e) => {
        if (menu.classList.contains('translate-x-full')) return;
        const t = e.touches[0];
        const mx = t.clientX - startX;
        const my = t.clientY - startY;
        // 横移動が縦移動より大きく、右方向のときだけドラッグとして扱う (縦スクロールは妨げない)
        if (!dragging && mx > 12 && Math.abs(mx) > Math.abs(my) * 1.2) {
            dragging = true;
            menu.style.transition = 'none';
        }
        if (dragging) {
            dx = Math.max(0, mx);
            menu.style.transform = `translateX(${dx}px)`;
            const now = performance.now();
            const dt = now - lastT;
            if (dt > 0) velocity = (t.clientX - lastX) / dt;
            lastX = t.clientX; lastT = now;
        }
    }, { passive: true });

    const finish = () => {
        if (!dragging) return;
        dragging = false;
        menu.style.transition = '';
        menu.style.transform = '';
        if (dx > 80 || (dx > 30 && velocity > 0.35)) {
            const fn = window[closeFnName];
            if (typeof fn === 'function') fn();
        }
        dx = 0;
    };
    menu.addEventListener('touchend', finish);
    menu.addEventListener('touchcancel', finish);
}

function setupDrawerSwipes() {
    SWIPE_DRAWERS.forEach(([id, fnName]) => {
        addSwipeToClose(document.getElementById(id), fnName);
    });
    // #log-modal は log-articles.js が動的に生成するため、出現したら付け直す
    if (document.getElementById('log-section') && !document.getElementById('log-modal') && !window.__anLogSwipeObs) {
        window.__anLogSwipeObs = true;
        const obs = new MutationObserver(() => {
            const modal = document.getElementById('log-modal');
            if (modal) {
                addSwipeToClose(modal, 'closeLogArticle');
                obs.disconnect();
            }
        });
        obs.observe(document.body, { childList: true, subtree: true });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupDrawerSwipes);
} else {
    setupDrawerSwipes();
}

// sidemenu-list.json からカスタムメニュー描画
function renderSidemenuList() {
    if (!configSidemenuList) return;

    const container = document.getElementById('side-menu-custom-items');
    if (!container) return;

    let html = '';
    if (configSidemenuList.sectionTitle) {
        html += `<h3 class="text-xs font-bold text-slate-400 font-mono tracking-wider uppercase border-t border-slate-200 pt-4 pb-1">${anLoc(configSidemenuList, 'sectionTitle')}</h3>`;
    }

    if (Array.isArray(configSidemenuList.items)) {
        html += configSidemenuList.items.map(item => {
            const isExternal = item.target === '_blank';
            const rotateClass = '';
            const targetAttr = isExternal ? 'target="_blank" rel="noopener noreferrer"' : '';

            return `
                <a href="${item.url || '#'}" ${targetAttr} onclick="toggleSideMenu()" class="block p-3.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 transition group">
                    <div class="flex items-center justify-between">
                        <div class="flex items-center gap-3">
                            <div class="w-8 h-8 rounded-lg bg-[#fca73f]/10 text-[#fca73f] flex items-center justify-center text-xs group-hover:scale-105 transition-transform">
                                ${renderIcon(item.icon)}
                            </div>
                            <div>
                                <span class="text-xs font-bold text-slate-800 block font-mono">${anLoc(item, 'label')}</span>
                                ${anLoc(item, 'description') ? `<span class="text-[10px] text-slate-500 block">${anLoc(item, 'description')}</span>` : ''}
                            </div>
                        </div>
                        <span class="text-xs text-slate-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform ${rotateClass}">
                            ${renderIcon('up-right-inbox.svg')}
                        </span>
                    </div>
                </a>
            `;
        }).join('');
    }

    container.innerHTML = html;
}

// フッターの描画
function renderFooter() {
    if (!configFooter) return;
    const setText = (id, text) => { const el = document.getElementById(id); if (el) el.innerText = text || ''; };
    setText('footer-copyright', anLoc(configFooter, 'copyright'));
    setText('footer-tech', anLoc(configFooter, 'techStack'));
    setText('footer-node-tag', anLoc(configFooter, 'statusNode') || 'Node: Active');

    const linksContainer = document.getElementById('footer-links');
    if (!linksContainer || !Array.isArray(configFooter.socialLinks)) return;
    linksContainer.innerHTML = configFooter.socialLinks.map(link => 
        `<a href="${link.url}" target="_blank" rel="noopener noreferrer" class="hover:text-slate-900 transition flex items-center gap-1.5">
            ${renderIcon(link.icon)}
            <span>${anLoc(link, 'label')}</span>
        </a>`
    ).join('');
}

// メインコンテンツ描画
function renderMainContent() {
    if (!configMain) return;
    renderAbout();
    setupHeroSlides(configMain.site.heroImages);
    setupTypingEffect(configMain.site.typingTexts);
    renderCategories(configMain.categories);
    renderProjects();
}

// 「#Architectural*Noise. について」セクションの描画 (config.json の about から)
function renderAbout() {
    const about = configMain && configMain.about;
    if (!about) return;
    const titleEl = document.getElementById('about-title');
    if (titleEl && about.title) titleEl.textContent = anLoc(about, 'title');
    const subEl = document.getElementById('about-subtitle');
    if (subEl && about.subtitle) subEl.textContent = anLoc(about, 'subtitle');
    const iconEl = document.getElementById('about-icon');
    if (iconEl && about.icon) {
        iconEl.dataset.logoDefault = about.icon;
        iconEl.dataset.logoBlue = about.iconBlue || '';
        applySiteTheme(getSiteTheme());
    }
    const taglineEl = document.getElementById('about-tagline');
    if (taglineEl && about.tagline) taglineEl.textContent = anLoc(about, 'tagline');
    const tagsEl = document.getElementById('about-tags');
    if (tagsEl && Array.isArray(anLoc(about, 'tags'))) {
        tagsEl.innerHTML = anLoc(about, 'tags').map(t =>
            `<span class="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/60 text-[10px] font-mono">#${t}</span>`
        ).join('');
    }
    const bodyEl = document.getElementById('about-paragraphs');
    if (bodyEl && Array.isArray(anLoc(about, 'paragraphs'))) {
        bodyEl.innerHTML = '';
        anLoc(about, 'paragraphs').forEach(text => {
            const p = document.createElement('p');
            p.textContent = text;
            bodyEl.appendChild(p);
        });
    }
}

function setupHeroSlides(images) {
    const container = document.getElementById('hero-slides-container');
    if (!container) return;
    container.innerHTML = '';
    images.forEach((imgUrl, index) => {
        const div = document.createElement('div');
        div.className = `hero-slide absolute inset-0 bg-cover bg-center ${index === 0 ? 'opacity-100' : 'opacity-0'}`;
        div.style.backgroundImage = `url('${imgUrl}')`;
        container.appendChild(div);
    });

    let currentIndex = 0;
    const slides = container.querySelectorAll('.hero-slide');
    if (slides.length <= 1) return;
    setInterval(() => {
        slides[currentIndex].classList.replace('opacity-100', 'opacity-0');
        currentIndex = (currentIndex + 1) % slides.length;
        slides[currentIndex].classList.replace('opacity-0', 'opacity-100');
    }, 5000);
}

function setupTypingEffect(texts) {
    let textIdx = 0;
    let charIdx = 0;
    let isDeleting = false;
    const target = document.getElementById('typing-text');
    if (!target) return;
    const PREFIX = '#'; // 固定文字: 文字が空にならず、行が潰れない

    function type() {
        const currentText = texts[textIdx];
        if (isDeleting) {
            target.innerText = PREFIX + currentText.substring(0, charIdx - 1);
            charIdx--;
        } else {
            target.innerText = PREFIX + currentText.substring(0, charIdx + 1);
            charIdx++;
        }

        let speed = isDeleting ? 50 : 100;
        if (!isDeleting && charIdx === currentText.length) {
            speed = 2000;
            isDeleting = true;
        } else if (isDeleting && charIdx === 0) {
            isDeleting = false;
            textIdx = (textIdx + 1) % texts.length;
            speed = 500;
        }
        setTimeout(type, speed);
    }
    type();
}

function renderCategories(categories) {
    const container = document.getElementById('category-filters');
    if (!container) return;
    container.innerHTML = '';
    categories.forEach(cat => {
        const btn = document.createElement('button');
        btn.className = `px-3.5 py-1.5 rounded-xl text-xs font-mono font-medium transition flex items-center gap-2 whitespace-nowrap ${cat.id === activeCategory ? 'bg-slate-900 text-[#fca73f] shadow-md font-bold' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'}`;
        btn.innerHTML = `${renderIcon(cat.icon)}<span>${anLoc(cat, 'label')}</span>`;
        btn.onclick = () => {
            activeCategory = cat.id;
            renderCategories(categories);
            renderProjects();
        };
        container.appendChild(btn);
    });
}

function renderProjects() {
    const grid = document.getElementById('projects-grid');
    if (!grid || !configMain) return;
    grid.innerHTML = '';

    const filtered = activeCategory === 'all' 
        ? configMain.projects 
        : configMain.projects.filter(p => p.category === activeCategory);

    filtered.forEach(p => {
        const card = document.createElement('div');
        card.className = "glass-card rounded-2xl overflow-hidden cursor-pointer transition group";
        card.onclick = () => openInspector(p.id);

        card.innerHTML = `
            <div class="h-44 bg-slate-200 relative overflow-hidden">
                <img src="${p.image}" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition duration-500" alt="${anLoc(p, 'title')}">
                <div class="absolute top-3 right-3 px-2 py-0.5 rounded bg-slate-950/70 backdrop-blur-md text-white text-[10px] font-mono border border-white/20">
                    ${p.status}
                </div>
            </div>
            <div class="p-5 space-y-3">
                <div class="flex items-center justify-between text-xs text-slate-400 font-mono">
                    <span>${p.category.toUpperCase()}</span>
                    <span>${p.date}</span>
                </div>
                <h3 class="text-base font-bold text-slate-900 group-hover:text-[#fca73f] transition">${anLoc(p, 'title')}</h3>
                <p class="text-slate-500 text-xs line-clamp-2">${anLoc(p, 'description')}</p>
                <div class="flex flex-wrap gap-1.5 pt-2">
                    ${p.tags.map(t => `<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono border border-slate-200">${t}</span>`).join('')}
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
}

// DevTools風スライドパネル表示
let currentInspectorId = null;
let inspectorOpen = false;

async function openInspector(id) {
    if (!configMain) return;
    const p = configMain.projects.find(item => item.id === id);
    if (!p) return;
    currentInspectorId = id;
    inspectorOpen = true;

    let latestArticleHtml = '';

    if (p.page && p.page.startsWith('./')) {
        try {
            const res = await fetch(`${p.page.replace(/^\.\//, '/')}articles/list.json`);

            if (res.ok) {
                const articles = await res.json();
                if (articles && articles.length > 0) {
                    const latest = articles[0];
                    latestArticleHtml = `
                        <div class="bg-slate-900 border border-[#fca73f]/40 rounded-xl p-4 font-mono text-xs space-y-2 shadow-inner">
                            <div class="flex items-center justify-between border-b border-slate-800 pb-1.5">
                                <span class="text-[#fca73f] font-bold flex items-center gap-1.5">
                                    <span>// LATEST LOG ENTRY</span>
                                </span>
                                <span class="text-[10px] text-slate-400">${latest.date}</span>
                            </div>
                            <a href="${p.page}?json=${latest.id}" class="block group pt-1">
                                <h4 class="text-slate-100 font-bold group-hover:text-[#fca73f] transition flex items-center justify-between gap-2">
                                    <span class="truncate">${latest.title}</span>
                                    <span class="text-[10px] text-slate-400 group-hover:translate-x-1 group-hover:text-[#fca73f] transition-transform flex-shrink-0">→</span>
                                </h4>
                                ${latest.summary ? `<p class="text-slate-400 text-[11px] mt-1 line-clamp-2 font-sans">${latest.summary}</p>` : ''}
                            </a>
                        </div>
                    `;
                } else {
                    // 記事が無いセクションは commits.json (GitHubコミット履歴) の最新コミットで代替表示する
                    try {
                        const cres = await fetch(`${p.page.replace(/^\.\//, '/')}commits.json`);
                        if (cres.ok) {
                            const cdata = await cres.json();
                            const commits = (cdata && cdata.commits) || [];
                            if (commits.length > 0) {
                                const c0 = commits[0];
                                const msg = String(c0.message || '').replace(/[`$]/g, '');
                                latestArticleHtml = `
                        <div class="bg-slate-900 border border-[#fca73f]/40 rounded-xl p-4 font-mono text-xs space-y-2 shadow-inner">
                            <div class="flex items-center justify-between border-b border-slate-800 pb-1.5">
                                <span class="text-[#fca73f] font-bold flex items-center gap-1.5">
                                    <span>// LATEST LOG ENTRY</span>
                                </span>
                                <span class="text-[10px] text-slate-400">${c0.date} ${c0.time}</span>
                            </div>
                            <a href="${p.page}#log-section" class="block group pt-1">
                                <h4 class="text-slate-100 font-bold group-hover:text-[#fca73f] transition flex items-center justify-between gap-2">
                                    <span class="truncate">${msg}</span>
                                    <span class="text-[10px] text-slate-400 group-hover:translate-x-1 group-hover:text-[#fca73f] transition-transform flex-shrink-0">→</span>
                                </h4>
                                <p class="text-slate-400 text-[11px] mt-1 line-clamp-2 font-sans">commit ${c0.sha} // GitHub</p>
                            </a>
                        </div>
                    `;
                            }
                        }
                    } catch (e) {
                        console.warn('[Inspector Commit Fetch Error]', e);
                    }
                }
            }
        } catch (e) {
            console.warn('[Inspector Fetch Error]', e);
        }
    }

    const content = document.getElementById('modal-content');
    if (!content) return;
    content.innerHTML = `
        <div class="space-y-4">
            <div class="flex items-center justify-between">
                <span class="text-xs font-mono text-[#fca73f] font-bold">${p.category.toUpperCase()} // ${p.date}</span>
                <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200">${p.status}</span>
            </div>
            <h2 class="text-2xl font-bold text-slate-900">${anLoc(p, 'title')}</h2>
            ${anLoc(p, 'subtitle') ? `<p class="text-xs font-mono text-slate-500 -mt-2">${anLoc(p, 'subtitle')}</p>` : ''}
            <p class="text-slate-600 text-sm leading-relaxed">${anLoc(p, 'description')}</p>

            ${latestArticleHtml}

            ${(p.specs && Object.keys(p.specs).length > 0) ? `
                <div class="bg-slate-900 text-slate-200 rounded-xl p-4 font-mono text-xs space-y-2">
                    <span class="text-slate-400 block border-b border-slate-800 pb-1">// SPECIFICATIONS</span>
                    ${Object.entries(p.specs).map(([k, v]) => `<div><span class="text-[#fca73f]">${k}:</span> ${v}</div>`).join('')}
                </div>
            ` : ''}

            ${anLoc(p, 'schematic') ? `<pre class="bg-slate-950 text-emerald-400 p-4 rounded-xl font-mono text-xs overflow-x-auto">${anLoc(p, 'schematic')}</pre>` : ''}

            ${(p.links && p.links.length > 0) ? `
                <div class="space-y-2">
                    <span class="text-xs font-mono text-slate-400 block">// LINKS</span>
                    ${p.links.map(l => `
                        <a href="${l.url}" target="_blank" rel="noopener" class="flex items-center justify-between gap-2 w-full py-2.5 px-4 rounded-xl border border-slate-200 hover:border-[#fca73f] text-slate-700 hover:text-[#fca73f] font-mono text-xs font-bold transition group">
                            <span>${anLoc(l, 'label')}</span>
                            <span class="text-slate-400 group-hover:text-[#fca73f] group-hover:translate-x-0.5 transition">→</span>
                        </a>
                    `).join('')}
                </div>
            ` : ''}

            ${p.page ? `
                <div class="pt-2 border-t border-slate-100">
                    <a href="${p.page}" class="inline-flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl bg-[#fca73f] hover:bg-[#e09230] text-slate-950 font-mono text-xs font-bold transition shadow-lg shadow-[#fca73f]/20 group">
                        <span>${anTr('inspector.openPage')}</span>
                        <span class="group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform flex items-center justify-center">
                            ${renderIcon('up-right-inbox')}
                        </span>
                    </a>
                </div>
            ` : ''}
        </div>
    `;

    const overlay = document.getElementById('inspector-overlay');
    const panel = document.getElementById('inspector-modal');

    if (overlay && panel) {
        overlay.classList.remove('hidden');
        setTimeout(() => {
            panel.classList.remove('translate-x-full');
        }, 10);
    } else if (panel) {
        panel.classList.remove('hidden');
    }
}

function closeInspector() {
    inspectorOpen = false;
    const overlay = document.getElementById('inspector-overlay');
    const panel = document.getElementById('inspector-modal');

    if (panel) {
        panel.classList.add('translate-x-full');
    }
    if (overlay) {
        setTimeout(() => {
            overlay.classList.add('hidden');
        }, 300);
    } else if (panel) {
        panel.classList.add('hidden');
    }
}

function toggleCommandPalette() {
    const modal = document.getElementById('command-palette');
    if (!modal) return;
    modal.classList.toggle('hidden');
    if (!modal.classList.contains('hidden')) {
        document.getElementById('command-input').focus();
        filterCommandProjects('');
    }
}

function filterCommandProjects(q) {
    const results = document.getElementById('command-results');
    if (!results || !configMain) return;
    results.innerHTML = '';

    // 隠しコマンド: エイリアスのどれかで青基調テーマ、リセット系の単語で解除
    const normalized = normalizeThemeCommand(q);
    const isSecret = THEME_COMMAND_ALIASES.includes(normalized);
    const isReset = THEME_RESET_ALIASES.includes(normalized) && getSiteTheme() === THEME_BLUE_ARCHIVE;
    if (isSecret || isReset) {
        const active = getSiteTheme() === THEME_BLUE_ARCHIVE;
        const item = document.createElement('div');
        item.id = 'command-secret-theme';
        item.className = "p-2 hover:bg-sky-100 rounded cursor-pointer flex items-center justify-between";
        item.onclick = () => {
            setSiteTheme(active && isSecret ? null : (isReset ? null : THEME_BLUE_ARCHIVE));
            toggleCommandPalette();
        };
        item.innerHTML = isReset || active
            ? `<span>${anTr('palette.themeReset')}</span><span class="text-sky-500 text-[10px]">THEME</span>`
            : `<span>${anTr('palette.themeChange')}</span><span class="text-sky-500 text-[10px]">THEME</span>`;
        results.appendChild(item);
        if (isSecret || isReset) return;
    }

    const filtered = configMain.projects.filter(p =>
        p.title.toLowerCase().includes(q.toLowerCase()) ||
        (p.title_en || '').toLowerCase().includes(q.toLowerCase()) ||
        p.tags.some(t => t.toLowerCase().includes(q.toLowerCase()))
    );

    filtered.forEach(p => {
        const item = document.createElement('div');
        item.className = "p-2 hover:bg-slate-100 rounded cursor-pointer flex items-center justify-between";
        item.onclick = () => {
            toggleCommandPalette();
            openInspector(p.id);
        };
        item.innerHTML = `<span>${anLoc(p, 'title')}</span><span class="text-slate-400 text-[10px]">${p.category}</span>`;
        results.appendChild(item);
    });
}

function safeSetText(elementId, text) {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.innerText = text;
    el.title = text;
}

function toggleMetricDetail(id) {
    const detailEl = document.getElementById(id);
    const iconEl = document.getElementById(id + '-icon');
    if (!detailEl) return;

    detailEl.classList.toggle('hidden');
    if (iconEl) {
        iconEl.classList.toggle('rotate-180');
    }
}

// ショートカットキー & ESC閉じる処理
window.addEventListener('keydown', (e) => {
    // パレット表示中、隠しコマンド入力時の Enter でテーマ切替
    if (e.key === 'Enter') {
        const cmdPalette = document.getElementById('command-palette');
        const cmdInput = document.getElementById('command-input');
        if (cmdPalette && cmdInput && !cmdPalette.classList.contains('hidden')) {
            const v = (cmdInput.value || '').trim().toLowerCase();
            if (v === THEME_BLUE_ARCHIVE) {
                e.preventDefault();
                setSiteTheme(getSiteTheme() === THEME_BLUE_ARCHIVE ? null : THEME_BLUE_ARCHIVE);
                toggleCommandPalette();
                return;
            }
            if (v === 'reset' && getSiteTheme()) {
                e.preventDefault();
                setSiteTheme(null);
                toggleCommandPalette();
                return;
            }
        }
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        toggleCommandPalette();
    }
    if (e.key === 'Escape') {
        closeInspector();
        const cmdPalette = document.getElementById('command-palette');
        if (cmdPalette) cmdPalette.classList.add('hidden');
        
        const menu = document.getElementById('side-menu');
        if (menu && !menu.classList.contains('translate-x-full')) {
            toggleSideMenu();
        }
    }
});
// 言語切替 (i18n.js) 時の再描画。存在する config / 要素の分だけ描き直す
document.addEventListener('an-langchange', () => {
    if (configHeader) renderHeader();
    if (configFooter) renderFooter();
    if (configSidemenuList) renderSidemenuList();
    if (configMain) {
        renderAbout();
        renderCategories(configMain.categories);
        renderProjects();
    }
    if (configProfile) renderProfileSummary();
    if (configPartners) renderPartnersSummary();
    if (inspectorOpen && currentInspectorId) {
        openInspector(currentInspectorId);
    }
    const cmdPalette = document.getElementById('command-palette');
    const cmdInput = document.getElementById('command-input');
    if (cmdPalette && cmdInput && !cmdPalette.classList.contains('hidden')) {
        filterCommandProjects(cmdInput.value);
    }
});
