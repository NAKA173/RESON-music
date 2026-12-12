import { expect, test } from "@playwright/test";
import { demoWave } from "../../lib/demo-audio";
test("リスナーが推薦をたどり、聴いた時間をレポートで確認できる",async({page})=>{
  test.setTimeout(75_000);
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"音楽をみつける."})).toBeVisible();
  await page.screenshot({path:"test-results/desktop-home.png",fullPage:true});
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link",{name:"本文へ移動"})).toBeFocused();
  await page.getByRole("link",{name:"ログイン"}).click();
  await page.getByRole("button",{name:"リスナーで入る"}).click();
  await expect(page.getByRole("button",{name:"ログアウト"})).toBeVisible();
  await page.goto("/artist/yoake");
  await page.getByRole("link",{name:"ネオンの庭",exact:true}).first().click();
  await expect(page).toHaveURL(/\/artist\/neon\?via=r-neon/);
  await page.getByRole("button",{name:"フォロー",exact:true}).click();
  await expect(page.getByRole("button",{name:"フォロー中",exact:true})).toBeVisible();
  await page.getByRole("button",{name:/夜をほどく/}).click();
  await expect(page.getByRole("button",{name:"一時停止",exact:true})).toBeVisible();
  await page.getByRole("link",{name:"フォロー",exact:true}).click();
  await expect(page.getByRole("button",{name:"一時停止",exact:true})).toBeVisible();
  await expect.poll(async()=>page.locator("audio").evaluate(node=>(node as HTMLAudioElement).currentTime),{timeout:41_000,intervals:[1_000]}).toBeGreaterThan(31);
  await page.getByRole("button",{name:"一時停止",exact:true}).click();
  await page.getByRole("link",{name:"分配レポート",exact:true}).click();
  await expect(page.locator(".report-lines").getByRole("link",{name:"ネオンの庭"})).toBeVisible();
  await expect(page.locator(".report-lines")).toContainText("524 pt");
});

test("スマートフォン幅でナビゲーション、検索、空状態が収まる",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"音楽をみつける."})).toBeVisible();
  await page.screenshot({path:"test-results/mobile-home.png",fullPage:true});
  const search=page.getByRole("searchbox").or(page.getByRole("textbox",{name:"アーティスト・曲・シーンを検索"}));
  await search.fill("見つからない入力");
  await search.press("Enter");
  await expect(page.getByText(/一致するアーティストや曲がありません/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});

test("運営画面は未認証とリスナーから分離される",async({page})=>{
  await page.goto("/moderation");
  await expect(page.getByText(/運営アカウントで利用できます/)).toBeVisible();
  await page.goto("/account");
  await page.getByRole("button",{name:"運営で入る"}).click();
  await page.getByRole("link",{name:"運営画面を開く"}).click();
  await expect(page.getByRole("heading",{name:"楽曲・権利審査"})).toBeVisible();
});

test("アーティスト同士でDMを承認し、通報すると本文を伏せる",async({browser})=>{
  const first=await browser.newContext(), second=await browser.newContext();
  try {
    const sender=await first.newPage(), recipient=await second.newPage();
    await sender.goto("/account");
    await sender.getByRole("button",{name:"夜明けの途中で入る"}).click();
    await expect(sender.getByRole("button",{name:"ログアウト"})).toBeVisible();
    await sender.getByRole("link",{name:"メッセージ",exact:true}).click();
    await sender.getByRole("combobox",{name:"相手",exact:true}).selectOption({label:"ネオンの庭"});
    await sender.getByRole("textbox",{name:"最初のメッセージ",exact:true}).fill("次のライブで共演しませんか。");
    await sender.getByRole("button",{name:"リクエストを送る"}).click();
    await expect(sender.getByText("承認待ち")).toBeVisible();
    await recipient.goto("/account");
    await recipient.getByRole("button",{name:"ネオンの庭で入る"}).click();
    await expect(recipient.getByRole("button",{name:"ログアウト"})).toBeVisible();
    await recipient.getByRole("link",{name:"メッセージ",exact:true}).click();
    await recipient.getByRole("button",{name:"承認する"}).click();
    const composer=recipient.getByRole("textbox",{name:"返信",exact:true});
    await composer.fill("日程を確認します。");
    await recipient.getByRole("button",{name:"メッセージを送信"}).click();
    await expect(recipient.getByText("日程を確認します。")).toBeVisible();
    await recipient.getByText("通報",{exact:true}).click();
    await recipient.getByRole("textbox",{name:"通報理由"}).fill("表示制御の検証");
    await recipient.getByRole("button",{name:"通報を送る"}).click();
    await expect(recipient.getByText("通報を確認しています。")).toBeVisible();
  } finally { await first.close();await second.close(); }
});

test("提出済みの音源は運営が承認してから公開される",async({browser})=>{
  const first=await browser.newContext(), second=await browser.newContext();
  const title="動作検証用の試聴曲";
  try {
    const artist=await first.newPage(), admin=await second.newPage();
    await artist.goto("/account");
    await artist.getByRole("button",{name:"夜明けの途中で入る"}).click();
    await artist.getByRole("link",{name:"スタジオを開く"}).click();
    await artist.getByLabel("曲名",{exact:true}).fill(title);
    await artist.getByLabel(/音源（PCM/).setInputFiles({name:"sample.wav",mimeType:"audio/wav",buffer:demoWave(35,1)});
    const form=artist.getByRole("button",{name:"楽曲を登録する"}).locator("..");
    for(const checkbox of await form.getByRole("checkbox").all()) if(await checkbox.getAttribute("required")!==null) await checkbox.check();
    await form.getByRole("button",{name:"楽曲を登録する"}).click();
    await expect(artist.locator(".small-row").filter({hasText:title})).toContainText("審査待ち");
    await artist.goto("/artist/yoake");
    await expect(artist.getByRole("link",{name:"夜明けの途中",exact:true})).toBeVisible();
    await expect(artist.getByRole("button",{name:new RegExp(title)})).toHaveCount(0);
    await admin.goto("/account");
    await admin.getByRole("button",{name:"運営で入る"}).click();
    await admin.getByRole("link",{name:"運営画面を開く"}).click();
    const entry=admin.locator("article").filter({hasText:title});
    await entry.getByRole("button",{name:"承認する",exact:true}).click();
    await expect(entry).toContainText("公開中");
    await artist.reload();
    await expect(artist.getByRole("button",{name:new RegExp(title)})).toBeVisible();
  } finally { await first.close();await second.close(); }
});
