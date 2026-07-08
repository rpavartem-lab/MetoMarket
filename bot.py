import asyncio
import json
import os
from telegram_market import market_updater

from aiogram import Bot, Dispatcher, F
from aiogram.filters import Command
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    WebAppInfo,
    MessageEntity
)


TOKEN = "8585741441:AAGG4y9aCXe0qncnxej3C_WOBmO66NHon48"

WEBAPP_URL = "https://metomarket.com/app"
IMAGE_URL = "https://i.postimg.cc/Dwf0r56W/photo-2026-07-07-00-32-51.jpg"

LANG_FILE = "users.json"

# очищаем язык при каждом запуске бота
if os.path.exists(LANG_FILE):
    os.remove(LANG_FILE)


bot = Bot(token=TOKEN)
dp = Dispatcher()

users = {}


emojis = [
    ("👋", "5199885118214255386"),
    ("💼", "5390998591516977527"),
    ("✨", "5395463497783983254"),
    ("📘", "5362079447136610876"),
    ("🕓", "5238132025323444613"),
    ("💌", "5298719183347932250"),
]


def save_users():
    with open(LANG_FILE, "w", encoding="utf-8") as f:
        json.dump(users, f)


def app_keyboard():
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="Открыть Meto Market",
                    web_app=WebAppInfo(url=WEBAPP_URL),
                    style="primary",
                    icon_custom_emoji_id="5195033767969839232"
                )
            ]
        ]
    )


def language_keyboard():
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="🇷🇺 Русский", callback_data="lang_ru", style="primary")],
            [InlineKeyboardButton(text="🇬🇧 English", callback_data="lang_en", style="primary")],
            [InlineKeyboardButton(text="🇺🇦 Українська", callback_data="lang_ua", style="primary")],
            [InlineKeyboardButton(text="🇸🇦 العربية", callback_data="lang_ar", style="primary")],
            [InlineKeyboardButton(text="🇨🇳 中文", callback_data="lang_cn", style="primary")]
        ]
    )


def get_text(lang):

    texts = {
        "ru": "👋 Добро пожаловать!\n💼 Meto Market — современная площадка для безопасной покупки и продажи!\n✨ Автоматизировано, быстро и без лишних хлопот!\n📘 Безупречная безопасность!\n🕓 Переводы через: @metobank\n💌 Теперь ваши сделки под защитой!",
        "en": "👋 Welcome!\n💼 Meto Market — a modern platform for safe buying and selling!\n✨ Automated, fast and without extra hassle!\n📘 Perfect security!\n🕓 Transfers through: @metobank\n💌 Your deals are now protected!",
        "ua": "👋 Ласкаво просимо!\n💼 Meto Market — сучасна платформа для безпечної покупки та продажу!\n✨ Автоматизовано, швидко та без зайвих клопотів!\n📘 Безпека на найвищому рівні!\n🕓 Перекази через: @metobank\n💌 Ваші угоди тепер захищені!",
        "ar": "👋 أهلاً بك!\n💼 Meto Market — منصة حديثة للشراء والبيع الآمن!\n✨ تلقائية وسريعة وبدون مشاكل إضافية!\n📘 أمان كامل!\n🕓 التحويلات عبر: @metobank\n💌 صفقاتك الآن محمية!",
        "cn": "👋 欢迎!\n💼 Meto Market — 安全买卖的现代平台!\n✨ 自动化、快速、无额外麻烦!\n📘 完美安全!\n🕓 转账通过: @metobank\n💌 您的交易现在受到保护!"
    }

    return texts.get(lang, texts["ru"])


def make_entities(text, lang):

    blocks = {
        "ru": [
            "👋 Добро пожаловать!",
            "💼 Meto Market — современная площадка для безопасной покупки и продажи!\n✨ Автоматизировано, быстро и без лишних хлопот!",
            "📘 Безупречная безопасность!\n🕓 Переводы через: @metobank",
            "💌 Теперь ваши сделки под защитой!"
        ],
        "en": [
            "👋 Welcome!",
            "💼 Meto Market — a modern platform for safe buying and selling!\n✨ Automated, fast and without extra hassle!",
            "📘 Perfect security!\n🕓 Transfers through: @metobank",
            "💌 Your deals are now protected!"
        ],
        "ua": [
            "👋 Ласкаво просимо!",
            "💼 Meto Market — сучасна платформа для безпечної покупки та продажу!\n✨ Автоматизовано, швидко та без зайвих клопотів!",
            "📘 Безпека на найвищому рівні!\n🕓 Перекази через: @metobank",
            "💌 Ваші угоди тепер захищені!"
        ],
        "ar": [
            "👋 أهلاً بك!",
            "💼 Meto Market — منصة حديثة للشراء والبيع الآمن!\n✨ تلقائية وسريعة وبدون مشاكل إضافية!",
            "📘 أمان كامل!\n🕓 التحويلات عبر: @metobank",
            "💌 صفقاتك الآن محمية!"
        ],
        "cn": [
            "👋 欢迎!",
            "💼 Meto Market — 安全买卖的现代平台!\n✨ 自动化、快速、无额外麻烦!",
            "📘 完美安全!\n🕓 转账通过: @metobank",
            "💌 您的交易现在受到保护!"
        ]
    }[lang]

    entities = []

    for block in blocks:
        pos = text.find(block)
        if pos != -1:
            entities.append(
                MessageEntity(
                    type="blockquote",
                    offset=len(text[:pos].encode("utf-16-le")) // 2,
                    length=len(block.encode("utf-16-le")) // 2
                )
            )

    for emoji, eid in emojis:
        pos = text.find(emoji)
        if pos != -1:
            entities.append(
                MessageEntity(
                    type="custom_emoji",
                    offset=len(text[:pos].encode("utf-16-le")) // 2,
                    length=len(emoji.encode("utf-16-le")) // 2,
                    custom_emoji_id=eid
                )
            )

    return entities


async def send_menu(message, lang):

    text = get_text(lang)

    await message.answer_photo(
        photo=IMAGE_URL,
        caption=text,
        caption_entities=make_entities(text, lang),
        reply_markup=app_keyboard()
    )


@dp.message(Command("start"))
async def start(message):

    uid = str(message.from_user.id)

    if uid in users:
        await send_menu(message, users[uid])
        return

    await message.answer(
        "🌐 Выберите язык / Choose language",
        entities=[
            MessageEntity(
                type="custom_emoji",
                offset=0,
                length=2,
                custom_emoji_id="5224450179368767019"
            )
        ],
        reply_markup=language_keyboard()
    )


@dp.callback_query(F.data.startswith("lang_"))
async def choose_language(call: CallbackQuery):

    lang = call.data.replace("lang_", "")

    users[str(call.from_user.id)] = lang
    save_users()

    await call.message.delete()
    await send_menu(call.message, lang)

    await call.answer()


async def main():

    asyncio.create_task(market_updater())

    print("✅ Meto Market started")
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
