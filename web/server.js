'use strict';

/*
 * SleeveLiner Web — 轻量数据代理
 * ---------------------------------------------------------------
 * 只做三件事：
 *   1. 托管单文件前端 index.html
 *   2. 把「歌名 / 歌手 / 时长」等查询参数转发给音乐数据源
 *   3. 把封面图片转成同源地址，绕开浏览器 CORS / 防盗链
 *
 * 不接收、不缓存、不转发任何音频文件；所有接口只允许 GET。
 */

const http = require('node:http');
const https = require('node:https');
const zlib = require('node:zlib');
const tls = require('node:tls');
const fs = require('node:fs');
const path = require('node:path');

const VERSION = '0.2.6.1';
const PORT = Number(process.env.PORT || 8000);
const HOST = '0.0.0.0';
const UA = `SleeveLiner-Web/${VERSION} (+https://github.com/HBrOcean/SleeveLiner)`;
const INDEX_PATH = path.join(__dirname, 'index.html');
const INDEX_HTML = fs.readFileSync(INDEX_PATH);

const MAX_API_BODY = 1024;

/* ------------------------------------------------------------------ */
/* 通用 HTTP 抓取（零依赖，支持 gzip / br / 重定向 / 超时）            */
/* ------------------------------------------------------------------ */

const INSECURE_HOSTS = ['kugou.com'];   // 该域证书链异常，与 Python 版保持一致
const IMAGE_HOST_SUFFIXES = [
  'kugou.com',
  'music.126.net',
  'mzstatic.com',
  'archive.org'
];

function isInsecureHost(host) {
  return INSECURE_HOSTS.some((h) => host === h || host.endsWith('.' + h));
}

function isImageHost(host) {
  return IMAGE_HOST_SUFFIXES.some((h) => host === h || host.endsWith('.' + h));
}

const PROXY_URL = process.env.HTTPS_PROXY || process.env.https_proxy ||
  process.env.HTTP_PROXY || process.env.http_proxy || '';
const NO_PROXY = String(process.env.NO_PROXY || process.env.no_proxy || '')
  .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

function proxyFor(host) {
  if (!PROXY_URL) return null;
  const h = String(host || '').toLowerCase();
  if (NO_PROXY.some((x) => x === '*' || h === x || h.endsWith('.' + x))) return null;
  try {
    return new URL(PROXY_URL);
  } catch (e) {
    return null;
  }
}

function proxyAuth(proxy) {
  if (!proxy.username) return '';
  const user = decodeURIComponent(proxy.username);
  const pass = decodeURIComponent(proxy.password || '');
  return 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
}

