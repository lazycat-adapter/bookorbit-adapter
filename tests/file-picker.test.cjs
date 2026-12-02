const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')

const asset = name => fs.readFileSync(path.join(__dirname, '../content/lazycat-injects', name), 'utf8')
const tick = () => new Promise(resolve => setImmediate(resolve))

// The browser and the external file iframe are fixtures. The injected chooser,
// file conversion, blob URL lifetime, path construction and event handlers are real.
function browser({ statuses = [201], sourceError = false } = {}) {
  const elements = [], requests = [], downloads = [], errors = []
  const origin = 'https://bookorbit.box.heiyu.space'
  class Element extends EventTarget {
    style = {}; dataset = {}
    appendChild() {}
    append() {}
    attachShadow() { return new Element() }
    setAttribute() {}
    getAttribute() { return null }
    remove() {}
    focus() {}
    click() { this.dispatchEvent(new Event('click')) }
  }
  class Input extends Element {
    type = 'file'
    accept = '.epub,.pdf'
    localCalls = 0
    showPicker() { this.localCalls++ }
  }
  class Anchor extends Element {
    hasAttribute(name) { return name === 'download' && this.download !== undefined }
    click() { downloads.push({ name: this.download, href: this.href }) }
  }
  const document = Object.assign(new Element(), {
    body: new Element(), documentElement: new Element(),
    createElement(tagName) {
      const e = tagName === 'a' ? new Anchor() : new Element()
      e.tagName = tagName
      elements.push(e)
      return e
    }
  })
  const env = {
    HTMLInputElement: Input, HTMLAnchorElement: Anchor, Element, document,
    window: {}, customElements: { get: () => Element, whenDefined: async () => {} },
    navigator: { language: 'en' }, Event, File, Blob, URL, DOMException, WritableStream,
    location: new URL(origin), setTimeout: () => {}, console: { error: (...args) => errors.push(args) },
    MutationObserver: class { observe() {} disconnect() {} },
    DataTransfer: class {
      files = []
      items = { add: file => this.files.push(file) }
    },
    async fetch(url, options) {
      if (url.includes('/api/v1/books/')) {
        if (sourceError) throw new Error('Network error')
        requests.push({ url, credentials: options.credentials });
        return new Response('ebook bytes', { headers: {
          'content-disposition': "attachment; filename*=UTF-8''%E4%B9%A6.epub",
          'content-type': 'application/epub+zip'
        } });
      }
      if (url.startsWith('blob:') || url.startsWith('data:')) return fetch(url, options)
      requests.push({ url, headers: options.headers })
      return new Response('EPUB bytes', { headers: { 'content-type': 'application/epub+zip' } })
    },
    XMLHttpRequest: class {
      headers = {}; upload = {}
      open(method, url) { this.method = method; this.url = url }
      setRequestHeader(key, value) { this.headers[key] = value }
      send(body) {
        requests.push({ method: this.method, url: this.url, headers: this.headers, body })
        this.status = statuses.shift()
        this.onload()
      }
    },
  }
  vm.runInNewContext(asset('lzc-file-chooser-inject.js'), env)
  const picker = () => elements.find(e => e.tagName === 'lzc-file-picker')
  const folder = { filename: '/Books', basename: 'Music', owner: 'owner-b',
    webdavUrl: 'https://file.box.heiyu.space/files/home/Books' }
  async function submit(stat) {
    await tick()
    const event = new Event('submit')
    event.detail = [[stat]]
    picker().dispatchEvent(event)
    await tick()
  }
  return { Input, Anchor, requests, downloads, errors, folder, submit, picker,
    local: () => elements.find(e => e.textContent === 'Local files').click() }
}

test('Book Dock input returns the selected shared ebook as a File', async () => {
  const b = browser()
  const input = new b.Input()
  const events = []
  for (const name of ['input', 'change']) input.addEventListener(name, () => events.push(name))
  input.click()
  await tick()
  assert.equal(b.picker().extname, 'epub,pdf')
  await b.submit({ ...b.folder, filename: '/Books/My book.epub' })
  assert.deepEqual(events, ['input', 'change'])
  assert.equal(input.files[0].name, 'My book.epub')
  assert.equal(await input.files[0].text(), 'EPUB bytes')
  assert.equal(input.files[0].type, 'application/epub+zip')
  assert.equal(b.requests[0].url, '/__lazycat_file_bridge/Books/My%20book.epub')
  assert.equal(b.requests[0].headers.Owner, 'owner-b')
  assert.equal(b.requests[0].headers['X-LazyCat-File-Picker'], '1')
})

test('Book Dock local tab opens the original input directly', () => {
  const b = browser()
  const input = new b.Input()
  input.click()
  b.local()
  assert.equal(input.localCalls, 1)
  assert.equal(b.requests.length, 0)
})

