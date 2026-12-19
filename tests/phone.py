"""Run against a local Wrangler dev server. Browser-level checks never call a paid API."""
import shutil
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

URL = "http://127.0.0.1:8876"
ROOT = Path(__file__).resolve().parents[1]

def phone(browser, device):
    opts = {**device, "device_scale_factor":1, "service_workers":"block"}
    ctx = browser.new_context(**opts)
    page = ctx.new_page()
    page.set_default_timeout(25000)
    errors = []
    page.on("pageerror",lambda error: errors.append(str(error)))
    calls = []
    def mock(route):
        req=route.request
        path=urlparse(req.url).path
        if path == "/api/status":
            return route.fulfill(json={"chat":True,"scan":True,"provider":"DeepSeek","scanProvider":"OpenAI","models":[{"id":"deepseek","label":"DeepSeek","provider":"DeepSeek"}]})
        calls.append(path)
        data = req.post_data_json
        if path == "/api/scan":
            assert data["consent"] and data["image"].startswith("/9j/")
            return route.fulfill(json={"status":"review","fields":{"flight_number":"GM8822","flight_date":"2027-05-24","gate":"B267","origin":"CAN","terminal":"T2","destination":"PKX"},"gate_ref":"B267","cutoff_at":"2027-05-24T14:45","cutoff_source":"estimated","cutoff_estimate_min":15})
        assert path == "/api/ask" and data["language"]=="en" and len(data["history"])<=4
        assert req.headers["x-yuntu-model"]=="deepseek"
        return route.fulfill(json={"answer":"Check the boarding group on your pass.","model":"deepseek","inference":{"model":"deepseek-flash","tokens":437}})
    page.route("**/api/*",mock)
    def tap(text): page.get_by_text(text,exact=True).last.tap()
    page.goto(URL)
    page.locator("#connection").filter(has_text="Online AI").wait_for()
    page.locator("#connection").tap()
    page.locator(".web-modes button").filter(has_text="Local guide").tap()
    page.locator("#connection").filter(has_text="Local guide").tap()
    page.locator('.web-modes button[data-model="deepseek"]').tap()
    tap("Scan a ticket or boarding pass")
    page.locator('input[type="file"]').set_input_files(str(ROOT / "public/icon-192.png"))
    page.get_by_text("Agree and send to OpenAI").wait_for()
    assert not calls
    tap("Agree and send to OpenAI")
    tap("Use these details")
    assert "GM8822" in page.locator("input").evaluate_all("es=>es.map(e=>e.value)")
    tap("Use demo")
    tap("Scan ticket")
    tap("Cancel")
    tap("Preview")
    tap("Pause preview")
    assert not page.locator(".player").count()
    page.get_by_label("Next stop",exact=True).tap()
    tap("2D")
    page.get_by_label("Preview progress",exact=True).press("End")
    page.get_by_text("Replay",exact=True).wait_for()
    tap("Start live from origin")
    tap("Pause clock")
    assert not page.locator(".preview-player").count()
    assert float(page.get_by_label("Trip progress",exact=True).input_value())<300
    tap("Enter T2")
    if device["viewport"]["width"] == 390:
        tap("2D")
        tap("2.5D")
        page.get_by_role("button",name="3D first person",exact=True).tap()
        page.locator('.t2-walkview canvas[data-ready="yes"]').wait_for(timeout=45000)
        tap("2D")
    tap("End")
    page.locator("#tabs button").nth(2).tap()
    tap("Ask AI · Boarding groups")
    page.get_by_text("Check the boarding group on your pass.").wait_for()
    page.locator(".reply-info summary").tap()
    expect(page.locator(".reply-info")).to_contain_text("DeepSeek API · deepseek-flash")
    expect(page.locator(".reply-info")).to_contain_text("437 tokens total")
    page.locator(".reply-info summary").tap()
    tap("I need a restroom now")
    expect(page.locator(".bubble.guide").last.locator(".author")).to_have_text("On-device")
    tap("Confirm change")
    body = page.locator('body').inner_text()
    assert body.index('Accessible restroom')<body.index('G10 Check-in')
    assert calls == ["/api/scan","/api/ask"]
    assert not errors, errors
    print("Phone flow passed",device["viewport"])
    ctx.close()

def offline(browser,device):
    ctx=browser.new_context(**{**device,"device_scale_factor":1})
    page=ctx.new_page()
    page.set_default_timeout(20000)
    page.goto(URL)
    page.get_by_text("Ready offline",exact=True).wait_for()
    ctx.set_offline(True)
    page.reload()
    page.get_by_text("Ready offline",exact=True).wait_for()
    assert page.evaluate("async()=> (await (await fetch('/airport.bin')).arrayBuffer()).byteLength") == (ROOT / "public/airport.bin").stat().st_size
    page.get_by_text("中文",exact=True).tap()
    page.get_by_text("使用示例",exact=True).tap()
    page.get_by_text("路线预览",exact=True).wait_for()
    page.get_by_text("实时随行",exact=True).wait_for()
    page.locator("#tabs button").nth(2).tap()
    page.get_by_text("来得及喝咖啡吗？",exact=True).tap()
    expect(page.locator(".coffee-review")).to_be_visible()
    ctx.close()
    print("Offline reload, model cache, language and reroute passed")

if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"),args=["--no-sandbox","--enable-unsafe-swiftshader"])
        offline(browser,pw.devices["iPhone 13"])
        for name in ["iPhone 13","Pixel 5","iPhone SE"]:
            phone(browser,pw.devices[name])
        browser.close()
