// Node 24. Solo lettura, nessun percorso o dato personale nel rapporto.
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const norm = v => (v ?? "").normalize("NFC").trim().toLowerCase();
const tag = s => norm(s.artist) && norm(s.title) && s.duration > 0
  ? JSON.stringify([norm(s.artist), norm(s.title), Math.round(s.duration)]) : "";
function index(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const k = key(row);
    if (k) map.set(k, map.has(k) ? null : row);
  }
  return map;
}

export function readLibrary(path, account) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec("PRAGMA query_only=ON; BEGIN");
    if (db.prepare("PRAGMA quick_check").get().quick_check !== "ok") throw Error("Integrità SQLite non confermata");
    const users = db.prepare("SELECT id,user_name FROM user").all()
      .filter(u => !account || norm(u.user_name) === norm(account));
    if (users.length !== 1) throw Error("Specificare un account presente e univoco");
    const user = users[0];
    const songs = db.prepare(`SELECT m.id,m.missing,m.title,m.artist,m.duration,m.mbz_recording_id mb,
      coalesce(a.play_count,0) plays,a.play_date last,coalesce(a.starred,0) liked
      FROM media_file m LEFT JOIN annotation a ON a.item_id=m.id AND a.user_id=? AND a.item_type='media_file'
      `).all(user.id);
    const lists = new Map();
    for (const row of db.prepare(`SELECT p.id,p.name,t.media_file_id track FROM playlist p
      LEFT JOIN playlist_tracks t ON t.playlist_id=p.id WHERE p.owner_id=? ORDER BY p.id,t.id`).iterate(user.id)) {
      if (!lists.has(row.id)) lists.set(row.id,{name:row.name, tracks:[]});
      if (row.track != null) lists.get(row.id).tracks.push(row.track);
    }
    return { user:norm(user.user_name), songs, lists:[...lists.values()] };
  } finally { db.close(); }
}

export function summary(data) {
  return { brani:data.songs.length, segnalatiMancanti:data.songs.filter(s=>s.missing).length, playlist:data.lists.length, preferiti:data.songs.filter(s=>s.liked).length,
    ascolti:data.songs.reduce((n,s)=>n+s.plays,0) };
}

export function compare(pc,nas) {
  if (pc.user !== nas.user) throw Error("Account diversi");
  const srcMB=index(pc.songs,s=>norm(s.mb)), dstMB=index(nas.songs,s=>norm(s.mb));
  const srcTags=index(pc.songs,tag), dstTags=index(nas.songs,tag);
  const links=new Map(), reserved=new Set();
  const diff={ indisponibiliNAS:0, mancanti:0, ambigui:0, preferiti:0, conteggi:0, date:0, playlist:0 };
  // Prima gli ID certi, poi i tag univoci. Mai assegnare due sorgenti allo stesso brano.
  for (const s of pc.songs) {
    const k=norm(s.mb);
    if (srcMB.get(k)===s && dstMB.get(k)) {
      const t=dstMB.get(k);
      links.set(s.id,t); reserved.add(t.id);
    }
  }
  for (const s of pc.songs) {
    let t=links.get(s.id);
    if (!t) {
      const k=tag(s);
      t=dstTags.get(k);
      if (k && t===undefined && !dstMB.has(norm(s.mb))) { diff.mancanti++; continue; }
      if (!t || srcTags.get(k)!==s || reserved.has(t.id) || (norm(s.mb) && norm(t.mb) && norm(s.mb)!==norm(t.mb))) {
        diff.ambigui++; continue;
      }
      links.set(s.id,t); reserved.add(t.id);
    }
    if (t.missing) diff.indisponibiliNAS++;
    if (!!s.liked!==!!t.liked) diff.preferiti++;
    if (s.plays!==t.plays) diff.conteggi++;
    if ((s.plays || t.plays) && s.last!==t.last) diff.date++;
  }
  const key=p=>norm(p.name), left=index(pc.lists,key), right=index(nas.lists,key);
  let paired=0;
  for (const p of pc.lists) {
    const q=right.get(key(p));
    if (!q || !left.get(key(p))) { diff.playlist++; continue; }
    paired++;
    if (p.tracks.length!==q.tracks.length || p.tracks.some((id,i)=>links.get(id)?.id!==q.tracks[i])) diff.playlist++;
  }
  return { abbinati:links.size, differenze:diff, nasNonAbbinati:nas.songs.length-links.size, playlistNasNonAbbinate:nas.lists.length-paired };
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [, , source,target,account]=process.argv;
    if (!source) throw Error("Uso: node verifica-nas.mjs PC.db [NAS.db|-] [utente]");
    const pc=readLibrary(source,account);
    console.log("PC",summary(pc));
    if (target && target!=="-") {
      const nas=readLibrary(target,account || pc.user);
      const result=compare(pc,nas);
      console.log("NAS",summary(nas),result);
      if (!pc.songs.length || Object.values(result.differenze).some(Boolean)) process.exitCode=2;
    } else console.log("Solo inventario. Confronto NAS non eseguito.");
  } catch (e) { console.error(e.message); process.exitCode=1; }
}
