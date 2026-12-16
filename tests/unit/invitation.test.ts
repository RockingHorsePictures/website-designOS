import { describe, expect, it } from 'vitest'
import { invitationEmail, type Invitation } from '../../src/lib/invitation'

const base: Invitation = {
  site: 'https://www.example.com',
  company: 'Acme <Studio>',
  accent: '#123456',
  inverse: '#ffffff',
  inviter: 'Ada Lovelace',
  name: 'Grace "G" Hopper',
  email: 'grace@example.com',
  role: 'editor',
  link: 'https://www.example.com/admin/reset/abc123',
  google: false,
}

describe('the invitation email', () => {
  it('names the site and inviter, links to setting a password for 7 days, and escapes text', () => {
    const { subject, text, html } = invitationEmail(base)
    expect(subject).toBe('Ada Lovelace invited you to edit the Acme <Studio> website')
    expect(text).toContain('Hi Grace "G" Hopper,')
    expect(text).toContain('(www.example.com) as an editor')
    expect(text).toContain('Set your password: https://www.example.com/admin/reset/abc123')
    expect(text).toContain('The link works once, for 7 days.')
    expect(text).toContain('authenticator app')
    expect(html).toContain('Acme &lt;Studio&gt;')
    expect(html).toContain('Grace &quot;G&quot; Hopper')
    expect(html).not.toContain('<Studio>')
    expect(html).toContain('href="https://www.example.com/admin/reset/abc123"')
    expect(html).toContain('background:#123456;color:#ffffff')
    expect(html).not.toContain('Google')
  })
  it('offers Google as well, or only Google when passwords are off for the role', () => {
    expect(invitationEmail({ ...base, google: true }).text).toContain(
      'Or sign in with Google using grace@example.com: https://www.example.com/admin/login',
    )
    const googleOnly = invitationEmail({ ...base, link: null, google: true, role: 'admin' })
    expect(googleOnly.text).not.toContain('Set your password')
    expect(googleOnly.text).not.toContain('authenticator')
    expect(googleOnly.text).toContain('as an administrator')
    expect(googleOnly.html).toContain('>Sign in with Google</a>')
  })
  it('falls back to the address and default colours when the brand is missing or invalid', () => {
    const { subject, html } = invitationEmail({ ...base, company: '', accent: 'red; x' })
    expect(subject).toBe('Ada Lovelace invited you to edit the www.example.com website')
    expect(html).toContain('background:#333333')
    expect(html).not.toContain('red; x')
  })
})
