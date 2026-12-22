"""Resolve local UI files in isolated Playwright fixtures, without changing production routing."""
def dashboard_html(root):
    page=(root/'index.html').read_text(encoding='utf-8')
    css=(root/'ui/pearl.css').read_text(encoding='utf-8')
    page=page.replace('<link rel="stylesheet" href="/ui/pearl.css">', '<style>'+css+'</style>')
    for name in ('terminal','pearl','desk'):
        js=(root/f'ui/{name}.js').read_text(encoding='utf-8')
        page=page.replace(f'<script src="/ui/{name}.js"></script>', '<script>'+js+'\n</script>')
    return page

def navigate(page,tab):
    button=page.locator(f'#nav [data-tab="{tab}"]')
    if button.is_visible():button.click()
    elif tab=='alerts' and page.locator('#topBell').is_visible():page.locator('#topBell').click()
    else:
        page.locator('#profile').click()
        page.locator(f'#menuLinks [data-view="{tab}"]').click()
