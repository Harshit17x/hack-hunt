import {build} from 'esbuild'
import {mkdir,copyFile,readdir} from 'node:fs/promises'

await mkdir('dist',{recursive:true})
for (const file of await readdir('assets')) await copyFile('assets/'+file,'dist/'+file)
await copyFile('web/index.html','dist/index.html')
await build({entryPoints:['web/app.js'],bundle:true,format:'esm',outdir:'dist',minify:true,external:['/*.webp','/*.svg'],
  loader:{'.woff2':'file','.woff':'file'},assetNames:'[name]',target:['chrome105','safari16']})
