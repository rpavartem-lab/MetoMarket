const fs = require('fs');
const path = require('path');

let token = '';
try {
  const envContent = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
  const match = envContent.match(/BOT_TOKEN=(.+)/);
  if (match) token = match[1].trim();
} catch (e) {
  console.warn("Could not read .env file. Using fallback token.");
}

if (!token) {
  token = '8632447765:AAHBlSDu_MQFP2Lrm90cOJJKccR4D1Rx8Fk'; // Fallback
}

async function setup() {
  const name = 'MetoMarket';
  const about = 'Покупай, продавай и коллекционируй эксклюзивные Telegram Подарки 🎁. Безопасные сделки в TON и Stars ⭐.';
  const description = `Добро пожаловать в MetoMarket — главную площадку для торговли Telegram Подарками! 🎁✨

Здесь вы можете:
🔹 Продавать свои эксклюзивные подарки за TON или Stars.
🔹 Покупать редкие NFT-коллекции: от обычных леденцов до Plush Pepe и Durov's Cap.
🔹 Отслеживать цены и редкость коллекций в реальном времени.

🔒 Все сделки проходят быстро и безопасно.

Нажмите кнопку ниже, чтобы открыть наш Маркетплейс прямо в Telegram! 👇`;

  console.log("Setting bot name...");
  let r = await fetch(`https://api.telegram.org/bot${token}/setMyName`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  console.log("Name response:", await r.json());

  console.log("Setting bot short description (about)...");
  r = await fetch(`https://api.telegram.org/bot${token}/setMyShortDescription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ short_description: about })
  });
  console.log("Short description response:", await r.json());

  console.log("Setting bot description...");
  r = await fetch(`https://api.telegram.org/bot${token}/setMyDescription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description })
  });
  console.log("Description response:", await r.json());
}

setup().catch(console.error);
