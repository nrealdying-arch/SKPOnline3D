import * as THREE from 'three';
import { BlobShadows } from './core/blobShadow.ts';
import { IsoCamera } from './core/camera.ts';
import { Engine } from './core/engine.ts';
import { BootError } from './core/load.ts';
import { Sound } from './core/audio.ts';
import { gfx, type Preset } from './core/gfx.ts';
import { local, session } from './core/store.ts';
import { EMOTES, QUICK } from '../../shared/protocol/index.ts';
import { Input } from './core/input.ts';
import { ITEMS, MONSTERS, QUESTS, SKILLS, WORLD } from './data/index.ts';
import { ShotFx } from './entities/shotFx.ts';
import { Overlay, type Tag } from './entities/floatingText.ts';
import { MobActor, mobHeight } from './entities/monster.ts';
import { makeNpcs } from './entities/npc.ts';
import { Human, classLook } from './entities/player.ts';
import { JOB_REQ } from './systems/classSystem.ts';
import { AutoBot } from './systems/autoBot.ts';
import { LocalMarketplace } from './services/marketplaceService.ts';
import { LocalSession, type Session } from './systems/session.ts';
import { TAB_KEY, TEST, claimTab, loadSave, ownsTab, useSlot } from './systems/storage.ts';
import type { Cmd, GameEvent } from './types.ts';
import { BagPanel } from './ui/bagPanel.ts';
import { BotPanel } from './ui/botPanel.ts';
import type { Ui } from './ui/dom.ts';
import { Panel } from './ui/dom.ts';
import { bootScreen } from './ui/bootScreen.ts';
import { ChatBox } from './ui/chatBox.ts';
import { ConnectionBanner } from './ui/connectionBanner.ts';
import { GuildModal } from './ui/guildModal.ts';
import { PartyHud, PartyPanel, inviteCard } from './ui/partyPanel.ts';
import { Crowd } from './entities/crowd.ts';
import { LobbyStage } from './entities/lobbyStage.ts';
import { WS_URL, onlineConfigured, type Auth } from './network/auth.ts';
import { NetSession } from './network/netSession.ts';
import { WebSocketTransport } from './network/transport.ts';
import { NetworkMarketplace } from './services/networkMarketplace.ts';
import { AUTO, Lobby, OFFLINE, remember } from './ui/lobby.ts';
import { Hud } from './ui/hud.ts';
import { L, errText, fmt, t } from './ui/i18n.ts';
import { itemName } from './ui/itemView.ts';
import { EmotePanel, quickText } from './ui/emotePanel.ts';
import { LootPanel, lootTail } from './ui/lootPanel.ts';
import { QuestPanel, claimable, stepText } from './ui/questPanel.ts';
import { MiniMap } from './ui/minimap.ts';
import { SettingsPanel } from './ui/settingsPanel.ts';
import { ClassModal } from './ui/classModal.ts';
import { FusionModal } from './ui/fusionModal.ts';
import { MarketplaceModal } from './ui/marketplaceModal.ts';
import { RefineModal } from './ui/refineModal.ts';
import { StorageModal } from './ui/storageModal.ts';
import { ShopPanel } from './ui/shopPanel.ts';
import { StatusWindow } from './ui/statusWindow.ts';
import { Campus } from './world/campusLoader.ts';
import { zoneAt } from './world/zones.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let engine!: Engine, cam!: IsoCamera, campus!: Campus, blobs!: BlobShadows, over!: Overlay, saveNow = () => {}; const sound = new Sound();
/** สร้างจอภาพใน boot เพื่อให้เครื่องที่เปิด WebGL ไม่ได้เห็นสาเหตุ แทนที่จะค้างหน้าโหลด */
function setup() {
  engine = new Engine($<HTMLCanvasElement>('view')); cam = new IsoCamera(); campus = new Campus(); blobs = new BlobShadows(); over = new Overlay($<HTMLCanvasElement>('overlay')); engine.scene.add(campus.group, blobs.mesh); addEventListener('resize', resize); resize();
  engine.onCrash = e => { saveNow(); bootScreen.fail(e); };
  // การ์ดจอหลุด (พบบ่อยบนมือถือหลังสลับแอป): บันทึก แล้วเปิดใหม่เองครั้งเดียวต่อนาที กันวนรีโหลด
  engine.onLost = () => { saveNow(); const last = Number(session.getItem('skp-lost') ?? 0); session.setItem('skp-lost', String(Date.now())); if (Date.now() - last > 60_000) location.reload(); else bootScreen.fail(new BootError('lost', 'webglcontextlost')); };
}
const resize = () => { const w = innerWidth, h = innerHeight; engine.renderer.setSize(w, h, false); cam.resize(w, h); over.resize(w, h); };

