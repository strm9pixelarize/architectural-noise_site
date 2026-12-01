# architectural-noise_site

本家サイト https://architectural-n.net のソース。ホスト上の Portainer Stack（nginx:alpine）で配信している。

## 運用ルール

- **正は GitHub（このリポジトリ）。** ホストは `git pull` のみで、ホスト側で直接編集しない。ホストとリポジトリが乖離したら、ホスト側を捨てて pull し直す。
- 例外はホスト生成物だけ：
  - `html/infrastructure/config.json` — `tools/sync_infra.py` がホストで生成する（.gitignore 対象で、リポジトリには無い）
  - `html/telemetry.json` — telemetry_collector が2秒ごとに書き出す
  - `html/serverInfo/info.json` — `tools/generate_info.py` が生成する
  - `html/icons/sprites.svg` — リポジトリにも同梱するが、ホストでは sprite-gen が再生成したものが配信される

## ディレクトリ構成

- `html/` — Web ルート（nginx のドキュメントルート）
  - `index.html`（トップ）、`404.html`（カスタム404）
  - `<section>/` — gadget / smartphone / infrastructure / room_design / motorcycle / profile / partner。各フォルダに `index.html` + `config.json` + `articles/`（記事 .md と list.json）が同居し、URL は `/<section>/`
  - `config/` — トップページ用の JSON 群（config.json、config_header.json、config_footer.json、sidemenu-list.json、serverInfo/）
  - `css/` `js/` `icons/` `heroImage/` — 共有アセット
- `conf.d/nginx.conf` — nginx 設定。旧 URL（`/<section>.html`）から `/<section>/` への 301、config JSON の外部直アクセス 404、`/telemetry.json` のアクセス制限（Referer が自サイト始まり、または Sec-Fetch-Site が same-origin の時のみ）、存在しないパスは本物の 404 を返す
- `tools/` — 運用スクリプト（下表）
- `ops/` — systemd unit の正本
- `tailwind.config.js` / `package.json` — Tailwind のビルド設定と依存

## デプロイ

1. ホストで `git pull`
2. `conf.d/nginx.conf` を変更した時だけ、Portainer で Stack を再デプロイ（コンテナ再起動）する。静的ファイルだけの変更なら pull のみで反映される

## スクリプトと起動元（tools/）

| スクリプト | 役割 | 起動元 |
|---|---|---|
| `telemetry_collector.py` | ホストの /proc を読み、`html/telemetry.json` を2秒ごとに書き出す | Portainer Stack の `telemetry_backend` |
| `generate_info.py` | fastfetch のサーバー情報を `html/serverInfo/info.json` へ書き出す | systemd `generate-server-info.service`（起動時に1回の oneshot。`inactive (dead)` が正常な姿） |
| `generate_sprite.py` | `html/icons/svgs/` の SVG から `sprites.svg` を生成 | systemd `sprite-gen.path`（svgs/ を監視）が `sprite-gen.service` を起動 |
| `generate_list.py` | 記事 .md のフロントマターから各セクションの `articles/list.json` を生成 | 手動（記事を追加したら実行） |
| `sync_infra.py` | Docker / systemd の稼働状況から `html/infrastructure/config.json` を生成 | 手動 |
| `convert_hero_images.py` / `make_favicon.py` / `svgToSvgcode.py` | 画像変換 / favicon 生成 / SVG 変換 | 手動（引数指定） |

systemd unit の設置・更新：

```
sudo cp ops/<unit ファイル> /etc/systemd/system/ && sudo systemctl daemon-reload
```

※ sprite-gen.service には `StartLimitIntervalSec=0` を入れてある。ファイル変更が短時間に集中すると systemd の起動回数上限（start-limit-hit）で failed のまま固まるため（2026-11-26 に実際に発生し、復旧は `systemctl reset-failed sprite-gen.service sprite-gen.path`）。

## 記事の追加

1. `html/<section>/articles/` に .md を置く。先頭のフロントマター（title / date / category / summary / thumbnail / tags）が必須
2. `python3 tools/generate_list.py` を実行する
3. .md と更新された list.json を一緒に commit する（list.json は手書きしない）

## アイコンの追加

`html/icons/svgs/` に .svg を置くと、ホストの sprite-gen が `sprites.svg` を自動で再生成する。手動で生成する場合は `python3 tools/generate_sprite.py`。

## キャッシュと `?v=`

- CSS / JS / 画像は nginx が7日キャッシュする（`max-age=604800`）。ファイルを変更したら、参照側 URL の `?v=` を必ず上げる
- 版数の付け方：`YYYYMMDD-N`（そのファイルの最終変更日＋その日の変更件数。commit 履歴から数える）。例：`20261202-1`
- config.json 類は SSI で埋め込むため版数は不要

## Tailwind

- `html/css/tailwind.css` は事前ビルド済みを配信している。新しいユーティリティクラスは再ビルドしないと効かないので、追加のスタイルは `html/css/style.css` に素の CSS で書くのが無難
- 再ビルドする場合：入力 CSS（`@tailwind base;` 等を書いたファイル）はリポジトリに残っていない。入力ファイルを用意して、ルートで以下を実行する（設定は `tailwind.config.js`、依存は `package.json`）

```
npx tailwindcss -i <input.css> -o html/css/tailwind.css
```

## ページの作り

- 各ページは SSI（`<!--# include file="config.json" -->`）で JSON をページ内に埋め込み、JS がそれを読んで描画する
- カタログ3ページ（gadget / smartphone / infrastructure）の描画は `html/js/catalog.js` に集約済み。ページ側は `Catalog.init({...})` で差分（データキー、要素 id、カード形式、見出し文言）を渡す
- 記事一覧の描画は `html/js/log-articles.js`（`initLogArticles('/<section>/articles/list.json', ...)`）
- 共有スクリプトは4本に分割済みで、全ページがこの順で読み込む: `theme-water.js`（隠しテーマ＋水面）→ `telemetry.js`（サーバー情報＋テレメトリ）→ `radio.js`（ラジオプレイヤー）→ `script.js`（初期化・共通クローム・トップ描画・コマンドパレット）
- 隠しテーマ：トップのコマンドパレットで `blue-archive` と入力すると青基調テーマに切り替わる（localStorage `an-site-theme` で維持、解除は `reset`）
