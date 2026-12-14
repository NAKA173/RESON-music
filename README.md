# RESON v5

バンドの推薦をたどってインディーズ音楽を聴き、聴いた時間に応じたポイント配分を体験できる無料βのローカル実装です。仕様書「RESON 仕様書 v5.0（ドラフト）」を基に、空のGitリポジトリから実装しています。

## 起動

Node.js 24以上を使います。

```sh
npm ci
npm run dev
```

http://127.0.0.1:3000 を開きます。アカウント画面のデモでリスナー、アーティスト（夜明けの途中／ネオンの庭）、運営を切り替えられます。データは `.reson/` に保存します。独立した環境で検証するときは `RESON_DATA_DIR` を別のディレクトリに設定してください。

`npm run build` でビルドできます。ローカル環境でビルド済みアプリを起動するときは `RESON_LOCAL_MODE=1` を設定して `npm start` を実行します。サーバーはループバックで待ち受けます。

Cloudflare Quick Tunnelで共有するときは `cloudflared tunnel --url http://127.0.0.1:3000` を実行します。発行されたURLのアカウント画面で「リスナーで入る」を選べます。アーティスト・運営も一時的に共有するには、`.env.local` に `RESON_FULL_DEMO_HOST=発行されたホスト名.trycloudflare.com` を設定します。ホスト名のみを指定します。設定を外すか、Quick Tunnelを停止すると、その公開URLでのアーティスト・運営の体験を終了できます。

共有デモのデータは訪問者ごとに `shared-demo.sqlite` に分かれ、同じブラウザー内でアカウントを切り替えても引き継がれます。体験用データの利用期限は24時間です。共有デモの楽曲審査には内蔵のサンプル音源を使います。通常の新規登録とファイルのアップロードはローカルで利用できます。

## 確認できる操作

| 役割 | 操作 |
| --- | --- |
| 閲覧者 | 2つのシーンを見る。楽曲なしのプロフィールを開く。推薦や共演先をたどる。アーティスト・曲・シーンを検索する。 |
| リスナー | フォローと新着を見る。試聴する。月別のポイント明細を見る。投げ銭やメンバーシップを模擬操作する。 |
| アーティスト | プロフィールを作成・編集する。推薦、関係性、活動報告、共演者付きのライブ予定を登録する。PCM WAVと権利申告を審査に出す。集計を見る。活動データを書き出す。 |
| メッセージの当事者 | ロール・年齢・フォロー・受信設定に応じた1対1のリクエスト、承認・拒否、送信、ブロック、通報を使う。 |
| 運営 | 音源の承認・保留・拒否、通報対応、月間アクティブリスナーなどの指標を見る。 |

サンプルのバンド、イベント、写真、音源は体験用です。写真は生成素材、音源はコードで合成したオリジナルです。ポイント原資は仕様書のStandardの試算を使って暫定524 ptに設定しています。1回30秒に満たない再生、本人の楽曲、不正除外の対象は配分外です。円換算や確定済みの送金記録はありません。

## 本番の確定技術仕様

| 項目 | 採用仕様 |
| --- | --- |
| ホスティング | Cloudflare Workers |
| CDN・DNS | Cloudflare |
| フロントエンド | Next.js |
| バックエンド | Hono |
| 開発言語 | TypeScript |
| データベース | Supabase PostgreSQL |
| DBアクセス | Supabase SDK |
| ユーザー認証 | Supabase Auth |
| アクセス制御 | Supabase RLS |
| 音源・画像保存 | Cloudflare R2 |
| 音源変換 | FFmpeg |
| ソースコード管理 | GitHub |
| Hyperdrive | 必要になった段階で導入 |
| Drizzle ORM | 先行導入。検証用DBからの型定義取得を準備 |
| D1・MySQL | 不採用 |

本番ドメインはWorkersに接続します。READMEのQuick Tunnel手順はローカル体験版の共有用です。

### 初期実装案

- Next.jsの画面とHonoのAPIを同じWorkerに配置し、同じドメインの `/api/*` をHonoに渡します。Workers向けのNext.jsビルド方式は、既存の画面・API・認証が動作するかを検証して選びます。[CloudflareのNext.jsガイド](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)・[HonoのNext.jsガイド](https://hono.dev/docs/getting-started/nextjs)
- 同梱の[Supabaseスキーマ](supabase/README.md)を起点に、Honoで利用者と操作権限を確認します。利用者の読み取りには、本人のセッションを伴うSupabase SDKを使い、RLSを適用します。サーバー用の特権キーは、権限を確認した内部処理に限って使います。
- Drizzle Kitは[スキーマの確認と型定義の取得](supabase/README.md#drizzleで型定義を取得)に使います。アプリからDrizzleで直接SQLを発行する段階では、用途とDBロールを決めてから接続します。
- 音源の原本は非公開のR2に保存します。FFmpegはWebリクエストと分けて非同期で実行し、審査済みの配信用データを再生できるようにします。FFmpegの実行環境は未決定です。Cloudflare内で運用する場合は [Cloudflare Containers](https://developers.cloudflare.com/containers/) が候補です。
- 検証環境で、ログイン・本人のデータ取得・第三者のアクセス拒否を先に確認します。その後、音源の投稿・変換・審査・再生を通して検証します。

## 本番βまでに残る作業

- 現在はSQLiteとローカルファイルを使う体験版です。Workersへの移行、Hono API、Supabase Auth・PostgreSQL、R2、FFmpegの本番連携は未実装です。
- Stripe Connect／PAY.JP、本人確認、保護者承認メール、実出金、返金、音声フィンガープリントは未接続です。承認が必要な未成年の楽曲公開は保留されます。
- グループDM、DMの画像添付と既読の表示、バンド共同編集、権利者からの申し立て受付の公開窓口と運用、月次の分配確定処理と収支公開、推薦リレーの段数集計、継続率などの残りのKPIは未実装です。
- 有料会費を扱うP2以降は段階的に追加します。料金などの暫定事項、v4.2原本で確認が必要な継承仕様、事業・法務上のβ公開条件は仕様書を参照してください。

## 検証コマンド

```sh
npm test
npm run typecheck
npm run build
npx playwright install chromium
npx playwright test --workers=1
```

インストール済みのChromium系ブラウザーを利用する場合は、`RESON_BROWSER` に実行ファイルのパスを設定できます。ブラウザーテストは接続先にポート3126を使用します。
