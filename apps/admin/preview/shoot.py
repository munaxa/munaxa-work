"""Photographs the rendered preview pages served on localhost:8080."""
import pathlib
from playwright.sync_api import sync_playwright

OUT = pathlib.Path("shots/png")
OUT.mkdir(parents=True, exist_ok=True)
DESKTOP = ["admin-home-en", "admin-home-ar", "attendance-en", "attendance-ar",
           "attendance-days-en", "profile-en", "profile-ar", "profile-leave-en"]
PHONE = ["me/employee-home-en", "me/employee-home-ar"]

with sync_playwright() as p:
    browser = p.chromium.launch()
    desktop = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
    for name in DESKTOP:
        desktop.goto(f"http://localhost:8080/{name}.html", wait_until="networkidle")
        desktop.screenshot(path=str(OUT / f"{name}.png"), full_page=True)
    phone = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=3,
                             is_mobile=True, has_touch=True)
    for name in PHONE:
        phone.goto(f"http://localhost:8080/{name}.html", wait_until="networkidle")
        phone.screenshot(path=str(OUT / f"{name.replace('/', '-')}.png"), full_page=True)
    browser.close()
