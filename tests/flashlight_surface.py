"""Exercise the offline Wasm host through input and displayed pixels only."""

from io import BytesIO
import os
from pathlib import Path
import time

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright


def check(page, path):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_content(path.read_text(encoding="utf-8"))
    reference = Image.open("samples/flashlight/desktop.png").convert("RGB")

    def expect(name, accepts):
        until = time.monotonic() + 10
        while time.monotonic() < until:
            assert not errors, errors
            actual = Image.open(BytesIO(page.screenshot())).convert("RGB")
            if accepts(actual):
                return actual
        raise AssertionError(f"No matching frame for {name}")

    def same(left, right):
        return ImageChops.difference(left, right).getbbox() is None

    def details(frame):
        return frame.crop((862, 438, 1120, 640))

    def model(frame):
        return frame.crop((0, 0, 850, 640))

    expect("native startup", lambda frame: same(frame, reference))
    page.mouse.move(205, 180)
    page.mouse.down()
    page.mouse.move(260, 221)
    moving = expect("drag", lambda frame: not same(model(frame), model(reference)))
    page.mouse.up()
    settled = expect("full resolution on release", lambda frame: not same(model(frame), model(moving)))
    assert same(details(moving), details(settled))
    assert same(details(settled), details(reference))
    # Each moving tile reuses the exact full-resolution sample at its origin.
    for y in range(0, 648, 24):
        for x in range(0, 856, 24):
            assert moving.getpixel((x + 2, y + 2)) == settled.getpixel((x, y))
    page.keyboard.press("r")
    expect("reset after drag", lambda frame: same(frame, reference))
    page.mouse.click(918, 190)
    switch = expect("switch selected", lambda frame: not same(details(frame), details(reference)))
    page.mouse.click(63, 675)
    expect("power off", lambda frame: not same(model(frame), model(switch))
           and not same(details(frame), details(switch)))
    page.keyboard.press("Space")
    expect("power restored", lambda frame: same(frame, switch))
    page.keyboard.press("w")
    expect("camera movement", lambda frame: not same(model(frame), model(switch))
           and same(details(frame), details(switch)))
    page.keyboard.press("r")
    expect("reset", lambda frame: same(frame, switch))
    page.mouse.click(920, 282)
    firmware = expect("firmware selected", lambda frame: not same(details(frame), details(switch)))
    page.keyboard.press("p")
    expect("new image", lambda frame: not same(details(frame), details(firmware)))
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM") or None)
        try:
            tab = browser.new_page(viewport={"width": 1120, "height": 700}, offline=True)
            check(tab, Path("build/flashlight.html"))
        finally:
            browser.close()
    print("Wasm matched the native startup frame and passed selection, power, camera and firmware checks.")