test('unsupported cloud paths are rejected before any file request', async () => {
  const b = browser()
  const input = new b.Input()
  input.click()
  await b.submit({ filename: '/Books/p.png', owner: 'owner-b', webdavUrl: 'https://other.example/upload' })
  assert.equal(b.requests.length, 0)
  assert.equal(b.errors.length, 1)
})

test('unrelated links retain ordinary navigation', () => {
  const b = browser()
  const link = Object.assign(new b.Anchor(), { href: 'https://bookorbit.box.heiyu.space/share/d/id', download: '' })
  link.click()
  assert.equal(b.downloads.length, 1)
  assert.equal(b.picker(), undefined)
})

test('native BookOrbit attachment links offer a cloud save using the upstream filename', async () => {
  const b = browser()
  const link = Object.assign(new b.Anchor(), { href: 'https://bookorbit.box.heiyu.space/api/v1/books/files/27/download' })
  link.click()
  await tick()
  assert.equal(b.picker()?.saveNames[0], '书.epub')
  await b.submit({ ...b.folder, saveName: '书.epub' })
  assert.equal(b.requests[0].credentials, 'same-origin')
  assert.equal(b.requests[1].method, 'PUT')
  assert.equal(b.requests[1].headers['X-LazyCat-File-Picker'], '1')
  assert.equal(b.requests[1].headers.Owner, 'owner-b')
  assert.equal(b.requests[1].headers['If-None-Match'], '*')
  assert.equal(await b.requests[1].body.text(), 'ebook bytes')
})

test('Local files on a native attachment delegates to the original streaming URL', async () => {
  const b = browser()
  const href = 'https://bookorbit.box.heiyu.space/api/v1/books/export/download?bookIds=1'
  Object.assign(new b.Anchor(), { href }).click()
  await tick()
  b.local()
  assert.equal(b.downloads[0].href, href)
  assert.equal(b.requests.filter(req => req.method === 'PUT').length, 0)
})

test('a failed preparatory fetch falls back to the native attachment link', async () => {
  const b = browser({ sourceError: true })
  const href = 'https://bookorbit.box.heiyu.space/api/v1/books/files/1/download'
  Object.assign(new b.Anchor(), {href}).click()
  await tick()
  assert.equal(b.downloads[0]?.href, href)
  assert.equal(b.picker(), undefined)
})

test('other origins and malformed destinations remain ordinary links', () => {
  const b = browser()
  for (const href of ['https://other.test/api/v1/books/files/1/download', 'https://[bad']) {
    Object.assign(new b.Anchor(), {href}).click()
    assert.equal(b.downloads.at(-1).href, href)
  }
  assert.equal(b.requests.length, 0)
})

test('the embedded picker tolerates a pending frame and removes its handshake timer and listener on dismissal', async () => {
  // Run the vendored Vue component's setup function with its lifecycle and the Files iframe isolated.
  const bundle = asset('lzc-file-chooser-inject.js')
  const start = bundle.indexOf('_sfc_main=defineComponent(') + '_sfc_main=defineComponent('.length
  const end = bundle.indexOf('),filePicker=defineCustomElement(_sfc_main)', start)
  const window = new EventTarget()
  window.origin = 'https://bookorbit.box.test'
  const lifecycle = {}, timers = new Map(), emitted = [], refs = []
  const component = vm.runInNewContext('(' + bundle.slice(start, end) + ')', {
    window, filePickerType: {directory: 'directory'},
    ref: value => { const r = {value}; refs.push(r); return r },
    computed: read => ({ get value() { return read() } }),
    getFileDomain: async () => 'file.box.test',
    onBeforeMount: fn => { lifecycle.before = fn },
    onMounted: fn => { lifecycle.mount = fn },
    onBeforeUnmount: fn => { lifecycle.unmount = fn },
    setInterval(fn) { timers.set(1, fn); return 1 },
    clearInterval(id) { timers.delete(id) },
  })
  component.setup({}, {emit: (...args) => emitted.push(args)})
  await lifecycle.before()
  lifecycle.mount()
  const tick = timers.get(1)
  assert.doesNotThrow(tick, 'iframe ref can be empty before its first render')
  let posts = 0
  const frame = {contentWindow: {postMessage() { posts++ }}}
  const frameRef = refs.find(r => r.value === undefined)
  frameRef.value = frame
  tick()
  assert.equal(posts, 1)
  const close = () => window.dispatchEvent(Object.assign(new Event('message'), {
    origin: 'https://file.box.test', source: frame.contentWindow, data: {origin: window.origin, type: 'close'}
  }))
  close()
  assert.equal(emitted.length, 1)
  lifecycle.unmount()
  close()
  frameRef.value = null
  assert.doesNotThrow(tick)
  assert.equal(timers.size, 0)
  assert.equal(emitted.length, 1)
})
