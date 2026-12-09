# muse — LINEグループ発言をGoogle Driveに蓄積するWebhookサーバー

LINE Messaging APIのWebhookでテキストメッセージを受け取り、Google Driveの
`MUSE/line/{groupId}/{YYYY-MM-DD}.txt`（日付はAsia/Tokyo）に1行ずつ追記します。

- グループ以外も保存します。フォルダ名は `groupId` → `roomId` → `userId` の順で使います。
- 1行形式: `[2026-12-09T12:00:00+09:00] userId=Uxxxx source=group:Cxxxx text="本文"`（本文中の改行はエスケープされ、1メッセージ=1行を保ちます）
- `GET /health` は `{"ok":true}` を返します。
- `POST /line/webhook` は `x-line-signature` をチャネルシークレットでHMAC-SHA256検証し、不正なら401を返します。

## セットアップ

```sh
npm install
cp .env.example .env   # 値を入れる
npm test
npm run dev            # http://localhost:3000/health
```

### 環境変数（.env）

| 変数 | 必須 | 取得元 |
| --- | --- | --- |
| `LINE_CHANNEL_SECRET` | 必須 | LINE Developersコンソール → 対象のMessaging APIチャネル → 「チャネル基本設定」→ チャネルシークレット |
| `LINE_CHANNEL_ACCESS_TOKEN` | 受信だけなら不要 | LINE Developersコンソール → 対象チャネル → 「Messaging API設定」→ チャネルアクセストークン。返信・プッシュ送信を足すときに使います |
| `GOOGLE_SERVICE_ACCOUNT_PATH` | 必須（既定 `./service-account.json`） | 下記の手順でダウンロードしたJSONキーのパス |
| `DRIVE_ROOT_FOLDER_ID` | 推奨 | サービスアカウントに共有したDriveフォルダのID（フォルダURLの末尾）。その配下に `MUSE/...` を作ります |
| `PORT` | 任意（既定3000） | ローカルで待ち受けるポート |

`.env` と `service-account.json` は `.gitignore` 済みです。絶対にコミットしないでください。

### Google Cloud サービスアカウントとJSONキー

1. [Google Cloud Console](https://console.cloud.google.com/) でプロジェクトを作成（または選択）する。
2. 「APIとサービス」→「ライブラリ」で **Google Drive API** を有効化する。
3. 「IAMと管理」→「サービスアカウント」→「サービスアカウントを作成」。名前は任意（例: `muse-line-drive`）。ロールは付けなくてよい。
4. 作成したサービスアカウントを開き、「キー」→「鍵を追加」→「新しい鍵を作成」→ JSON を選んでダウンロードする。
5. ダウンロードしたJSONをリポジトリ直下に `service-account.json` という名前で置く。

### Driveフォルダをサービスアカウントに共有する（推奨）

サービスアカウントは自分のDrive容量を持たないため、自分のDriveのフォルダに書かせる運用が確実です。

1. Google Driveで保存用フォルダを作る（例: `MUSE保存用`）。
2. そのフォルダを、サービスアカウントのメールアドレス（`xxxx@プロジェクトID.iam.gserviceaccount.com`、JSON内の `client_email`）に「編集者」で共有する。
3. フォルダを開いたURL `https://drive.google.com/drive/folders/<ID>` の `<ID>` を `.env` の `DRIVE_ROOT_FOLDER_ID` に入れる。

サーバーはその配下に `MUSE/line/{groupId}/{日付}.txt` を自動作成・追記します。

### LINE DevelopersでWebhook URLを登録する

1. サーバーを起動し、下記のngrokなどで公開URLを用意する。
2. [LINE Developersコンソール](https://developers.line.biz/console/) → 対象のMessaging APIチャネル → 「Messaging API設定」。
3. Webhook URLに `https://<公開ホスト>/line/webhook` を登録し、「Webhookの利用」をオンにする。
4. 「検証」ボタンで成功することを確認する（空のイベントが送られ、200が返ります）。
5. LINE公式アカウントをグループに招待し、グループで発言するとDriveに保存されます。
   - グループ参加を許可するには「Messaging API設定」の「グループ・複数人トークへの参加を許可する」をオンにしてください。

### ngrokで公開する（動作確認用）

```sh
ngrok http 3000
```

表示された `https://xxxx.ngrok-free.app` に `/line/webhook` を付けたURLを、LINE DevelopersのWebhook URLに登録します。
ngrokの無料URLは起動のたびに変わるため、再起動したら登録し直してください。常時運用には固定URLのホスティングを使ってください。

## テスト

```sh
npm test
```

署名検証、`/health`、Webhook受信で保存処理が呼ばれること（Driveはモック）、Asia/Tokyoの日付パスをカバーしています。

## 構成

- `src/server.js` — Expressアプリ（`/health`、`/line/webhook`）
- `src/line.js` — 署名検証、イベント抽出、ログ行フォーマット
- `src/driveStore.js` — Google Driveへのフォルダ作成・追記（サービスアカウント認証）
- `src/config.js` — `.env` 読み込みと設定
