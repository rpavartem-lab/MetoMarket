const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

let token = process.env.BOT_TOKEN || '';
if (!token) {
  try {
    const envContent = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    const match = envContent.match(/BOT_TOKEN=(.+)/);
    if (match) token = match[1].trim();
  } catch (e) {
    console.warn("Could not read .env file.");
  }
}

if (!token) {
  token = '8952081495:AAEU59RuOk5EWWvYzkDhkT-oWbCcyGkDgA0'; 
}
const api = `https://api.telegram.org/bot${token}`;

let tunnelUrl = null;
if (process.env.RAILWAY_STATIC_URL) {
  tunnelUrl = `https://${process.env.RAILWAY_STATIC_URL}`;
} else if (process.env.PUBLIC_URL) {
  tunnelUrl = process.env.PUBLIC_URL;
}
let offset = 0;
let isPollingStarted = false;

let REAL_LOTS = [];
let lastMtime = 0;

function getRealLots() {
  try {
    const realDataPath = path.join(__dirname, 'real_data.js');
    if (fs.existsSync(realDataPath)) {
      const stat = fs.statSync(realDataPath);
      if (stat.mtimeMs !== lastMtime) {
        const content = fs.readFileSync(realDataPath, 'utf8');
        const startIndex = content.indexOf('[');
        const endIndex = content.lastIndexOf(']') + 1;
        if (startIndex !== -1 && endIndex !== -1) {
          const jsonStr = content.substring(startIndex, endIndex);
          const rawLots = JSON.parse(jsonStr);

          REAL_LOTS = rawLots.map((lot, idx) => {
            const isStars = (idx % 2 === 0);

            if (isStars) {

              let starsPrice = lot.priceStars || lot.price;
              if (!starsPrice || lot.currency === 'ton') {
                const tonPrice = lot.priceTon || lot.price || 5;
                starsPrice = Math.round(tonPrice * 119);
              }
              return {
                ...lot,
                currency: 'stars',
                priceStars: starsPrice,
                price: starsPrice,
                priceTon: lot.priceTon || Math.round((starsPrice / 119) * 100) / 100
              };
            } else {

              let tonPrice = lot.priceTon || lot.price;
              if (!tonPrice || lot.currency === 'stars') {
                const starsPrice = lot.priceStars || lot.price || 500;
                tonPrice = Math.round((starsPrice / 119) * 100) / 100;
              }
              return {
                ...lot,
                currency: 'ton',
                priceTon: tonPrice,
                price: tonPrice,
                priceStars: lot.priceStars || Math.round(tonPrice * 119)
              };
            }
          });

          lastMtime = stat.mtimeMs;
          console.log(`[Server] Loaded/Reloaded ${REAL_LOTS.length} real lots from real_data.js (50/50 TON/Stars split applied)`);
        }
      }
    }
  } catch (e) {
    console.error('[Server] Failed to load/reload real_data.js:', e.message);
  }
  return REAL_LOTS;
}

getRealLots();

function runDataParser() {

  let hasSession = process.env.SESSION_STRING || '';
  if (!hasSession) {
    try {
      const envContent = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
      if (envContent.includes('SESSION_STRING=')) hasSession = true;
    } catch (e) {}
  }

  if (!hasSession) {
    console.warn('[Parser] SESSION_STRING not found. Skipping automatic parser run.');
    return;
  }

  console.log('[Parser] Starting fetch_real_tg_market.py in background...');
  const { exec } = require('child_process');

  const pythonCmd = fs.existsSync(path.join(__dirname, '.venv/bin/python'))
    ? path.join(__dirname, '.venv/bin/python')
    : 'python';

  exec(`"${pythonCmd}" -u fetch_real_tg_market.py`, (err, stdout, stderr) => {
    if (err) {
      console.error('[Parser Error] fetch_real_tg_market.py failed:', err.message);
      return;
    }
    console.log('[Parser] fetch_real_tg_market.py finished. Running merge...');

    exec('node merge_real_data.js', (mergeErr, mergeStdout, mergeStderr) => {
      if (mergeErr) {
        console.error('[Parser Error] merge_real_data.js failed:', mergeErr.message);
        return;
      }
      console.log('[Parser] merge_real_data.js finished. Data updated successfully.');
    });
  });
}

