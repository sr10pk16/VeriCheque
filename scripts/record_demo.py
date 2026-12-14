"""
Automated Playwright walkthrough recorder for VeriCheque Enterprise.
Requirements: pip install playwright && playwright install chromium
Usage: APP_URL=http://localhost:3000 python scripts/record_demo.py
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

APP_URL = os.environ.get("APP_URL", "http://localhost:3000")
VIDEO_DIR = Path("recordings")
VIDEO_DIR.mkdir(exist_ok=True)


def run_walkthrough() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=False)
        context = browser.new_context(
            viewport={"width": 1440, "height": 900},
            record_video_dir=str(VIDEO_DIR),
            record_video_size={"width": 1440, "height": 900},
        )
        page = context.new_page()

        # 1. Open Login Portal
        page.goto(f"{APP_URL}/login", wait_until="networkidle")
        page.wait_for_timeout(1500)

        # Note: Complete Google Sign-In interactively if not already authenticated
        print("Waiting for authenticated dashboard view...")
        page.wait_for_selector("text=Executive Overview", timeout=120_000)
        page.wait_for_timeout(2000)

        # 2. Navigate Case Explorer & filter
        page.click("text=Case Explorer")
        page.wait_for_timeout(1500)
        page.select_option('select[aria-label="Filter by status"]', "true_positive")
        page.wait_for_timeout(1500)

        # 3. Open first case in Visual Inspector
        page.locator("button:has-text('Inspect')").first.click()
        page.wait_for_selector("text=AI-Annotated Forensics Overlay")
        page.wait_for_timeout(2000)

        # 4. Navigate Admin Portal -> Batch Folder Scan
        if page.locator("text=Admin Portal").is_visible():
            page.click("text=Admin Portal")
            page.wait_for_timeout(1200)
            page.click("text=Batch Folder Scan")
            page.wait_for_timeout(1000)
            page.click("button:has-text('Start Batch Folder Scan')")
            page.wait_for_selector("text=Batch Folder Scan Complete", timeout=60_000)
            page.wait_for_timeout(2000)
            page.click("button:has-text('Review Batch Table')")
            page.wait_for_timeout(1500)

        context.close()
        browser.close()
        print(f"Walkthrough video saved inside {VIDEO_DIR.resolve()}")


if __name__ == "__main__":
    run_walkthrough()