async function connect(auth: Auth, id: string) { if (!auth.token) await auth.play(id); const s = new NetSession(campus.grid, auth, new WebSocketTransport(WS_URL)); await s.start(); return s; }
async function boot() {
  Object.assign(window, { __skpBoot: true }); if (location.search.startsWith('?r=')) history.replaceState(null, '', location.pathname);
  const bar = (k: number) => bootScreen.bar(k), slow = (n: number, of: number) => bootScreen.say(`${t('bs_slow')} (${n}/${of})`);
  try {
    bootScreen.say(t('bs_map')); bar(0.02); setup(); await campus.init(bar, slow); bootScreen.say(t('bs_near'));
    await campus.preload(WORLD.spawn[0], WORLD.spawn[1], bar, slow); bootScreen.say(t('cn_connecting'));
    for (let note = ''; ;) {
      const c = await new Lobby(new LobbyStage(engine, campus, blobs)).run(() => bootScreen.done(), note); bootScreen.show(); bootScreen.say(t('bs_near')); remember(c);
      if (c.kind === 'net') { try { const s = await connect(c.auth, c.id); await campus.preload(s.me.x, s.me.z, bar, slow); return play(s); } catch (e) { if (e instanceof BootError) throw e; console.warn('could not enter', e); const k = 'kick_' + (e as Error).message; note = t(k) === k ? errText('net') : t(k); session.removeItem(AUTO); continue; } }
      useSlot(c.slot); const ch = loadSave(); if (!ch) { session.removeItem(AUTO); continue; } claimTab(); await campus.preload(ch.x, ch.z, bar, slow); return play(new LocalSession(campus.grid, ch));
    }
  } catch (e) { bootScreen.fail(e); }
}

