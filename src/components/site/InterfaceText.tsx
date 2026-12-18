'use client'
import { createContext, useContext, type ReactNode } from 'react'
import type { TextKey } from '@/lib/interface-text/english'
import { fill, type Translate } from '@/lib/interface-text/fill'

// The phrases client components need (clientTextKeys), in the page's language, already resolved
// on the server: the site layout provides them (src/public-site/layout.tsx), and the composer
// provides English (src/app/(composer)/layout.tsx). The table of every phrase stays on the server,
// out of every visitor's download.
const Text = createContext<Partial<Record<TextKey, string>>>({})

export function InterfaceTextProvider({
  text,
  children,
}: {
  text: Partial<Record<TextKey, string>>
  children?: ReactNode
}) {
  return <Text.Provider value={text}>{children}</Text.Provider>
}
export function useText(): Translate {
  const text = useContext(Text)
  return (key, values) => fill(text[key] ?? key, values)
}
