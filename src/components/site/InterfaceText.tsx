'use client'
import { createContext, useContext, type ReactNode } from 'react'
import { englishText, type TextKey } from '@/lib/interface-text/english'
import { fill, type Translate } from '@/lib/interface-text/fill'

// The phrases client components need (clientTextKeys), in the page's language. The site layout provides them (src/public-site/layout.tsx); the
// composer, which has no provider, shows English.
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
  return (key, values) => fill(text[key] ?? englishText[key].text, values)
}
