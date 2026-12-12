(function(){
'use strict';

/* ================================================================
   0. 基础工具
   ================================================================ */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const enc = new TextEncoder();
const dec = {
  utf8: new TextDecoder('utf-8'),
  latin1: new TextDecoder('windows-1252'),
  utf16le: new TextDecoder('utf-16le'),
  utf16be: new TextDecoder('utf-16be')
};
const AUDIO_EXTS = ['.mp3', '.flac', '.m4a', '.ogg', '.opus', '.oga'];
const WASM_B64 = 'AGFzbQEAAAABEAJgBH9/f38Bf2ADf39/AX8DAwIAAQcSAgZ2ZXJpZnkAAAVzY29yZQABCiQCDQAgACABcSACIANMcQsUACAAQQRsIAFBBGxqIAJB6Adtaws=';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => (
  {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]
));
const nowTime = () => new Date().toLocaleTimeString('zh-CN', {hour12:false});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uid = () => 't' + Math.random().toString(36).slice(2, 9);
const extOf = name => {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i).toLowerCase();
};
const baseName = name => name.replace(/\.[^.]+$/, '');
const fmtBytes = n => {
  if (!n) return '0 KB';
  if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
};
const fmtDur = s => {
  if (!s || !isFinite(s)) return '—';
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return m + ':' + String(sec).padStart(2, '0');
};
const ascii = s => {
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0xff;
  return a;
};
const u8 = s => enc.encode(String(s));
function concat(parts){
  const list = parts.filter(p => p && p.length);
  let n = 0;
  for (const p of list) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of list){ out.set(p, o); o += p.length; }
  return out;
}
function str4(b, o){ return String.fromCharCode(b[o], b[o+1], b[o+2], b[o+3]); }
function str3(b, o){ return String.fromCharCode(b[o], b[o+1], b[o+2]); }
function u32be(b, o){ return ((b[o] << 24) >>> 0) + (b[o+1] << 16) + (b[o+2] << 8) + b[o+3]; }
function u32le(b, o){ return b[o] + (b[o+1] << 8) + (b[o+2] << 16) + ((b[o+3] << 24) >>> 0); }
function syncsafe(b, o){
  return ((b[o] & 0x7f) << 21) | ((b[o+1] & 0x7f) << 14) | ((b[o+2] & 0x7f) << 7) | (b[o+3] & 0x7f);
}
function toSyncsafe(n){
  return new Uint8Array([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
}
function le32(n){ return new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]); }
function be32(n){ return new Uint8Array([(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]); }

function toast(msg){
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2800);
}

/* ================================================================
   1. 归一化 / 身份解析
   ================================================================ */
const ALIAS = {
  gem:'邓紫棋', gem邓紫棋:'邓紫棋', 邓紫棋:'邓紫棋', 鄧紫棋:'邓紫棋',
  jaychou:'周杰伦', 周杰伦:'周杰伦', 周杰倫:'周杰伦', jay:'周杰伦',
  easonchan:'陈奕迅', 陈奕迅:'陈奕迅', 陳奕迅:'陈奕迅',
  jolin:'蔡依林', jolintsai:'蔡依林', 蔡依林:'蔡依林',
  jjlin:'林俊杰', 林俊杰:'林俊杰', 林俊傑:'林俊杰', jj:'林俊杰',
  mayday:'五月天', 五月天:'五月天',
  张学友:'张学友', 張學友:'张学友', 刘德华:'刘德华', 劉德華:'刘德华',
  孙燕姿:'孙燕姿', 孫燕姿:'孙燕姿', 梁静茹:'梁静茹', 梁靜茹:'梁静茹',
  田馥甄:'田馥甄', 林宥嘉:'林宥嘉', 薛之谦:'薛之谦', 薛之謙:'薛之谦',
  李荣浩:'李荣浩', 李榮浩:'李荣浩', 华晨宇:'华晨宇', 華晨宇:'华晨宇',
  邓丽君:'邓丽君', 鄧麗君:'邓丽君', 张惠妹:'张惠妹', 張惠妹:'张惠妹',
  萧敬腾:'萧敬腾', 蕭敬騰:'萧敬腾', 罗志祥:'罗志祥', 羅志祥:'罗志祥',
  潘玮柏:'潘玮柏', 潘瑋柏:'潘玮柏', 苏打绿:'苏打绿', 蘇打綠:'苏打绿',
  吴青峰:'吴青峰', 吳青峰:'吴青峰', 陈绮贞:'陈绮贞', 陳綺貞:'陈绮贞',
  容祖儿:'容祖儿', 容祖兒:'容祖儿', 杨千嬅:'杨千嬅', 楊千嬅:'杨千嬅',
  郑秀文:'郑秀文', 鄭秀文:'郑秀文', 谭咏麟:'谭咏麟', 譚詠麟:'谭咏麟',
  张国荣:'张国荣', 張國榮:'张国荣', 梅艳芳:'梅艳芳', 梅艷芳:'梅艳芳',
  黄家驹:'黄家驹', 黃家駒:'黄家驹', 陈慧琳:'陈慧琳', 陳慧琳:'陈慧琳',
  杨丞琳:'杨丞琳', 楊丞琳:'杨丞琳'
};
const NOISE_RE = /(live|现场|演唱会|伴奏|纯音乐|钢琴版?|吉他版?|和声|童声|铃声|抖音|慢速|加速|原唱|cover|翻唱|翻自|feat\.?|ft\.?|remix|混音|dj版?|重制|remaster(ed)?|修复版?|hq|无损|320k|flac|高音质|高清|完整版|新版|旧版|正式版|纯享|重唱|试听|片段|剪辑|demo|acoustic|instrumental|karaoke|off\s*vocal)/i;

function normKey(s){
  return String(s || '').toLowerCase().replace(/[\s，。！？、（）()【】\[\]《》"'“”‘’\-—_—·.…,.:：;；/\\|!?~～&＆+*@#%^＊]/g, '');
}
function canonical(s){
  const k = normKey(s);
  return ALIAS[k] || k;
}
function coreNorm(s){
  if (!s) return '';
  let x = String(s).replace(/[（(【\[].*?[)）】\]]/g, '');
  x = x.replace(NOISE_RE, '');
  return normKey(x);
}
function namesOk(a, b){
  if (!a || !b) return false;
  if (canonical(a) === canonical(b)) return true;
  const ka = coreNorm(a), kb = coreNorm(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const short = ka.length <= kb.length ? ka : kb;
  const long = ka.length <= kb.length ? kb : ka;
  return short.length >= 2 && long.includes(short);
}
function hasNoise(s){ return NOISE_RE.test(String(s || '')); }
function primaryArtist(a){
  const s = String(a || '').trim();
  if (!s) return '';
  let first = s.split(/\s+(?:\/|、|;|feat\.?|ft\.?)\s+/i)[0].trim();
  // 中文多歌手常用无空格斜杠：周杰伦/费玉清；英文乐队 AC/DC 不受影响
  if (first === s && /[\u4e00-\u9fff]/.test(s) && s.includes('/')){
    first = s.split('/')[0].trim();
  }
  return first || s;
}
function cleanStem(stem){
  let s = String(stem).trim();
  for (let i = 0; i < 2; i++){
    s = s.replace(/^\s*\[[^\]]{1,15}\]\s*/, '')
         .replace(/^\s*\d{1,3}\s*[.\-_)]\s*/, '')
         .trim();
  }
  s = s.replace(/[-_\s]*(\[.*?\]|【.*?】|\(.*?\)|（.*?）)$/, '').trim();
  s = s.replace(/[-_\s]*(HQ|无损|320K|FLAC|高音质)$/i, '').trim();
  return s;
}
function parseFromFilename(name){
  const raw = String(name).replace(/\.[^.]+$/, '').trim();
  const stem = cleanStem(raw);
  for (const sep of [' - ', ' – ', ' — ', '-', '–', '—', '_']){
    if (stem.includes(sep)){
      const parts = stem.split(sep).map(x => x.trim()).filter(Boolean);
      if (parts.length === 2){
        const artist = parts[0].replace(/^\s*\d{1,3}\s+(?=\D)/, '').trim();
        return {artist, title: parts[1]};
      }
    }
  }
  const m = raw.match(/^(.+?)\s*[（(]\s*([^）)]{1,20}?)\s*[）)]$/);
  if (m && !/live|伴奏|remix|混音|cover|翻唱|版|hq|无损|flac|320|高清|完整/i.test(m[2])){
    return {artist: m[2].trim(), title: cleanStem(m[1])};
  }
  return null;
}
function identityOf(t){
  if (t.tags.artist || t.tags.title){
    return {artist: t.tags.artist, title: t.tags.title, album: t.tags.album || '', fromTags: true};
  }
  const p = parseFromFilename(t.name);
  if (p) return {artist: p.artist, title: p.title, album: '', fromTags: false};
  return {artist: '', title: cleanStem(t.name.replace(/\.[^.]+$/, '')), album: '', fromTags: false};
}
function altIdentity(track, idn){
  if (track.tags.artist || track.tags.title) return null;
  const p = parseFromFilename(track.name);
  if (!p || !p.artist || !p.title) return null;
  if (p.artist === p.title) return null;
  if (p.artist === idn.artist && p.title === idn.title){
    return {artist: p.title, title: p.artist, album: '', fromTags: false};
  }
  return null;
}

/* ================================================================
   2. 解析器：MP3 / FLAC / M4A / OGG
   ================================================================ */
