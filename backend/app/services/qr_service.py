"""Offline QR code generation using Python qrcode + Pillow."""

from pathlib import Path
import secrets

import qrcode
from PIL import Image, ImageDraw, ImageFont

from app.config import BASE_DIR, QR_CODES_DIR
from app.models import RestaurantTable
from app.utils.network import get_base_server_url


def generate_qr_token(table_number: int) -> str:
    """Generate an unguessable URL-safe QR token for a restaurant table."""
    return f"ss-tbl-{table_number:02d}-{secrets.token_hex(12)}"


def build_table_qr_url(table_number: int, qr_token: str, base_url: str | None = None) -> str:
    """Construct the offline LAN menu URL encoded in the table QR code."""
    root = (base_url or get_base_server_url()).rstrip("/")
    return f"{root}/menu?table={table_number}&token={qr_token}"


def _load_font(size: int, bold: bool = False, devanagari: bool = False):
    """Load a clean local system font (including Nirmala UI for Marathi on Windows)."""
    if devanagari:
        candidates = [
            "C:/Windows/Fonts/NirmalaB.ttf" if bold else "C:/Windows/Fonts/Nirmala.ttf",
            "C:/Windows/Fonts/Nirmala.ttc",
            "C:/Windows/Fonts/mangalb.ttf" if bold else "C:/Windows/Fonts/mangal.ttf",
            "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
    else:
        candidates = [
            "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
            if bold
            else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def _has_devanagari(text: str) -> bool:
    return any("\u0900" <= ch <= "\u097F" for ch in text)


def generate_table_qr_image(
    table: RestaurantTable,
    restaurant_name: str = "Shree Prasad Khanaval",
    marathi_name: str | None = "श्री प्रसाद खानावळ",
    logo_url: str | None = None,
    base_url: str | None = None,
) -> tuple[str, str]:
    """Generate a high-contrast, print-ready PNG QR standee card for a table.

    Uses the warm cream, dark green and saffron Maharashtrian restaurant theme.
    If an original logo has been uploaded locally, it is placed inside the header.
    Never generates a fake logo.
    """
    QR_CODES_DIR.mkdir(parents=True, exist_ok=True)
    url = build_table_qr_url(table.table_number, table.qr_token, base_url=base_url)

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=2,
    )
    qr.add_data(url)
    qr.make(fit=True)
    qr_img = qr.make_image(fill_color="#14532D", back_color="#FFFFFF").convert("RGB")
    qr_size = 410
    qr_img = qr_img.resize((qr_size, qr_size), Image.Resampling.NEAREST)

    # Standee card (580 x 780)
    card_w, card_h = 580, 780
    card = Image.new("RGB", (card_w, card_h), "#FBF6EE")
    draw = ImageDraw.Draw(card)

    # Outer frame (Dark Green)
    draw.rounded_rectangle(
        [14, 14, card_w - 14, card_h - 14],
        radius=28,
        fill="#FFFFFF",
        outline="#14532D",
        width=6,
    )

    # Warm cream header with saffron bottom accent line
    draw.rounded_rectangle([14, 14, card_w - 14, 160], radius=28, fill="#14532D")
    draw.rectangle([14, 110, card_w - 14, 160], fill="#14532D")
    draw.rectangle([14, 156, card_w - 14, 164], fill="#D97706")

    font_name = _load_font(31, bold=True)
    font_mr = _load_font(22, bold=True, devanagari=True)
    font_table = _load_font(42, bold=True)
    font_cta = _load_font(18, bold=True)
    font_foot = _load_font(13, bold=False)

    # Optional original logo (never generates a fake logo)
    text_center_x = card_w // 2
    if logo_url and logo_url.startswith("/uploads/"):
        logo_path = BASE_DIR / logo_url.lstrip("/")
        if logo_path.exists() and logo_path.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp"):
            try:
                logo = Image.open(logo_path).convert("RGBA")
                logo.thumbnail((84, 84), Image.Resampling.LANCZOS)
                lx = 38
                ly = 44 + (84 - logo.height) // 2
                draw.rounded_rectangle(
                    [lx - 6, 38, lx + 84 + 6, 134], radius=14, fill="#000000", outline="#D97706", width=2
                )
                card.paste(logo, (lx + (84 - logo.width) // 2, ly), logo)
                text_center_x = (card_w + 110) // 2
            except Exception:
                pass

    draw.text(
        (text_center_x, 62),
        restaurant_name[:32],
        fill="#FFFFFF",
        font=font_name,
        anchor="mm",
    )

    if marathi_name and marathi_name.strip():
        from PIL import features as pil_features
        needs_shaping = _has_devanagari(marathi_name)
        if needs_shaping and not pil_features.check("raqm"):
            display_sub = "Digital Menu  •  Local Wi-Fi Ordering"
            sub_font = _load_font(19, bold=False)
        else:
            display_sub = marathi_name[:36]
            sub_font = font_mr if needs_shaping else _load_font(20, bold=False)
        draw.text(
            (text_center_x, 114),
            display_sub,
            fill="#FDE68A",
            font=sub_font,
            anchor="mm",
        )

    # QR Code inside soft cream border
    qr_x = (card_w - qr_size) // 2
    qr_y = 194
    draw.rounded_rectangle(
        [qr_x - 16, qr_y - 16, qr_x + qr_size + 16, qr_y + qr_size + 16],
        radius=22,
        fill="#FFFFFF",
        outline="#E7D8C3",
        width=3,
    )
    card.paste(qr_img, (qr_x, qr_y))

    # Saffron Pill Badge for Table Number
    pill_y1, pill_y2 = 636, 696
    draw.rounded_rectangle(
        [120, pill_y1, card_w - 120, pill_y2],
        radius=30,
        fill="#D97706",
    )
    draw.text(
        (card_w // 2, (pill_y1 + pill_y2) // 2),
        f"TABLE {table.table_number}",
        fill="#FFFFFF",
        font=font_table,
        anchor="mm",
    )

    # Simple instructions & subtle Powered by ScanServe footer
    draw.text(
        (card_w // 2, 722),
        "Scan with your phone camera to view menu & order",
        fill="#1C1917",
        font=font_cta,
        anchor="mm",
    )
    draw.text(
        (card_w // 2, 748),
        "Powered by ScanServe  •  No App Needed",
        fill="#78716C",
        font=font_foot,
        anchor="mm",
    )

    filename = f"table_{table.table_number}.png"
    output_path = QR_CODES_DIR / filename
    card.save(output_path, format="PNG", optimize=True)

    return f"/qr_codes/{filename}", url
