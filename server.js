'use strict'
const http = require('node:http')
const fs = require('node:fs/promises')
const path = require('node:path')
const {randomInt, randomUUID} = require('node:crypto')
const {Server} = require('socket.io')
const QR = require('qrcode')

const files = new Map([['/', 'index.html'], ['/join', 'index.html'], ['/style.css', 'style.css'], ['/app.js', 'app.js']])
const types = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript'}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  try {
    if (url.pathname === '/qr') {
      const invite = new URL(url.searchParams.get('url'))
      if (!['http:', 'https:'].includes(invite.protocol) || invite.href.length > 500 ||
          invite.pathname !== '/join' || !/^\d{6}$/.test(invite.searchParams.get('pin'))) {
        return res.writeHead(400).end()
      }
      const png = await QR.toBuffer(invite.href, {width: 260, margin: 2})
      return res.writeHead(200, {'Content-Type':'image/png'}).end(png)
    }
    if (url.pathname === '/preview-arena') {
      return res.writeHead(200, {'Content-Type':'application/json'}).end(JSON.stringify(previewArena))
    }
    const file = files.get(url.pathname)
    if (!file) return res.writeHead(404).end()
    const data = await fs.readFile(path.join(__dirname, 'public', file))
    res.writeHead(200, {'Content-Type': types[path.extname(file)] + '; charset=utf-8'}).end(data)
  } catch {
    res.writeHead(400).end()
  }
})
const io = new Server(server, {maxHttpBufferSize: 8192})
const rooms = new Map()
const dir = {up:[0,-1], down:[0,1], left:[-1,0], right:[1,0]}
const palette = ['#d8fb5b','#4ee6f2','#fc7caf','#ac8aff','#ffb260','#63f5a4','#ff7374','#75a8ff','#ed8bff','#e3e27c',
  '#f9a8d9','#51b6b0','#fbc88a','#9affd9','#fd96f7','#c1bbff','#ec987f','#fbefb6','#a6c9f8','#e4a1ac']
const W = 39, H = 23
const tile = (x,y) => y * W + x
const xy = i => [i % W, Math.floor(i / W)]
const pick = list => list[randomInt(list.length)]
const tunnel = [tile(1, 11), tile(W - 2, 11)]
const scores = {dot:10, gold:50, diamond:100}
const difficulty = {easy:{count:3, step:420}, normal:{count:5, step:330}, hard:{count:8, step:235}}