setTimeout(runDataParser, 15000);
setInterval(runDataParser, 4 * 60 * 60 * 1000);

async function fetchFragmentCollections(query = '', filter = 'sale') {
  const params = new URLSearchParams({ type: 'gifts', filter });
  if (query) params.set('query', query);
  const url = `https://fragment.com/gifts?${params}`;

  try {
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      }
    });
    const html = await r.text();

    const collections = [];
    const re = /href="\/gifts\/([^"]+)"[^>]*data-keywords="([^"]+)"[^>]*>[\s\S]*?<img src="([^"]+)"[\s\S]*?<div class="tm-main-filters-name">([^<]+)<\/div>[\s\S]*?<div class="tm-main-filters-count">([^<]+)<\/div>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const slug = m[1];
      const name = m[4].trim();
      const count = m[5].trim().replace(/,/g, '');
      const thumb = `https://fragment.com/file/gifts/${slug}/thumb.webp`;

      // Filter by query if present
      if (query && !name.toLowerCase().includes(query.toLowerCase()) && !slug.includes(query.toLowerCase())) continue;

      collections.push({ slug, name, count: parseInt(count) || 0, thumb, fragmentUrl: `https://fragment.com/gifts/${slug}?filter=sale` });
    }

    // Also try to parse total count from "All Collections" item
    const totalMatch = html.match(/All Collections[\s\S]*?<div class="tm-main-filters-count">([\d,]+)<\/div>/);
    const total = totalMatch ? totalMatch[1].replace(/,/g, '') : '0';

    return { ok: true, collections, total: parseInt(total) || 0, query, filter };
  } catch (e) {
    console.error('[Fragment API]', e.message);
    return { ok: false, error: e.message, collections: [], total: 0 };
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    res.end();
    return;
  }

  if (url.pathname === '/api/lots') {
    const limit = parseInt(url.searchParams.get('limit')) || 600;
    const allLots = getRealLots();
    const items = allLots.slice(0, Math.min(allLots.length, limit));
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
    res.end(JSON.stringify({ ok: true, items }));
    return;
  }

  if (url.pathname === '/api/fragment') {
    const query = url.searchParams.get('query') || '';
    const filter = url.searchParams.get('filter') || 'sale';
    console.log(`[Fragment API] Fetching collections: query="${query}" filter="${filter}"`);
    const data = await fetchFragmentCollections(query, filter);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
    res.end(JSON.stringify(data));
    return;
  }

  if (url.pathname === '/api/verify-gift') {
    const userId = url.searchParams.get('user_id');
    if (!userId) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
      res.end(JSON.stringify({ ok: false, error: 'Missing user_id parameter' }));
      return;
    }

    console.log(`[Verifier] Verifying gift for user_id=${userId}...`);

    const { exec } = require('child_process');
    exec(`python verify_gift.py --check ${userId}`, (error, stdout, stderr) => {
      if (error) {
        console.error(`[Verifier error] ${error.message}`);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify({ ok: false, error: error.message }));
        return;
      }

      const output = stdout.trim();
      console.log(`[Verifier output] ${output}`);

      if (output.includes('SUCCESS')) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify({ ok: true }));
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify({ ok: false, error: output }));
      }
    });
    return;
  }

  if (url.pathname === '/api/order' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body);
        const { username, method, total, items } = payload;

        const messageText = `🛒 *Новый заказ!* 🛒\n\n` +
                            `Покупатель: ${username}\n` +
                            `Способ оплаты: *${method}*\n` +
                            `Итого: *${total}*\n\n` +
                            `📦 Товары:\n${items}\n\n` +
                            `_Ожидает обработки_`;

        const ADMIN_CHAT_ID = 1816081573;
        console.log(`[Order] ${messageText}`);

        try {
          await fetch(`${api}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: ADMIN_CHAT_ID, text: messageText, parse_mode: 'Markdown' })
          });
        } catch (sendErr) {
          console.error('[Order] Failed to send admin notification:', sendErr.message);
        }

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  if (url.pathname === '/api/withdraw' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body);
        const { username, currency, amount, target } = payload;

        const messageText = `❗️ *Новая заявка на вывод средств* ❗️\n\n` +
                            `Пользователь: ${username}\n` +
                            `Сумма: *${amount} ${currency}*\n` +
                            `Куда: ${target}\n\n` +
                            `_Ожидает ручной обработки_`;

        const ADMIN_CHAT_ID = 1816081573;
        console.log(`[Withdraw] ${messageText}`);

        try {
          await fetch(`${api}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: ADMIN_CHAT_ID, text: messageText, parse_mode: 'Markdown' })
          });
        } catch (sendErr) {
          console.error('[Withdraw] Failed to send admin notification:', sendErr.message);
        }

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', ...cors });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  if (url.pathname === '/api/image') {
    const imgPath = url.searchParams.get('path');
    if (!imgPath) {
      res.writeHead(400, { 'Content-Type': 'text/plain', ...cors });
      res.end('Missing path parameter');
      return;
    }

    let targetUrl = '';
    if (imgPath.startsWith('file/gifts/')) {
      targetUrl = `https://fragment.com/${imgPath}`;
    } else if (imgPath.startsWith('gift/')) {
      targetUrl = `https://nft.fragment.com/${imgPath}`;
    } else {
      res.writeHead(400, { 'Content-Type': 'text/plain', ...cors });
      res.end('Invalid path');
      return;
    }

    const https = require('https');
    https.get(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    }, (response) => {
      if (response.statusCode !== 200) {
        res.writeHead(response.statusCode, { ...cors });
        res.end();
        return;
      }

      const contentType = response.headers['content-type'] || 'image/webp';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000',
        ...cors
      });

      response.pipe(res);
    }).on('error', (e) => {
      console.error('[Image Proxy Error]', e);
      if (!res.headersSent) {
        res.writeHead(500, { ...cors });
      }
      res.end();
    });
    return;
  }

  let reqPath = url.pathname;
  if (reqPath === '/') reqPath = '/index.html';

  let filePath = path.join(__dirname, reqPath);

  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403, { 'Content-Type': 'text/plain', ...cors });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {

      const fallbackPath = path.join(__dirname, 'index.html');
      fs.readFile(fallbackPath, (err, content) => {
        if (err) {
          res.writeHead(500, { 'Content-Type': 'text/plain', ...cors });
          res.end('Error loading index.html');
        } else {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...cors });
          res.end(content, 'utf-8');
        }
      });
      return;
    }

    let contentType = 'text/plain';
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.html') contentType = 'text/html; charset=utf-8';
    else if (ext === '.js') contentType = 'application/javascript; charset=utf-8';
    else if (ext === '.css') contentType = 'text/css; charset=utf-8';
    else if (ext === '.json') contentType = 'application/json; charset=utf-8';
    else if (ext === '.webp') contentType = 'image/webp';
    else if (ext === '.jpg' || ext === '.jpeg') contentType = 'image/jpeg';
    else if (ext === '.png') contentType = 'image/png';
    else if (ext === '.svg') contentType = 'image/svg+xml';

    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain', ...cors });
        res.end('Error reading file');
      } else {
        res.writeHead(200, { 'Content-Type': contentType, ...cors });
        res.end(content);
      }
    });
  });
});

