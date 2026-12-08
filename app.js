'use strict'
const $ = id => document.getElementById(id)
const host = location.pathname !== '/join'
const params = new URLSearchParams(location.search)
const socket = io()
const sessionKey = host ? 'maze-host' : 'maze-player'
const symbols = ['✦','◆','⬢','▲']
const avatarNames = ['Bintang','Kristal','Heksagon','Delta']
const colors = ['#d8fb5b','#4ee6f2','#fc7caf','#ac8aff','#ffb260','#63f5a4','#ff7374','#75a8ff','#ed8bff','#e3e27c',
  '#f9a8d9','#51b6b0','#fbc88a','#9affd9','#fd96f7','#c1bbff','#ec987f','#fbefb6','#a6c9f8','#e4a1ac']
const colorNames = ['Limau','Sian','Merah jambu','Ungu','Jingga','Hijau pudina','Merah','Biru','Magenta','Kuning',
  'Ros','Hijau kebiruan','Pic','Pudina muda','Fuksia','Lavender','Tembaga','Krim','Biru muda','Mawar']
let state, demo, toastTimer
let session
try { session = JSON.parse(sessionStorage.getItem(sessionKey)) } catch {}
if (!host && params.get('pin') && session?.pin !== params.get('pin')) session = null

function flash(message) {
  $('toast').textContent = message
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 3800)
}
function time(ms) {
  const seconds = Math.ceil(ms/1000)
  return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
function node(tag, text, className) {
  const element = document.createElement(tag)
  if (text !== undefined) element.textContent = text
  if (className) element.className = className
  return element
}
function save(next) {
  session = next
  if (next) sessionStorage.setItem(sessionKey,JSON.stringify(next))
  else sessionStorage.removeItem(sessionKey)
}
function request(event, data, callback, complete = () => {}) {
  if (!socket.connected) { flash('Sambungan terputus. Cuba sebentar lagi.'); complete(); return }
  socket.timeout(5000).emit(event,data,(err,result) => {
    if (err) flash('Pelayan tidak membalas. Cuba lagi.')
    else if (result.ok) callback?.(result)
    else flash(result.error)
    complete()
  })
}
function forget(message) {
  save(null)
  state = null
  render()
  flash(message)
}
socket.on('connect', () => {
  $('connection').classList.add('online')
  $('connection').lastChild.textContent = ' Pelayan aktif'
  if (session) socket.timeout(5000).emit('restore',session,(err,result) => {
    if (err) flash('Sesi belum dapat disambungkan semula.')
    else if (!result.ok) forget(result.error)
  })
})
socket.on('disconnect', () => {
  $('connection').classList.remove('online')
  $('connection').lastChild.textContent = ' Menyambung semula'
  clearDirection()
  render()
})
socket.on('state', next => {
  const previous = state
  state = next
  if (!previous || previous.status !== next.status) clearDirection()
  render()
})
socket.on('removed', forget)

const hostActions = {
  start:['▶︎ Mulakan permainan','primary'], pause:['Ⅱ Jeda permainan','primary'], resume:['▶︎ Sambung permainan','primary'],
  end:['■ Tamatkan permainan',''], restart:['↻ Mula semula',''], again:['↻ Main lagi','primary']
}
const statusText = {lobby:'Lobi',playing:'Sedang bermain',paused:'Dijeda',ended:'Tamat'}
let rosterKeys = new WeakMap()
function roster(list, players, {kick = false, ranking = false, points = false} = {}) {
  const signature = JSON.stringify(players.map(({id,name,color,avatar,online,score})=>[id,name,color,avatar,online,points||ranking?score:null]))
  if (rosterKeys.get(list) === signature) return
  rosterKeys.set(list, signature)
  if (!players.length) { list.replaceChildren(node('li','Belum ada pemain dalam bilik.','empty')); return }
  const ordered = ranking || points ? [...players].sort((a,b)=>b.score-a.score || a.name.localeCompare(b.name)) : players
  let rank = 0
  list.replaceChildren(...ordered.map((p,i) => {
    const li = node('li',undefined,p.online?'':'offline')
    const avatar = node('span',symbols[p.avatar],'avatar')
    avatar.style.setProperty('--avatar',p.color)
    if (ranking) {
      if (!i || p.score !== ordered[i-1].score) rank = i+1
      li.append(node('span',String(rank).padStart(2,'0'),'count'))
    }
    const name = node('span',p.name,'name')
    name.title = p.name
    li.append(avatar,name)
    if (!p.online && !ranking) li.append(node('span','Terputus','count'))
    if (ranking || points) li.append(node('span',p.score+' mata','points'))
    if (kick) {
      const button = node('button','×','button kick')
      button.dataset.kick = p.id
      button.setAttribute('aria-label','Keluarkan '+p.name)
      li.append(button)
    }
    return li
  }))
}
function champion(players) {
  if (!players.length) return 'Tiada pemain dalam pusingan ini.'
  const high = Math.max(...players.map(p=>p.score))
  const leaders = players.filter(p=>p.score === high)
  return (leaders.length === 1 ? 'Juara · ' : 'Juara bersama · ') + leaders.map(p=>p.name).join(', ') + ' · ' + high + ' mata'
}
function renderHost() {
  const r = state
  const status = r?.status || 'lobby'
  const players = r?.players || []
  const online = players.filter(p=>p.online).length
  $('stat-pin').textContent = r?.pin || '— — — — — —'
  $('stat-players').replaceChildren(String(online).padStart(2,'0')+' ',node('span','/ '+(r?.max || 20)))
  $('stat-time').textContent = time(r?.left ?? 300000)
  $('stat-status').textContent = statusText[status]
  $('create').disabled = !!r
  $('create').innerHTML = r ? '✓ Bilik dicipta' : '<b aria-hidden="true">＋</b> Cipta bilik'
  $('roster-count').textContent = players.length+' / '+(r?.max || 20)
  roster($('roster'),players,{kick:true,points:status!=='lobby'})
  const link = r ? new URL('/join?pin='+r.pin,location.origin).href : ''
  if ($('invite-link').value !== link) {
    $('invite-link').value = link
    if (link) $('qr').src = '/qr?url='+encodeURIComponent(link)
    else $('qr').removeAttribute('src')
  }
  $('qr').hidden = !r
  $('qr-placeholder').hidden = !!r
  $('invite-pin').textContent = r?.pin || '— — —'
  $('invite-note').textContent = r ? 'Gunakan PIN ini untuk masuk.' : 'Cipta bilik untuk menjana PIN.'
  $('copy').disabled = !r
  for (const [id,key,value] of [['minutes','minutes',5],['level','level','normal'],['capacity','max',20]]) {
    $(id).disabled = !r || status !== 'lobby'
    $(id).value = r?.[key] ?? value
  }
  for (const option of $('capacity').options) option.disabled = Number(option.value) < players.length
  const actions = {lobby:['start'],playing:['pause','end','restart'],paused:['resume','end','restart'],ended:['again','restart']}[status]
  const controlKey = [status,online>=2,socket.connected].join()
  if ($('controls').dataset.key !== controlKey) {
    $('controls').dataset.key = controlKey
    $('controls').replaceChildren(...actions.map(action => {
      const [label,theme] = hostActions[action]
      const button = node('button',label,'button '+theme)
      button.dataset.action = action
      button.disabled = !socket.connected || (['start','restart'].includes(action) && online<2)
      return button
    }))
  }
  $('control-note').textContent = {lobby:online<2?'Minimum 2 pemain aktif untuk bermula.':'Pemain sudah bersedia untuk bermula.',
    playing:'Kawal pusingan yang sedang berlangsung.',paused:'Pusingan dijeda. Pemasa dihentikan.',ended:'Buka lobi untuk pusingan baharu.'}[status]
  $('arena-overlay').hidden = !['paused','ended'].includes(status)
  $('arena-overlay').textContent = status === 'paused' ? 'Permainan dijeda' : 'Pusingan tamat'
  $('results').hidden = status !== 'ended'
  if (status === 'ended') {
    $('champion').textContent = champion(players)
    roster($('ranking'),players,{ranking:true})
  }
}
let mine
function renderPlayer() {
  const r = state
  mine = r?.players.find(p => p.id === session?.id)
  $('join-section').hidden = !!mine
  $('player-lobby').hidden = !mine || r.status !== 'lobby'
  $('player-game').hidden = !mine || r.status === 'lobby'
  if (!mine) return
  if (r.status === 'lobby') {
    const online = r.players.filter(p=>p.online).length
    $('lobby-message').textContent = 'Bilik '+r.pin+' · '+online+' / '+r.max+' pemain aktif'
    roster($('lobby-roster'),r.players)
    return
  }
  $('my-name').textContent = mine.name
  $('my-name').style.color = mine.color
  $('my-score').textContent = mine.score
  $('my-time').textContent = time(r.left)
  $('player-overlay').hidden = r.status === 'playing' && socket.connected
  $('player-overlay').textContent = !socket.connected ? 'Menyambung semula…' : r.status === 'paused' ? 'Permainan dijeda' : champion(r.players)
  $('dpad').hidden = r.status === 'ended'
  document.querySelector('.keyboard-note').hidden = r.status === 'ended'
  $('player-results').hidden = r.status !== 'ended'
  if (r.status === 'ended') {
    $('player-champion').textContent = champion(r.players)
    roster($('player-ranking'),r.players,{ranking:true})
  }
}
function render() { if (host) renderHost(); else renderPlayer() }

let direction = null
const heldKeys = new Map()
const heldPointers = new Map()
function steer(next) {
  if (direction === next) return
  direction = next
  if (socket.connected && session?.id) socket.emit('move',next)
  for (const button of $('dpad').children) button.classList.toggle('active',button.dataset.dir===next)
}
function clearDirection() { heldKeys.clear(); heldPointers.clear(); steer(null) }
function currentDirection() { steer([...heldKeys.values(),...heldPointers.values()].at(-1) || null) }
const keyDir = {ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',w:'up',a:'left',s:'down',d:'right'}
if (host) {
  $('host').hidden = false
  for (let i=1;i<=10;i++) $('minutes').add(new Option(i+' minit',i))
  for (let i=2;i<=20;i++) $('capacity').add(new Option(i+' pemain',i))
  $('create').onclick = () => {
    $('create').disabled = true
    request('create',{},result=>save(result),() => { if (!state) $('create').disabled = false })
  }
  $('controls').onclick = event => {
    const button = event.target.closest('[data-action]')
    if (button) request('host',{action:button.dataset.action})
  }
  $('roster').onclick = event => {
    const button = event.target.closest('[data-kick]')
    if (button) request('host',{action:'kick',id:button.dataset.kick})
  }
  $('settings').onchange = () => request('host',{action:'settings',minutes:Number($('minutes').value),
    max:Number($('capacity').value),level:$('level').value},undefined,render)
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('invite-link').value); flash('Pautan disalin.') }
    catch { $('invite-link').select(); flash('Pautan dipilih. Salin untuk dikongsi.') }
  }
  document.querySelector('.full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await $('host-arena').requestFullscreen()
    } catch { flash('Skrin penuh tidak tersedia pada peranti ini.') }
  }
  fetch('/preview-arena').then(r=>r.json()).then(data=>{demo=data}).catch(()=>{})
} else {
  $('player').hidden = false
  $('switch-view').href = '/'
  $('switch-view').textContent = 'Dashboard Hos →'
  $('join-pin').value = params.get('pin') || ''
  let avatar = 0
  let color = colors[0]
  function choice(list,value,label,visible,style,select) {
    const button = node('button',visible,style)
    button.type = 'button'
    button.setAttribute('aria-label',label)
    button.title = label
    button.setAttribute('aria-pressed',String(!list.children.length))
    if (style === 'swatch') button.style.setProperty('--avatar',value)
    button.onclick = () => {
      for (const item of list.children) item.setAttribute('aria-pressed',String(item===button))
      select(value)
    }
    list.append(button)
  }
  symbols.forEach((symbol,i)=>choice($('avatars'),i,avatarNames[i],symbol,'button',v=>{avatar=v}))
  colors.forEach((value,i)=>choice($('colors'),value,colorNames[i],'','swatch',v=>{color=v}))
  $('join-form').onsubmit = event => {
    event.preventDefault()
    const button = event.currentTarget.querySelector('.primary')
    button.disabled = true
    request('join',{pin:$('join-pin').value.trim(),name:$('nickname').value.trim(),color,avatar},
      result=>save(result),()=>{button.disabled=false})
  }
  for (const button of $('dpad').children) {
    button.addEventListener('pointerdown',event=>{
      if (state?.status !== 'playing') return
      event.preventDefault()
      button.setPointerCapture(event.pointerId)
      heldPointers.set(event.pointerId,button.dataset.dir)
      currentDirection()
    })
    for (const type of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(type,event=>{
      heldPointers.delete(event.pointerId)
      currentDirection()
    })
  }
  window.addEventListener('keydown',event=>{
    const key = event.key.length===1?event.key.toLowerCase():event.key
    if (state?.status !== 'playing' || !Object.hasOwn(keyDir,key)) return
    event.preventDefault()
    if (!event.repeat) { heldKeys.set(key,keyDir[key]); currentDirection() }
  })
  window.addEventListener('keyup',event=>{
    const key = event.key.length===1?event.key.toLowerCase():event.key
    if (heldKeys.delete(key)) currentDirection()
  })
  window.addEventListener('blur',clearDirection)
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) clearDirection() })
}
render()

