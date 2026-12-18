import robotsParser from 'robots-parser'
import {visit} from './links.js'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const permissions=new Map()
// These two government sites need the system trust store / network stack on macOS.
// Keep TLS verification on and permit only the fixed official pages and robots files.
async function readSource(target){
  const url=new URL(target)
  const fixed={'igod.gov.in':['/sg/states','/ug/categories','/robots.txt'],'indiaai.gov.in':['/events','/robots.txt']}
  if(!Object.hasOwn(fixed,url.hostname)||!fixed[url.hostname].includes(url.pathname))return visit(target)
  const {stdout}=await promisify(execFile)('curl',['--disable','--proto','=https','--max-time','32','--silent','--show-error',
    '--user-agent','HackHuntIndia/1.1','--write-out','%{http_code}',url.origin+url.pathname],{maxBuffer:6*1024*1024})
  return {body:stdout.slice(0,-3),code:Number(stdout.slice(-3)),final:target}
}
async function getRobots(origin){
  const target=origin+'/robots.txt'
  const {code,body}=await readSource(target)
  if (code>=500 || code===429)throw Error('Could not check robots.txt')
  return robotsParser(target,code===200?body:'')
}
export async function publicPage(url){
  const {origin}=new URL(url)
  const current=permissions.get(origin)
  if (!current || Date.now()>current.until) permissions.set(origin,{until:Date.now()+3600000,rules:getRobots(origin)})
  const rules=await permissions.get(origin).rules
  if(rules.isAllowed(url,'HackHuntIndia')===false)throw Error('Manual access only')
  const {body,code,final}=await readSource(url)
  if(code!==200)throw Error('HTTP '+code)
  if(!body.trim())throw Error('Empty page')
  return {body,final}
}