function request(target, options = {}, redirectsLeft = 4) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(target);
    } catch (e) {
      return reject(new Error('invalid url'));
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return reject(new Error('unsupported protocol'));
    }

    const isHttps = url.protocol === 'https:';
    const timeout = options.timeout || 12000;
    const headers = Object.assign(
      {
        'User-Agent': UA,
        'Accept': '*/*',
        'Accept-Encoding': 'gzip, deflate, br'
      },
      options.headers || {}
    );

    const proxy = proxyFor(url.hostname);
    const handleResponse = (getReq) => (res) => {
      const status = res.statusCode || 0;
      const location = res.headers.location;
      if (location && [301, 302, 303, 307, 308].includes(status) && redirectsLeft > 0) {
        res.resume();
        let next;
        try {
          next = new URL(location, url);
        } catch (e) {
          return reject(new Error('bad redirect'));
        }
        if (options.imageOnly && !isImageHost(next.hostname)) {
          return reject(new Error('redirect blocked'));
        }
        return resolve(request(next.toString(), options, redirectsLeft - 1));
      }

      let stream = res;
      const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
      try {
        if (encoding === 'gzip') stream = res.pipe(zlib.createGunzip());
        else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
        else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());
      } catch (e) {
        return reject(e);
      }

      const chunks = [];
      let size = 0;
      const limit = options.maxBytes || 8 * 1024 * 1024;
      stream.on('data', (chunk) => {
        size += chunk.length;
        if (size > limit) {
          getReq().destroy(new Error('response too large'));
          return;
        }
        chunks.push(chunk);
      });
      stream.on('end', () =>
        resolve({ status, headers: res.headers, body: Buffer.concat(chunks) })
      );
      stream.on('error', reject);
      res.on('error', reject);
    };

    if (proxy && isHttps) {
      const port = url.port || 443;
      const connectHeaders = { Host: `${url.hostname}:${port}` };
      const auth = proxyAuth(proxy);
      if (auth) connectHeaders['Proxy-Authorization'] = auth;
      const connectReq = http.request(
        {
          host: proxy.hostname,
          port: Number(proxy.port) || 80,
          method: 'CONNECT',
          path: `${url.hostname}:${port}`,
          headers: connectHeaders,
          timeout
        }
      );
      connectReq.on('connect', (res, socket) => {
        if (res.statusCode !== 200) {
          socket.destroy();
          return reject(new Error('proxy CONNECT ' + res.statusCode));
        }
        const secure = tls.connect({
          socket,
          servername: url.hostname,
          rejectUnauthorized: !isInsecureHost(url.hostname)
        });
        secure.on('error', reject);
        const agent = new https.Agent({ keepAlive: false, maxSockets: 1 });
        agent.createConnection = () => secure;
        const req = https.request(
          {
            hostname: url.hostname,
            port,
            path: url.pathname + url.search,
            method: 'GET',
            headers,
            agent,
            timeout
          },
          handleResponse(() => req)
        );
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', reject);
        req.end();
      });
      connectReq.on('timeout', () => connectReq.destroy(new Error('proxy timeout')));
      connectReq.on('error', reject);
      connectReq.end();
      return;
    }

    if (proxy && !isHttps) {
      const req = http.request(
        {
          host: proxy.hostname,
          port: Number(proxy.port) || 80,
          method: 'GET',
          path: url.toString(),
          headers: Object.assign({}, headers, { Host: url.host }),
          timeout
        },
        handleResponse(() => req)
      );
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', reject);
      req.end();
      return;
    }

    const mod = isHttps ? https : http;
    const req = mod.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        path: url.pathname + url.search,
        method: 'GET',
        headers,
        timeout,
        rejectUnauthorized: !isInsecureHost(url.hostname)
      },
      handleResponse(() => req)
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

async function getText(url, options) {
  const r = await request(url, options);
  if (r.status >= 400) {
    const err = new Error('HTTP ' + r.status);
    err.status = r.status;
    throw err;
  }
  return r.body.toString('utf8');
}

async function getJSON(url, options) {
  const text = (await getText(url, options)).replace(/^\uFEFF/, '');
  return JSON.parse(text);
}

/* ------------------------------------------------------------------ */
/* 缓存 / 限速 / 熔断                                                  */
/* ------------------------------------------------------------------ */

const cache = new Map();
const CACHE_MAX = 400;
const imageCache = new Map();
const IMAGE_CACHE_MAX = 50;

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.exp < Date.now()) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value, ttl) {
  cache.set(key, { exp: Date.now() + ttl, value });
  if (cache.size > CACHE_MAX) {
    const now = Date.now();
    for (const [k, v] of cache) if (v.exp < now) cache.delete(k);
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }
}

function imageCacheGet(key) {
  const hit = imageCache.get(key);
  if (!hit) return null;
  if (hit.exp < Date.now()) {
    imageCache.delete(key);
    return null;
  }
  return hit.value;
}

function imageCacheSet(key, value) {
  imageCache.set(key, { exp: Date.now() + 24 * 3600 * 1000, value });
  while (imageCache.size > IMAGE_CACHE_MAX) imageCache.delete(imageCache.keys().next().value);
}

const gates = Object.create(null);
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
async function gate(name, gapMs) {
  const now = Date.now();
  const next = Math.max(now, gates[name] || 0);
  gates[name] = next + gapMs;
  if (next > now) await sleep(next - now);
}

const blockedUntil = Object.create(null);
function isBlocked(name) {
  return (blockedUntil[name] || 0) > Date.now();
}
function block(name, ms) {
  blockedUntil[name] = Date.now() + ms;
}

/* ------------------------------------------------------------------ */
/* 文本工具                                                            */
/* ------------------------------------------------------------------ */

