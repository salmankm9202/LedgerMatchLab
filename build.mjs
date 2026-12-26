import { build } from "esbuild"
import {readFileSync, writeFileSync} from "node:fs"
const read = file => readFileSync(file, "utf8")
const {name,title,color} = JSON.parse(read("settings.json"))
const result = await build({
  entryPoints: ["app.ts"], bundle:true, minify:true, write:false,
  define: {"process.env.NODE_ENV": '"production"', ngDevMode:'false'},
  loader: {".csv":"text"}, legalComments:"inline", target:"es2022",
  tsconfigRaw: {compilerOptions:{experimentalDecorators:true}}
})
const engine = ''
const script = result.outputFiles[0].text.replaceAll(/<\/script/gi,"<\\/script")
writeFileSync("index.html", `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name} · ${title}</title>
<style>:root{--accent:#${color}}${read('styles.css')}</style>
<body><app-root></app-root>${engine}<script>${script}</script></body></html>`)
