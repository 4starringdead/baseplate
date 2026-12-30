import { useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import { call, type Boot } from './api.ts'
import { loadLang, setLang, t } from './i18n.ts'
import { applyTheme, loadFonts, picture } from './theme.ts'
import { Button, IconButton, Text, toast } from './ui.tsx'

/** The two ways of proving a Roblox account. `next` is the page to come back to. */
export function SignInForm({ boot, onDone, next }: { boot: Boot; onDone: () => Promise<void>; next?: string }) {
  const [setupCode, setCode] = useState(''), [username, setName] = useState(''), [phrase, setPhrase] = useState('')
  return <>
    {!phrase ? <form onSubmit={(e) => e.preventDefault()}>
      {boot.needsOwner && <><p>{t('The first person to sign in becomes the owner.')}</p><Text label={t('Setup code')} hint={t('It appears in the server log when it starts.')} value={setupCode} onChange={setCode} /></>}
      {boot.oauth && <><Button kind="main" className="full" disabled={boot.needsOwner && !setupCode} onClick={async () => { if (boot.needsOwner) await call('/auth/setup-code', 'POST', { setupCode }); location.href = '/api/auth/roblox' + (next ? '?next=' + encodeURIComponent(next) : '') }}>{t('Continue with Roblox')}</Button><p className="or">{t('or without leaving this page')}</p></>}
      <Text label={t('Roblox username')} value={username} onChange={setName} />
      <Button type="submit" kind={boot.oauth ? 'soft' : 'main'} className="full" disabled={!username.trim() || (boot.needsOwner && !setupCode)} onClick={async () => setPhrase((await call('/auth/phrase', 'POST', { username, setupCode })).phrase)}>{t('Continue')}</Button>
    </form> : <>
      <p>{t('To prove the account is yours, paste this in the About section of your Roblox profile and save it.')}</p>
      <div className="phrase"><span>{phrase}</span><IconButton label={t('Copy')} onClick={() => navigator.clipboard.writeText(phrase).then(() => toast(t('Copied')), () => toast(t('Select the text and copy it.'), true))}><Copy size={18} /></IconButton></div>
      <p className="muted">{t('You can delete it as soon as you are in. We never ask for your password.')}</p>
      <div className="row between"><Button kind="quiet" onClick={() => setPhrase('')}>{t('Use another account')}</Button><Button kind="main" onClick={async () => { await call('/auth/phrase/check', 'POST', { setupCode }); await onDone() }}>{t('I have saved it')}</Button></div>
    </>}
  </>
}

export function SignIn({ boot, onDone }: { boot: Boot; onDone: () => Promise<void> }) {
  const [, redraw] = useState(0)
  const failed = new URLSearchParams(location.search).has('signin')
  const brand = boot.brand
  useEffect(() => { if (!brand) return; loadLang(brand.language).then(() => { setLang(brand.language); redraw((n) => n + 1) }); loadFonts(brand.fonts); applyTheme(brand.theme); document.title = brand.name }, [brand?.name])
  return <div className="signin"><div className={`signin-art shape-block ${brand?.signIn.image ? '' : 'fade'}`} style={brand?.signIn.image ? picture(brand.signIn.image) : undefined} aria-hidden /><main>
    {brand?.theme.logo && <img className="signin-logo" src={brand.theme.logo} alt={brand.name} />}
    <h1>{boot.needsOwner ? t('Set up your dashboard') : brand?.signIn.title || t('Sign in')}</h1>{brand?.signIn.text && <p>{brand.signIn.text}</p>}
    {failed && <p className="error" role="alert">{t('The sign-in with Roblox did not work. Try again.')}</p>}
    <SignInForm boot={boot} onDone={onDone} />
  </main></div>
}