function decodeUtf16(bytes, bom){
  let le = true;
  let b = bytes;
  if (bom && b.length >= 2){
    if (b[0] === 0xFE && b[1] === 0xFF){ le = false; b = b.subarray(2); }
    else if (b[0] === 0xFF && b[1] === 0xFE){ le = true; b = b.subarray(2); }
  }
  return (le ? dec.utf16le : dec.utf16be).decode(b).replace(/^\uFEFF/, '');
}
function decodeFrameText(payload){
  if (!payload || !payload.length) return '';
  const e = payload[0];
  const body = payload.subarray(1);
  let s = '';
  if (e === 0) s = dec.latin1.decode(body);
  else if (e === 1) s = decodeUtf16(body, true);
  else if (e === 2) s = dec.utf16be.decode(body);
  else s = dec.utf8.decode(body);
  return s.replace(/\0+/g, ' / ').replace(/(\s*\/\s*)+$/, '').trim();
}
function parseAPIC(d, v2){
  const e = d[0];
  let p = 1;
  let mime = 'image/jpeg';
  if (v2){
    mime = 'image/' + str3(d, p).toLowerCase();
    p += 3;
  } else {
    let end = p;
    while (end < d.length && d[end] !== 0) end++;
    mime = dec.latin1.decode(d.subarray(p, end)) || 'image/jpeg';
    p = end + 1;
  }
  p++;
  if (e === 1 || e === 2){
    while (p + 1 < d.length && !(d[p] === 0 && d[p+1] === 0)) p += 2;
    p += 2;
  } else {
    while (p < d.length && d[p] !== 0) p++;
    p++;
  }
  return {mime, data: d.subarray(p)};
}
function parseUSLT(d){
  const e = d[0];
  let p = 4;
  if (e === 1 || e === 2){
    while (p + 1 < d.length && !(d[p] === 0 && d[p+1] === 0)) p += 2;
    p += 2;
  } else {
    while (p < d.length && d[p] !== 0) p++;
    p++;
  }
  const body = d.subarray(p);
  if (e === 1) return decodeUtf16(body, true).replace(/\0+$/g, '');
  if (e === 2) return dec.utf16be.decode(body).replace(/\0+$/g, '');
  if (e === 3) return dec.utf8.decode(body).replace(/\0+$/g, '');
  return dec.latin1.decode(body).replace(/\0+$/g, '');
}
function parseMP3(buf){
  const out = {fields:{}, cover:null, lyrics:'', duration:0, tagEnd:0};
  if (buf.length < 10 || buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) return out;
  const ver = buf[3], flags = buf[5];
  const size = syncsafe(buf, 6);
  const end = Math.min(buf.length, 10 + size);
  out.tagEnd = Math.min(buf.length, 10 + size + ((flags & 0x10) ? 10 : 0));
  let p = 10;
  if (flags & 0x40){
    if (ver === 4) p = 10 + syncsafe(buf, 10);
    else p = 10 + u32be(buf, 10) + 4;
  }
  const handle = (id, d) => {
    if (id === 'TIT2' || id === 'TT2') out.fields.title = decodeFrameText(d);
    else if (id === 'TPE1' || id === 'TP1') out.fields.artist = decodeFrameText(d);
    else if (id === 'TALB' || id === 'TAL') out.fields.album = decodeFrameText(d);
    else if (id === 'TDRC' || id === 'TYER' || id === 'TYE') out.fields.year = decodeFrameText(d);
    else if (id === 'TRCK' || id === 'TRK') out.fields.track = decodeFrameText(d);
    else if (id === 'APIC' || id === 'PIC') out.cover = parseAPIC(d, id === 'PIC');
    else if (id === 'USLT' || id === 'ULT') out.lyrics = parseUSLT(d);
  };
  if (ver === 2){
    while (p + 6 <= end){
      const id = str3(buf, p);
      if (!/^[A-Z0-9]{3}$/.test(id)) break;
      const fs = (buf[p+3] << 16) | (buf[p+4] << 8) | buf[p+5];
      if (fs <= 0) break;
      handle(id, buf.subarray(p + 6, Math.min(p + 6 + fs, buf.length)));
      p += 6 + fs;
    }
  } else {
    while (p + 10 <= end){
      const id = str4(buf, p);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const fs = ver === 4 ? syncsafe(buf, p + 4) : u32be(buf, p + 4);
      if (fs <= 0) break;
      handle(id, buf.subarray(p + 10, Math.min(p + 10 + fs, buf.length)));
      p += 10 + fs;
    }
  }
  return out;
}
function parseVorbisComment(d){
  const map = {};
  let p = 0;
  if (d.length < 8) return map;
  const vlen = u32le(d, p); p += 4 + vlen;
  if (p + 4 > d.length) return map;
  const count = u32le(d, p); p += 4;
  for (let i = 0; i < count && p + 4 <= d.length; i++){
    const len = u32le(d, p); p += 4;
    if (p + len > d.length) break;
    const s = dec.utf8.decode(d.subarray(p, p + len));
    p += len;
    const eq = s.indexOf('=');
    if (eq > 0){
      const k = s.slice(0, eq).toUpperCase();
      const v = s.slice(eq + 1);
      if (!(k in map)) map[k] = v;
      else map[k] += ' / ' + v;
    }
  }
  return map;
}
function parseFlacPicture(d){
  let p = 0;
  if (d.length < 32) return null;
  p += 4;
  const ml = u32be(d, p); p += 4;
  const mime = dec.latin1.decode(d.subarray(p, p + ml)); p += ml;
  const dl = u32be(d, p); p += 4; p += dl;
  p += 16;
  const len = u32be(d, p); p += 4;
  if (p + len > d.length) return null;
  return {mime: mime || 'image/jpeg', data: d.subarray(p, p + len)};
}
function parseFLAC(buf){
  const out = {fields:{}, cover:null, lyrics:'', duration:0, tagEnd:0, blocks:[]};
  let base = 0;
  if (buf.length > 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33){
    base = 10 + syncsafe(buf, 6) + ((buf[5] & 0x10) ? 10 : 0);
  }
  if (buf.length < base + 8 || str4(buf, base) !== 'fLaC') return out;
  let p = base + 4, last = false;
  while (!last && p + 4 <= buf.length){
    const h = buf[p];
    const type = h & 0x7f;
    last = !!(h & 0x80);
    const len = (buf[p+1] << 16) | (buf[p+2] << 8) | buf[p+3];
    const d = buf.subarray(p + 4, Math.min(p + 4 + len, buf.length));
    out.blocks.push({type, data: d});
    if (type === 0 && d.length >= 18){
      const rate = (d[10] << 12) | (d[11] << 4) | (d[12] >>> 4);
      const total = ((d[13] & 0x0f) * 4294967296) +
                    ((d[14] << 24) >>> 0) + (d[15] << 16) + (d[16] << 8) + d[17];
      if (rate && total) out.duration = total / rate;
    } else if (type === 4){
      const map = parseVorbisComment(d);
      out.fields.title = map.TITLE || '';
      out.fields.artist = map.ARTIST || '';
      out.fields.album = map.ALBUM || '';
      out.fields.year = map.DATE || map.YEAR || '';
      out.fields.track = map.TRACKNUMBER || '';
      out.lyrics = map.LYRICS || map.UNSYNCEDLYRICS || '';
      if (map.METADATA_BLOCK_PICTURE && !out.cover){
        try{
          out.cover = parseFlacPicture(Uint8Array.from(atob(map.METADATA_BLOCK_PICTURE), c => c.charCodeAt(0)));
        }catch(e){}
      }
    } else if (type === 6 && !out.cover){
      out.cover = parseFlacPicture(d);
    }
    p += 4 + len;
  }
  out.tagEnd = p;
  return out;
}
function atoms(buf, start, end){
  const list = [];
  let p = start;
  while (p + 8 <= end){
    let size = u32be(buf, p);
    const type = str4(buf, p + 4);
    let header = 8;
    if (size === 1){
      size = u32be(buf, p + 8) * 4294967296 + u32be(buf, p + 12);
      header = 16;
    }
    if (size === 0) size = end - p;
    if (size < header) break;
    list.push({type, start: p, dataStart: p + header, end: Math.min(p + size, end)});
    p += size;
  }
  return list;
}
function parseM4A(buf){
  const out = {fields:{}, cover:null, lyrics:'', duration:0, tagEnd:0};
  const top = atoms(buf, 0, buf.length);
  const moov = top.find(a => a.type === 'moov');
  if (!moov) return out;
  const kids = atoms(buf, moov.dataStart, moov.end);
  const mvhd = kids.find(a => a.type === 'mvhd');
  if (mvhd){
    const v = buf[mvhd.dataStart];
    if (v === 0){
      const ts = u32be(buf, mvhd.dataStart + 12);
      const du = u32be(buf, mvhd.dataStart + 16);
      if (ts) out.duration = du / ts;
    } else if (v === 1){
      const ts = u32be(buf, mvhd.dataStart + 20);
      const du = u32be(buf, mvhd.dataStart + 24) * 4294967296 + u32be(buf, mvhd.dataStart + 28);
      if (ts) out.duration = du / ts;
    }
  }
  const udta = kids.find(a => a.type === 'udta');
  if (!udta) return out;
  const meta = atoms(buf, udta.dataStart, udta.end).find(a => a.type === 'meta');
  if (!meta) return out;
  const ilst = atoms(buf, meta.dataStart + 4, meta.end).find(a => a.type === 'ilst');
  if (!ilst) return out;
  for (const item of atoms(buf, ilst.dataStart, ilst.end)){
    const data = atoms(buf, item.dataStart, item.end).find(a => a.type === 'data');
    if (!data) continue;
    const payload = buf.subarray(data.dataStart + 8, data.end);
    if (item.type === '\u00A9nam') out.fields.title = dec.utf8.decode(payload).replace(/\0+$/g, '');
    else if (item.type === '\u00A9ART') out.fields.artist = dec.utf8.decode(payload).replace(/\0+$/g, '');
    else if (item.type === '\u00A9alb') out.fields.album = dec.utf8.decode(payload).replace(/\0+$/g, '');
    else if (item.type === '\u00A9day') out.fields.year = dec.utf8.decode(payload).replace(/\0+$/g, '');
    else if (item.type === 'trkn') out.fields.track = String((payload[2] << 8) | payload[3]);
    else if (item.type === '\u00A9lyr') out.lyrics = dec.utf8.decode(payload).replace(/\0+$/g, '');
    else if (item.type === 'covr'){
      const flag = u32be(buf, data.dataStart) & 0xffffff;
      out.cover = {mime: flag === 14 ? 'image/png' : 'image/jpeg', data: payload};
    }
  }
  return out;
}
function parseOGG(buf){
  const out = {fields:{}, cover:null, lyrics:'', duration:0, tagEnd:0};
  let p = 0;
  const packets = [];
  let cur = [];
  while (p + 27 <= buf.length && str4(buf, p) === 'OggS'){
    const segs = buf[p + 26];
    if (p + 27 + segs > buf.length) break;
    let q = p + 27 + segs;
    for (let i = 0; i < segs; i++){
      const s = buf[p + 27 + i];
      if (q + s > buf.length){ q = buf.length; break; }
      cur.push(buf.subarray(q, q + s));
      q += s;
      if (s < 255){
        packets.push(concat(cur));
        cur = [];
        if (packets.length >= 2) break;
      }
    }
    if (packets.length >= 2) break;
    p = q;
  }
  if (packets.length < 2) return out;
  const first = packets[0];
  let off = -1;
  if (first[0] === 1 && dec.latin1.decode(first.subarray(1, 7)) === 'vorbis') off = 7;
  else if (dec.latin1.decode(first.subarray(0, 8)) === 'OpusHead') off = 8;
  if (off < 0) return out;
  let c = packets[1];
  if (c[0] === 3 && dec.latin1.decode(c.subarray(1, 7)) === 'vorbis') c = c.subarray(7);
  else if (dec.latin1.decode(c.subarray(0, 8)) === 'OpusTags') c = c.subarray(8);
  else return out;
  const map = parseVorbisComment(c);
  out.fields.title = map.TITLE || '';
  out.fields.artist = map.ARTIST || '';
  out.fields.album = map.ALBUM || '';
  out.fields.year = map.DATE || map.YEAR || '';
  out.fields.track = map.TRACKNUMBER || '';
  out.lyrics = map.LYRICS || map.UNSYNCEDLYRICS || '';
  if (map.METADATA_BLOCK_PICTURE){
    try{
      out.cover = parseFlacPicture(Uint8Array.from(atob(map.METADATA_BLOCK_PICTURE), ch => ch.charCodeAt(0)));
    }catch(e){}
  }
  return out;
}
function parseByExt(ext, buf){
  if (ext === '.mp3') return parseMP3(buf);
  if (ext === '.flac') return parseFLAC(buf);
  if (ext === '.m4a') return parseM4A(buf);
  if (ext === '.ogg' || ext === '.opus' || ext === '.oga') return parseOGG(buf);
  return {fields:{}, cover:null, lyrics:'', duration:0, tagEnd:0};
}

