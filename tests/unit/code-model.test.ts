// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Code blocks in the visual editor: fences, languages and Markdown pasted as text.
import {expect, test} from 'bun:test'
import {fenceOpening, LANGUAGES, languageChoices, languageLine, looksLikeMarkdown, shouldConvertPaste, validLanguage} from '../../ardoisix-shell/ardoisix-code-model.mts'

test('a fence alone opens a code block, with a one-word language', () => {
  expect(fenceOpening('```')).toEqual({language: null})
  expect(fenceOpening('   ~~~~ rust ')).toEqual({language: 'rust'})
  expect(fenceOpening('```' + 'x'.repeat(41))).toEqual({language: null})
  expect(fenceOpening('    ```')).toBeNull()
  expect(fenceOpening('```js {1}')).toBeNull()
  expect(fenceOpening('texte')).toBeNull()
})

test('the only line of a new block is its language when known', () => {
  expect(LANGUAGES.has('julia')).toBe(true)
  expect(languageLine(' Python ')).toBe('Python')
  expect(languageLine('total')).toBeNull()
  expect(languageChoices('')).toEqual([...LANGUAGES].sort())
  expect(languageChoices(' Ts ')).toEqual(languageChoices('ts'))
  expect(languageChoices('ts').slice(0, 2)).toEqual(['ts', 'tsx'])
  expect(languageChoices('cript')).toEqual(['javascript', 'typescript'])
  expect(validLanguage('  ')).toBeNull()
  expect(validLanguage(' c++ ')).toBe('c++')
  expect(validLanguage('deux mots')).toBeUndefined()
})

test('pasted text is converted when it carries Markdown, outside code and structured HTML', () => {
  expect(looksLikeMarkdown('# Titre')).toBe(true)
  expect(looksLikeMarkdown('voir [[Note]]')).toBe(true)
  expect(looksLikeMarkdown('du **gras** ici')).toBe(true)
  expect(looksLikeMarkdown('---\ntitle: x\n---\n# a')).toBe(false)
  expect(looksLikeMarkdown('une phrase simple')).toBe(false)
  expect(shouldConvertPaste({text: '# a', html: '', inCode: false})).toBe(true)
  expect(shouldConvertPaste({text: '# a', html: '<h1>a</h1>', inCode: false})).toBe(false)
  expect(shouldConvertPaste({text: '# a', html: '<span>a</span>', inCode: false})).toBe(true)
  expect(shouldConvertPaste({text: '# a', inCode: true})).toBe(false)
  expect(shouldConvertPaste({text: '', inCode: false})).toBe(false)
})
