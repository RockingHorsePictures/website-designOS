import { expect, test } from '@playwright/test'
import { login } from '../support/auth'
import { resetFormLimits } from '../support/helpers'

// An enquiry shows each answer under its question (src/editor/EnquiryAnswers.tsx).
test('an enquiry shows readable answers @mobile', async ({ page }, info) => {
  await login(page)
  await resetFormLimits()
  const headers = { Origin: new URL(page.url()).origin }
  const forms = await (
    await page.request.get('/api/forms?where[title][equals]=Demo enquiry form&depth=0')
  ).json()
  const form = forms.docs[0]
  const email = `answers-${info.project.name}-${Date.now()}@example.test`
  const sent = await page.request.post(`/api/forms/${form.id}`, {
    headers: { Accept: 'application/json' },
    data: {
      name: 'Ada Lovelace',
      email,
      budget: 'small',
      message: 'First line\nSecond line',
      consent: 'on',
      page: '/',
    },
  })
  expect(sent.ok(), await sent.text()).toBe(true)
  const stored = (
    await (await page.request.get(`/api/form-submissions?where[email][equals]=${email}`)).json()
  ).docs[0]
  try {
    expect(stored.questions.fields.map((f: { key: string }) => f.key)).toContain('budget')
    await page.goto(`/admin/collections/form-submissions/${stored.id}`)
    const answers = page.getByRole('region', { name: 'Answers' })
    const answer = (question: string) =>
      answers.getByRole('definition').filter({
        has: page.locator(`xpath=preceding-sibling::dt[normalize-space()="${question}"]`),
      })
    await expect(answer('Budget')).toHaveText('Under £5k')
    await expect(answer('I agree to be contacted')).toHaveText('Yes')
    await expect(answers.getByRole('link', { name: email })).toHaveAttribute(
      'href',
      `mailto:${email}`,
    )
    await expect(answers.getByText('First line')).toContainText('Second line')
    // What was stored is still there, folded away.
    await expect(page.getByText('As received')).toBeVisible()
  } finally {
    await page.request.delete(`/api/form-submissions/${stored.id}`, { headers })
  }
})