const PORT = process.env.PORT || 3008;
server.listen(PORT, () => {
  console.log(`[Server] Local server running at http://localhost:${PORT}`);
  if (process.env.PORT) {
    console.log(`[Server] Cloud environment detected. Tunnel start skipped.`);
    if (!isPollingStarted) {
      isPollingStarted = true;
      startPolling();
    }
  } else {
    startTunnel();
  }
});

function startTunnel() {
  console.log('[Tunnel] Starting SSH tunnel (localhost.run)...');

  const lt = spawn('ssh', ['-o', 'StrictHostKeyChecking=no', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', '-R', `80:localhost:${PORT}`, 'nokey@localhost.run'], {
    shell: true
  });

  lt.stdout.on('data', (data) => {
    const output = data.toString().trim();
    console.log(`[Tunnel stdout] ${output}`);

    const match = output.match(/https:\/\/[a-zA-Z0-9.-]+\.lhr\.life/);
    if (match) {
      const newUrl = match[0];
      if (newUrl !== tunnelUrl) {
        tunnelUrl = newUrl;
        console.log(`\n==================================================`);
        console.log(`🎉 SSH Tunnel updated! Public URL: ${tunnelUrl}`);
        console.log(`==================================================\n`);

        if (!isPollingStarted) {
          isPollingStarted = true;
          startPolling();
        }
      }
    }
  });

  lt.stderr.on('data', (data) => {
    console.log(`[Tunnel stderr] ${data.toString().trim()}`);
  });

  lt.on('close', (code) => {
    console.log(`[Tunnel] Process exited with code ${code}. Restarting in 5s...`);
    tunnelUrl = null;
    setTimeout(startTunnel, 5000);
  });
}

