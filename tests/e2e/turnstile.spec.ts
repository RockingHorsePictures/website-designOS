import { test, expect } from '@playwright/test'
import { login } from '../support/auth'
import { publishWorkspace } from '../support/helpers'

// Turnstile (src/components/sections/SiteForm.tsx) is rendered by the form itself, so it appears
// on forms reached by client navigation, goes when the form goes, and gives a new challenge after
// a failed send. Cloudflare's script is replaced by a stand-in that records what the form asks
// of it. The server needs TURNSTILE_SITE_KEY (CI sets Cloudflare's test key).
const standIn = `
window.challenges = { renders: 0, resets: 0, removes: 0, keys: [] };
const inputs = {};
window.turnstile = {
  render(el, options) {
    const id = 'w' + ++challenges.renders;
    challenges.keys.push(options.sitekey);
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'cf-turnstile-response';
    input.value = id + '-answer-0';
    el.appendChild(input);
    inputs[id] = { input, answers: 0 };
    return id;
  },
  reset(id) {
    challenges.resets++;
    inputs[id].input.value = id + '-answer-' + ++inputs[id].answers;
  },
  remove(id) {
    challenges.removes++;
    inputs[id].input.remove();
    delete inputs[id];
  },
};`

test('Turnstile renders on forms reached by client navigation and renews after a failed send', async ({
  page,
  browser,
}) => {
  test.skip(!process.env.TURNSTILE_SITE_KEY, 'Start the server with TURNSTILE_SITE_KEY set.')
  await login(page)
  const headers = { Origin: new URL(page.url()).origin }
  const stamp = Date.now()
  const create = async (slug: string, content: unknown[]) => {
    const created = await page.request.post('/api/pages', {
      headers,
      data: {
        title: `Turnstile ${slug}`,
        slug,
        summary: 'Turnstile check.',
        _status: 'published',
        composition: { root: { props: {} }, content },
      },
    })
    expect(created.ok(), await created.text()).toBe(true)
    return (await created.json()).doc.id as number
  }
  const start = `turnstile-start-${stamp}`
  const contact = `turnstile-contact-${stamp}`
  const ids = [
    await create(start, [
      {
        type: 'Text',
        props: { id: 't', heading: 'Start', body: `[Get in touch](/${contact})`, width: 'narrow' },
      },
    ]),
    await create(contact, [
      {
        type: 'Contact',
        props: {
          id: 'c',
          heading: 'Contact',
          body: `[Back](/${start})`,
          showDetails: false,
          submitLabel: 'Send',
          successMessage: 'Thanks, we will be in touch.',
          form: true,
        },
      },
    ]),
  ]
  try {
    await publishWorkspace(page)
    const visitor = await browser.newPage()
    try {
      await visitor.route('https://challenges.cloudflare.com/**', (route) =>
        route.fulfill({ contentType: 'text/javascript', body: standIn }),
      )
      const challenges = () =>
        visitor.evaluate(
          () =>
            (
              window as unknown as {
                challenges: { renders: number; resets: number; removes: number; keys: string[] }
              }
            ).challenges,
        )
      const answer = visitor.locator('form input[name="cf-turnstile-response"]')
      await visitor.goto(`/${start}`)
      // To the form, back, and to it again: Cloudflare's script loads once, on the first visit.
      await visitor.getByRole('link', { name: 'Get in touch' }).click()
      await expect(answer).toHaveValue('w1-answer-0')
      await visitor.getByRole('link', { name: 'Back' }).click()
      await expect(visitor.getByRole('heading', { name: 'Start', exact: true })).toBeVisible()
      expect(await challenges()).toMatchObject({ renders: 1, removes: 1 })
      await visitor.getByRole('link', { name: 'Get in touch' }).click()
      await expect(answer).toHaveValue('w2-answer-0')
      expect((await challenges()).keys).toEqual([
        process.env.TURNSTILE_SITE_KEY,
        process.env.TURNSTILE_SITE_KEY,
      ])

      // The first send fails; the second carries a new answer.
      const sent: string[] = []
      await visitor.route('**/api/forms/contact', async (route) => {
        // The form posts multipart data.
        const body = route.request().postDataBuffer()?.toString() || ''
        sent.push(body.match(/name="cf-turnstile-response"\r\n\r\n([^\r]*)/)?.[1] || '')
        await route.fulfill(
          sent.length === 1
            ? { status: 400, json: { error: 'Please try again.' } }
            : { status: 200, json: { ok: true } },
        )
      })
      await visitor.getByLabel('Name').fill('Turnstile test')
      await visitor.getByLabel('Email').fill('turnstile@example.test')
      await visitor.getByLabel('Message').fill('Checking the challenge.')
      await visitor.getByRole('button', { name: 'Send' }).click()
      await expect(visitor.locator('form').getByRole('alert')).toHaveText('Please try again.')
      await expect(answer).toHaveValue('w2-answer-1')
      await visitor.getByRole('button', { name: 'Send' }).click()
      await expect(visitor.locator('.form-sent')).toHaveText('Thanks, we will be in touch.')
      expect(sent).toEqual(['w2-answer-0', 'w2-answer-1'])
    } finally {
      await visitor.close()
    }
  } finally {
    for (const id of ids) await page.request.delete(`/api/pages/${id}`, { headers })
    await publishWorkspace(page)
  }
})
