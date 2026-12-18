'use client'
import { useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'

// "Sign in with Google" returns to the page that asked for sign-in (the sign-in page's
// ?redirect=, as Payload's password form does); the server keeps it to this site.
export function GoogleLink({ children }: { children: ReactNode }) {
  const redirect = useSearchParams().get('redirect')
  const href = redirect
    ? `/api/auth/google?${new URLSearchParams({ next: redirect })}`
    : '/api/auth/google'
  return (
    <a className="dos-google" href={href}>
      {children}
    </a>
  )
}