function startPolling() {
  console.log('[Bot] Starting update polling...');
  poll();
}

async function poll() {
  try {
    const r = await fetch(`${api}/getUpdates?offset=${offset}&timeout=30`);
    if (!r.ok) {
      console.error("[Bot] Error getUpdates:", r.statusText);
      setTimeout(poll, 5000);
      return;
    }
    const data = await r.json();
    if (data.ok && data.result.length > 0) {
      for (const update of data.result) {
        offset = update.update_id + 1;
        if (update.message) {
          await handleMessage(update.message);
        } else if (update.callback_query) {
          await handleCallbackQuery(update.callback_query);
        }
      }
    }
  } catch (e) {
    console.error("[Bot] Poll error:", e);
  }
  setTimeout(poll, 200);
}

function getWelcomeMessage(lang, name) {
  switch (lang) {
    case 'en':
      return `Hello, ${name}! 👋\n\nWelcome to MetoMarket — the premier Telegram gift and collection NFT marketplace! 🎁\n\nYour inventory is ready. Launch the Mini App to view live lots, list your own NFTs for sale, or explore your collection!`;
    case 'ar':
      return `مرحباً، ${name}! 👋\n\nمرحباً بك في إيزي ماركت (MetoMarket) — السوق الرئيسي لهدايا ومجموعات Telegram NFT! 🎁\n\nمخزونك جاهز بالفعل. افتح التطبيق المصغر لمشاهدة العروض الحية، أو عرض رموزك للبيع، أو تقييم مجموعتك!`;
    case 'zh':
      return `你好，${name}! 👋\n\n欢迎来到 MetoMarket — 领先的 Telegram 礼品与系列 NFT 交易市场！ 🎁\n\n您的库存已准备就绪。打开 Mini App 即可查看实时拍品、上架您的 NFT，或者探索您的收藏！`;
    default: 
      return `Привет, ${name}! 👋\n\nРады видеть тебя в MetoMarket — главном маркете Telegram подарков и коллекций! 🎁\n\nТвой инвентарь уже ждёт. Открывай Mini App, чтобы увидеть актуальные лоты, выставить свои NFT на продажу или просто оценить свою коллекцию!`;
  }
}

