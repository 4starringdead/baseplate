import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
export default function Rich({ children }: { children: string }) {
  return <Markdown remarkPlugins={[gfm]} components={{ a: ({ node, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer" /> }}>{children}</Markdown>
}
