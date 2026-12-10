// 多言語対応 (日英) — 辞書式 i18n
// - 静的文言は data-i18n 系属性、JS生成文は anTr("key", {var: 値}) で引く
// - config 由来テキストは anLoc(obj, "title") が obj.title_en を拾う (無ければ日本語)
// - 初期言語は localStorage "an-lang" > ブラウザ言語 (ja 以外は英語)
// - 切替時は document に "an-langchange" を dispatch するので、各レンダラは再描画する
(function () {
    var DICT = {
        ja: {
            "radio.defaultArtist": "ねるるラジオ",
            "fx.title": "エフェクト ON/OFF",
            "fx.titleOn": "エフェクト: ON（クリックでOFF）",
            "fx.titleOff": "エフェクト: OFF（クリックでON）",
            "telemetry.targetLabel": "表示するサーバー",
            "hero.tagline": "空間もインフラも全部やる。一般人がやらないことをたくさん。ここが出発点だ。",
            "profile.intro": "このワークベンチの設計・構築・運用を手掛けるオペレーターの概要",
            "profile.detail": "詳細なプロフィール",
            "profile.copyUsername": "クリックしてユーザー名をコピー",
            "projects.intro": "設定ファイル群（JSON）から動的に読み込まれたプロジェクト",
            "partners.intro": "ワークベンチの構築やアイデア検証に協力してくれているメンバー",
            "palette.placeholder": "プロジェクトを検索...",
            "palette.clickOpen": "click: 開く",
            "palette.toggleHint": "Ctrl / ⌘ + K: 開閉",
            "palette.themeReset": "テーマをリセットする",
            "palette.themeChange": "??? テーマを変更する",
            "inspector.openPage": "別ページに行きます"
        },
        en: {
            "radio.defaultArtist": "Neruru Radio",
            "fx.title": "Effects ON/OFF",
            "fx.titleOn": "Effects: ON (click to turn OFF)",
            "fx.titleOff": "Effects: OFF (click to turn ON)",
            "telemetry.targetLabel": "Server to display",
            "hero.tagline": "Spaces, infrastructure — I do it all. Plenty of things most people never would. This is where it starts.",
            "profile.intro": "An overview of the operator who designs, builds, and runs this workbench",
            "profile.detail": "Full profile",
            "profile.copyUsername": "Click to copy username",
            "projects.intro": "Projects loaded dynamically from JSON config files",
            "partners.intro": "The people who help build this workbench and test its ideas",
            "palette.placeholder": "Search projects...",
            "palette.clickOpen": "click: open",
            "palette.toggleHint": "Ctrl / ⌘ + K: toggle",
            "palette.themeReset": "Reset the theme",
            "palette.themeChange": "??? Change the theme",
            "inspector.openPage": "Open the page"
        }
    };

    function initialLang() {
        try {
            var saved = localStorage.getItem("an-lang");
            if (saved === "ja" || saved === "en") return saved;
        } catch (e) { /* localStorage 不可環境はブラウザ言語で判定 */ }
        var nav = (navigator.language || "ja").toLowerCase();
        return nav.indexOf("ja") === 0 ? "ja" : "en";
    }

    window.anLang = initialLang();

    window.anTr = function (key, vars) {
        var table = DICT[window.anLang] || DICT.ja;
        var text = table[key];
        if (text === undefined) text = DICT.ja[key];
        if (text === undefined) return key;
        if (vars) {
            Object.keys(vars).forEach(function (name) {
                text = text.split("{" + name + "}").join(String(vars[name]));
            });
        }
        return text;
    };

    // config の _en フィールドを拾う。en 表示で _en があればそれ、無ければ元の値
    window.anLoc = function (obj, field) {
        if (!obj) return undefined;
        if (window.anLang === "en" && obj[field + "_en"] !== undefined) return obj[field + "_en"];
        return obj[field];
    };

    function applyI18n() {
        document.documentElement.lang = window.anLang;
        document.querySelectorAll("[data-i18n]").forEach(function (el) {
            el.textContent = window.anTr(el.getAttribute("data-i18n"));
        });
        document.querySelectorAll("[data-i18n-html]").forEach(function (el) {
            el.innerHTML = window.anTr(el.getAttribute("data-i18n-html"));
        });
        document.querySelectorAll("[data-i18n-placeholder]").forEach(function (el) {
            el.setAttribute("placeholder", window.anTr(el.getAttribute("data-i18n-placeholder")));
        });
        document.querySelectorAll("[data-i18n-title]").forEach(function (el) {
            el.setAttribute("title", window.anTr(el.getAttribute("data-i18n-title")));
        });
        document.querySelectorAll("[data-i18n-aria]").forEach(function (el) {
            el.setAttribute("aria-label", window.anTr(el.getAttribute("data-i18n-aria")));
        });
        document.querySelectorAll("[data-i18n-alt]").forEach(function (el) {
            el.setAttribute("alt", window.anTr(el.getAttribute("data-i18n-alt")));
        });
        var btn = document.getElementById("lang-toggle");
        if (btn) btn.textContent = window.anLang === "ja" ? "EN" : "日本語";
    }
    window.applyI18n = applyI18n;

    window.setAnLang = function (lang) {
        if (lang !== "ja" && lang !== "en") return;
        window.anLang = lang;
        try { localStorage.setItem("an-lang", lang); } catch (e) { /* 保存できなくても切替はする */ }
        applyI18n();
        document.dispatchEvent(new CustomEvent("an-langchange", { detail: { lang: lang } }));
    };

    document.addEventListener("DOMContentLoaded", function () {
        applyI18n();
        var btn = document.getElementById("lang-toggle");
        if (btn) {
            btn.addEventListener("click", function () {
                window.setAnLang(window.anLang === "ja" ? "en" : "ja");
            });
        }
    });
})();
