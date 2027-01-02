/** fixed: facts, language and contact details. A user's own prompt cannot switch these off. */
export type DraftRule = { text: string; fixed: boolean }
export type PromptConflict = { id: string; instruction: string; rule: string; reason: string; fixed: boolean }
export type PromptChoice = 'mine' | 'builtin'
