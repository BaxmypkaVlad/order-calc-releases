"""E2E-проверка калькулятора в headless Chromium.
Запуск: /usr/local/bin/python3 test/e2e.py . <папка_для_скриншотов>
Нужен python с пакетом playwright и скачанный chromium_headless_shell в ~/Library/Caches/ms-playwright."""
import sys, pathlib, glob, os
from playwright.sync_api import sync_playwright
root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.').resolve()
fx = root/'test'/'fixtures'
shots = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else '/tmp').resolve()
errors = []
with sync_playwright() as p:
    exe = sorted(glob.glob(os.path.expanduser('~/Library/Caches/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell')))
    if not exe and os.path.exists('/usr/bin/google-chrome'): exe = ['/usr/bin/google-chrome']
    b = p.chromium.launch(executable_path=exe[-1]) if exe else p.chromium.launch()
    pg = b.new_page(viewport={'width':1300,'height':900}, accept_downloads=True)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: errors.append(m.text) if m.type=='error' else None)
    pg.on('dialog', lambda d: d.accept())
    pg.goto((root/'index.html').as_uri())
    for i,(f,d) in enumerate([('price1.txt','2026-12-01'),('price2.txt','2026-12-04'),('price3.txt','2026-12-08')]):
        pg.fill('#plDate', d); pg.fill('#plSupplier', 'Поставщик')
        pg.fill('#plText', (fx/f).read_text())
        pg.click('#parseBtn')
        if i==2: pg.screenshot(path=str(shots/'1_preview.png'), full_page=True)
        pg.click('#savePlBtn')
    pg.fill('#rate', '24.35'); pg.press('#rate','Tab')
    pg.click('[data-tab=order]')
    # заказать: A17 5G black ×2 (+ +), blue ×3 (ввод), NON EU A06 gold ×5
    rows = pg.locator('.variant')
    print('variants on order page:', rows.count())
    def row(model, color):
        return pg.locator('.item', has=pg.locator('.item-name', has_text=model)).locator('.variant', has=pg.locator('.color', has_text=color)).first
    r = row('A17 5G 4/128GB (A176)', 'Black'); r.locator('[data-step="1"]').click(); r.locator('[data-step="1"]').click()
    row('A17 5G 4/128GB (A176)', 'Blue').locator('[data-qty]').fill('3')
    row('A06 4G 4/64GB (A065)', 'Gold').locator('[data-qty]').fill('5')
    print('totals:', pg.inner_text('#totals').replace('\n',' | '))
    pg.screenshot(path=str(shots/'2_order.png'), full_page=False)
    # количество прямо в корзине: +, −, ввод числа, 0 убирает позицию; таблица заказа синхронизируется
    def cart(color):
        return pg.locator('#cartList .cart-item', has=pg.locator('.cart-color', has_text=color)).first
    cart('Black').locator('[data-cart-step="1"]').click()
    assert row('A17 5G 4/128GB (A176)', 'Black').locator('[data-qty]').input_value() == '3'
    cart('Black').locator('[data-cart-step="-1"]').click()
    cart('Blue').locator('[data-cart-qty]').fill('7')
    assert row('A17 5G 4/128GB (A176)', 'Blue').locator('[data-qty]').input_value() == '7'
    assert pg.evaluate("document.activeElement.matches('[data-cart-qty]')"), 'фокус потерян при вводе в корзине'
    print('cart edit totals:', pg.inner_text('#tQty'), pg.inner_text('#tEur'))
    pg.screenshot(path=str(shots/'2b_cart_edit.png'), full_page=False)
    bq = cart('Blue').locator('[data-cart-qty]'); bq.fill('3'); bq.press('Tab')
    gold = cart('Gold'); gold.locator('[data-cart-qty]').fill('0'); gold.locator('[data-cart-qty]').press('Tab')
    assert pg.locator('#cartList .cart-item', has=pg.locator('.cart-color', has_text='Gold')).count() == 0
    row('A06 4G 4/64GB (A065)', 'Gold').locator('[data-qty]').fill('5')
    assert pg.inner_text('#tQty') == '10', pg.inner_text('#tQty')
    pg.click('#checkoutBtn'); print(pg.inner_text('#modal').split(chr(10))[:3])
    pg.fill('#orderNote', 'тест')
    txt = pg.input_value('#orderTextArea')
    print('---TEXT---\n'+txt+'\n---')
    pg.screenshot(path=str(shots/'3_checkout.png'))
    pg.click('#saveOrderBtn')
    pg.click('[data-close]')
    print('totals after save:', pg.inner_text('#totals').replace('\n',' | '))
    pg.click('[data-tab=history]')
    print('history rows (changed):', pg.locator('#histBody tbody tr').count())
    pg.screenshot(path=str(shots/'4_history.png'), full_page=False)
    pg.click('[data-tab=orders]')
    print('orders:', pg.locator('.order-card').count())
    pg.click('[data-adjust]')
    rows = pg.locator('.adj-row')
    print('adj rows:', rows.count())
    # 1) Black нет -> замена Grey (тот же телефон)
    pg.locator('[data-out="0"]').click()
    pg.screenshot(path=str(shots/'5_picker.png'))
    pg.locator('.picker [data-pick="0"]', has_text='Grey').first.click()
    # 2) Blue: есть только 1
    pg.locator('[data-aqi="1"]').fill('1'); pg.locator('[data-aqi="1"]').dispatch_event('change')
    # 3) A06 Gold нет -> поиск A17 gray (NON EU)
    pg.locator('[data-out="2"]').click()
    pg.screenshot(path=str(shots/'7_fulllist.png')); print('full list buttons:', pg.locator('#adjRes-2 [data-pick]').count()); pg.fill('[data-search="2"]', 'A17 gray')
    pg.locator('#adjRes-2 [data-pick]').first.click()
    pg.screenshot(path=str(shots/'6_adjust.png'))
    print('adj total:', pg.inner_text('.adj-total').replace('\n',' | '))
    pg.click('#adjSave')
    print('---REVISED---\n'+pg.input_value('#modalBody textarea')+'\n---')
    pg.click('#mAgain')
    print('reopen rows out:', pg.locator('.adj-row.out').count(), 'repl:', pg.locator('.adj-row.repl').count())
    pg.click('[data-close]')
    # 4) дозаказ без замены: «+ Добавить телефон» на карточке → выбрать из прайса, ×2
    pg.click('[data-addph]')
    pg.fill('[data-search="add"]', 'A06 black')
    pg.locator('#adjRes-add [data-pick="add"]').first.click()
    pg.locator('[data-xq="0"][data-d="1"]').click()
    pg.screenshot(path=str(shots/'8_added.png'))
    print('added rows:', pg.locator('.adj-row.added').count(), '|', pg.inner_text('.adj-total').replace('\n',' | '))
    pg.click('#adjSave')
    print('---WITH ADDED---\n'+pg.input_value('#modalBody textarea')+'\n---')
    pg.click('#mAgain')
    print('reopen added:', pg.locator('.adj-row.added').count(), 'out:', pg.locator('.adj-row.out').count())
    pg.click('[data-close]')
    print('card:', pg.inner_text('.order-card').replace('\n',' | '))
    pg.click('[data-repeat]')
    print('after repeat:', pg.inner_text('#totals').replace('\n',' | '))
    pg.click('[data-tab=lists]')
    print(pg.inner_text('#listsTable'))
    pg.reload()
    print('after reload rate:', pg.input_value('#rate'), 'orders', pg.evaluate("JSON.parse(localStorage['orderCalc.v1']).orders.length"))
    b.close()
print('ERRORS:', errors)