/* ================================================================
   3. 写回：MP3 / FLAC
   ================================================================ */
function detectLang(text){
  if (/[\u3040-\u30ff]/.test(text)) return 'jpn';
  if (/[\uac00-\ud7af]/.test(text)) return 'kor';
  if (/[\u4e00-\u9fff]/.test(text)) return 'chi';
  return 'eng';
}
function cleanLrc(text){
  return String(text || '').split(/\r?\n/)
    .filter(l => !/^\s*\[(id|hash|sign|qq|by|total):/i.test(l))
    .join('\n').trim();
}
function normalizeLrcHeader(text, artist, title, album){
  const keep = cleanLrc(text).split('\n').filter(l => !/^\s*\[(ti|ar|al):/i.test(l));
  while (keep.length && !keep[0].trim()) keep.shift();
  const head = [];
  if (title) head.push('[ti:' + title + ']');
  if (artist) head.push('[ar:' + artist + ']');
  if (album) head.push('[al:' + album + ']');
  return head.concat(keep).join('\n').trim();
}
function lyricsForWrite(t){
  if (!t.lyrics) return '';
  return t.match
    ? normalizeLrcHeader(t.lyrics, t.match.candidate.artist, t.match.candidate.title, t.match.candidate.album)
    : cleanLrc(t.lyrics);
}
function buildID3(tags){
  const frames = [];
  const frame = (id, payload) => {
    frames.push(ascii(id), toSyncsafe(payload.length), new Uint8Array([0, 0]), payload);
  };
  const text = (id, val) => {
    if (val) frame(id, concat([new Uint8Array([3]), u8(val)]));
  };
  text('TIT2', tags.title);
  text('TPE1', tags.artist);
  text('TALB', tags.album);
  text('TDRC', tags.year);
  text('TRCK', tags.track);
  if (tags.cover && tags.cover.data && tags.cover.data.length){
    frame('APIC', concat([
      new Uint8Array([0]),
      ascii(tags.cover.mime || 'image/jpeg'),
      new Uint8Array([0, 3, 0]),
      tags.cover.data
    ]));
  }
  if (tags.lyrics){
    frame('USLT', concat([
      new Uint8Array([3]),
      ascii(detectLang(tags.lyrics)),
      new Uint8Array([0]),
      u8(tags.lyrics)
    ]));
  }
  const body = concat(frames);
  return concat([ascii('ID3'), new Uint8Array([4, 0, 0]), toSyncsafe(body.length), body]);
}
function writeMP3(track){
  const parsed = parseMP3(track.raw);
  let audio = track.raw.subarray(parsed.tagEnd);
  if (audio.length >= 128){
    const t = audio.subarray(audio.length - 128);
    if (t[0] === 0x54 && t[1] === 0x41 && t[2] === 0x47){
      audio = audio.subarray(0, audio.length - 128);
    }
  }
  const tag = buildID3({
    title: track.tags.title,
    artist: track.tags.artist,
    album: track.tags.album,
    year: track.tags.year,
    track: track.tags.track,
    lyrics: lyricsForWrite(track),
    cover: track.cover
  });
  return concat([tag, audio]);
}
function buildVorbisComment(track){
  const pairs = [];
  const add = (k, v) => { if (v) pairs.push(k + '=' + v); };
  add('TITLE', track.tags.title);
  add('ARTIST', track.tags.artist);
  add('ALBUM', track.tags.album);
  add('DATE', track.tags.year);
  add('TRACKNUMBER', track.tags.track);
  const lyr = lyricsForWrite(track);
  if (lyr){
    add('LYRICS', lyr);
    add('UNSYNCEDLYRICS', lyr);
  }
  const vendor = u8('SleeveLiner Web');
  const parts = [le32(vendor.length), vendor, le32(pairs.length)];
  for (const p of pairs){
    const b = u8(p);
    parts.push(le32(b.length), b);
  }
  return concat(parts);
}
function imageSize(data){
  try{
    if (data[0] === 0x89 && data[1] === 0x50){
      return {w: u32be(data, 16), h: u32be(data, 20), mime: 'image/png'};
    }
    if (data[0] === 0xFF && data[1] === 0xD8){
      let p = 2;
      while (p + 9 < data.length){
        if (data[p] !== 0xFF){ p++; continue; }
        const marker = data[p + 1];
        const len = (data[p + 2] << 8) | data[p + 3];
        if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2 || marker === 0xC3){
          const h = (data[p + 5] << 8) | data[p + 6];
          const w = (data[p + 7] << 8) | data[p + 8];
          return {w, h, mime: 'image/jpeg'};
        }
        p += 2 + len;
      }
    }
  }catch(e){}
  return {w: 0, h: 0, mime: 'image/jpeg'};
}
function buildPicture(cover){
  const info = imageSize(cover.data);
  const mime = u8(cover.mime || info.mime || 'image/jpeg');
  const data = cover.data;
  return concat([
    be32(3),
    be32(mime.length), mime,
    be32(0),
    be32(info.w), be32(info.h), be32(24), be32(0),
    be32(data.length), data
  ]);
}
function assembleFLAC(blocks, audio){
  const parts = [ascii('fLaC')];
  blocks.forEach((b, i) => {
    if (b.data.length > 0xffffff) throw new Error('元数据块过大');
    const head = new Uint8Array([
      ((i === blocks.length - 1 ? 0x80 : 0) | b.type),
      (b.data.length >> 16) & 255,
      (b.data.length >> 8) & 255,
      b.data.length & 255
    ]);
    parts.push(head, b.data);
  });
  if (audio && audio.length) parts.push(audio);
  return concat(parts);
}
function writeFLAC(track){
  const parsed = parseFLAC(track.raw);
  const blocks = parsed.blocks.filter(b => b.type !== 4 && b.type !== 6 && b.type !== 1);
  blocks.push({type: 4, data: buildVorbisComment(track)});
  if (track.cover && track.cover.data && track.cover.data.length){
    blocks.push({type: 6, data: buildPicture(track.cover)});
  }
  return assembleFLAC(blocks, track.raw.subarray(parsed.tagEnd));
}

/* ================================================================
   4. 三语实现：JS / JSFuck / WASM
   ================================================================ */
let jfVerify = null;
let wasmExports = null;
try{
  const module = new WebAssembly.Module(Uint8Array.from(atob(WASM_B64), c => c.charCodeAt(0)));
  wasmExports = new WebAssembly.Instance(module).exports;
}catch(e){ console.error('WASM init failed', e); }
try{
  const pure = document.getElementById('jsfuck-payload').textContent.trim();
  const fn = (0, eval)((0, eval)(pure));
  if (typeof fn === 'function') jfVerify = fn;
}catch(e){ console.error('JSFuck init failed', e); }

function verifyJS(titleOk, artistOk, diffMs, tolMs){
  return !!(titleOk && artistOk && diffMs <= tolMs);
}
function verifyAll(c){
  const t = c.titleOk ? 1 : 0;
  const a = c.artistOk ? 1 : 0;
  const d = Math.round(c.diffMs);
  const w = Math.round(c.tolMs);
  const js = verifyJS(!!t, !!a, d, w);
  let jf = 'N/A';
  try{ jf = jfVerify ? jfVerify(t, a, d, w) : 'N/A'; }catch(e){ jf = 'ERR'; }
  const wm = wasmExports ? wasmExports.verify(t, a, d, w) : -1;
  const wasm = wm === 1;
  const agree = jf !== 'N/A' && jf !== 'ERR' && wm !== -1 &&
                (jf === 'PASS') === js && wasm === js;
  const score = wasmExports ? wasmExports.score(t, a, d) : 0;
  return {js, jf, wasm, wm, agree, score};
}

/* ================================================================
   5. 网络层：缓存 / 去重 / 限速 / 精确查询
   ================================================================ */
const netCache = new Map();
const netInflight = new Map();
const imageCache = new Map();
const negCache = new Map();
const hostSlots = new Map();

function hostThrottle(host, gapMs){
  return async function(){
    const now = Date.now();
    const next = Math.max(now, hostSlots.get(host) || 0);
    hostSlots.set(host, next + gapMs);
    if (next > now) await sleep(next - now);
  };
}
const throttleLRCLIB = hostThrottle('lrclib.net', 220);
const throttleITunes = hostThrottle('itunes.apple.com', 900);

async function fetchJSON(url, opts){
  const timeout = (opts && opts.timeout) || 8000;
  const retries = opts && typeof opts.retries === 'number' ? opts.retries : 1;
  let last;
  for (let attempt = 0; attempt <= retries; attempt++){
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try{
      const r = await fetch(url, {signal: ctrl.signal, headers: {'Accept': 'application/json'}});
      if (!r.ok){
        const err = new Error('HTTP ' + r.status);
        err.status = r.status;
        err.retryable = r.status === 429 || r.status >= 500;
        throw err;
      }
      return await r.json();
    }catch(e){
      last = e;
      const retryable = e.name === 'AbortError' || e.retryable || e instanceof TypeError;
      if (!retryable || attempt >= retries) throw e;
      await sleep(500 + attempt * 500);
    }finally{
      clearTimeout(timer);
    }
  }
  throw last;
}
async function cachedJSON(url, opts){
  const ttl = (opts && opts.ttl) || 6 * 3600e3;
  const throttle = opts && opts.throttle;
  const key = 'j:' + url;
  const hit = netCache.get(key);
  if (hit){
    if (hit.exp > Date.now()) return {data: hit.value, cached: true};
    netCache.delete(key);
  }
  if (netInflight.has(key)) return netInflight.get(key);
  const task = (async () => {
    if (throttle) await throttle();
    const data = await fetchJSON(url);
    netCache.set(key, {exp: Date.now() + ttl, value: data});
    if (netCache.size > 60){
      const now = Date.now();
      for (const [k, v] of netCache) if (v.exp < now) netCache.delete(k);
      while (netCache.size > 60) netCache.delete(netCache.keys().next().value);
    }
    return {data, cached: false};
  })();
  netInflight.set(key, task);
  try{ return await task; }finally{ netInflight.delete(key); }
}
const lrclibCandidate = x => ({
  title: x.trackName || x.name || '',
  artist: x.artistName || '',
  album: x.albumName || '',
  duration: Number(x.duration) || 0,
  synced: x.syncedLyrics || '',
  plain: x.plainLyrics || ''
});
async function getLyricsExact(idn, durSec, logFn){
  if (!idn.title || !idn.artist || !durSec) return null;
  const p = new URLSearchParams({
    track_name: idn.title,
    artist_name: idn.artist,
    duration: String(Math.round(durSec))
  });
  if (idn.album) p.set('album_name', idn.album);
  const url = 'https://lrclib.net/api/get?' + p.toString();
  if ((negCache.get(url) || 0) > Date.now()) return null;
  try{
    const {data, cached} = await cachedJSON(url, {ttl: 6 * 3600e3, throttle: throttleLRCLIB});
    if (cached && logFn) logFn('LRCLIB 精确查询命中缓存');
    return lrclibCandidate(data);
  }catch(e){
    if (e.status === 404){
      negCache.set(url, Date.now() + 3600e3);
      if (negCache.size > 120) negCache.delete(negCache.keys().next().value);
    }
    throw e;
  }
}
async function searchLyrics(idn, logFn){
  const p = new URLSearchParams({track_name: idn.title});
  if (idn.artist) p.set('artist_name', idn.artist);
  const {data, cached} = await cachedJSON('https://lrclib.net/api/search?' + p.toString(),
    {ttl: 6 * 3600e3, throttle: throttleLRCLIB});
  if (cached && logFn) logFn('LRCLIB 搜索命中缓存');
  return (Array.isArray(data) ? data : [])
    .map(lrclibCandidate)
    .filter(x => x.title);
}
async function searchCovers(idn, logFn){
  const ar = primaryArtist(idn.artist);
  const term = [ar, idn.title].filter(Boolean).join(' ');
  if (!term) return [];
  const {data, cached} = await cachedJSON(
    'https://itunes.apple.com/search?term=' + encodeURIComponent(term) +
    '&entity=song&limit=8',
    {ttl: 6 * 3600e3, throttle: throttleITunes}
  );
  if (cached && logFn) logFn('iTunes 命中缓存');
  return (data.results || [])
    .map(x => ({
      title: x.trackName || '',
      artist: x.artistName || '',
      album: x.collectionName || '',
      duration: x.trackTimeMillis ? x.trackTimeMillis / 1000 : 0,
      year: (x.releaseDate || '').slice(0, 4),
      track: x.trackNumber ? String(x.trackNumber) : '',
      cover: (x.artworkUrl100 || '').replace('100x100bb', '600x600bb')
    }))
    .filter(x => x.title && x.cover);
}
async function fetchCoverBytes(url){
  if (imageCache.has(url)) return imageCache.get(url);
  const task = (async () => {
    const r = await fetch(url, {mode: 'cors'});
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const blob = await r.blob();
    return {mime: blob.type || 'image/jpeg', data: new Uint8Array(await blob.arrayBuffer())};
  })();
  imageCache.set(url, task);
  if (imageCache.size > 80) imageCache.delete(imageCache.keys().next().value);
  try{ return await task; }catch(e){ imageCache.delete(url); throw e; }
}

function pickBest(list, idn, dur, tolMs, strictSinger){
  let best = null, bestScore = -1e9;
  const qNoise = hasNoise(idn.title);
  for (const c of list){
    if (!namesOk(c.title, idn.title)) continue;
    const diff = (dur && c.duration) ? Math.abs(c.duration - dur) * 1000 : 0;
    if (dur && c.duration && diff > tolMs) continue;
    if (strictSinger && idn.artist && !namesOk(c.artist, idn.artist)) continue;
    let score = 0;
    if (normKey(c.title) === normKey(idn.title)) score += 4;
    if (idn.artist && normKey(c.artist) === normKey(idn.artist)) score += 4;
    if (c.synced) score += 0.6;
    if (!qNoise && hasNoise(c.title)) score -= 1.2;
    if (!strictSinger && idn.artist && !namesOk(c.artist, idn.artist)) score -= 0.8;
    score -= diff / 1000;
    if (score > bestScore){ bestScore = score; best = c; }
  }
  return best;
}
function pickStaged(list, idn, dur, tolMs, logFn){
  const strict = pickBest(list, idn, dur, tolMs, true);
  if (strict) return strict;
  logFn('严格匹配失败，改用「歌名 + 时长」重试');
  return pickBest(list, idn, dur, tolMs, false);
}
function evaluate(idn, durSec, cand, tolMs, strictArtist){
  const strict = strictArtist !== false;
  const titleOk = namesOk(cand.title, idn.title);
  const artistSkipped = !strict || !idn.artist;
  const artistOk = artistSkipped || namesOk(cand.artist, idn.artist);
  const durationSkipped = !durSec || !cand.duration;
  const diffMs = durationSkipped ? 0 : Math.abs(cand.duration - durSec) * 1000;
  const durationOk = durationSkipped || diffMs <= tolMs;
  return {
    titleOk, artistOk, artistSkipped, durationOk, durationSkipped,
    diffMs, tolMs, qTitle: idn.title, qArtist: idn.artist,
    pass: titleOk && artistOk && durationOk
  };
}

/* —— 歌词：/get 精确 → /search（主歌手）→ 纯歌名 —— */
async function resolveLyrics(track, idn, tolMs){
  const qArtist = primaryArtist(idn.artist);
  if (track.duration > 0 && qArtist){
    try{
      const c = await getLyricsExact({title: idn.title, artist: qArtist, album: idn.album},
        track.duration, m => log(track, m));
      if (c && namesOk(c.title, idn.title) &&
          (!c.duration || Math.abs(c.duration - track.duration) * 1000 <= tolMs)){
        log(track, 'LRCLIB 精确命中：' + c.artist + ' - ' + c.title +
          '（' + c.duration.toFixed(1) + 's）');
        return c;
      }
      log(track, 'LRCLIB 精确查询无匹配，回退到搜索');
    }catch(e){
      if (e.status !== 404) log(track, 'LRCLIB 精确查询失败：' + e.message, 'bad');
    }
  }
  const list = await searchLyrics({title: idn.title, artist: qArtist}, m => log(track, m));
  log(track, 'LRCLIB 搜索：' + list.length + ' 条歌词候选' +
    (qArtist && qArtist !== idn.artist ? '（主歌手：' + qArtist + '）' : ''));
  let cand = pickStaged(list, idn, track.duration, tolMs, m => log(track, m));
  if (!cand && idn.artist){
    log(track, '仍无命中，改用纯歌名重搜');
    const retry = await searchLyrics({title: idn.title, artist: ''}, m => log(track, m));
    log(track, 'LRCLIB 搜索：' + retry.length + ' 条纯歌名候选');
    cand = pickStaged(retry, idn, track.duration, tolMs, m => log(track, m));
  }
  return cand;
}
/* —— 封面：iTunes（与歌词并行） —— */
async function resolveCover(idn, durSec, tolMs, wantCover, logFn){
  let list = [];
  try{
    list = await searchCovers(idn, logFn);
    logFn('iTunes：' + list.length + ' 条封面候选');
  }catch(e){
    logFn('iTunes 请求失败：' + e.message, 'bad');
  }
  const cand = pickBest(list, idn, durSec, tolMs, false);
  if (!cand) return null;
  logFn('封面命中：' + cand.artist + ' - ' + cand.title);
  if (!wantCover) return {cand, bytes: null};
  try{
    const bytes = await fetchCoverBytes(cand.cover);
    logFn('封面已下载：' + Math.max(1, Math.round(bytes.data.length / 1024)) + ' KB');
    return {cand, bytes};
  }catch(e){
    logFn('封面下载失败：' + e.message, 'bad');
    return {cand, bytes: null};
  }
}

/* ================================================================
   6. 状态与渲染
   ================================================================ */
const state = {tracks: [], sel: null, tol: 5, force: false, busy: false};
function selected(){ return state.tracks.find(t => t.id === state.sel) || null; }
function log(track, msg, kind){
  track.log.push({t: nowTime(), msg, kind: kind || ''});
  if (track.log.length > 80) track.log.shift();
  if (state.sel === track.id) renderLog(track);
}
function renderLog(track){
  const el = $('#log');
  if (!el || !track) return;
  el.innerHTML = track.log.length
    ? track.log.map(l => '<div><span class="log-t">' + l.t + '</span>' +
        '<span class="' + (l.kind ? 'log-' + l.kind : '') + '">' + esc(l.msg) + '</span></div>').join('')
    : '<div class="log-idle">等待处理…</div>';
  el.scrollTop = el.scrollHeight;
}
function statusText(t){
  if (t.busy) return '处理中';
  if (t.status === 'done') return '已补全';
  if (t.status === 'fail') return '未通过';
  return '待处理';
}
function missingOf(t){
  const labels = {title:'歌名', artist:'歌手', album:'专辑', year:'年份', track:'音轨'};
  const miss = [];
  for (const k of ['title', 'artist', 'album', 'year', 'track']){
    if (!String(t.tags[k] || '').trim()) miss.push(labels[k]);
  }
  if (!t.cover) miss.push('封面');
  if (!t.lyrics) miss.push('歌词');
  return miss;
}
function fieldRow(key, label, val){
  const v = String(val || '');
  return '<label class="field-row' + (v ? '' : ' is-empty') + '" data-field="' + key + '">' +
    '<span class="field-label">' + label + '</span>' +
    '<input data-edit="' + key + '" value="' + esc(v) + '" placeholder="—" spellcheck="false" autocomplete="off">' +
    '<span class="field-flag">' + (v ? '' : '缺失') + '</span></label>';
}
function checksHtml(t){
  const m = t.match;
  if (!m) return '<div class="match-empty">尚未联网匹配。点击「联网补全」获取歌词与封面。</div>';
  const c = m.checks, v = m.verify, cand = m.candidate;
  const st = (ok, skip) => skip ? 'skip' : (ok ? 'ok' : 'bad');
  const mark = s => s === 'ok' ? '✓' : s === 'skip' ? '–' : '✕';
  const rows = [
    ['歌名', st(c.titleOk, false), (c.qTitle || '—') + ' ↔ ' + (cand.title || '—')],
    ['歌手', st(c.artistOk, c.artistSkipped), c.artistSkipped
      ? (c.qArtist ? '封面源按歌名 + 时长校验（歌手不强制）' : '未提供歌手，跳过')
      : ((c.qArtist || '—') + ' ↔ ' + (cand.artist || '—'))],
    ['时长', st(c.durationOk, c.durationSkipped), c.durationSkipped ? '时长不可读，跳过' :
      ('Δ ' + (c.diffMs / 1000).toFixed(1) + 's ≤ ±' + (c.tolMs / 1000).toFixed(0) + 's')]
  ];
  return '<div class="match ' + (c.pass ? 'pass' : 'reject') + '">' +
    '<div class="match-top"><span class="match-badge">' + (c.pass ? '三重校验通过' : '候选被拒绝') + '</span>' +
    '<span class="match-src">' + esc(m.source) + '</span></div>' +
    '<div class="match-title">' + esc(cand.artist || '未知歌手') + ' — ' + esc(cand.title || '未知歌名') + '</div>' +
    '<div class="match-sub">' + esc(cand.album || '无专辑信息') + ' · ' + (cand.duration ? fmtDur(cand.duration) : '时长未知') + '</div>' +
    rows.map(r => '<div class="check-row ' + r[1] + '"><span class="ck">' + mark(r[1]) + '</span>' +
      '<span class="check-name">' + r[0] + '</span><span class="check-detail">' + esc(r[2]) + '</span></div>').join('') +
    '<div class="tri-line">' +
      '<span class="tri-chip">JS <b>' + (v.js ? 'PASS' : 'FAIL') + '</b></span>' +
      '<span class="tri-chip">JSFuck <b>' + esc(v.jf) + '</b></span>' +
      '<span class="tri-chip">WASM <b>' + (v.wasm ? 1 : 0) + '</b></span>' +
      '<span class="tri-agree' + (v.agree ? '' : ' bad') + '">' + (v.agree ? '三语一致' : '结果不一致') + '</span>' +
      '<span class="tri-score">score ' + v.score + '</span>' +
    '</div></div>';
}
function renderDetail(){
  const t = selected();
  const el = $('#detail');
  if (!t){
    el.innerHTML = '<div class="detail-empty"><p class="muted">从左侧选择一个文件查看详情。</p></div>';
    return;
  }
  const canWrite = !t.demo && t.raw && (t.ext === '.mp3' || t.ext === '.flac');
  const enrichDisabled = t.demo || t.busy || state.busy;
  const lyr = t.match
    ? normalizeLrcHeader(t.lyrics, t.match.candidate.artist, t.match.candidate.title, t.match.candidate.album)
    : cleanLrc(t.lyrics);
  const miss = missingOf(t);
  el.innerHTML =
    '<div class="detail-head">' +
      '<div><p class="detail-kicker">' + t.ext.replace('.', '').toUpperCase() + ' · ' +
        fmtBytes(t.size) + ' · ' + fmtDur(t.duration) + (t.demo ? ' · 示例数据' : '') + '</p>' +
        '<h3 class="detail-name">' + esc(t.name) + '</h3></div>' +
      '<div class="detail-head-actions">' +
        '<button class="btn btn-small btn-solid" type="button" data-act="enrich"' + (enrichDisabled ? ' disabled' : '') + '>' +
          (t.demo ? '示例数据' : (t.busy ? '处理中…' : (state.busy ? '等待中' : '联网补全'))) + '</button>' +
        '<button class="icon-btn" type="button" data-act="remove" title="移除">✕</button>' +
      '</div>' +
    '</div>' +
    '<div class="detail-body">' +
      '<div class="cover-col">' +
        '<div class="cover-frame">' +
          '<div class="cover-ph"><span>NO COVER</span><small>等待补全</small></div>' +
          (t.cover ? '<img src="' + t.cover.url + '" alt="封面">' : '') +
        '</div>' +
        '<input type="file" id="coverInput" accept="image/*" hidden>' +
        '<button class="btn btn-tiny btn-ghost" type="button" data-act="pickCover">' +
          (t.cover ? '替换封面' : '上传封面') + '</button>' +
      '</div>' +
      '<div class="meta-col">' +
        '<div class="fields">' +
          fieldRow('title', '歌名', t.tags.title) +
          fieldRow('artist', '歌手', t.tags.artist) +
          fieldRow('album', '专辑', t.tags.album) +
          fieldRow('year', '年份', t.tags.year) +
          fieldRow('track', '音轨', t.tags.track) +
        '</div>' +
        '<div class="missing-line">缺失：' + (miss.length ? '<b>' + esc(miss.join(' / ')) + '</b>' : '无') + '</div>' +
        checksHtml(t) +
      '</div>' +
    '</div>' +
    '<div class="lyric-block">' +
      '<div class="block-head"><h4>歌词</h4><span class="muted">' +
        (lyr ? lyr.split('\n').length + ' 行' : '—') + '</span></div>' +
      '<pre class="lyric-pre">' + (lyr ? esc(lyr) : '暂无歌词') + '</pre>' +
    '</div>' +
    '<div class="log" id="log"></div>' +
    '<div class="actions">' +
      '<button class="btn btn-small btn-solid" type="button" data-act="export"' + (canWrite ? '' : ' disabled') + '>' +
        '导出补全文件</button>' +
      '<button class="btn btn-small btn-ghost" type="button" data-act="lrc"' + (lyr ? '' : ' disabled') + '>下载 .lrc</button>' +
      '<button class="btn btn-small btn-ghost" type="button" data-act="cover"' + (t.cover ? '' : ' disabled') + '>下载封面</button>' +
      '<span class="action-note">' +
        (t.demo ? '示例无真实音频' : (canWrite ? '原文件不会被修改' : '该容器浏览器版只读')) +
      '</span>' +
    '</div>';
  renderLog(t);
}
function renderFileList(){
  const el = $('#fileList');
  el.innerHTML = state.tracks.map(t =>
    '<div class="file-item' + (state.sel === t.id ? ' sel' : '') + '" data-id="' + t.id + '" role="button" tabindex="0">' +
      '<span class="thumb">' + (t.cover
        ? '<img src="' + t.cover.url + '" alt="">'
        : '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>') +
      '</span>' +
      '<span class="fi-main"><span class="fi-name">' + esc(t.name) + '</span>' +
        '<span class="fi-sub">' + t.ext.replace('.', '').toUpperCase() + ' · ' + fmtBytes(t.size) + ' · ' + statusText(t) + '</span></span>' +
      '<button class="file-x" type="button" data-remove="' + t.id + '" title="移除">✕</button>' +
    '</div>'
  ).join('');
}
function updateToolbar(){
  const has = state.tracks.length > 0;
  $('#workGrid').hidden = !has;
  $('#benchEmpty').hidden = has;
  $('#enrichAll').disabled = !has || state.busy;
  $('#clearAll').disabled = !has || state.busy;
  $('#fileCount').textContent = state.tracks.length + ' 个文件';
  $('#doneCount').textContent = state.tracks.filter(t => t.status === 'done').length + ' 已补全';
  $('#enrichAll').textContent = state.busy ? '处理中…' : '补全全部';
  const dz = $('#dropzone');
  dz.classList.toggle('compact', has);
  $('#dzTitle').textContent = has ? '继续拖入音频文件' : '拖入音频文件';
  $('#dzSub').innerHTML = has
    ? '或 <button class="link" type="button" id="dzPick">浏览本地文件</button> 添加更多'
    : '或 <button class="link" type="button" id="dzPick">浏览本地文件</button> · 支持多选';
}
function renderAll(){
  updateToolbar();
  renderFileList();
  renderDetail();
}

/* ================================================================
   7. 文件接入与补全
   ================================================================ */
function probeDuration(file){
  return new Promise(resolve => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = v => {
      if (done) return;
      done = true;
      URL.revokeObjectURL(url);
      resolve(v || 0);
    };
    audio.onloadedmetadata = () => finish(isFinite(audio.duration) ? audio.duration : 0);
    audio.onerror = () => finish(0);
    setTimeout(() => finish(0), 6000);
    audio.src = url;
  });
}
function applyParsed(track, parsed){
  track.tags = Object.assign({title:'', artist:'', album:'', year:'', track:''}, parsed.fields || {});
  if (parsed.cover && parsed.cover.data && parsed.cover.data.length){
    const mime = parsed.cover.mime || 'image/jpeg';
    track.cover = {
      mime,
      data: parsed.cover.data,
      url: URL.createObjectURL(new Blob([parsed.cover.data], {type: mime}))
    };
  }
  if (parsed.lyrics) track.lyrics = parsed.lyrics;
  if (parsed.duration) track.duration = parsed.duration;
}
async function addFiles(fileList){
  const files = Array.from(fileList || []).filter(f => AUDIO_EXTS.includes(extOf(f.name)));
  const skipped = Array.from(fileList || []).length - files.length;
  if (skipped > 0) toast('已跳过 ' + skipped + ' 个不支持的文件');
  for (const file of files){
    const ext = extOf(file.name);
    const track = {
      id: uid(), demo: false, file, name: file.name, ext, size: file.size, raw: null,
      duration: 0, tags: {title:'', artist:'', album:'', year:'', track:''},
      cover: null, lyrics: '', match: null, log: [], status: 'idle', busy: false
    };
    try{
      const raw = new Uint8Array(await file.arrayBuffer());
      track.raw = raw;
      const parsed = parseByExt(ext, raw);
      applyParsed(track, parsed);
      log(track, '已解析：' + ext.replace('.', '').toUpperCase() + ' · ' + fmtBytes(file.size));
      if (parsed.cover) log(track, '检测到内嵌封面');
      if (parsed.lyrics) log(track, '检测到内嵌歌词');
      const miss = missingOf(track);
      if (miss.length) log(track, '缺失：' + miss.join(' / '));
    }catch(e){
      track.status = 'fail';
      log(track, '解析失败：' + e.message, 'bad');
    }
    if (!track.duration){
      track.duration = await probeDuration(file).catch(() => 0);
    }
    state.tracks.push(track);
    if (!state.sel) state.sel = track.id;
  }
  renderAll();
}
function setCover(track, cover){
  if (track.cover && track.cover.url) URL.revokeObjectURL(track.cover.url);
  track.cover = {
    mime: cover.mime || 'image/jpeg',
    data: cover.data,
    url: URL.createObjectURL(new Blob([cover.data], {type: cover.mime || 'image/jpeg'}))
  };
}
async function setCoverFromFile(track, file){
  if (!file.type.startsWith('image/')){ toast('请选择图片文件'); return; }
  const data = new Uint8Array(await file.arrayBuffer());
  setCover(track, {mime: file.type, data});
  log(track, '已手动上传封面');
  renderAll();
}

