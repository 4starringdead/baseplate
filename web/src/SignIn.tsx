import { useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import { call, type Boot } from './api.ts'
import { loadLang, setLang, t } from './i18n.ts'
import { applyTheme, loadFonts, picture } from './theme.ts'
import { Button, IconButton, Text, toast } from './ui.tsx'

/** People use the Roblox button or a phrase in their profile, whichever this server has. The owner can also use the code from the server log. `next` is the page to come back to. */
export function SignInForm({ boot, onDone, next }: { boot: Boot; onDone: () => Promise<void>; next?: string }) {
  const [setupCode, setCode] = useState(''), [username, setName] = useState(''), [owner, setOwner] = useState(boot.needsOwner), [phrase, setPhrase] = useState('')
  const roblox = () => { location.href = '/api/auth/roblox' + (next ? '?next=' + encodeURIComponent(next) : '') }
  if (phrase) return <>
    <p>{t('To prove the account is yours, paste this in the About section of your Roblox profile and save it.')}</p>
    <div className="phrase"><span>{phrase}</span><IconButton label={t('Copy')} onClick={() => navigator.clipboard.writeText(phrase).then(() => toast(t('Copied')), () => toast(t('Select the text and copy it.'), true))}><Copy size={18} /></IconButton></div>
    <p className="muted">{t('You can delete it as soon as you are in. We never ask for your password.')}</p>
    <div className="row between"><Button kind="quiet" onClick={() => setPhrase('')}>{t('Use another account')}</Button><Button kind="main" onClick={async () => { await call('/auth/phrase/check', 'POST'); await onDone() }}>{t('I have saved it')}</Button></div>
  </>
  return <>
    {!boot.needsOwner && <>
      {boot.oauth && <Button kind="main" className="full" onClick={roblox}>{t('Continue with Roblox')}</Button>}
      {boot.oauth && boot.phrase && !owner && <p className="or">{t('or with your profile')}</p>}
      {boot.phrase && !owner && <form onSubmit={(e) => e.preventDefault()}>
        <Text label={t('Your Roblox username')} value={username} onChange={setName} />
        <Button type="submit" kind={boot.oauth ? 'soft' : 'main'} className="full" disabled={!username.trim()} onClick={async () => setPhrase((await call('/auth/phrase', 'POST', { username })).phrase)}>{t('Continue')}</Button>
      </form>}
      {!boot.oauth && !boot.phrase && <p>{t('This dashboard is not ready for the team yet. The owner has to connect the sign-in with Roblox.')}</p>}
    </>}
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
