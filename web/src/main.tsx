import '@fontsource-variable/onest'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/figtree'
import '@fontsource-variable/nunito'
import '@fontsource-variable/space-grotesk'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { getLang, loadLang } from './i18n.ts'
import { App } from './App.tsx'

const root = createRoot(document.getElementById('root')!)
loadLang(getLang()).finally(() => root.render(<App />))
