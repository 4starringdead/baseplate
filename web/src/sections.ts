import { FORM_LAYOUTS, localize, templateFor, type Draft, type SectionTemplate } from '../../shared/templates.ts'
import { LIST_BLOCKS, type Block, type Page } from '../../shared/types.ts'
import { t } from './i18n.ts'

export const uid = () => crypto.getRandomValues(new Uint32Array(2)).reduce((s, n) => s + n.toString(36), 'b')

/** Turns a starter layout into real blocks, in the language of the person who creates it. */
export const makeBlocks = (drafts: Draft[], collectionId?: string, formId?: string): Block[] => drafts.map((d) => ({
  ...d, id: uid(), style: { ...d.style },
  props: { ...localize(d.props, t), ...(LIST_BLOCKS.includes(d.type) && collectionId ? { collectionId } : {}), ...(d.type === 'form' && formId ? { formId } : {}) },
}))
export function newSection(tpl: SectionTemplate) {
  return {
    template: tpl.id, name: t(tpl.name), icon: tpl.icon, hidden: false, roles: [] as string[], blocks: makeBlocks(tpl.layouts[0].blocks),
    ...(tpl.collection ? { fields: tpl.collection.fields.map((f) => ({ ...f, name: t(f.name), ...(f.options ? { options: f.options.map((o) => t(o)) } : {}) })) } : {}),
  }
}
export const layoutsOf = (p: Page) => (p.template === 'form' ? FORM_LAYOUTS : templateFor(p.template, p.name).layouts)
/** The list a section came with, so other layouts keep pointing to the same data. */
export const listOf = (p: Page): string | undefined => p.blocks.find((b) => LIST_BLOCKS.includes(b.type) && b.props.collectionId)?.props.collectionId
