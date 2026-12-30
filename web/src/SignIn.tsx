import { useEffect, useState } from 'react'
import { call, type Boot } from './api.ts'
import { loadLang, setLang, t } from './i18n.ts'
import { applyTheme, loadFonts, picture } from './theme.ts'
import { Button, Text } from './ui.tsx'

/** Everyone uses the Roblox button. The owner can also use the code from the server log. `next` is the page to come back to. */
export function SignInForm({ boot, onDone, next }: { boot: Boot; onDone: () => Promise<void>; next?: string }) {
  const [setupCode, setCode] = useState(''), [username, setName] = useState(''), [owner, setOwner] = useState(boot.needsOwner)
  const roblox = () => { location.href = '/api/auth/roblox' + (next ? '?next=' + encodeURIComponent(next) : '') }
  return <>
    {!boot.needsOwner && (boot.oauth ? <Button kind="main" className="full" onClick={roblox}>{t('Continue with Roblox')}</Button>
      : <p>{t('This dashboard is not ready for the team yet. The owner has to connect the sign-in with Roblox.')}</p>)}
    {owner ? <form onSubmit={(e) => e.preventDefault()}>
      {boot.needsOwner && <p>{t('The first person to sign in becomes the owner.')}</p>}
      <Text label={t('Setup code')} hint={t('It appears in the server log when it starts.')} value={setupCode} onChange={setCode} />
      <Text label={t('Your Roblox username')} value={username} onChange={setName} />
      <Button type="submit" kind={boot.needsOwner ? 'main' : 'soft'} className="full" disabled={!username.trim() || !setupCode.trim()} onClick={async () => { await call('/auth/code', 'POST', { username, setupCode }); await onDone() }}>{t('Enter')}</Button>
    </form> : !next && <Button kind="quiet" onClick={() => setOwner(true)}>{t('I am the owner of this server')}</Button>}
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