function makeMaze() {
  // Generate connected corridors, then open loops for multiple escape routes.
  const grid = Array(W * H).fill(1)
  const stack = [tile(1,1)]
  grid[stack[0]] = 0
  while (stack.length) {
    const [x,y] = xy(stack.at(-1))
    const options = Object.values(dir).filter(([dx,dy]) => {
      const a = x + dx * 2, b = y + dy * 2
      return a > 0 && a < W-1 && b > 0 && b < H-1 && grid[tile(a,b)] === 1
    })
    if (!options.length) { stack.pop(); continue }
    const [dx,dy] = pick(options)
    const next = tile(x+dx*2,y+dy*2)
    grid[tile(x+dx,y+dy)] = grid[next] = 0
    stack.push(next)
  }
  const shortcuts = grid.flatMap((value,i) => {
    const [x,y] = xy(i)
    if (!value || x < 2 || x >= W-2 || y < 2 || y >= H-2) return []
    return ((!grid[i-1] && !grid[i+1]) || (!grid[i-W] && !grid[i+W])) ? [i] : []
  })
  for (let n=0; n<64 && shortcuts.length; n++) {
    const [i] = shortcuts.splice(randomInt(shortcuts.length),1)
    grid[i] = n < 4 ? 2 : 0
  }
  return grid
}
function randomFloor(r, avoid = []) {
  const allowed = r.floor.filter(i => !avoid.includes(i))
  return pick(allowed.length ? allowed : r.floor)
}
function newCollectible() {
  const chance = randomInt(1000)
  return chance < 12 ? 'power' : chance < 28 ? 'diamond' : chance < 110 ? 'gold' : 'dot'
}
function round(r, status) {
  r.status = status
  r.left = r.minutes * 60_000
  r.clock = 0
  r.grid = makeMaze()
  r.floor = r.grid.flatMap((v,i) => !v && !tunnel.includes(i) ? [i] : [])
  r.items = new Map(r.floor.filter(() => randomInt(100) < 66).map(i => [i, newCollectible()]))
  r.respawns = new Map()
  r.enemies = Array.from({length:difficulty[r.level].count}, (_,id) => ({id,pos:randomFloor(r),moveAt:500,prev:-1}))
  const occupied = []
  for (const p of r.players.values()) {
    p.pos = randomFloor(r,occupied)
    occupied.push(p.pos)
    Object.assign(p,{score:0,power:0,shield:0,intent:null,queued:null,moveAt:0})
  }
}
function snapshot(r) {
  return {pin:r.pin,status:r.status,minutes:r.minutes,level:r.level,max:r.max,left:r.left,clock:r.clock,
    players:[...r.players.values()].map(({id,name,color,avatar,score,pos,power,shield,socket}) =>
      ({id,name,color,avatar,score,pos,power,shield,online:!!socket})),
    grid:r.grid, width:W,height:H,tunnel,items:[...r.items],enemies:r.enemies.map(({id,pos}) => ({id,pos}))}
}
function broadcast(r) { io.to(r.pin).emit('state', snapshot(r)) }
function nearby(pos) {
  return Object.values(dir).map(([dx,dy]) => pos + dx + W*dy)
}
function movePlayer(r,p) {
  const direction = p.queued || p.intent
  if (!direction || p.moveAt > r.clock) return
  p.queued = null
  const [dx,dy] = dir[direction]
  const next = p.pos + dx + W*dy
  p.moveAt = r.clock + 140
  if (r.grid[next] === 0 || r.grid[next] === 2) {
    p.pos = tunnel.includes(next) ? tunnel[1-tunnel.indexOf(next)] : next
  } else if (tunnel.includes(p.pos) && dx && (next % W === 0 || next % W === W-1)) {
    p.pos = tunnel[1-tunnel.indexOf(p.pos)]
  }
  const item = r.items.get(p.pos)
  if (!item) return
  r.items.delete(p.pos)
  r.respawns.set(p.pos,r.clock + 8000 + randomInt(7000))
  if (item === 'power') p.power = r.clock + 8500
  else p.score += scores[item]
}
function moveEnemies(r) {
  const targets = new Set([...r.players.values()].filter(p => p.socket && p.shield <= r.clock && r.grid[p.pos] === 0).map(p => p.pos))
  const distances = new Map([...targets].map(pos => [pos,0]))
  const queue = [...targets]
  for (let n=0; n<queue.length; n++) {
    for (const pos of nearby(queue[n])) {
      if (r.grid[pos] !== 0 || distances.has(pos)) continue
      distances.set(pos, distances.get(queue[n])+1)
      queue.push(pos)
    }
  }
  for (const e of r.enemies) {
    if (e.moveAt > r.clock) continue
    e.moveAt = r.clock + difficulty[r.level].step
    const options = nearby(e.pos).filter(i => r.grid[i] === 0)
    if (!options.length) continue
    const forward = options.filter(i => i !== e.prev)
    const chase = randomInt(100) < ({easy:30,normal:60,hard:90}[r.level])
    const best = options.reduce((a,b) => (distances.get(b) ?? Infinity) < (distances.get(a) ?? Infinity) ? b : a)
    const next = chase && distances.has(best) ? best : pick(forward.length ? forward : options)
    e.prev = e.pos
    e.pos = next
  }
}
function step(r, elapsed) {
  r.left = Math.max(0,r.left-elapsed)
  r.clock += elapsed
  if (!r.left) { r.status = 'ended'; return }
  for (const [pos,due] of r.respawns) {
    if (due > r.clock) continue
    r.respawns.delete(pos)
    r.items.set(pos,newCollectible())
  }
  for (const p of r.players.values()) if (p.socket) movePlayer(r,p)
  moveEnemies(r)
  for (const p of r.players.values()) {
    if (!p.socket || p.shield > r.clock) continue
    for (const e of r.enemies) {
      if (e.pos !== p.pos || e.moveAt > r.clock + 1000) continue
      if (p.power > r.clock) {
        p.score += 200
        e.pos = randomFloor(r,[...r.players.values()].map(player => player.pos))
        e.moveAt = r.clock + 1600
        e.prev = -1
      } else {
        p.score = Math.max(0,p.score-30)
        p.pos = randomFloor(r,r.enemies.map(enemy=>enemy.pos))
        p.shield = r.clock + 2200
        break
      }
    }
  }
}

