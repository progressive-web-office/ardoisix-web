import {test,expect} from '@playwright/test'
import {openStartDocument} from '../ardoisix-shell/ardoisix-start-documents.mjs'

test('WEB-012 reopen the actual path when another session creates the same day',async()=>{
  const existing='DAILY NOTES/2026/12/2026-12-15.md'
  const opened=[]
  let listed=[]
  const shell={
    notes:()=>listed,
    host:{createDocument:async()=>({kind:'exists'})},
    sync:async()=>{listed=[existing]},
    open:async path=>{opened.push(path);return listed.includes(path)}
  }
  expect(await openStartDocument(shell,'dailyNote',{date:new Date(2026,11,15)})).toBe(existing)
  expect(opened).toEqual([existing])
})