function play(s: Session) {
  bootScreen.done(); $('hud').hidden = false; saveNow = () => s.save(); const net = s instanceof NetSession ? s : null, goOffline = () => { session.setItem(OFFLINE, '1'); location.reload(); }, lobby = () => { s.save(); session.removeItem(AUTO); location.reload(); };
  const crowd = new Crowd(engine.scene), others = new Map<string, Human>();
  let look = s.me.ch.cls; const me = new Human(classLook(look, s.me.ch.look)), fx = new ShotFx(engine.scene), npcs = makeNpcs(), bot = new AutoBot(), actors = new Map<string, MobActor>(); engine.scene.add(me.root, ...npcs.map(n => n.h.root));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff3d74', transparent: true, opacity: 0.85, depthWrite: false })); const mark = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.36, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false })); const burst = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true, depthWrite: false })); burst.visible = mark.visible = ring.visible = false; engine.scene.add(ring, mark, burst); let burstR = 0;
  // ---------- การเดิน: ปุ่ม/จอย > เส้นทางที่คลิก > บอท/ไล่เป้าหมาย ----------
  let path: { x: number; z: number }[] = [], pathFor: { x: number; z: number } | null = null, follow: { id: string; range: number } | null = null, repath = 0, pendingNpc: string | null = null, idle = 0;
  const go = (x: number, z: number) => { path = campus.grid.path(s.me.x, s.me.z, x, z); pathFor = { x, z }; };
  const stopBot = () => { if (bot.on) { bot.stop(); path = []; hud.toast(t('bot_stop')); } };
  const setBot = () => { if (bot.on) return stopBot(); if (zoneAt(s.me.x, s.me.z).safe) return hud.toast(t('bot_safe'), 'bad'); follow = null; path = []; pendingNpc = null; bot.start(s.me.x, s.me.z); };
  const quiet = new Set(['target', 'bot']);
  const ui: Ui = { s, root: $('hud'), toast: (m, k = '') => hud.toast(m, k), run: async (c: Cmd) => { const r = await s.cmd(c); if (!r.ok && !quiet.has(c.c)) hud.toast(errText(r.err), 'bad'); return r; } };
  const potion = () => { const c = s.me.ch, p = c.inv.filter(i => ITEMS[i.id].heal).sort((a, b) => ITEMS[a.id].heal! - ITEMS[b.id].heal!)[0]; void ui.run({ c: 'use', uid: p?.uid ?? '' }); };
  const nearNpc = () => npcs.find(n => Math.hypot(n.def.x - s.me.x, n.def.z - s.me.z) < 3.4);
  const openNpc = (id: string) => (npcWin[id] ?? shop).show();
  const hud = new Hud($('hud'), { bot: setBot, skill: i => void ui.run({ c: 'skill', slot: i }), potion, rotate: n => cam.rotate(n), talk: () => { const n = nearNpc(); if (n) openNpc(n.def.id); } });
  const status = new StatusWindow(ui), bag = new BagPanel(ui), botP = new BotPanel(ui), shop = new ShopPanel(ui), cls = new ClassModal(ui), refineW = new RefineModal(ui), fusionW = new FusionModal(ui), storageW = new StorageModal(ui), marketW = new MarketplaceModal(ui, net ? new NetworkMarketplace(net) : new LocalMarketplace(s.me.ch, () => s.me.d.feeCut, () => s.save()));
  const questW = new QuestPanel(ui, (x, z) => { stopBot(); follow = null; pendingNpc = null; idle = -1.5; go(x, z); if (!path.length) hud.toast(t('e_range'), 'bad'); }, k => sound.play(k)), lootW = new LootPanel(ui); bag.log = () => lootW.show(); refineW.sound = fusionW.sound = k => sound.play(k);
  /** กล่องคำพูดเหนือหัวของแต่ละคน */
  const bubbles = new Map<string, { txt: string; until: number }>(), say = (id: string, txt: string, sec: number) => { const a = [...txt]; bubbles.set(id, { txt: a.length > 36 ? a.slice(0, 35).join('') + '…' : txt, until: performance.now() + sec * 1000 }); }, said = (id: string) => { const b = bubbles.get(id); if (b && b.until < performance.now()) { bubbles.delete(id); return undefined; } return b?.txt; };
  const emoteW = new EmotePanel(ui, e => { if (net) net.emote(e); else say(s.me.id, EMOTES[e], 3); }, (to, q) => { if (net) net.quick(to, q); else say(s.me.id, quickText(q), 4); });
  const npcWin: Record<string, Panel> = { board: questW, shop, smith: refineW, class: cls, storage: storageW, fusion: fusionW, market: marketW };
  let perf = local.getItem('skp-online-perf') === '1'; const setPerf = (v: boolean) => { perf = v; local.setItem('skp-online-perf', v ? '1' : '0'); hud.perf.hidden = !v; };
  const setGfx = (p: Preset) => { gfx.set(p); engine.applyGfx(); resize(); }, srv = onlineConfigured && !TEST ? 'offline' : 'static';
  const settings = new SettingsPanel(ui, { perf: () => perf, setPerf, setGfx, sound, get status() { return net ? `🟢 ${t('net_on')}${net.ping === null ? '' : ` · Ping ${net.ping} ms`}` : `⚪ ${t('srv_' + srv)}`; }, relabel: () => build(), goOffline, lobby, logout: net?.auth.email ? () => void net.auth.logout().then(lobby) : null, logoutAll: net?.auth.email ? () => net.auth.logoutAll().then(lobby) : null, get who() { return net ? net.auth.email ? `✉️ ${net.auth.email} · ${t('server_save')}` : `👤 ${t('au_is_guest')} · ${t('server_save')}` : t('guest'); } });
  const menu = [{ icon: '📊', key: 'C', label: 'status', panel: status as Panel, badge: () => s.me.ch.pts }, { icon: '🎒', key: 'I', label: 'bag', panel: bag as Panel }, { icon: '🎓', key: 'K', label: 'class', panel: cls as Panel, badge: () => s.me.ch.cls === 'novice' && s.me.ch.jobLv >= JOB_REQ ? 1 : 0 }, { icon: '📋', key: 'J', label: 'quest', panel: questW as Panel, badge: () => claimable(s.me.ch) }, { icon: '😊', key: 'T', label: 'emote', panel: emoteW as Panel }, { icon: '🤖', key: 'B', label: 'bot', panel: botP as Panel }, { icon: '⚙️', key: 'O', label: 'settings', panel: settings as Panel }];
  const partyW = net && new PartyPanel(ui, net), guildW = net && new GuildModal(ui, net); if (partyW && guildW) menu.splice(3, 0, { icon: '👥', key: 'V', label: 'players', panel: partyW }, { icon: '🛡️', key: 'G', label: 'guild', panel: guildW });
  let chat: ChatBox | null = null, partyHud: PartyHud | null = null;
  let warn!: ConnectionBanner; const build = () => {
    hud.build(ui, menu); setPerf(perf); const root = $('hud'), banner = new ConnectionBanner(root); warn = banner;
    if (net) { const c = new ChatBox(root, (to, m) => net.chat(to, m)); if (chat) c.copyFrom(chat); chat = c; partyHud = new PartyHud(root); partyHud.draw(net); banner.bind(net, goOffline); }
    else if (TEST) banner.test(); else if (onlineConfigured) banner.offline(async () => { try { session.removeItem(OFFLINE); const r = await fetch(new URL('/healthz', import.meta.env.VITE_API_URL), { signal: AbortSignal.timeout(6000) }); if (!r.ok) return false; s.save(); location.reload(); return true; } catch { return false; } });
    else banner.solo();
    if (s instanceof LocalSession) { let told = false; s.onSaveFail = () => { if (told) return; told = true; if (ownsTab()) warn.noSave(); else warn.otherTab(); }; if (!ownsTab()) s.onSaveFail(); }
  }; build();
  if (!net) addEventListener('storage', e => { if (e.key === TAB_KEY && !ownsTab()) { bot.stop(); s.save(); } });
  if (net) { net.onChat = l => { chat!.add(l); if (l.id && l.scope !== 'global' && l.scope !== 'guild') say(l.id, l.q && Object.hasOwn(QUICK, l.q) ? quickText(l.q) : l.m, 5); if (l.id && l.id !== s.me.id) sound.play('msg'); }; net.onEmote = (id, e) => { if (Object.hasOwn(EMOTES, e)) say(id, EMOTES[e], 3); }; net.onMarket = m => { hud.toast(t('mk_' + m), m === 'open' ? 'ok' : ''); if (marketW.open) marketW.refresh(); }; net.onSocial = () => { partyHud!.draw(net); partyW!.live(); guildW!.live(); }; net.onInvite = i => inviteCard($('hud'), net, i, ui); }
  const input = new Input($('view'), hud.joy, hud.joy.firstElementChild as HTMLElement), map = new MiniMap(hud.map, campus.index.world);
  input.onZoom = k => cam.zoom(k);
  input.onKey = k => { const m = menu.find(q => 'Key' + q.key === k); if (m) m.panel.toggle(); else if (/^Digit[1-3]$/.test(k)) void ui.run({ c: 'skill', slot: +k[5] - 1 }); else if (k === 'Digit4') potion(); else if (k === 'KeyF') setBot(); else if (k === 'KeyQ') cam.rotate(-1); else if (k === 'KeyE') cam.rotate(1); else if (k === 'KeyP') setPerf(!perf); else if (k === 'KeyL') lootW.toggle(); else if (k === 'Enter') chat?.focus(); else if (k === 'Escape') for (const p of Panel.all) p.hide(); else if (k === 'Space') { const n = nearNpc(); if (n) openNpc(n.def.id); } };
  const ray = new THREE.Raycaster(), v = new THREE.Vector3();
  input.onTap = (px, py) => {
    if (s.me.dead) return; const scr = (x: number, y: number, z: number) => { v.set(x, y, z).project(cam.cam); return Math.hypot((v.x + 1) / 2 * innerWidth - px, (1 - v.y) / 2 * innerHeight - py); };
    let best = 46, hit: MobActor | null = null; for (const a of actors.values()) if (!a.v.dead) { const d = scr(a.x, a.y + mobHeight(a.v.kind) / 2, a.z) / Math.max(1, MONSTERS[a.v.kind].scale); if (d < best) { best = d; hit = a; } }
    for (const n of npcs) if (scr(n.def.x, campus.grid.height(n.def.x, n.def.z) + 0.9, n.def.z) < best) { stopBot(); follow = null; pendingNpc = n.def.id; go(n.def.x, n.def.z); return; }
    stopBot(); pendingNpc = null; if (hit) { void s.cmd({ c: 'target', id: hit.v.id }); follow = { id: hit.v.id, range: s.me.d.range * 0.85 }; path = []; repath = 0; return; }
    ray.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), cam.cam); const o = ray.ray.origin, d = ray.ray.direction; let y = campus.grid.height(s.me.x, s.me.z) || 0, x = 0, z = 0; for (let i = 0; i < 4; i++) { const k = (y - o.y) / d.y; x = o.x + d.x * k; z = o.z + d.z * k; const q = campus.grid.height(x, z); if (Number.isNaN(q)) break; y = q; }
    if (Math.hypot(x - s.me.x, z - s.me.z) > 70) return; follow = null; void s.cmd({ c: 'target', id: null }); go(x, z); idle = -1.5; mark.position.set(x, y + 0.06, z); mark.visible = true; (mark.material as THREE.MeshBasicMaterial).opacity = 1;
  };
  const steer = (dt: number) => {
    const k = input.dir(); if (k.x || k.y) { stopBot(); path = []; follow = null; pendingNpc = null; idle = 0; const w = cam.toWorld(k.x, k.y); return s.input(w.x, w.z); }
    const b = bot.step(s); if (b) { for (const c of b.cmds) void s.cmd(c); const me = s.me; if (!b.walk) path = []; else if (Math.hypot(b.walk.x - me.x, b.walk.z - me.z) <= b.walk.range) path = []; else if (!path.length || !pathFor || Math.hypot(pathFor.x - b.walk.x, pathFor.z - b.walk.z) > 1.2) go(b.walk.x, b.walk.z); }
    if (!bot.on) {
      if (follow) { const m = s.mob(follow.id); repath -= dt; if (!m || m.dead) { follow = null; path = []; } else if (Math.hypot(m.x - s.me.x, m.z - s.me.z) <= follow.range + MONSTERS[m.kind].scale * 0.4) path = []; else if (repath <= 0) { repath = 0.35; go(m.x, m.z); } }
      else if (!path.length) { idle += dt; if (idle > 0.25 && !s.me.target && !s.me.dead) { idle = 0; let bd = 3.4, id: string | null = null; for (const m of s.mobs()) { const d = Math.hypot(m.x - s.me.x, m.z - s.me.z); if (!m.dead && d < bd) { bd = d; id = m.id; } } if (id) { void s.cmd({ c: 'target', id }); follow = { id, range: s.me.d.range * 0.85 }; repath = 0; } } }
    }
    const p = s.me; while (path.length && Math.hypot(path[0].x - p.x, path[0].z - p.z) < 0.25) path.shift();
    if (pendingNpc && Math.hypot((npcs.find(n => n.def.id === pendingNpc)!).def.x - p.x, (npcs.find(n => n.def.id === pendingNpc)!).def.z - p.z) < 2.6) { openNpc(pendingNpc); pendingNpc = null; path = []; }
    if (!path.length) return s.input(0, 0); const dx = path[0].x - p.x, dz = path[0].z - p.z, l = Math.hypot(dx, dz), slow = Math.min(1, l / (p.d.speed * dt)); s.input(dx / l * slow, dz / l * slow);
  };
  const field = (e: { skill: string; x: number; z: number }) => { const k = SKILLS[e.skill]; if (k?.kind === 'field') fx.field(e.x, campus.grid.height(e.x, e.z) || 0, e.z, k.radius!, k.ticks!); };
  const onEvent = (e: GameEvent) => {
    if (e.t === 'cast' && e.id === s.me.id) { field(e); sound.play('skill'); }
    const mine = 'id' in e && e.id === s.me.id, py = () => (campus.grid.height(s.me.x, s.me.z) || 0) + 1.9;
    if (e.t === 'dmg' && e.on === 'm') { const a = actors.get(e.id); if (a) { a.flinch(); over.float(a.x, a.y + mobHeight(a.v.kind), a.z, e.miss ? t('miss') : fmt(e.n), e.miss ? 'miss' : e.crit ? 'crit' : 'hit'); if (e.by === s.me.id && !e.miss) sound.play(e.crit ? 'crit' : 'hit'); } }
    else if (e.t === 'dmg' && mine) { if (!e.miss) sound.play('hurt'); over.float(s.me.x, py(), s.me.z, e.miss ? t('dodge') : '-' + fmt(e.n), e.miss ? 'miss' : 'hurt'); }
    else if (!mine) { if (!('id' in e)) return; if (e.t === 'cast') field(e); const o = others.get(e.id); if (!o) return; if (e.t === 'swing') o.swing(); else if (e.t === 'cast') o.whirl(); else if (e.t === 'shot') { const a = actors.get(e.to); if (!e.drone) o.swing(); if (a) fx.shoot({ x: o.root.position.x, y: o.root.position.y + (e.drone ? 2 : 0.9), z: o.root.position.z }, a, e.drone ? 'drone' : 'tech'); } else if (e.t === 'level') over.float(o.root.position.x, o.root.position.y + 2.4, o.root.position.z, `Lv.${e.lv}`, 'level'); }
    else if (e.t === 'heal') over.float(s.me.x, py(), s.me.z, '+' + fmt(e.n), e.k === 'hp' ? 'heal' : 'sp');
    else if (e.t === 'swing') me.swing(); else if (e.t === 'shot') { const a = actors.get(e.to); if (!e.drone) me.swing(); if (a) fx.shoot(e.drone ? fx.drone.position : { x: s.me.x, y: py() - 1.1, z: s.me.z }, a, e.drone ? 'drone' : s.me.ch.cls); } else if (e.t === 'cast') { me.whirl(); burstR = 0.01; (burst.material as THREE.MeshBasicMaterial).color.set(classLook(s.me.ch.cls).top); }
    else if (e.t === 'gain') { over.float(s.me.x, py() + 0.4, s.me.z, `+${fmt(e.exp)} EXP`, 'exp'); hud.line(`+${fmt(e.exp)} EXP${e.coin ? ` · +${fmt(e.coin)} 🪙` : ''}`); for (const i of e.items) { const m = `${ITEMS[i.id].icon} ${itemName(i)}${lootTail(i)}`; chat?.add({ scope: 'loot', m, at: Date.now() }); hud.line(m); } lootW.add(e.items, e.from); sound.play(e.items.some(i => ITEMS[i.id].type === 'equip') ? 'drop' : 'coin'); if (bag.open) bag.render(); }
    else if (e.t === 'quest') { const q = QUESTS[e.q], n = s.me.ch.quest?.list.find(a => a.id === e.q); if (e.done) { sound.play('quest'); hud.toast(`${q.icon} ${L(q.name)} · ${t('q_ready')}`, 'ok'); } else if (n) { const i = q.steps.findIndex((a, k) => n.n[k] < a.n); if (i >= 0 && (n.n[i] % 5 === 0 || q.steps[i].n < 5)) hud.line(`${q.icon} ${stepText(q.steps[i])} ${n.n[i]}/${q.steps[i].n}`); } if (questW.open) questW.render(); }
    else if (e.t === 'level') { sound.play('level'); over.float(s.me.x, py() + 0.6, s.me.z, `${t('levelup')} ${e.lv}`, 'level'); burstR = 0.01; (burst.material as THREE.MeshBasicMaterial).color.set('#ffe27a'); if (status.open) status.render(); }
    else if (e.t === 'dead') { sound.play('dead'); path = []; follow = null; bot.stop(); for (const p of Panel.all) p.hide(); } else if (e.t === 'note') hud.toast(errText(e.key), 'bad');
  };
  addEventListener('pagehide', () => s.save()); document.addEventListener('visibilitychange', () => { if (document.hidden) s.save(); });
  let slow = 0, wasDead = s.me.dead; const tags: Tag[] = [];
  engine.start((dt, now) => {
    steer(dt); for (const e of s.update(dt)) onEvent(e); if (wasDead && !s.me.dead) { path = []; follow = null; } wasDead = s.me.dead;
    const p = s.me, y = campus.grid.height(p.x, p.z) || 0; me.place(p.x, y, p.z, p.dir, dt); me.update(dt, p.moving, p.dead); if (look !== p.ch.cls) me.setLook(classLook(look = p.ch.cls, p.ch.look)); fx.update(dt, now, p.x, y, p.z, (p.buffs.tech_drone ?? 0) > s.now); cam.follow(p.x, y, p.z, dt); campus.update(p.x, y, p.z, cam.cam.position, dt);
    blobs.begin(); tags.length = 0; blobs.add(p.x, y, p.z, 0.55); tags.push({ x: p.x, y: y + 2.05, z: p.z, name: `Lv.${p.ch.lv} ${p.ch.name}`, color: '#ffd9e8', hp: p.ch.hp / p.d.maxHp, hpColor: '#4fd07a', w: 52, bubble: said(p.id) });
    for (const n of npcs) { const ny = campus.grid.height(n.def.x, n.def.z) || 0, near = Math.hypot(n.def.x - p.x, n.def.z - p.z) < 55; n.h.root.visible = near; if (!near) continue; n.update(ny, dt); blobs.add(n.def.x, ny, n.def.z, 0.55); tags.push({ x: n.def.x, y: ny + 2, z: n.def.z, name: L(n.def.name), sub: `${n.def.icon} ${L(n.def.role)}`, color: '#fff3c4' }); }
    crowd.begin(); const here = new Set<string>(); for (const q of s.players()) { here.add(q.id); let o = others.get(q.id); if (!o) { others.set(q.id, o = new Human(classLook(q.cls))); o.root.rotation.y = q.dir; } const qy = campus.grid.height(q.x, q.z) || 0; o.place(q.x, qy, q.z, q.dir, dt); o.update(dt, q.moving, q.dead); crowd.add(o, q.cls, q.look); blobs.add(q.x, qy, q.z, 0.55); const mate = net?.party?.members.some(a => a.id === q.id); if (mate || bubbles.has(q.id) || Math.hypot(q.x - p.x, q.z - p.z) < gfx.cur.labels) tags.push({ x: q.x, y: qy + 2.05, z: q.z, name: `Lv.${q.lv} ${q.name}`, sub: q.guild ? `‹${q.guild}›` : undefined, color: mate ? '#a8f0c0' : '#e4ecf7', hp: q.hp, hpColor: mate ? '#4fd07a' : '#8fc7a2', w: 44, bubble: said(q.id) }); } for (const k of others.keys()) if (!here.has(k)) others.delete(k); crowd.end();
    for (const m of s.mobs()) { let a = actors.get(m.id); const near = Math.hypot(m.x - p.x, m.z - p.z) < gfx.cur.mobs; if (!near || (m.dead && !a)) { if (a) { engine.scene.remove(a.mesh); actors.delete(m.id); } continue; } if (!a) { actors.set(m.id, a = new MobActor(m)); engine.scene.add(a.mesh); } const my = campus.grid.height(a.x, a.z) || 0; a.update(m, my, dt); if (m.dead) { if (a.fade <= 0) { engine.scene.remove(a.mesh); actors.delete(m.id); } continue; } const d = MONSTERS[m.kind], sel = p.target === m.id; blobs.add(a.x, my, a.z, 0.62 * d.scale); if (sel || m.hp < m.maxHp || d.boss || Math.hypot(m.x - p.x, m.z - p.z) < Math.min(14, gfx.cur.labels)) tags.push({ x: a.x, y: my + mobHeight(m.kind), z: a.z, name: `${(m.stun ?? 0) > s.now ? '💫 ' : ''}Lv.${d.lv} ${L(d.name)}`, color: d.lv > p.ch.lv + 5 ? '#ff9c9c' : '#ffffff', hp: m.hp / m.maxHp, w: d.boss ? 90 : 46, mark: sel }); if (sel) { ring.position.set(a.x, my + 0.05, a.z); ring.scale.setScalar(d.scale); } }
    blobs.end(); ring.visible = !!p.target && actors.has(p.target); ring.rotation.y = now * 2; const mm = mark.material as THREE.MeshBasicMaterial; if (mark.visible) { mm.opacity -= dt * 1.6; mark.scale.setScalar(1 + (1 - mm.opacity) * 0.8); if (mm.opacity <= 0) mark.visible = false; }
    if (burstR > 0) { burstR += dt * 10; burst.visible = burstR < 4; burst.position.set(p.x, y + 0.1, p.z); burst.scale.setScalar(burstR); (burst.material as THREE.MeshBasicMaterial).opacity = 1 - burstR / 4; if (burstR >= 4) burstR = 0; }
    engine.renderer.render(engine.scene, cam.cam); over.draw(cam.cam, tags, dt);
    slow -= dt; if (slow <= 0) { slow = 0.1; const n = nearNpc(); sound.calm = zoneAt(p.x, p.z).safe === true; hud.net(net ? net.status === 'online' ? 'on' : 'wait' : 'static', net ? net.status === 'online' ? t('net_on') : t(net.status === 'stopped' ? 'net_stop' : 'net_wait') : t('net_' + srv)); hud.update(bot.on, zoneAt(p.x, p.z), n ? `${t('talk')}${L(n.def.name)}` : null); map.draw(s, cam.heading, [...s.players()].map(q => ({ x: q.x, z: q.z, c: net?.party?.members.some(a => a.id === q.id) ? '#3ddc84' : '#6db7ff' }))); if (perf) { const i = engine.renderer.info; hud.perf.textContent = `${engine.fps} FPS · Ping ${net ? net.ping === null ? '–' : net.ping + ' ms' : '–'} · ${engine.frameMs.toFixed(1)} ms · ${i.render.calls} draws · ${(i.render.triangles / 1000).toFixed(0)}k tris · ${campus.loaded} chunks`; } }
  });
  if (import.meta.env.DEV) Object.assign(window, { SKP: { sound, gfx, bubbles, npcWin, net, others, s, bot, cam, campus, engine, setBot, go, actors } });
}
void boot();