const canvas = $(host?'host-canvas':'player-canvas')
const ctx = canvas.getContext('2d')
const tileSize = 24
const positions = new Map()
const itemColors = {dot:'#9082d4',gold:'#ffc970',diamond:'#60e9ff',power:'#d8fb5b'}
let backdrop, gridKey, sceneKey
function tileXY(pos,w) { return [pos%w * tileSize,Math.floor(pos/w)*tileSize] }
function pathShape(context,x,y,r,points,inner = r) {
  context.beginPath()
  for (let i=0;i<points*2;i++) {
    const angle = (i*Math.PI/points)-Math.PI/2
    const length = i%2 ? inner : r
    const a = x+Math.cos(angle)*length
    const b = y+Math.sin(angle)*length
    if (i) context.lineTo(a,b)
    else context.moveTo(a,b)
  }
  context.closePath()
}
function makeBackdrop(r) {
  backdrop = document.createElement('canvas')
  backdrop.width = r.width * tileSize
  backdrop.height = r.height * tileSize
  const c = backdrop.getContext('2d')
  const gradient = c.createLinearGradient(0,0,backdrop.width,backdrop.height)
  gradient.addColorStop(0,'#10142c')
  gradient.addColorStop(.55,'#0a1025')
  gradient.addColorStop(1,'#1a102b')
  c.fillStyle = gradient
  c.fillRect(0,0,backdrop.width,backdrop.height)
  for (let i=0;i<r.grid.length;i++) {
    const [x,y] = tileXY(i,r.width)
    if (r.grid[i] === 2) {
      c.fillStyle = '#44275c'
      c.fillRect(x+2,y+2,20,20)
      c.fillStyle = '#bc74dd'
      for (let k=4;k<20;k+=5) c.fillRect(x+k,y+10,2,4)
      continue
    }
    if (r.grid[i] !== 1) {
      c.fillStyle = '#aaa4e010'
      c.fillRect(x,y,1,1)
      continue
    }
    c.fillStyle = '#22214b'
    c.fillRect(x,y,tileSize,tileSize)
    c.strokeStyle = '#554c8c'
    c.lineWidth = 2
    c.beginPath()
    if (r.grid[i-r.width] !== 1) { c.moveTo(x,y+1); c.lineTo(x+tileSize,y+1) }
    if (r.grid[i+r.width] !== 1) { c.moveTo(x,y+tileSize-1); c.lineTo(x+tileSize,y+tileSize-1) }
    if (i%r.width===0 || r.grid[i-1] !== 1) { c.moveTo(x+1,y); c.lineTo(x+1,y+tileSize) }
    if (i%r.width===r.width-1 || r.grid[i+1] !== 1) { c.moveTo(x+tileSize-1,y); c.lineTo(x+tileSize-1,y+tileSize) }
    c.stroke()
  }
  for (const pos of r.tunnel) {
    const [x,y] = tileXY(pos,r.width)
    c.strokeStyle = '#48dce7'
    c.fillStyle = '#1b6575'
    c.shadowColor = '#48dce7'
    c.shadowBlur = 10
    c.beginPath()
    c.ellipse(x+12,y+12,8,10,0,0,Math.PI*2)
    c.fill()
    c.stroke()
    c.shadowBlur = 0
  }
}
function animated(key,pos,w,stamp,duration) {
  const [x,y] = tileXY(pos,w).map(v=>v+12)
  let point = positions.get(key)
  if (!point) {
    point = {pos,x,y,fromX:x,fromY:y,start:stamp}
    positions.set(key,point)
  } else if (point.pos !== pos) {
    const far = Math.hypot(x-point.x,y-point.y) > 34
    Object.assign(point,{pos,x,y,fromX:far?x:point.x,fromY:far?y:point.y,start:stamp})
  }
  const t = Math.min(1,(stamp-point.start)/duration)
  return [point.fromX+(point.x-point.fromX)*t,point.fromY+(point.y-point.fromY)*t]
}
function drawFrame(stamp) {
  requestAnimationFrame(drawFrame)
  const r = host ? (state || demo) : state
  if (!r || canvas.offsetWidth === 0) return
  const key = r.grid.join('')
  const scene = (r.pin || '')+key
  if (scene !== sceneKey) { positions.clear(); sceneKey=scene }
  if (key !== gridKey) { makeBackdrop(r); gridKey=key }
  const density = Math.min(devicePixelRatio || 1,2)
  const width = Math.round(canvas.clientWidth*density)
  const height = Math.round(canvas.clientHeight*density)
  if (canvas.width !== width || canvas.height !== height) { canvas.width=width; canvas.height=height }
  const wide = backdrop.width, tall = backdrop.height
  const viewWidth = host || !mine ? wide : Math.min(wide,Math.max(12,Math.floor(canvas.clientWidth/26))*tileSize)
  const viewHeight = host ? tall : viewWidth*height/width
  const playerAt = mine ? animated('p'+mine.id,mine.pos,r.width,stamp,125) : [wide/2,tall/2]
  const originX = Math.max(0,Math.min(wide-viewWidth,playerAt[0]-viewWidth/2))
  const originY = Math.max(0,Math.min(tall-viewHeight,playerAt[1]-viewHeight/2))
  ctx.setTransform(width/viewWidth,0,0,height/viewHeight,-originX*width/viewWidth,-originY*height/viewHeight)
  ctx.fillStyle='#080b1c'
  ctx.fillRect(originX,originY,viewWidth,viewHeight)
  ctx.drawImage(backdrop,0,0)
  for (const [pos,item] of r.items) {
    const [x,y] = tileXY(pos,r.width).map(v=>v+12)
    if (x<originX-12 || x>originX+viewWidth+12 || y<originY-12 || y>originY+viewHeight+12) continue
    ctx.fillStyle = itemColors[item]
    ctx.shadowColor = itemColors[item]
    ctx.shadowBlur = item === 'dot' ? 0 : 10
    if (item === 'diamond') pathShape(ctx,x,y,5.8,2,5.8)
    else {
      ctx.beginPath()
      ctx.arc(x,y,{dot:2.1,gold:4,diamond:5,power:5.3}[item],0,Math.PI*2)
    }
    ctx.fill()
    ctx.shadowBlur = 0
  }
  for (const enemy of r.enemies) {
    const [x,y] = animated('e'+enemy.id,enemy.pos,r.width,stamp,135)
    ctx.fillStyle = '#ff679b'
    ctx.shadowColor = '#f373a4'
    ctx.shadowBlur = 10
    pathShape(ctx,x,y,11,5,6.8)
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.fillStyle = '#321833'
    ctx.fillRect(x-4,y-2,2,4)
    ctx.fillRect(x+2,y-2,2,4)
  }
  for (const p of r.players) {
    const [x,y] = animated('p'+p.id,p.pos,r.width,stamp,125)
    ctx.globalAlpha = p.online || r===demo ? 1 : .36
    ctx.fillStyle = p.color
    ctx.shadowColor = p.color
    ctx.shadowBlur = 13
    if (p.avatar===0) pathShape(ctx,x,y,11,4,7)
    else if (p.avatar===1) pathShape(ctx,x,y,10,2,9)
    else if (p.avatar===2) pathShape(ctx,x,y,10,3,9)
    else pathShape(ctx,x,y,11,3,6)
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.fillStyle = '#13172a'
    ctx.fillRect(x-4,y-2,2,4)
    ctx.fillRect(x+2,y-2,2,4)
    if (p.power > r.clock || p.shield > r.clock || p.id === mine?.id) {
      ctx.beginPath()
      ctx.arc(x,y,12,0,Math.PI*2)
      ctx.strokeStyle = p.power > r.clock ? '#dcfb65' : '#ffffff'
      ctx.lineWidth = 1
      ctx.stroke()
    }
    if (p.name) {
      ctx.font = '700 11px system-ui'
      ctx.textAlign = 'center'
      ctx.lineWidth = 3
      ctx.strokeStyle = '#070a17'
      ctx.strokeText(p.name,x,y-13)
      ctx.fillStyle = '#f6f7ff'
      ctx.fillText(p.name,x,y-13)
    }
    ctx.globalAlpha = 1
  }
}
requestAnimationFrame(drawFrame)