function getOpenButtonText(lang) {
  switch (lang) {
    case 'en': return 'Open MetoMarket 🎁';
    case 'ar': return 'افتح إيزي ماركت 🎁';
    case 'zh': return '打开 MetoMarket 🎁';
    default: return 'Открыть MetoMarket 🎁';
  }
}

function getChangeLangButtonText(lang) {
  switch (lang) {
    case 'en': return '🌐 Change Language';
    case 'ar': return '🌐 تغيير اللغة';
    case 'zh': return '🌐 更改语言';
    default: return '🌐 Изменить язык';
  }
}

function getLangAlertText(lang) {
  switch (lang) {
    case 'en': return 'English selected!';
    case 'ar': return 'تم اختيار اللغة العربية!';
    case 'zh': return '中文已选择！';
    default: return 'Выбран русский язык!';
  }
}

async function handleCallbackQuery(cb) {
  const chatId = cb.message.chat.id;
  const messageId = cb.message.message_id;
  const data = cb.data;

  if (data.startsWith('lang_')) {
    const selectedLang = data.split('_')[1]; 
    const welcome = getWelcomeMessage(selectedLang, cb.from?.first_name || 'User');

    const replyMarkup = {
      inline_keyboard: [
        [
          {
            text: getOpenButtonText(selectedLang),
            web_app: {
              url: `${tunnelUrl}?lang=${selectedLang}`
            }
          }
        ],
        [
          {
            text: getChangeLangButtonText(selectedLang),
            callback_data: 'choose_lang'
          }
        ]
      ]
    };

    try {

      await fetch(`${api}/editMessageCaption`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          caption: welcome,
          reply_markup: replyMarkup,
          parse_mode: 'Markdown'
        })
      });

      await fetch(`${api}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callback_query_id: cb.id,
          text: getLangAlertText(selectedLang)
        })
      });
    } catch (e) {
      console.error("[Bot] Error updating welcome message caption:", e);
    }
  } else if (data === 'choose_lang') {

    const text = 'Select your language / Выберите ваш язык / اختر لغتك / 选择你的语言 🌍';
    const replyMarkup = {
      inline_keyboard: [
        [
          { text: '🇷🇺 Русский', callback_data: 'lang_ru' },
          { text: '🇬🇧 English', callback_data: 'lang_en' }
        ],
        [
          { text: '🇸🇦 العربية', callback_data: 'lang_ar' },
          { text: '🇨🇳 中文', callback_data: 'lang_zh' }
        ]
      ]
    };

    try {
      await fetch(`${api}/editMessageCaption`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          caption: text,
          reply_markup: replyMarkup
        })
      });

      await fetch(`${api}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: cb.id })
      });
    } catch (e) {
      console.error("[Bot] Error sending choose_lang:", e);
    }
  }
}

async function handleMessage(msg) {
  const chatId = msg.chat.id;
  global.lastChatId = chatId;
  const text = msg.text || '';
  const firstName = msg.from?.first_name || 'Пользователь';

  if (text.startsWith('/start')) {
    const promptText = 'Select your language / Выберите ваш язык / اختر لغتك / 选择你的语言 🌍';
    const replyMarkup = {
      inline_keyboard: [
        [
          { text: '🇷🇺 Русский', callback_data: 'lang_ru' },
          { text: '🇬🇧 English', callback_data: 'lang_en' }
        ],
        [
          { text: '🇸🇦 العربية', callback_data: 'lang_ar' },
          { text: '🇨🇳 中文', callback_data: 'lang_zh' }
        ]
      ]
    };

    const imageUrl = `${tunnelUrl}/welcome_box.png`;

    try {
      await fetch(`${api}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          photo: imageUrl,
          caption: promptText,
          reply_markup: replyMarkup
        })
      });
      console.log(`[Bot] Sent /start language prompt photo to ${firstName} (ID: ${chatId})`);
    } catch (e) {
      console.error("[Bot] Error sending photo message:", e);
    }
  }
}
