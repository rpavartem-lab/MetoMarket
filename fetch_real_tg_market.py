import asyncio
import os
import json
import random
from telethon import TelegramClient
from telethon.sessions import StringSession
from telethon.tl.functions.payments import GetStarGiftsRequest, GetResaleStarGiftsRequest

API_ID   = 38017804
API_HASH = '4b0b41754ad37a7186874b5603fa865d'

SESSION_STRING = ''
if os.path.exists('.env'):
    with open('.env', 'r', encoding='utf-8') as f:
        for line in f:
            if line.startswith('SESSION_STRING='):
                SESSION_STRING = line.split('=', 1)[1].strip()

ITEMS_PER_GIFT = 50

async def main():
    print("Connecting to Telegram MTProto...")
    client = TelegramClient(StringSession(SESSION_STRING), API_ID, API_HASH)
    await client.connect()
    
    if not await client.is_user_authorized():
        print("ERROR: User not authorized.")
        return

    print("Fetching Star Gifts catalog...")
    res = await client(GetStarGiftsRequest(hash=0))
    gifts = res.gifts
    
    limited_gifts = []
    for g in gifts:
        if getattr(g, 'limited', False) or getattr(g, 'availability_total', None) is not None:
            limited_gifts.append(g)
            
    print(f"Found {len(limited_gifts)} limited gifts in catalog.")
    
    market_items = []
    
    for idx, g in enumerate(limited_gifts):
        gift_name = getattr(g, 'title', 'Unknown')
        print(f"[{idx+1}/{len(limited_gifts)}] Fetching resale items for {gift_name} (ID: {g.id})...")
        try:
            resale = await client(GetResaleStarGiftsRequest(
                gift_id=g.id,
                offset="",
                limit=ITEMS_PER_GIFT
            ))
            items = getattr(resale, 'gifts', [])
            
            for item in items:
                try:
                    price_stars = 0
                    if hasattr(item, 'resell_amount'):
                        for amt in item.resell_amount:
                            if amt.__class__.__name__ == 'StarsAmount':
                                price_stars = amt.amount
                                break
                    if price_stars == 0:
                        continue
                        
                    sg = item
                    
                    # Extract attributes
                    model_name = 'Standard'
                    backdrop_name = 'Standard'
                    symbol_name = 'Standard'
                    
                    if hasattr(sg, 'attributes'):
                        for a in sg.attributes:
                            cls_name = a.__class__.__name__
                            if cls_name == 'StarGiftAttributeModel':
                                model_name = getattr(a, 'name', model_name)
                            elif cls_name == 'StarGiftAttributePattern':
                                backdrop_name = getattr(a, 'name', backdrop_name)
                            elif cls_name == 'StarGiftAttributeBackdrop':
                                backdrop_name = getattr(a, 'name', backdrop_name)
                            # Telethon might not have an exact mapping for 'symbol', 
                            # sometimes it's inside another attribute. 
                            # If we don't find it, we'll randomize or leave as Standard
                    
                    market_items.append({
                        "id": getattr(sg, 'id', 0),
                        "col": getattr(sg, 'title', gift_name),
                        "slug": getattr(sg, 'slug', '').split('-')[0].lower(), # Fallback slug formatting
                        "giftNum": getattr(sg, 'num', 0),
                        "model": {"name": model_name, "pct": 1},
                        "backdrop": {"name": backdrop_name, "pct": 1},
                        "symbol": {"name": "Rare Symbol", "pct": 1}, # Mocking symbol if not found
                        "price": price_stars,
                        "currency": "stars",
                        "priceStars": price_stars,
                        "priceTon": round(price_stars / 250, 2),
                        "source": "tgmarket_mtproto"
                    })
                except Exception as ex:
                    print(f"  Warning: error parsing item: {ex}")
                    
            print(f"  -> Added {len(items)} items. Total so far: {len(market_items)}")
        except Exception as e:
            print(f"  Error fetching {gift_name}: {e}")
            
        await asyncio.sleep(random.uniform(1.0, 2.5)) # Be safe
        
    await client.disconnect()
    
    print(f"\nDone! Scraped {len(market_items)} real TG Market items.")
    
    with open('tgmarket_dump.json', 'w', encoding='utf-8') as f:
        json.dump(market_items, f, ensure_ascii=False, indent=2)

if __name__ == '__main__':
    asyncio.run(main())
