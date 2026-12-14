import { expect, test } from '@playwright/test'

const enforcedPolicy = "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"

async function captureViolations(page) {
  // Capture counts only; blocked URLs, source locations and samples can
  // contain sensitive data and are intentionally never recorded here.
  await page.addInitScript(() => {
    window.__resonCspCounts = { enforce: 0, report: 0 }
    document.addEventListener('securitypolicyviolation', event => {
      if (event.disposition === 'enforce') window.__resonCspCounts.enforce++
      else if (event.disposition === 'report') window.__resonCspCounts.report++
    })
  })
}

function checkResponse(response) {
  expect(response, 'Document response is required').not.toBeNull()
  expect(response.status()).toBe(200)
  const headers = response.headers()
  expect(headers['content-security-policy']).toBe(enforcedPolicy)
  expect(headers['content-security-policy-report-only']).toContain('script-src')
  expect(headers['content-security-policy-report-only']).toContain('connect-src')
}

async function checkCounts(page, label) {
  const counts = await page.evaluate(() => window.__resonCspCounts)
  expect(counts, 'CSP event counter must be initialized').toBeTruthy()
  expect(counts.enforce, 'Unexpected enforced CSP violation on ' + label).toBe(0)
  expect(Number.isSafeInteger(counts.report)).toBe(true)
  // Report-only violations are expected during staged adoption.
  // A count of zero is not proof that a policy is compatible.
  test.info().annotations.push({ type: 'csp-report-only', description: label + ': ' + counts.report })
}

test.describe('anonymous production CSP compatibility', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('public pages, login navigation and English locale', async ({ page, request }) => {
    await captureViolations(page)
    checkResponse(await page.goto('/'))
    await expect(page.getByRole('heading', { level: 1 })).toContainText('聴くことが、そのまま')
    await checkCounts(page, 'landing')
    await page.getByRole('link', { name: 'ログイン' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('button', { name: 'ログイン' })).toBeVisible()
    await checkCounts(page, 'login navigation')

    checkResponse(await page.goto('/en/login'))
    await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible()
    await checkCounts(page, 'English login')

    checkResponse(await page.goto('/privacy'))
    await expect(page.getByRole('heading', { name: '個人データの取扱い' })).toBeVisible()
    await checkCounts(page, 'privacy')

    const redirect = await request.get('/home', { maxRedirects: 0 })
    expect([302, 303, 307, 308]).toContain(redirect.status())
    expect(redirect.headers()['content-security-policy']).toBe(enforcedPolicy)
  })
})

test.describe('authenticated production CSP compatibility', () => {
  test('synthetic account can reach listener and artist screens', async ({ page }) => {
    await captureViolations(page)

    checkResponse(await page.goto('/home'))
    await expect(page.getByPlaceholder('アーティスト・楽曲・気分で探す')).toBeVisible()
    await checkCounts(page, 'listener home')

    checkResponse(await page.goto('/pricing'))
    await expect(page.getByRole('button', { name: 'Standard に登録' })).toBeVisible()
    await checkCounts(page, 'pricing')

    checkResponse(await page.goto('/upload'))
    await expect(page.getByRole('heading', { name: '楽曲をアップロード' })).toBeVisible()
    await expect(page.locator('input[type="file"]').first()).toBeAttached()
    await checkCounts(page, 'artist upload')
  })
})
