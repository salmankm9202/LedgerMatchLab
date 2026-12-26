import config from './settings.json'
import examples from './examples.json'
import sample from './sample.csv'

export const demo = location.protocol === 'file:' || location.pathname.endsWith('.html')
const drive = config.name === 'DriveSpec'
const endpoint = drive ? '/api/runs' : '/api/reports'
export function save(text, name, type = 'text/csv') {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], {type}))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1500)
}
export function csv(header, rows) {
  const cell = value => {
    let s = String(value)
    if (typeof value === 'string' && /^[\s]*[=+@-]/.test(s)) s = "'" + s
    return '"' + s.replaceAll('"', '""') + '"'
  }
  save([header,...rows].map(row => row.map(cell).join(',')).join('\r\n'), config.name + '-rows.csv')
}
async function api(url, options) {
  const res = await fetch(url, options)
  const body = await res.json().catch(() => null)
  if (!res.ok) throw Error(body?.error || body?.detail || 'Request failed (' + res.status + ')')
  return body
}
export async function historyList() {
  if (!demo) return api(endpoint)
  return examples.map((v,i) => ({id:i+1,setting:v.setting ?? v.tolerance,utc:'Example'}))
}
export async function readReport(id) {
  return demo ? examples[id-1] : api(endpoint+'/'+id)
}
export async function submit(file, setting, name, holdMs) {
  if (demo) throw Error('Run the local API to analyze new inputs.')
  if (file && file.size > (drive ? 1000000 : 500000)) throw Error('File too large.')
  const text = file ? await file.text() : sample
  const input = drive ? {trace:text, tolerance:setting, name, holdMs} : {csv:text,setting}
  return api(drive ? endpoint : '/api/analyze', {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)
  })
}
export const downloadExample = () => save(sample,'sample.csv')
