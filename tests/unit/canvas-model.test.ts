// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Canvas files of a vault: new canvases and the notes their cards link to.
import {expect, test} from 'bun:test'
import {canvasTarget, freeCanvasPath, isCanvasFile, NEW_CANVAS} from '../../ardoisix-shell/ardoisix-canvas-model.mts'

const NOTES = ['Projets/Idées.md', 'Projets/Plan.md', 'Plan.md', 'Archives/Vieux/Idées.md', 'Lire.md']

test('a new canvas is empty JSON Canvas, under a free name', () => {
  expect(JSON.parse(NEW_CANVAS)).toEqual({nodes: [], edges: []})
  expect(freeCanvasPath(['a.md'])).toBe('Sans titre.canvas')
  expect(freeCanvasPath(new Set(['sans titre.CANVAS', 'Sans titre 2.canvas']))).toBe('Sans titre 3.canvas')
  expect(isCanvasFile('Plan.Canvas')).toBe(true)
  expect(isCanvasFile('Plan.md')).toBe(false)
  expect(isCanvasFile(undefined)).toBe(false)
})

test('a link is found beside the canvas, then from the root, then by name', () => {
  expect(canvasTarget('Projets/Carte.canvas', 'Plan', NOTES)).toBe('Projets/Plan.md')
  expect(canvasTarget('Projets/Carte.canvas', '/Plan.md', NOTES)).toBe('Plan.md')
  expect(canvasTarget('Projets/Carte.canvas', '../Lire.md#Titre', NOTES)).toBe('Lire.md')
  expect(canvasTarget('Carte.canvas', 'Id%C3%A9es', NOTES)).toBe('Projets/Idées.md')
  expect(canvasTarget('Carte.canvas', 'lire', NOTES)).toBe('Lire.md')
})

test('web links, other schemes, climbing out and unknown names give nothing', () => {
  expect(canvasTarget('Carte.canvas', 'https://exemple.org/Plan.md', NOTES)).toBeNull()
  expect(canvasTarget('Carte.canvas', 'mailto:a@b', NOTES)).toBeNull()
  expect(canvasTarget('Carte.canvas', '%E0%A4%A', NOTES)).toBeNull()
  expect(canvasTarget('Carte.canvas', '', NOTES)).toBeNull()
  expect(canvasTarget('Carte.canvas', 'Absente', NOTES)).toBeNull()
  expect(canvasTarget('Carte.canvas', '../../Lire', ['Lire.md'])).toBe('Lire.md')
})