function decodeEntities(input) {
  return String(input || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function cleanText(input) {
  return decodeEntities(input).replace(/\s+/g, ' ').trim();
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

/* ------------------------------------------------------------------ */
/* 酷狗                                                                */
/* ------------------------------------------------------------------ */

async function kugouSearch(artist, title) {
  if (isBlocked('kugou')) return [];
  const kw = encodeURIComponent(`${artist} ${title}`.trim());
  const url =
    'https://ioscdn.kugou.com/api/v3/search/song?format=json' +
    `&keyword=${kw}&page=1&pagesize=10&showtype=1`;
  await gate('kugou', 220);
  let data;
  try {
    data = await getJSON(url, {timeout: 7000});
  } catch (e) {
    console.error('[kugou]', e.message);
    return [];
  }
  if (!data || data.status !== 1) {
    console.error('[kugou] status', data && data.status);
    return [];
  }
  const list = (data.data && data.data.info) || [];
  return list
    .filter((s) => s && s.songname)
    .map((s) => {
      const union = ((s.trans_param || {}).union_cover || '').replace('{size}', '800');
      const cover = union
        ? '/api/image?src=kugou&url=' + encodeURIComponent(union.replace(/^http:/, 'https:'))
        : '';
      return {
        sourceKey: 'kugou',
        source: '酷狗',
        artist: cleanText(s.singername),
        title: cleanText(s.songname),
        album: cleanText(s.album_name),
        duration: round1(num(s.duration)),
        cover,
        id: String(s.hash || ''),
        accesskey: '',
        year: '',
        track: ''
      };
    });
}

async function kugouLyric(artist, title, duration) {
  if (isBlocked('kugou')) return null;
  const kw = encodeURIComponent(`${artist}-${title}`);
  const durMs = Math.round(num(duration) * 1000);
  const searchUrl =
    'https://lyrics.kugou.com/search?ver=1&man=yes&client=pc' +
    `&keyword=${kw}&duration=${durMs}`;
  await gate('kugou', 220);
  let data;
  try {
    data = await getJSON(searchUrl, {timeout: 7000});
  } catch (e) {
    return null;
  }
  const candidates = (data && data.candidates) || [];
  const wanted = candidates
    .filter((c) => {
      if (!c || !c.id || !c.accesskey) return false;
      const diff = Math.abs(num(c.duration) - num(duration) * 1000);
      return !duration || diff <= 2500;
    })
    .slice(0, 2);
  for (const c of wanted) {
    await gate('kugou', 220);
    try {
      const downUrl =
        'https://lyrics.kugou.com/download?ver=1&client=pc' +
        `&id=${encodeURIComponent(c.id)}&accesskey=${encodeURIComponent(c.accesskey)}` +
        '&fmt=lrc&charset=utf8';
      const payload = await getJSON(downUrl, {timeout: 7000});
      const content = payload && payload.content;
      if (content) {
        const text = Buffer.from(content, 'base64').toString('utf8').replace(/^\uFEFF/, '');
        if (text.trim()) return cleanLrc(text);
      }
    } catch (e) {
      /* 继续尝试下一个候选 */
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 网易云                                                              */
/* ------------------------------------------------------------------ */

const NETEASE_HEADERS = { Referer: 'https://music.163.com/' };

function neteaseRisk(data) {
  return data && (data.code === -462 || data.code === 405 || data.code === 403);
}

async function neteaseSearch(artist, title) {
  if (isBlocked('netease')) return [];
  const kw = encodeURIComponent(`${artist} ${title}`.trim());
  const url =
    'https://music.163.com/api/search/get/web?csrf_token=&type=1' +
    `&s=${kw}&offset=0&total=true&limit=20`;
  await gate('netease', 300);
  let data;
  try {
    data = await getJSON(url, { headers: NETEASE_HEADERS, timeout: 7000 });
  } catch (e) {
    console.error('[netease]', e.message);
    return [];
  }
  if (neteaseRisk(data)) {
    block('netease', 10 * 60 * 1000);
    return [];
  }
  const songs = (data && data.result && data.result.songs) || [];
  return songs
    .filter((s) => s && s.name)
    .map((s) => ({
      sourceKey: 'netease',
      source: '网易云',
      artist: cleanText((s.artists || []).map((a) => a.name).join(' / ')),
      title: cleanText(s.name),
      album: cleanText((s.album || {}).name),
      duration: round1(num(s.duration) / 1000),
      cover: '',
      id: String(s.id || ''),
      accesskey: '',
      year: '',
      track: ''
    }));
}

async function neteaseDetail(id) {
  if (!id || isBlocked('netease')) return null;
  const url = `https://music.163.com/api/song/detail?ids=[${encodeURIComponent(id)}]`;
  await gate('netease', 300);
  let data;
  try {
    data = await getJSON(url, { headers: NETEASE_HEADERS, timeout: 7000 });
  } catch (e) {
    return null;
  }
  if (neteaseRisk(data)) {
    block('netease', 10 * 60 * 1000);
    return null;
  }
  const s = ((data && data.songs) || [])[0];
  if (!s) return null;
  const album = s.album || {};
  const pic = String(album.picUrl || '').split('?')[0];
  let year = '';
  const pt = album.publishTime || s.publishTime;
  if (pt) {
    try {
      year = String(new Date(Number(pt)).getFullYear());
    } catch (e) {
      year = '';
    }
  }
  return {
    album: cleanText(album.name),
    year,
    track: String(s.no || ''),
    cover: pic
      ? '/api/image?src=netease&url=' + encodeURIComponent(pic + '?param=800y800')
      : ''
  };
}

async function neteaseLyric(id) {
  if (!id || isBlocked('netease')) return null;
  const url = `https://music.163.com/api/song/lyric?id=${encodeURIComponent(id)}&lv=1&kv=1&tv=-1`;
  await gate('netease', 300);
  let data;
  try {
    data = await getJSON(url, { headers: NETEASE_HEADERS, timeout: 7000 });
  } catch (e) {
    return null;
  }
  if (neteaseRisk(data)) {
    block('netease', 10 * 60 * 1000);
    return null;
  }
  const text = ((data && data.lrc && data.lrc.lyric) || '').trim();
  return text ? cleanLrc(text) : null;
}

/* ------------------------------------------------------------------ */
/* 酷我（仅歌词兜底；老接口返回 Python 字面量，不能 eval）              */
/* ------------------------------------------------------------------ */

function jsUnescape(value) {
  return value
    .replace(/\\(['"\\/])/g, '$1')
    .replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t');
}

function parseKuwoFields(objectText) {
  const fields = ['SONGNAME', 'ARTIST', 'DURATION', 'MUSICRID', 'ALBUM'];
  const out = {};
  for (const key of fields) {
    const re = new RegExp("'" + key + "':'(?:[^'\\\\]|\\\\.)*'", 'i');
    const m = objectText.match(re);
    if (!m) continue;
    const raw = m[0].slice(key.length + 4, -1);
    out[key] = jsUnescape(raw);
  }
  return out;
}

function parseKuwoList(text) {
  const anchor = text.indexOf("'abslist'");
  if (anchor < 0) return [];
  const open = text.indexOf('[', anchor);
  if (open < 0) return [];
  const items = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let quote = '';
  let escaped = false;
  for (let i = open + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) inString = false;
      continue;
    }
    if (ch === "'" || ch === '"') {
      inString = true;
      quote = ch;
      continue;
    }
    if (ch === '{') {
      depth += 1;
      if (depth === 1) start = i;
      continue;
    }
    if (ch === '}') {
      if (depth === 1 && start >= 0) {
        items.push(text.slice(start, i + 1));
        start = -1;
      }
      depth -= 1;
      if (depth < 0) break;
      continue;
    }
    if (ch === ']' && depth === 0) break;
  }
  return items.map(parseKuwoFields).filter((x) => x.SONGNAME && x.MUSICRID);
}

async function kuwoSearch(artist, title) {
  if (isBlocked('kuwo')) return [];
  const kw = encodeURIComponent(`${artist} ${title}`.trim());
  const url =
    'http://search.kuwo.cn/r.s?all=' + kw +
    '&ft=music&itemset=web_2013&client=kt&pn=0&rn=10&rformat=json&encoding=utf8';
  await gate('kuwo', 300);
  let text;
  try {
    text = await getText(url, {timeout: 7000});
  } catch (e) {
    console.error('[kuwo]', e.message);
    return [];
  }
  return parseKuwoList(text).slice(0, 10).map((x) => ({
    sourceKey: 'kuwo',
    source: '酷我',
    artist: cleanText(x.ARTIST),
    title: cleanText(x.SONGNAME),
    album: cleanText(x.ALBUM),
    duration: round1(num(x.DURATION)),
    cover: '',
    id: String(x.MUSICRID).replace(/^MUSIC_/, ''),
    accesskey: '',
    year: '',
    track: ''
  }));
}

async function kuwoLyric(id) {
  if (!id || isBlocked('kuwo')) return null;
  const url = `https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId=${encodeURIComponent(id)}`;
  await gate('kuwo', 300);
  let data;
  try {
    data = await getJSON(url, { headers: { Referer: 'https://m.kuwo.cn/' }, timeout: 7000 });
  } catch (e) {
    return null;
  }
  if (data && [301, 302, 403].includes(data.status || data.code)) {
    block('kuwo', 5 * 60 * 1000);
    return null;
  }
  const lines = ((data && data.data && data.data.lrclist) || [])
    .map((x) => {
      const t = num(x.time);
      const mm = Math.floor(t / 60);
      const ss = (t - mm * 60).toFixed(2).padStart(5, '0');
      return `[${String(mm).padStart(2, '0')}:${ss}]${x.lineLyric || ''}`;
    })
    .filter((line) => line.replace(/^\[[^\]]*\]/, '').trim());
  return lines.length ? cleanLrc(lines.join('\n')) : null;
}

/* ------------------------------------------------------------------ */
/* MusicBrainz / Cover Art Archive                                     */
/* ------------------------------------------------------------------ */

async function musicbrainzSearch(artist, title) {
  if (isBlocked('musicbrainz')) return [];
  const query = `artist:"${artist}" AND recording:"${title}"`;
  const url =
    'https://musicbrainz.org/ws/2/recording/?query=' + encodeURIComponent(query) +
    '&fmt=json&limit=5';
  await gate('musicbrainz', 1100);
  let data;
  try {
    data = await getJSON(url, {timeout: 8000});
  } catch (e) {
    if (e.status === 503) block('musicbrainz', 2 * 60 * 1000);
    return [];
  }
  const recordings = (data && data.recordings) || [];
  const items = [];
  for (const r of recordings) {
    const release = (r.releases || [])[0];
    if (!r.title) continue;
    items.push({
      sourceKey: 'musicbrainz',
      source: 'MusicBrainz',
      artist: cleanText((r['artist-credit'] || []).map((a) => a.name).join(' / ')),
      title: cleanText(r.title),
      album: release ? cleanText(release.title) : '',
      duration: round1(num(r.length) / 1000),
      cover: release && release.id
        ? '/api/image?src=mb&id=' + encodeURIComponent(release.id)
        : '',
      id: String(r.id || ''),
      accesskey: '',
      year: release && release.date ? String(release.date).slice(0, 4) : '',
      track: ''
    });
  }
  return items;
}

async function fetchImageBuffer(url) {
  const r = await request(url, {
    imageOnly: true,
    maxBytes: 10 * 1024 * 1024,
    timeout: 15000,
    headers: { Referer: 'https://music.163.com/' }
  });
  if (r.status >= 400) {
    const err = new Error('HTTP ' + r.status);
    err.status = r.status;
    throw err;
  }
  return r;
}

/* ------------------------------------------------------------------ */
/* LRC 清洗                                                            */
/* ------------------------------------------------------------------ */

function cleanLrc(input) {
  const drop = /^\s*\[(id|hash|sign|qq|by|total):/i;
  return String(input || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => !drop.test(line))
    .join('\n')
    .trim();
}

/* ------------------------------------------------------------------ */
/* 路由                                                                */
/* ------------------------------------------------------------------ */

function sendJSON(res, status, payload, cacheSeconds) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': cacheSeconds
      ? `public, max-age=${cacheSeconds}`
      : 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJSON(res, status, { ok: false, error: message });
}

async function apiSearch(params, res) {
  const artist = cleanText(params.get('artist'));
  const title = cleanText(params.get('title'));
  if (!title) return sendError(res, 400, 'title is required');
  const key = `search|${artist}|${title}`;
  const hit = cacheGet(key);
  if (hit) return sendJSON(res, 200, hit, 600);

  const [kugou, netease, kuwo] = await Promise.all([
    kugouSearch(artist, title).catch(() => []),
    neteaseSearch(artist, title).catch(() => []),
    kuwoSearch(artist, title).catch(() => [])
  ]);
  const payload = { ok: true, items: [...kugou, ...netease, ...kuwo] };
  cacheSet(key, payload, 10 * 60 * 1000);
  return sendJSON(res, 200, payload, 600);
}

async function apiLyric(params, res) {
  const source = String(params.get('source') || '');
  const id = String(params.get('id') || '');
  const artist = cleanText(params.get('artist'));
  const title = cleanText(params.get('title'));
  const duration = num(params.get('duration'));
  if (!['kugou', 'netease', 'kuwo'].includes(source)) {
    return sendError(res, 400, 'unsupported source');
  }
  const key = `lyric|${source}|${id}|${artist}|${title}|${duration}`;
  const hit = cacheGet(key);
  if (hit) return sendJSON(res, 200, hit, 3600);

  let lyrics = null;
  if (source === 'kugou') lyrics = await kugouLyric(artist, title, duration);
  else if (source === 'netease') lyrics = await neteaseLyric(id);
  else lyrics = await kuwoLyric(id);

  if (!lyrics) return sendError(res, 404, 'lyrics not found');
  const payload = { ok: true, source, lyrics };
  cacheSet(key, payload, 6 * 3600 * 1000);
  return sendJSON(res, 200, payload, 3600);
}

async function apiNeteaseDetail(params, res) {
  const id = String(params.get('id') || '');
  if (!id) return sendError(res, 400, 'id is required');
  const key = `nedetail|${id}`;
  const hit = cacheGet(key);
  if (hit) return sendJSON(res, 200, hit, 3600);
  const detail = await neteaseDetail(id);
  if (!detail) return sendError(res, 404, 'detail not found');
  const payload = { ok: true, ...detail };
  cacheSet(key, payload, 6 * 3600 * 1000);
  return sendJSON(res, 200, payload, 3600);
}

async function apiMusicBrainz(params, res) {
  const artist = cleanText(params.get('artist'));
  const title = cleanText(params.get('title'));
  if (!artist || !title) return sendError(res, 400, 'artist and title are required');
  const key = `mb|${artist}|${title}`;
  const hit = cacheGet(key);
  if (hit) return sendJSON(res, 200, hit, 3600);
  const items = await musicbrainzSearch(artist, title);
  const payload = { ok: true, items };
  cacheSet(key, payload, 6 * 3600 * 1000);
  return sendJSON(res, 200, payload, 3600);
}

async function apiImage(params, res) {
  const src = String(params.get('src') || '');
  let url = '';
  if (src === 'mb') {
    const id = String(params.get('id') || '');
    if (!/^[0-9a-f-]{20,40}$/i.test(id)) return sendError(res, 400, 'bad release id');
    url = `https://coverartarchive.org/release/${id}/front-500`;
  } else {
    url = String(params.get('url') || '');
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      return sendError(res, 400, 'bad url');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return sendError(res, 400, 'bad protocol');
    }
    if (!isImageHost(parsed.hostname)) return sendError(res, 400, 'host not allowed');
    if (parsed.protocol === 'http:') url = url.replace(/^http:/, 'https:');
  }

  const key = `image|${url}`;
  let hit = imageCacheGet(key);
  if (!hit) {
    try {
      const r = await fetchImageBuffer(url);
      const type = String(r.headers['content-type'] || '');
      if (type && !/^image\//i.test(type)) return sendError(res, 404, 'not an image');
      hit = { body: r.body, type: type || 'image/jpeg' };
      imageCacheSet(key, hit);
    } catch (e) {
      return sendError(res, e.status || 404, 'image fetch failed');
    }
  }
  res.writeHead(200, {
    'Content-Type': hit.type,
    'Content-Length': hit.body.length,
    'Cache-Control': 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(hit.body);
}

async function route(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end('method not allowed');
  }
  const bodyLength = Number(req.headers['content-length'] || 0);
  if (bodyLength > MAX_API_BODY) {
    res.writeHead(413);
    return res.end('payload too large');
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const params = url.searchParams;

  if (pathname === '/' || pathname === '/index.html') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': INDEX_HTML.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    });
    return res.end(req.method === 'HEAD' ? undefined : INDEX_HTML);
  }

  if (pathname === '/api/health') {
    return sendJSON(res, 200, {
      ok: true,
      version: VERSION,
      node: process.version,
      sources: ['kugou', 'netease', 'kuwo', 'musicbrainz', 'lrclib', 'itunes'],
      uploads: false
    });
  }

  if (pathname === '/api/search') return apiSearch(params, res);
  if (pathname === '/api/lyric') return apiLyric(params, res);
  if (pathname === '/api/netease/detail') return apiNeteaseDetail(params, res);
  if (pathname === '/api/musicbrainz') return apiMusicBrainz(params, res);
  if (pathname === '/api/image') return apiImage(params, res);

  if (pathname.startsWith('/api/')) return sendError(res, 404, 'not found');
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('not found');
}

const server = http.createServer((req, res) => {
  route(req, res).catch((err) => {
    console.error('[error]', req.method, req.url, err.message);
    if (!res.headersSent) sendError(res, 500, 'internal error');
    else res.end();
  });
});

server.listen(PORT, HOST, () => {
  console.log(`SleeveLiner Web ${VERSION} listening on http://${HOST}:${PORT}`);
});
