// SPDX-License-Identifier: AGPL-3.0-or-later
import wasmURL from './base-view.wasm?url'

// Messages are local to the notebook page. Only the bundled engine is fetched.
self.onmessage = async ({data}) => {
  try {
    const input = new TextEncoder().encode(JSON.stringify(data))
    const response = await fetch(wasmURL)
    if (!response.ok) throw new Error()
    const {instance} = await WebAssembly.instantiate(await response.arrayBuffer())
    const engine = instance.exports
    const address = engine.reserve_input(input.length)
    if (!address) throw new Error()
    new Uint8Array(engine.memory.buffer, address, input.length).set(input)
    const length = engine.select_paths()
    if (!length) throw new Error()
    const result = new Uint8Array(engine.memory.buffer, engine.output_ptr(), length)
    const value=JSON.parse(new TextDecoder().decode(result))
    self.postMessage(data.full ? {view:value} : {paths:value})
  } catch {
    self.postMessage({failed:true})
  }
}