async function enrichTrack(track){
  if (track.busy) return;
  if (track.demo){ toast('示例数据已预置结果，不发起联网请求'); return; }
  const started = performance.now();
  track.busy = true;
  track.status = 'busy';
  track.match = null;
  track.log = [];
  renderAll();

  let idn = identityOf(track);
  const tolMs = state.tol * 1000;
  log(track, '身份解析：' + (idn.artist || '未知歌手') + ' / ' + (idn.title || '未知歌名') +
    ' / ' + (track.duration ? track.duration.toFixed(1) + 's' : '时长不可读'));
  if (!idn.title){
    track.busy = false;
    track.status = 'fail';
    log(track, '✕ 无法解析歌名，请先在字段里手动填写', 'bad');
    log(track, '用时 ' + ((performance.now() - started) / 1000).toFixed(1) + 's');
    renderAll();
    return;
  }
  const missing = missingOf(track);
  if (!missing.length && !state.force){
    track.busy = false;
    track.status = 'done';
    log(track, '已具备完整标签 / 封面 / 歌词，跳过联网（勾选「覆盖已有」可重跑）', 'ok');
    log(track, '用时 ' + ((performance.now() - started) / 1000).toFixed(1) + 's');
    renderAll();
    return;
  }

  const wantCover = state.force || !track.cover;
  const wantLyric = state.force || !track.lyrics;
  const logFn = (m, kind) => log(track, m, kind);
  const alt = altIdentity(track, idn);

  const runRound = async qidn => {
    const [lyricCand, coverRes] = await Promise.all([
      resolveLyrics(track, qidn, tolMs).catch(e => {
        log(track, '歌词源失败：' + e.message, 'bad');
        return null;
      }),
      resolveCover(qidn, track.duration, tolMs, wantCover, logFn).catch(e => {
        log(track, '封面源失败：' + e.message, 'bad');
        return null;
      })
    ]);
    return {lyricCand, coverRes};
  };

  let round = await runRound(idn);
  let lyricCand = round.lyricCand;
  let coverRes = round.coverRes;
  let lyricChecks = lyricCand ? evaluate(idn, track.duration, lyricCand, tolMs, true) : null;
  let rawCoverCand = coverRes && coverRes.cand;
  let rawCoverChecks = rawCoverCand ? evaluate(idn, track.duration, rawCoverCand, tolMs, false) : null;

  // 当前解析没有任何通过校验的候选时，尝试反向解析（歌名 ↔ 歌手）
  if (alt && !(lyricChecks && lyricChecks.pass) && !(rawCoverChecks && rawCoverChecks.pass)){
    log(track, '当前解析未通过校验，尝试反向解析（歌名 ↔ 歌手）', 'bad');
    idn = alt;
    round = await runRound(idn);
    lyricCand = round.lyricCand;
    coverRes = round.coverRes;
    lyricChecks = lyricCand ? evaluate(idn, track.duration, lyricCand, tolMs, true) : null;
    rawCoverCand = coverRes && coverRes.cand;
    rawCoverChecks = rawCoverCand ? evaluate(idn, track.duration, rawCoverCand, tolMs, false) : null;
  }

  let coverResult = coverRes;
  if (lyricCand && lyricChecks.pass){
    const titleMismatch = coverResult && coverResult.cand &&
      !namesOk(coverResult.cand.title, lyricCand.title);
    const needArtist = !coverResult && lyricCand.artist &&
      (!idn.artist || !namesOk(idn.artist, lyricCand.artist));
    if (titleMismatch || needArtist){
      log(track, '按歌词候选重查封面：' + lyricCand.artist + ' - ' + lyricCand.title);
      try{
        coverResult = await resolveCover(
          {artist: lyricCand.artist, title: lyricCand.title},
          track.duration, tolMs, wantCover, logFn
        );
      }catch(e){
        log(track, '封面重查失败：' + e.message, 'bad');
      }
    }
  }

  const coverCand = coverResult && coverResult.cand;
  const coverBytes = coverResult && coverResult.bytes;
  const coverChecks = coverCand ? evaluate(idn, track.duration, coverCand, tolMs, false) : null;

  if (!lyricCand && !coverCand){
    track.busy = false;
    track.status = 'fail';
    log(track, '✕ 没有可用的匹配结果（网络受限或曲库无此歌）', 'bad');
    log(track, '用时 ' + ((performance.now() - started) / 1000).toFixed(1) + 's');
    renderAll();
    return;
  }

  let base = null, checks = null;
  if (lyricChecks && lyricChecks.pass){ base = lyricCand; checks = lyricChecks; }
  else if (coverChecks && coverChecks.pass){ base = coverCand; checks = coverChecks; }
  else { base = lyricCand || coverCand; checks = lyricChecks || coverChecks; }

  const usedLyrics = !!(lyricChecks && lyricChecks.pass);
  const usedCover = !!(coverChecks && coverChecks.pass);
  const source = [usedLyrics ? 'LRCLIB' : null, usedCover ? 'iTunes' : null]
    .filter(Boolean).join(' + ') || (base === lyricCand ? 'LRCLIB' : 'iTunes');
  const verify = verifyAll(checks);
  track.match = {candidate: base, idn, checks, verify, source, strictArtist: base === lyricCand};

  if (checks.pass){
    const added = [];
    const fill = (key, val) => {
      if (!String(track.tags[key] || '').trim() && val){
        track.tags[key] = String(val);
        added.push(key);
      }
    };
    fill('title', base.title);
    fill('artist', base.artist);
    fill('album', base.album);
    if (usedCover && coverCand){
      fill('year', coverCand.year);
      fill('track', coverCand.track);
    }
    if (added.length) log(track, '已补齐字段：' + added.join(' / '));
    if (usedLyrics && lyricCand && (lyricCand.synced || lyricCand.plain)){
      if (wantLyric){
        track.lyrics = lyricCand.synced || lyricCand.plain;
        log(track, '歌词已接收：' + track.lyrics.split('\n').length + ' 行', 'ok');
      } else {
        log(track, '已有歌词，保留原文件（勾选「覆盖已有」可替换）');
      }
    } else if (lyricCand && lyricChecks && !lyricChecks.pass){
      log(track, '歌词候选未通过校验，跳过');
    }
    if (usedCover && coverBytes){
      setCover(track, coverBytes);
      log(track, '封面已应用', 'ok');
    } else if (coverCand && coverChecks && !coverChecks.pass){
      log(track, '封面候选未通过校验，跳过');
    } else if (usedCover && coverCand && !wantCover){
      log(track, '已有封面，保留原图（勾选「覆盖已有」可替换）');
    }
    track.status = 'done';
    log(track, '✓ 三重校验通过 · JS / JSFuck / WASM ' + (verify.agree ? '一致' : '不一致'), 'ok');
  } else {
    track.status = 'fail';
    const why = [];
    if (!checks.titleOk) why.push('歌名不符');
    if (!checks.artistOk) why.push('歌手不符');
    if (!checks.durationOk) why.push('时长超出容差');
    log(track, '✕ 拒绝写入：' + why.join('、'), 'bad');
  }
  track.busy = false;
  log(track, '用时 ' + ((performance.now() - started) / 1000).toFixed(1) + 's');
  renderAll();
}
function removeTrack(id){
  if (state.busy){ toast('批量处理中，暂不能移除'); return; }
  const i = state.tracks.findIndex(t => t.id === id);
  if (i < 0) return;
  const t = state.tracks[i];
  if (t.cover && t.cover.url) URL.revokeObjectURL(t.cover.url);
  state.tracks.splice(i, 1);
  if (state.sel === id) state.sel = state.tracks.length ? state.tracks[Math.min(i, state.tracks.length - 1)].id : null;
  renderAll();
}
function clearAll(){
  for (const t of state.tracks){
    if (t.cover && t.cover.url) URL.revokeObjectURL(t.cover.url);
  }
  state.tracks = [];
  state.sel = null;
  renderAll();
}
function download(blob, name){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function exportTrack(t){
  if (t.demo || !t.raw){ toast('示例数据没有真实音频，无法导出'); return; }
  try{
    if (t.ext === '.mp3'){
      download(new Blob([writeMP3(t)], {type: 'audio/mpeg'}), baseName(t.name) + ' [SL].mp3');
      toast('已导出 MP3（ID3v2.4）');
    } else if (t.ext === '.flac'){
      download(new Blob([writeFLAC(t)], {type: 'audio/flac'}), baseName(t.name) + ' [SL].flac');
      toast('已导出 FLAC（VorbisComment + Picture）');
    } else {
      toast('浏览器版暂不支持写回该容器');
    }
  }catch(e){
    toast('导出失败：' + e.message);
  }
}

/* ================================================================
   8. 示例
   ================================================================ */
function scrollToBench(){
  const el = document.getElementById('workbench');
  if (el && typeof el.scrollIntoView === 'function'){
    el.scrollIntoView({behavior: 'smooth', block: 'start'});
  }
}
function demoCoverUrl(){
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">' +
    '<rect width="600" height="600" fill="#EFE7D6"/>' +
    '<circle cx="300" cy="322" r="178" fill="#171610"/>' +
    '<circle cx="300" cy="322" r="170" fill="none" stroke="#2A2820" stroke-width="1"/>' +
    '<circle cx="300" cy="322" r="140" fill="none" stroke="#2A2820" stroke-width="1"/>' +
    '<circle cx="300" cy="322" r="110" fill="none" stroke="#2A2820" stroke-width="1"/>' +
    '<circle cx="300" cy="322" r="58" fill="#C8451D"/>' +
    '<text x="300" y="316" text-anchor="middle" font-family="Georgia,serif" font-size="34" fill="#FBEFE4">茉莉花</text>' +
    '<text x="300" y="342" text-anchor="middle" font-family="monospace" font-size="10" letter-spacing="3" fill="#FBEFE4">JASMINE · 33⅓</text>' +
    '<text x="46" y="72" font-family="monospace" font-size="16" letter-spacing="3" fill="#171610">SL / DEMO</text>' +
    '<text x="46" y="552" font-family="monospace" font-size="12" letter-spacing="2" fill="#171610">SLEEVELINER WEB</text>' +
    '<text x="554" y="552" text-anchor="end" font-family="monospace" font-size="12" letter-spacing="2" fill="#171610">NO. 001</text>' +
  '</svg>';
  return URL.createObjectURL(new Blob([svg], {type: 'image/svg+xml'}));
}
const DEMO_LYRICS = [
  '[00:00.00]好一朵美丽的茉莉花',
  '[00:04.00]好一朵美丽的茉莉花',
  '[00:08.00]芬芳美丽满枝桠',
  '[00:12.00]又香又白人人夸',
  '[00:16.00]让我来将你摘下',
  '[00:20.00]送给别人家',
  '[00:24.00]茉莉花呀茉莉花'
].join('\n');
function loadDemo(){
  if (state.tracks.some(t => t.demo)){
    const t = state.tracks.find(x => x.demo);
    state.sel = t.id;
    renderAll();
    scrollToBench();
    return;
  }
  const t = {
    id: uid(), demo: true, file: null, name: '01 - 江苏民歌 - 茉莉花.mp3',
    ext: '.mp3', size: 8400000, raw: null, duration: 258,
    tags: {title:'茉莉花', artist:'江苏民歌', album:'中国民歌选', year:'2004', track:'1'},
    cover: null, lyrics: '', match: null, log: [], status: 'idle', busy: false
  };
  const idn = identityOf(t);
  const cand = {title:'茉莉花', artist:'江苏民歌', album:'中国民歌选', duration:258, source:'LRCLIB + iTunes'};
  const checks = evaluate(idn, t.duration, cand, state.tol * 1000, true);
  t.cover = {mime: 'image/svg+xml', data: null, url: demoCoverUrl()};
  t.lyrics = DEMO_LYRICS;
  t.match = {candidate: cand, idn, checks, verify: verifyAll(checks), source: 'LRCLIB + iTunes'};
  t.status = checks.pass ? 'done' : 'fail';
  t.log = [
    {t: nowTime(), msg: '读取 01 - 江苏民歌 - 茉莉花.mp3（示例）', kind: ''},
    {t: nowTime(), msg: '身份解析：江苏民歌 / 茉莉花 / 258.0s', kind: ''},
    {t: nowTime(), msg: 'LRCLIB 精确命中：江苏民歌 - 茉莉花（258.0s）', kind: ''},
    {t: nowTime(), msg: 'iTunes：8 条封面候选', kind: ''},
    {t: nowTime(), msg: '封面命中：江苏民歌 - 茉莉花', kind: ''},
    {t: nowTime(), msg: '✓ 三重校验通过 · JS / JSFuck / WASM 一致', kind: 'ok'}
  ];
  state.tracks.push(t);
  state.sel = t.id;
  renderAll();
  scrollToBench();
}

/* ================================================================
   9. 三语面板与代码视图
   ================================================================ */
const WAT_SRC = [
  '(module',
  '  ;; 三重校验：歌名 && 歌手 && 时长差 <= 容差',
  '  (func (export "verify")',
  '    (param $title i32) (param $artist i32) (param $diff i32) (param $tol i32)',
  '    (result i32)',
  '    local.get $title',
  '    local.get $artist',
  '    i32.and',
  '    local.get $diff',
  '    local.get $tol',
  '    i32.le_s',
  '    i32.and)',
  '',
  '  ;; 候选打分：命中歌名/歌手各 +4，再按时长差扣分',
  '  (func (export "score")',
  '    (param $title i32) (param $artist i32) (param $diff i32)',
  '    (result i32)',
  '    local.get $title',
  '    i32.const 4',
  '    i32.mul',
  '    local.get $artist',
  '    i32.const 4',
  '    i32.mul',
  '    i32.add',
  '    local.get $diff',
  '    i32.const 1000',
  '    i32.div_s',
  '    i32.sub)',
  ')'
].join('\n');
const JS_SRC = [
  'function verify(titleOk, artistOk, diffMs, tolMs) {',
  '  return titleOk && artistOk && diffMs <= tolMs ? "PASS" : "FAIL";',
  '}'
].join('\n');
const JSFUCK_SRC = document.getElementById('jsfuck-payload').textContent.trim();
const CODE = {js: JS_SRC, jsfuck: JSFUCK_SRC, wat: WAT_SRC};
let codeTab = 'js';

function hl(code, lang){
  const patterns = {
    js: /(\/\/[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(function|return|const|let|if|else|true|false)\b|(-?\b\d+\b)/g,
    wat: /(;;[^\n]*)|("(?:[^"\\]|\\.)*")|\b(module|func|param|result|local\.get|local\.set|export|i32\.const|i32\.mul|i32\.add|i32\.sub|i32\.div_s|i32\.le_s|i32\.and)\b|(\b\d+\b)/g
  };
  const re = patterns[lang];
  if (!re) return esc(code);
  let out = '', last = 0, m;
  while ((m = re.exec(code))){
    out += esc(code.slice(last, m.index));
    const cls = m[1] ? 'tok-c' : m[2] ? 'tok-s' : m[3] ? 'tok-k' : 'tok-n';
    out += '<span class="' + cls + '">' + esc(m[0]) + '</span>';
    last = m.index + m[0].length;
  }
  out += esc(code.slice(last));
  return out;
}
function renderCode(){
  const code = CODE[codeTab];
  const view = $('#codeView');
  view.classList.toggle('jsfuck', codeTab === 'jsfuck');
  view.innerHTML = codeTab === 'jsfuck' ? esc(code) : hl(code, codeTab);
  $('#codeMeta').textContent = code.length.toLocaleString('en-US') + ' 字符 · ' +
    (codeTab === 'jsfuck' ? '纯 JSFuck' : codeTab === 'wat' ? 'WebAssembly 文本' : '标准 JavaScript');
  const bad = Array.from(new Set(code.split(''))).filter(ch => '[]()!+'.indexOf(ch) < 0);
  const purity = $('#purityState');
  if (codeTab === 'jsfuck'){
    purity.textContent = bad.length === 0
      ? '通过 · 仅 ' + Array.from(new Set(code)).sort().join(' ')
      : '未通过 · 出现 ' + bad.length + ' 种额外字符';
    purity.style.color = bad.length === 0 ? '#9CC49F' : '#E39A8E';
  } else {
    purity.textContent = '不适用';
    purity.style.color = '';
  }
  $$('.code-tabs button[data-code]').forEach(b => b.classList.toggle('active', b.dataset.code === codeTab));
}
function updateGeek(){
  const t = $('#jfTitle').checked ? 1 : 0;
  const a = $('#jfArtist').checked ? 1 : 0;
  const d = Math.max(0, Number($('#jfDiff').value) || 0);
  const w = Math.max(0, Number($('#jfTol').value) || 0);
  const js = verifyJS(!!t, !!a, d, w) ? 'PASS' : 'FAIL';
  let jf = 'N/A';
  try{ jf = jfVerify ? jfVerify(t, a, d, w) : 'N/A'; }catch(e){ jf = 'ERR'; }
  const wm = wasmExports ? wasmExports.verify(t, a, d, w) : 'N/A';
  $('#outJS').textContent = js;
  $('#outJF').textContent = jf;
  $('#outWasm').textContent = String(wm);
  const ok = jf === js && ((wm === 1) ? 'PASS' : 'FAIL') === js;
  const eq = $('#triEq');
  eq.textContent = ok ? '三种实现结果一致。' : '结果不一致 —— 检查 JSFuck / WASM 初始化。';
  eq.classList.toggle('bad', !ok);
}

/* ================================================================
   10. 自检（?selftest=1）
   ================================================================ */
function makeStreamInfo(rate, samples){
  const d = new Uint8Array(34);
  d[0] = 0x10; d[1] = 0x00; d[2] = 0x10; d[3] = 0x00;
  d[10] = (rate >> 12) & 0xff;
  d[11] = (rate >> 4) & 0xff;
  d[12] = ((rate & 0x0f) << 4) | (1 << 1) | 0;
  d[13] = (15 << 4) | 0;
  d[14] = Math.floor(samples / 16777216) & 0xff;
  d[15] = (samples >> 16) & 0xff;
  d[16] = (samples >> 8) & 0xff;
  d[17] = samples & 0xff;
  return d;
}
function selfTest(){
  const results = [];
  const ok = (name, cond, detail) => results.push({name, pass: !!cond, detail: detail || ''});
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
  const audio = new Uint8Array(256);
  audio[0] = 0xff; audio[1] = 0xfb;
  try{
    const tag = buildID3({title:'晴天', artist:'周杰伦', album:'叶惠美', year:'2003', track:'3',
      lyrics:'[00:01.00]故事的小黄花', cover:{mime:'image/png', data:png}});
    const mp3 = concat([tag, audio]);
    const p = parseMP3(mp3);
    ok('MP3 标签解析', p.fields.title === '晴天' && p.fields.artist === '周杰伦' && p.fields.year === '2003');
    ok('MP3 封面解析', p.cover && p.cover.mime === 'image/png' && p.cover.data.length === png.length);
    ok('MP3 歌词解析', p.lyrics.includes('故事的小黄花'));
    ok('MP3 音频偏移', p.tagEnd === tag.length);
    const rewritten = writeMP3({raw:mp3, tags:{title:'晴天',artist:'周杰伦',album:'叶惠美',year:'2003',track:'3'},
      lyrics:'[00:01.00]故事的小黄花', cover:{mime:'image/png', data:png}});
    const p2 = parseMP3(rewritten);
    ok('MP3 重写往返', p2.fields.title === '晴天' && p2.lyrics.includes('故事的小黄花') && rewritten.length > tag.length);
  }catch(e){ ok('MP3 往返', false, e.message); }
  try{
    const blocks = [
      {type:0, data: makeStreamInfo(44100, 441000)},
      {type:4, data: buildVorbisComment({tags:{title:'茉莉花',artist:'江苏民歌',album:'中国民歌选',year:'2004',track:'1'},
        lyrics:'[00:00.00]好一朵美丽的茉莉花', cover:null})},
      {type:6, data: buildPicture({mime:'image/png', data:png})}
    ];
    const flac = assembleFLAC(blocks, new Uint8Array([0xff, 0xf8, 0, 0]));
    const p = parseFLAC(flac);
    ok('FLAC 标签解析', p.fields.title === '茉莉花' && p.fields.artist === '江苏民歌');
    ok('FLAC 时长解析', Math.abs(p.duration - 10) < 0.01, 'duration=' + p.duration);
    ok('FLAC 封面解析', p.cover && p.cover.mime === 'image/png');
    const rewritten = writeFLAC({raw:flac, tags:{title:'茉莉花',artist:'江苏民歌',album:'中国民歌选',year:'2004',track:'1'},
      lyrics:'[00:00.00]好一朵美丽的茉莉花', cover:{mime:'image/png', data:png}});
    const p2 = parseFLAC(rewritten);
    ok('FLAC 重写往返', p2.fields.title === '茉莉花' && p2.cover && p2.lyrics.includes('茉莉花'));
  }catch(e){ ok('FLAC 往返', false, e.message); }
  const fileCases = [
    ['周杰伦-晴天.mp3', '周杰伦', '晴天'], ['01 - 周杰伦 - 晴天.mp3', '周杰伦', '晴天'],
    ['01. 周杰伦 - 晴天.mp3', '周杰伦', '晴天'], ['[FLAC] 周杰伦 - 晴天.flac', '周杰伦', '晴天'],
    ['晴天(周杰伦).mp3', '周杰伦', '晴天'], ['Adele-Hello.mp3', 'Adele', 'Hello']
  ];
  let fnPass = true;
  for (const c of fileCases){
    const r = parseFromFilename(c[0]);
    if (!r || r.artist !== c[1] || r.title !== c[2]) fnPass = false;
  }
  ok('文件名解析（6 例）', fnPass);
  ok('数字开头歌名不误伤', parseFromFilename('7 Rings.mp3') === null);
  ok('版本括号不当作歌手', parseFromFilename('晴天(Live).mp3') === null);
  ok('匹配：噪声词忽略', namesOk('晴天 (Live)', '晴天'));
  ok('匹配：拒绝不同歌名', !namesOk('晴天', '七里香'));
  ok('优先同步歌词', (() => {
    const idn = {title:'晴天', artist:'周杰伦'};
    const list = [
      {title:'晴天', artist:'周杰伦', duration:270, plain:'x'},
      {title:'晴天', artist:'周杰伦', duration:270, synced:'[00:00]x'}
    ];
    const b = pickBest(list, idn, 270, 5000, true);
    return b && !!b.synced;
  })());
  ok('优先非 Live 版本', (() => {
    const idn = {title:'晴天', artist:'周杰伦'};
    const list = [
      {title:'晴天 (Live)', artist:'周杰伦', duration:270},
      {title:'晴天', artist:'周杰伦', duration:271}
    ];
    const b = pickBest(list, idn, 270, 5000, true);
    return b && b.title === '晴天';
  })());
  ok('简繁艺人归一', namesOk('周杰倫', '周杰伦') && namesOk('陳奕迅', '陈奕迅'));
  ok('主歌手拆分', primaryArtist('周杰伦 / 费玉清') === '周杰伦' && primaryArtist('周杰伦/费玉清') === '周杰伦' && primaryArtist('AC/DC') === 'AC/DC');
  ok('时长校验通过', evaluate({title:'晴天', artist:'周杰伦'}, 269, {title:'晴天', artist:'周杰伦', duration:270}, 5000).pass);
  ok('时长校验拒绝', !evaluate({title:'晴天', artist:'周杰伦'}, 269, {title:'晴天', artist:'周杰伦', duration:300}, 5000).pass);
  ok('WASM verify', !!wasmExports && wasmExports.verify(1, 1, 100, 5000) === 1 && wasmExports.verify(1, 1, 9000, 5000) === 0);
  ok('WASM score', !!wasmExports && wasmExports.score(1, 1, 1500) === 7);
  ok('JSFuck PASS', !!jfVerify && jfVerify(1, 1, 100, 5000) === 'PASS');
  ok('JSFuck FAIL', !!jfVerify && jfVerify(1, 0, 100, 5000) === 'FAIL');
  ok('JSFuck 字符集纯净', JSFUCK_SRC.length > 1000 && [...new Set(JSFUCK_SRC)].every(ch => '[]()!+'.includes(ch)));
  ok('三语结果一致', verifyAll({titleOk:true, artistOk:true, diffMs:1200, tolMs:5000}).agree);

  const pass = results.filter(r => r.pass).length;
  const el = document.getElementById('selftest');
  el.hidden = false;
  el.dataset.status = pass === results.length ? 'pass' : 'fail';
  el.innerHTML = '<h4>SELFTEST · ' + pass + ' PASS / ' + (results.length - pass) + ' FAIL</h4>' +
    results.map(r => '<div class="st-line ' + (r.pass ? 'st-pass' : 'st-fail') + '">' +
      (r.pass ? '✓' : '✗') + ' ' + esc(r.name) + (r.detail ? ' — ' + esc(r.detail) : '') + '</div>').join('');
  window.__SELFTEST__ = results;
}

/* ================================================================
   11. 事件与启动
   ================================================================ */
function bind(){
  const fileInput = $('#fileInput');
  const openPicker = () => fileInput.click();
  $('#heroPick').addEventListener('click', openPicker);
  $('#dzPick').addEventListener('click', e => { e.stopPropagation(); openPicker(); });
  $('#dropzone').addEventListener('click', openPicker);
  $('#demoBtn').addEventListener('click', loadDemo);
  $('#demoBtn2').addEventListener('click', loadDemo);
  fileInput.addEventListener('change', async e => {
    await addFiles(e.target.files);
    fileInput.value = '';
  });
  const dz = $('#dropzone');
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => {
    e.preventDefault();
    dz.classList.add('drag');
  }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => {
    e.preventDefault();
    if (ev === 'dragleave' && dz.contains(e.relatedTarget)) return;
    dz.classList.remove('drag');
  }));
  dz.addEventListener('drop', e => {
    if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => e.preventDefault());
  $('#clearAll').addEventListener('click', clearAll);
  $('#enrichAll').addEventListener('click', async () => {
    if (state.busy) return;
    state.busy = true;
    renderAll();
    const queue = state.tracks.filter(t => !t.demo);
    let cursor = 0;
    const worker = async () => {
      while (cursor < queue.length){
        const t = queue[cursor++];
        if (!t) break;
        await enrichTrack(t);
      }
    };
    try{
      await Promise.all(Array.from({length: Math.min(3, queue.length)}, worker));
    }finally{
      state.busy = false;
      renderAll();
    }
  });
  $('#forceInput').addEventListener('change', e => { state.force = e.target.checked; });
  $('#tolInput').addEventListener('change', e => {
    state.tol = Number(e.target.value) || 5;
    for (const t of state.tracks){
      if (t.match && !t.demo){
        t.match.checks = evaluate(t.match.idn, t.duration, t.match.candidate, state.tol * 1000,
          t.match.strictArtist !== false);
        t.match.verify = verifyAll(t.match.checks);
        t.status = t.match.checks.pass ? 'done' : 'fail';
      }
    }
    renderAll();
  });
  $('#fileList').addEventListener('click', e => {
    const rm = e.target.closest('[data-remove]');
    if (rm){ e.stopPropagation(); removeTrack(rm.dataset.remove); return; }
    const item = e.target.closest('[data-id]');
    if (item){ state.sel = item.dataset.id; renderAll(); }
  });
  $('#fileList').addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const item = e.target.closest('[data-id]');
    if (item){ e.preventDefault(); state.sel = item.dataset.id; renderAll(); }
  });
  $('#detail').addEventListener('input', e => {
    const key = e.target.dataset && e.target.dataset.edit;
    if (!key) return;
    const t = selected();
    if (!t) return;
    t.tags[key] = e.target.value;
    const row = e.target.closest('.field-row');
    const empty = !e.target.value.trim();
    row.classList.toggle('is-empty', empty);
    row.querySelector('.field-flag').textContent = empty ? '缺失' : '';
  });
  $('#detail').addEventListener('change', e => {
    if (e.target.id === 'coverInput'){
      const t = selected();
      const f = e.target.files && e.target.files[0];
      if (t && f) setCoverFromFile(t, f);
    }
  });
  $('#detail').addEventListener('click', async e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const t = selected();
    if (!t) return;
    const act = btn.dataset.act;
    if (act === 'enrich'){ if (!state.busy && !t.demo) await enrichTrack(t); }
    else if (act === 'remove'){ removeTrack(t.id); }
    else if (act === 'pickCover'){
      const input = $('#coverInput');
      if (input) input.click();
    }
    else if (act === 'export'){ exportTrack(t); }
    else if (act === 'lrc'){
      const lyr = t.match
        ? normalizeLrcHeader(t.lyrics, t.match.candidate.artist, t.match.candidate.title, t.match.candidate.album)
        : cleanLrc(t.lyrics);
      if (!lyr){ toast('还没有歌词'); return; }
      download(new Blob([lyr], {type: 'text/plain;charset=utf-8'}), baseName(t.name) + '.lrc');
      toast('已下载 .lrc（UTF-8）');
    }
    else if (act === 'cover'){
      if (!t.cover || !t.cover.data){ toast('示例封面不能下载'); return; }
      const ext = (t.cover.mime || '').includes('png') ? '.png' : '.jpg';
      download(new Blob([t.cover.data], {type: t.cover.mime || 'image/jpeg'}), baseName(t.name) + '_cover' + ext);
    }
  });
  ['jfTitle', 'jfArtist', 'jfDiff', 'jfTol'].forEach(id => {
    $('#' + id).addEventListener('input', updateGeek);
    $('#' + id).addEventListener('change', updateGeek);
  });
  $$('.code-tabs button[data-code]').forEach(b => {
    b.addEventListener('click', () => { codeTab = b.dataset.code; renderCode(); });
  });
  $('#copyCode').addEventListener('click', async () => {
    const text = CODE[codeTab];
    try{
      await navigator.clipboard.writeText(text);
      toast('已复制 ' + text.length.toLocaleString('en-US') + ' 字符');
    }catch(err){
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try{ document.execCommand('copy'); toast('已复制'); }
      catch(e2){ toast('复制失败，请手动选择'); }
      ta.remove();
    }
  });
  if ('IntersectionObserver' in window){
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, {threshold: 0.12});
    $$('.reveal').forEach(el => io.observe(el));
  } else {
    $$('.reveal').forEach(el => el.classList.add('in'));
  }
  setTimeout(() => $$('.reveal').forEach(el => el.classList.add('in')), 2600);
}

bind();
renderCode();
updateGeek();
renderAll();
if (new URLSearchParams(location.search).get('selftest') === '1'){
  setTimeout(selfTest, 120);
}
if (new URLSearchParams(location.search).get('debug') === '1'){
  window.__api = {enrichTrack, state, writeMP3, parseMP3, buildID3, evaluate, primaryArtist, namesOk, getLyricsExact, searchLyrics};
}
})();