const fail = error => ({ok:false,error})
const ok = data => ({ok:true,...data})
io.on('connection', socket => {
  function detach() {
    const r = rooms.get(socket.data.pin)
    if (!r) return
    const p = r.players.get(socket.data.id)
    if (p?.socket === socket.id) { p.socket = null; p.intent = null; p.queued = null; p.seen = Date.now() }
    if (r.hostSocket === socket.id) { r.hostSocket = null; r.seen = Date.now() }
    socket.leave(r.pin)
    socket.data = {}
    return r
  }
  function attach(r, session, id) {
    const old = detach()
    if (old && old !== r) broadcast(old)
    socket.join(r.pin)
    socket.data = {pin:r.pin,token:session,id}
  }
  function replace(oldId) {
    const old = io.sockets.sockets.get(oldId)
    if (old && old !== socket) {
      old.leave(old.data.pin)
      old.data = {}
      old.emit('removed','Sesi ini dibuka pada tab lain.')
    }
  }
  function on(event, handler) {
    socket.on(event, (data, callback) => {
      if (typeof callback !== 'function') return
      const response = handler(data && typeof data === 'object' ? data : {})
      callback(response)
      if (response.ok && response.pin) broadcast(rooms.get(response.pin))
    })
  }
  on('create', () => {
    const existing = rooms.get(socket.data.pin)
    if (existing?.hostSocket === socket.id) return ok({pin:existing.pin,token:existing.token})
    if (rooms.size >= 200) return fail('Pelayan penuh. Cuba sebentar lagi.')
    let pin
    do { pin = String(randomInt(100000,1000000)) } while (rooms.has(pin))
    const r = {pin,token:randomUUID(),players:new Map(),hostSocket:socket.id,seen:Date.now(),minutes:5,level:'normal',max:20}
    round(r,'lobby')
    rooms.set(pin,r)
    attach(r,r.token)
    r.hostSocket = socket.id
    return ok({pin,token:r.token})
  })
  on('join', ({pin,name,color,avatar}) => {
    const r = rooms.get(pin)
    if (!r) return fail('Bilik tidak dijumpai. Semak PIN permainan.')
    if (r.status !== 'lobby') return fail('Permainan sudah bermula. Tunggu pusingan seterusnya.')
    if (typeof name !== 'string' || !name.trim() || !/^.{1,18}$/u.test(name.trim()) || /[\p{Cc}\p{Cf}]/u.test(name)) return fail('Masukkan nama antara 1 hingga 18 aksara.')
    if (r.players.size >= r.max) return fail('Bilik ini penuh.')
    if ([...r.players.values()].some(p => p.name.toLowerCase() === name.trim().toLowerCase())) return fail('Nama itu sudah digunakan.')
    const used = new Set([...r.players.values()].map(p=>p.color))
    const selected = palette.includes(color) && !used.has(color) ? color : palette.find(c=>!used.has(c))
    const p = {id:randomUUID(),token:randomUUID(),name:name.trim(),color:selected,avatar:[0,1,2,3].includes(avatar)?avatar:0,
      score:0,pos:randomFloor(r,[...r.players.values()].map(p=>p.pos)),power:0,shield:0,moveAt:0,intent:null,queued:null,socket:socket.id}
    r.players.set(p.id,p)
    attach(r,p.token,p.id)
    return ok({pin,token:p.token,id:p.id})
  })
  on('restore', ({pin,token,id}) => {
    const r = rooms.get(pin)
    if (!r || typeof token !== 'string') return fail('Sesi bilik telah tamat.')
    if (r.token === token) {
      replace(r.hostSocket)
      attach(r,token)
      r.hostSocket = socket.id
      return ok({pin,token})
    }
    const p = r.players.get(id)
    if (p?.token !== token) return fail('Sesi pemain telah tamat.')
    replace(p.socket)
    attach(r,token,id)
    p.socket = socket.id
    return ok({pin,token,id})
  })
  on('host', ({action,minutes,level,max,id}) => {
    const r = rooms.get(socket.data.pin)
    if (!r || r.hostSocket !== socket.id) return fail('Akses hos diperlukan.')
    const online = [...r.players.values()].filter(p=>p.socket).length
    if (action === 'settings' && r.status === 'lobby') {
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10 ||
          !Object.hasOwn(difficulty,level) || !Number.isInteger(max) || max < Math.max(2,r.players.size) || max > 20) {
        return fail('Semak tempoh permainan dan kapasiti bilik.')
      }
      Object.assign(r,{minutes,level,max,left:minutes*60_000})
    } else if (action === 'kick') {
      const p = r.players.get(id)
      if (!p) return fail('Pemain sudah keluar.')
      const target = io.sockets.sockets.get(p.socket)
      r.players.delete(id)
      if (target) {
        target.leave(r.pin)
        target.data = {}
        target.emit('removed','Hos telah mengeluarkan anda daripada bilik.')
      }
    } else if ((action === 'start' && r.status === 'lobby') || (action === 'restart' && r.status !== 'lobby')) {
      if (online < 2) return fail('Sekurang-kurangnya 2 pemain aktif diperlukan.')
      round(r,'playing')
    } else if (action === 'pause' && r.status === 'playing') {
      r.status = 'paused'
      for (const p of r.players.values()) { p.intent = null; p.queued = null }
    }
    else if (action === 'resume' && r.status === 'paused') r.status = 'playing'
    else if (action === 'end' && ['playing','paused'].includes(r.status)) r.status = 'ended'
    else if (action === 'again' && r.status === 'ended') round(r,'lobby')
    else return fail('Tindakan ini tidak tersedia sekarang.')
    return ok({pin:r.pin})
  })
  socket.on('move', value => {
    const r = rooms.get(socket.data.pin)
    const p = r?.players.get(socket.data.id)
    if (!p || p.socket !== socket.id) return
    if (value === null) p.intent = null
    else if (r.status === 'playing' && typeof value === 'string' && Object.hasOwn(dir,value)) {
      p.intent = value
      p.queued = value
    }
  })
  socket.on('disconnect', () => {
    const r = detach()
    if (r) broadcast(r)
  })
})
let last = performance.now()
setInterval(() => {
  const now = performance.now()
  const elapsed = now-last
  last = now
  for (const r of rooms.values()) {
    if (!r.hostSocket && Date.now()-r.seen > 30*60_000) {
      io.to(r.pin).emit('removed','Sesi bilik telah tamat.')
      io.in(r.pin).socketsLeave(r.pin)
      rooms.delete(r.pin)
      continue
    }
    if (r.status === 'playing') { step(r,elapsed); broadcast(r) }
    if (r.status === 'lobby') {
      let changed = false
      for (const p of r.players.values()) {
        if (!p.socket && Date.now()-p.seen > 120_000) { r.players.delete(p.id); changed = true }
      }
      if (changed) broadcast(r)
    }
  }
}, 65)

const preview = {players:new Map(), minutes:5, level:'normal',max:20}
round(preview,'lobby')
preview.players.set('preview-a',{id:'preview-a',name:'',avatar:0,color:palette[0],pos:randomFloor(preview)})
preview.players.set('preview-b',{id:'preview-b',name:'',avatar:2,color:palette[1],pos:randomFloor(preview)})
const previewArena = snapshot(preview)

server.listen(process.env.PORT || 3000,'0.0.0.0')
