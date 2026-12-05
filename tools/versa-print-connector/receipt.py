import html
import os
import subprocess
import textwrap
from datetime import datetime
from pathlib import Path

DEFAULT_WIDTH, DEFAULT_MARGIN = 576, 24
def resolve_font(bold=False):
    if os.name == "nt":
        candidates = ["C:/Windows/Fonts/consolab.ttf" if bold else "C:/Windows/Fonts/consola.ttf", "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf"]
    else:
        candidates = [
            "/usr/share/fonts/noto/NotoSansMono-Bold.ttf" if bold else "/usr/share/fonts/noto/NotoSansMono-Regular.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
        ]
        try:
            style = "Noto Sans Mono:style=Bold" if bold else "Noto Sans Mono"
            matched = subprocess.run(["fc-match", "-f", "%{file}", style], capture_output=True, text=True, check=False).stdout.strip()
            if matched: candidates.insert(0, matched)
        except OSError:
            pass
    for candidate in candidates:
        if Path(candidate).is_file(): return candidate
    raise RuntimeError("Nenhuma fonte monoespaçada encontrada. Instale Noto Sans Mono ou DejaVu Sans Mono.")


REGULAR_FONT = resolve_font()
BOLD_FONT = resolve_font(bold=True)


def unwrap(value):
    if isinstance(value, dict) and "data" in value:
        return unwrap(value["data"])
    if isinstance(value, dict) and "attributes" in value:
        result = dict(value["attributes"])
        result.setdefault("id", value.get("id"))
        return result
    return value or {}


def money(value):
    return f"R$ {float(value or 0):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


