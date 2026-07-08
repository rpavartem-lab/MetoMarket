import os
import asyncio

try:
    from telethon import TelegramClient
    from telethon.sessions import StringSession
except ImportError:
    TelegramClient = None


async def market_updater():
    if TelegramClient is None:
        print('Telethon not installed, market updater disabled')
        return

    api_id = int(os.getenv('API_ID', '0'))
    api_hash = os.getenv('API_HASH', '')
    session = os.getenv('SESSION_STRING', '')

    if not api_id or not api_hash or not session:
        print('Telegram market credentials missing')
        return

    client = TelegramClient(StringSession(session), api_id, api_hash)
    await client.start()
    print('Telegram market connected')

    while True:
        # Market sync hook. The old project data fetcher can be connected here.
        await asyncio.sleep(14400)