class Receipt:
    def __init__(self, width=DEFAULT_WIDTH):
        self.width = int(width)
        self.margin = max(16, round(DEFAULT_MARGIN * self.width / DEFAULT_WIDTH))
        self.pair_value_x = round(190 * self.width / DEFAULT_WIDTH)
        self.y, self.parts = 100, []

    def text(self, value, size=25, bold=False, align="left", gap=8):
        width = max(12, int((self.width - 2 * self.margin) / (size * 0.62)))
        lines = textwrap.wrap(str(value), width=width, break_long_words=True) or [""]
        for line in lines:
            self.parts.append(("text", self.y, line, size, bold, align))
            self.y += size + 4
        self.y += gap - 4

    def pair(self, label, value, size=25, bold=False, gap=8):
        width = max(10, int((self.width - self.pair_value_x - self.margin) / (size * 0.62)))
        lines = textwrap.wrap(str(value), width=width, break_long_words=True) or [""]
        for index, line in enumerate(lines):
            self.parts.append(("pair", self.y, str(label) if index == 0 else "", line, size, bold))
            self.y += size + 4
        self.y += gap - 4

    def amount(self, label, value, bold=False):
        self.parts.append(("amount", self.y, label, value, 25, bold))
        self.y += 35

    def rule(self, thick=True):
        self.parts.append(("rule", self.y, thick)); self.y += 38

    def space(self, pixels):
        self.y += pixels

    def render(self):
        height = self.y + 110
        svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.width}" height="{height}">', '<rect width="100%" height="100%" fill="white"/>']
        for kind, y, *args in self.parts:
            if kind == "rule":
                svg.append(f'<line x1="{self.margin}" y1="{y}" x2="{self.width-self.margin}" y2="{y}" stroke="black" stroke-width="{4 if args[0] else 2}"/>')
            elif kind == "text":
                value, size, bold, align = args
                x, anchor = (self.margin, "start") if align == "left" else (self.width // 2, "middle")
                svg.append(f'<text x="{x}" y="{y}" text-anchor="{anchor}" font-family="Noto Sans Mono" font-size="{size}" font-weight="{700 if bold else 400}">{html.escape(value)}</text>')
            elif kind == "pair":
                label, value, size, bold = args
                svg.append(f'<text x="{self.margin}" y="{y}" font-family="Noto Sans Mono" font-size="{size}">{html.escape(label)}</text>')
                svg.append(f'<text x="{self.pair_value_x}" y="{y}" font-family="Noto Sans Mono" font-size="{size}" font-weight="{700 if bold else 400}">{html.escape(value)}</text>')
            else:
                label, value, size, bold = args
                weight = 700 if bold else 400
                svg.append(f'<text x="{self.margin}" y="{y}" font-family="Noto Sans Mono" font-size="{size}" font-weight="{weight}">{html.escape(label)}</text>')
                svg.append(f'<text x="{self.width-self.margin}" y="{y}" text-anchor="end" font-family="Noto Sans Mono" font-size="{size}" font-weight="{weight}">{html.escape(value)}</text>')
        svg.append('</svg>')
        return ''.join(svg), height, self.parts


def print_label(value, fallback):
    # Título da comanda: vazio = padrão, "0" = sem título, outro texto = esse texto
    text = str(value or "").strip()
    if text == "": return fallback
    return None if text == "0" else text


def item_values(raw, mode="complete"):
    item = unwrap(raw); catalog = unwrap(item.get("catalog_item"))
    methods = ", ".join(x.get("name", "") for x in item.get("selected_prepare_methods", []))
    steps = ", ".join(
        (f'{lb}: {opt}' if lb else opt)
        for x in item.get("selected_steps", [])
        for opt in [str(x.get("option_name") or "").strip()] if opt
        for lb in [print_label(x.get("print_label"), str(x.get("step_name") or "").strip())]
    )
    extras = ", ".join(x.get("name", "") for x in item.get("selected_extras", []) + item.get("complements", []))
    weight = item.get("weight")
    if weight:
        units = int(item.get("quantity") or 1)
        # weight_total: o peso já é o de todas as unidades (etiqueta); senão é por unidade
        total = float(weight) if item.get("weight_total") else float(weight) * units
        quantity = f'{round(total, 3):g} kg'.replace(".", ",")
        if units > 1 and mode != "summary": quantity = f"{units} un. · {quantity}"
    else:
        quantity = str(item.get("quantity", 1))
    return item, catalog.get("name") or item.get("name") or "ITEM", quantity, methods, steps, extras


DEFAULT_TEMPLATES = {
    "summary": {
        "before_items": ["order_number", "order_type", "order_datetime", "customer_name", "items_title"],
        "item_fields": ["item_name", "item_quantity", "item_subtotal", "item_observation"],
        "after_items": ["order_observation", "footer"],
    },
    "complete": {
        "before_items": ["shop_name", "shop_address", "shop_document", "order_number", "order_datetime", "delivery_person", "customer_name", "customer_phone", "delivery_address", "delivery_neighborhood", "delivery_complement", "delivery_reference", "items_title"],
        "item_fields": ["item_name", "item_quantity", "item_unit_price", "item_preparation", "item_assembly", "item_additions", "item_observation", "item_subtotal"],
        "after_items": ["order_observation", "subtotal", "delivery_fee", "discount", "adjustments", "total", "payment_method", "change_for", "footer"],
    },
}


def printable(value):
    text = str(value or "").strip()
    return "" if text.lower() in ("null", "undefined") else text


def build_receipt(job, paper_width=DEFAULT_WIDTH):
    order, mode = unwrap(job["order"]), job["receipt_mode"]
    options = job.get("receipt_options") or {}
    large = job.get("font_size") == "large"
    size, gap = (31 if large else 27), (40 if mode == "summary" else 7)
    customer, shop, address = unwrap(order.get("customer")), unwrap(order.get("shop")), unwrap(order.get("address"))
    created = datetime.fromisoformat(str(order.get("created_at", "")).replace("Z", "+00:00")) if order.get("created_at") else datetime.now()
    kind, r = ("RETIRADA" if order.get("withdrawal") else "DELIVERY"), Receipt(paper_width)
    template = options.get("template") or DEFAULT_TEMPLATES.get(mode, DEFAULT_TEMPLATES["summary"])
    before = {
        "shop_name": lambda: r.text(shop.get("name") or "Loja", 27, True, "center"),
        "shop_address": lambda: r.text(shop.get("address"), 23, align="center") if shop.get("address") else None,
        "shop_document": lambda: r.text(f'CNPJ: {shop["document"]}', 23, align="center") if shop.get("document") else None,
        "order_number": lambda: r.text(f'PEDIDO #{order.get("id")}', 31 if mode == "summary" else 29, True, "center" if mode == "summary" else "left"),
        "order_datetime": lambda: r.pair("Data/Hora:", created.strftime("%d/%m/%Y %H:%M"), 23),
        "order_type": lambda: r.text(f'[ {kind} ]', 26, align="center"),
        "delivery_person": lambda: r.pair("Entregador:", order["delivery_person"], 23) if order.get("delivery_person") else None,
        "customer_name": lambda: r.text(f'Cliente: {customer.get("name") or "Cliente"}', 25, align="center") if mode == "summary" else r.text(customer.get("name") or "Cliente", 24),
        "customer_phone": lambda: r.pair("Fone:", customer["cellphone"], 23) if customer.get("cellphone") else None,
        "delivery_address": lambda: r.text(", ".join(str(part) for part in (address.get("address"), address.get("number")) if part), 23) if not order.get("withdrawal") and address.get("address") else (r.text("Retirada na loja", 23) if order.get("withdrawal") else None),
        "delivery_neighborhood": lambda: r.pair("Bairro:", address["neighborhood"], 23) if address.get("neighborhood") else None,
        "delivery_complement": lambda: r.pair("Complemento:", address["complement"], 23) if address.get("complement") else None,
        "delivery_reference": lambda: r.pair("Referência:", address["reference"], 23) if address.get("reference") else None,
        "items_title": lambda: (r.rule(), r.text("ITENS PARA SEPARAÇÃO:" if mode == "summary" else "DETALHAMENTO DO PEDIDO:", 28 if mode == "summary" else 27, True), r.space(18)),
    }
    r.rule()
    for field in template.get("before_items", []):
        render = before.get(field)
        if render: render()
    items = order.get("items", {}).get("data", []) if isinstance(order.get("items"), dict) else order.get("items", [])
    for raw in items:
        item, name, quantity, methods, steps, extras = item_values(raw, mode)

        def print_quantity():
            units = int(item.get("quantity") or 1)
            if mode == "summary" and item.get("weight") and units > 1:
                r.pair("Quantidade:", f"{units} un.", size, True, gap)
            r.pair("Peso:" if item.get("weight") else "Quantidade:", quantity, size, mode == "summary", gap)

        def titled(key, default, text):
            if not text: return
            title = print_label((item.get("print_labels") or {}).get(key), default)
            if title: r.pair(f"{title}:", text, size, mode == "summary", gap)
            else: r.text(text, size, mode == "summary", gap=gap)

        item_fields = {
            "item_name": lambda: r.text(printable(name).upper(), size, True, gap=gap),
            "item_quantity": print_quantity,
            "item_unit_price": lambda: r.pair("Preço unitário:", money(item.get("price_with_discount") or item.get("price")), size, False, gap),
            "item_preparation": lambda: titled("prepare", "Preparo", methods),
            "item_assembly": lambda: titled("assembly", "Montagem", steps),
            "item_additions": lambda: titled("extras", "Adicionais", extras),
            "item_observation": lambda: r.pair("Obs:", printable(item.get("observation")), size, mode == "summary", gap) if printable(item.get("observation")) else None,
            "item_subtotal": lambda: r.amount("Valor:" if mode == "summary" else "Subtotal:", money(item.get("total_price"))),
        }
        for field in template.get("item_fields", []):
            render = item_fields.get(field)
            if render: render()
        r.space(28 if mode == "summary" else 18)

    payment_labels = {"cash":"DINHEIRO", "credit":"CARTÃO DE CRÉDITO", "debit":"CARTÃO DE DÉBITO", "manual_pix":"PIX DIRETO", "asaas_pix":"PIX AUTOMÁTICO", "food_voucher":"VALE ALIMENTAÇÃO / REFEIÇÃO", "store_credit":"FIADO"}
    change_for = float(order.get("change_for") or order.get("cash_change_for") or 0)
    total = float(order.get("total_price") or 0)
    adjustments = []
    for key, label in (("payment_adjustment_amount", "Ajuste no pagamento"), ("pickup_adjustment_amount", "Ajuste na retirada"), ("manual_adjustment", "Ajuste da loja")):
        value = float(order.get(key) or 0)
        if value: adjustments.append(f'{label}: {"-" if value < 0 else "+"}{money(abs(value))}')
    after = {
        "order_observation": lambda: (r.rule(), r.text("OBSERVAÇÃO:", 25, True), r.text(printable(order.get("observation")), 24)) if printable(order.get("observation")) else None,
        "subtotal": lambda: r.amount("Subtotal dos produtos:", money(order.get("total_items_price"))),
        "delivery_fee": lambda: r.amount("Taxa de entrega:", money(order.get("delivery_fee"))),
        "discount": lambda: r.amount("Desconto:", f'-{money(order.get("discount_amount"))}') if float(order.get("discount_amount") or 0) else None,
        "adjustments": lambda: [r.amount("Ajuste:", line) for line in adjustments],
        "total": lambda: (r.rule(False), r.amount("TOTAL A PAGAR:", money(total), True), r.rule()),
        "payment_method": lambda: (r.text("FORMA DE PAGAMENTO:", 27, True), r.pair("Pagamento:", payment_labels.get(order.get("payment_method"), str(order.get("payment_method") or "NÃO INFORMADO")), 23)),
        "change_for": lambda: (r.amount("Troco para:", money(change_for)), r.amount("Levar de troco:", money(max(0, change_for - total)))) if change_for else None,
        "footer": lambda: (r.rule(), r.text("--- VIA RESUMIDA ---" if mode == "summary" else "--- VIA DO CLIENTE ---", 26, True, "center"), *(((r.text("Obrigado pela preferência!", 23, align="center"), r.text("www.versadelivery.com.br", 22, align="center"))) if mode == "complete" else ())),
    }
    for field in template.get("after_items", []):
        render = after.get(field)
        if render: render()
    return r.render()


def escpos(rendered, paper_width=DEFAULT_WIDTH):
    svg, height, parts = rendered
    try:
        pixels = pillow_pixels(parts, height, paper_width)
    except ImportError:
        result = subprocess.run(
            ["magick", "svg:-", "-background", "white", "-alpha", "remove", "-colorspace", "Gray", "-threshold", "65%", "-depth", "8", "gray:-"],
            input=svg.encode(), check=True, capture_output=True,
        )
        pixels = result.stdout
    # Send raster graphics in bounded chunks. The Caysn prints GS v 0 cleanly;
    # ESC * 24-dot bands can overlap or clip lines on this printer.
    output = bytearray(b"\x1b@")
    width = int(paper_width)
    if len(pixels) != width * height:
        raise RuntimeError("Falha ao gerar a imagem térmica")
    bytes_per_row = (width + 7) // 8
    chunk_height = 120
    for top in range(0, height, chunk_height):
        rows = min(chunk_height, height - top)
        output.extend(b"\x1d\x76\x30\x00")
        output.extend(bytes((bytes_per_row & 255, bytes_per_row >> 8, rows & 255, rows >> 8)))
        for y in range(top, top + rows):
            row = y * width
            for byte_index in range(bytes_per_row):
                value = 0
                for bit in range(8):
                    x = byte_index * 8 + bit
                    if x < width and pixels[row + x] < 128:
                        value |= 1 << (7 - bit)
                output.append(value)
    return bytes(output) + b"\x1b\x64\x08\x1d\x56\x42\x04"


def pillow_pixels(parts, height, paper_width=DEFAULT_WIDTH):
    from PIL import Image, ImageDraw, ImageFont

    width = int(paper_width)
    margin = max(16, round(DEFAULT_MARGIN * width / DEFAULT_WIDTH))
    pair_value_x = round(190 * width / DEFAULT_WIDTH)
    image = Image.new("L", (width, height), 255)
    draw = ImageDraw.Draw(image)
    font = lambda size, bold=False: ImageFont.truetype(BOLD_FONT if bold else REGULAR_FONT, size)
    for kind, y, *args in parts:
        if kind == "rule":
            draw.line((margin, y, width - margin, y), fill=0, width=4 if args[0] else 2)
        elif kind == "text":
            value, size, bold, align = args; selected = font(size, bold)
            text_width = draw.textbbox((0, 0), value, font=selected)[2]
            x = margin if align == "left" else (int(paper_width) - text_width) // 2
            draw.text((x, y - size), value, font=selected, fill=0)
        elif kind == "pair":
            label, value, size, bold = args
            draw.text((margin, y - size), label, font=font(size), fill=0)
            draw.text((pair_value_x, y - size), value, font=font(size, bold), fill=0)
        else:
            label, value, size, bold = args; selected = font(size, bold)
            draw.text((margin, y - size), label, font=selected, fill=0)
            text_width = draw.textbbox((0, 0), value, font=selected)[2]
            draw.text((int(paper_width) - margin - text_width, y - size), value, font=selected, fill=0)
    return image.point(lambda pixel: 0 if pixel < 166 else 255).tobytes()
