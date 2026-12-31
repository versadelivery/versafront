import copy
import html
import os
import re
import subprocess
import unicodedata
from datetime import datetime
from functools import lru_cache
from pathlib import Path

DEFAULT_WIDTH = 576
# Iguais no web (receipt-layout.ts). A letra é a maior que cabe nas colunas:
# menos colunas = letra maior.
PAPER_COLUMNS = {
    576: {"large": 46, "medium": 56, "small": 68},
    384: {"large": 30, "medium": 37, "small": 45},
}
NO_CENTER_BLOCKS = {"item_quantity_unit", "item_name", "item_unit_price", "item_total_price"}
# Grande: só nos itens, com menos colunas e a letra esticada na altura (igual ao receipt-layout.ts).
ITEM_BLOCKS = {
    "items_title", "item_quantity_unit", "item_name", "item_unit_price",
    "item_total_price", "item_steps", "item_prepare", "item_extras",
}
LARGE_HEIGHT = 1.6
# Tamanho da letra no SVG (sem Pillow); igual ao RECEIPT_FONT_DOTS do web.
FONT_PX = {"large": 20, "medium": 16.6, "small": 13.3}
BLOCK_ORDER = (
    "shop_name",
    "shop_address",
    "shop_cnpj",
    "order_number",
    "order_type",
    "datetime",
    "customer_name",
    "customer_phone",
    "customer_address",
    "delivery_person",
    "items_title",
    "item_quantity_unit",
    "item_name",
    "item_unit_price",
    "item_total_price",
    "item_steps",
    "item_prepare",
    "item_extras",
    "order_observation",
    "delivery_observation",
    "financial_summary",
    "order_total",
    "payment",
    "footer",
)


def _block(enabled, bold=False, inverted=False, centered=False, font_size="medium"):
    return {
        "enabled": bool(enabled),
        "bold": bool(bold),
        "inverted": bool(inverted),
        "centered": bool(centered),
        "font_size": "small" if font_size == "small" else "medium",
    }


DEFAULT_BLOCKS = {
    "complete": {
        "shop_name": _block(True, bold=True, centered=True),
        "shop_address": _block(True, centered=True, font_size="small"),
        "shop_cnpj": _block(True, centered=True),
        "order_number": _block(True, bold=True, centered=True),
        "order_type": _block(True, bold=True, centered=True),
        "datetime": _block(True),
        "customer_name": _block(True),
        "customer_phone": _block(True),
        "customer_address": _block(True, font_size="small"),
        "delivery_person": _block(True),
        "items_title": _block(False),
        "item_quantity_unit": _block(True),
        "item_name": _block(True),
        "item_unit_price": _block(True),
        "item_total_price": _block(True),
        "item_steps": _block(True),
        "item_prepare": _block(True),
        "item_extras": _block(True),
        "order_observation": _block(True, font_size="small"),
        "delivery_observation": _block(True, font_size="small"),
        "financial_summary": _block(True),
        "order_total": _block(True, bold=True),
        "payment": _block(True),
        "footer": _block(True, centered=True),
    },
    "summary": {
        "shop_name": _block(False, bold=True, centered=True),
        "shop_address": _block(False, centered=True, font_size="small"),
        "shop_cnpj": _block(False, centered=True),
        "order_number": _block(True, bold=True, centered=True),
        "order_type": _block(True, bold=True, centered=True),
        "datetime": _block(True),
        "customer_name": _block(True),
        "customer_phone": _block(False),
        "customer_address": _block(False, font_size="small"),
        "delivery_person": _block(False),
        "items_title": _block(False),
        "item_quantity_unit": _block(True),
        "item_name": _block(True),
        "item_unit_price": _block(False),
        "item_total_price": _block(False),
        "item_steps": _block(True),
        "item_prepare": _block(True, bold=True, inverted=True),
        "item_extras": _block(True),
        "order_observation": _block(True, bold=True),
        "delivery_observation": _block(True, bold=True),
        "financial_summary": _block(False),
        "order_total": _block(False, bold=True),
        "payment": _block(False),
        "footer": _block(False, centered=True),
    },
}

PAYMENT_LABELS = {
    "cash": "Dinheiro",
    "credit": "Cartão de Crédito",
    "debit": "Cartão de Débito",
    "manual_pix": "PIX",
    "asaas_pix": "PIX Automático",
    "food_voucher": "Vale alimentação / refeição",
    "store_credit": "Fiado (a receber)",
}


def resolve_font(bold=False):
    if os.name == "nt":
        candidates = [
            "C:/Windows/Fonts/consolab.ttf" if bold else "C:/Windows/Fonts/consola.ttf",
            "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        ]
    else:
        candidates = [
            "/usr/share/fonts/noto/NotoSansMono-Bold.ttf" if bold else "/usr/share/fonts/noto/NotoSansMono-Regular.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
        ]
        try:
            style = "Noto Sans Mono:style=Bold" if bold else "Noto Sans Mono"
            matched = subprocess.run(["fc-match", "-f", "%{file}", style], capture_output=True, text=True, check=False).stdout.strip()
            if matched:
                candidates.insert(0, matched)
        except OSError:
            pass
    for candidate in candidates:
        if Path(candidate).is_file():
            return candidate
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


def money_plain(value):
    return f"{float(value or 0):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def money(value):
    return f"R$ {money_plain(value)}"


def columns_for(paper_width, font_size="medium"):
    width = 384 if int(paper_width) <= 420 else 576
    return PAPER_COLUMNS[width][font_size]


def resolve_blocks(mode, receipt_options=None):
    via = "summary" if mode == "summary" else "complete"
    base = copy.deepcopy(DEFAULT_BLOCKS[via])
    options = receipt_options or {}
    incoming_blocks = options.get("blocks")
    if isinstance(incoming_blocks, dict):
        for key in BLOCK_ORDER:
            raw = incoming_blocks.get(key)
            if not isinstance(raw, dict):
                continue
            target = base[key]
            if "enabled" in raw:
                target["enabled"] = bool(raw["enabled"])
            if "bold" in raw:
                target["bold"] = bool(raw["bold"])
            if "inverted" in raw:
                target["inverted"] = bool(raw["inverted"])
            if "centered" in raw:
                target["centered"] = False if key in NO_CENTER_BLOCKS else bool(raw["centered"])
            if raw.get("font_size") in ("small", "medium") or (raw.get("font_size") == "large" and key in ITEM_BLOCKS):
                target["font_size"] = raw["font_size"]
    elif via == "complete":
        if options.get("show_cnpj") is False:
            base["shop_cnpj"]["enabled"] = False
        if options.get("show_address") is False:
            base["shop_address"]["enabled"] = False
            base["customer_address"]["enabled"] = False
        if options.get("show_phone") is False:
            base["customer_phone"]["enabled"] = False
    for key in NO_CENTER_BLOCKS:
        base[key]["centered"] = False
    return base


def print_label(value, fallback):
    text = str(value or "").strip()
    if text == "":
        return fallback
    return None if text == "0" else text


def _normalize_token(text):
    decomposed = unicodedata.normalize("NFKD", text.strip().lower())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def prepare_and_observation(methods, observation):
    """Preparo e observação do item, cada um na sua linha; o que já saiu no preparo não se repete na observação."""
    seen = set()
    parts = []
    for raw in list(methods or []):
        name = str(raw.get("name", "") if isinstance(raw, dict) else raw).strip()
        if not name:
            continue
        key = _normalize_token(name)
        if key and key not in seen:
            seen.add(key)
            parts.append(name)
    obs = str(observation or "").strip()
    pieces = [piece.strip() for piece in re.split(r"[;,\n]+", obs) if piece.strip()]
    fresh = [piece for piece in pieces if _normalize_token(piece) not in seen]
    return "; ".join(parts), obs if len(fresh) == len(pieces) else "; ".join(fresh)


def order_observations(order):
    """Observação do pedido e da entrega. `observation` só vale com a API que ainda não manda `order_observation`."""
    order_obs = order["order_observation"] if "order_observation" in order else order.get("observation")
    delivery_obs = None if order.get("withdrawal") else order.get("delivery_observation")
    return str(order_obs or "").strip(), str(delivery_obs or "").strip()


def wrap_words(text, max_cols, indent=""):
    clean = " ".join(str(text or "").split())
    if not clean:
        return []
    available = max(4, max_cols - len(indent))
    # "R$ 10,00" conta como uma palavra só: o valor nunca se parte entre duas linhas.
    words = re.findall(r"(?:\S*R\$ )?\S+", clean)
    lines = []
    current = ""
    for word in words:
        if not current:
            if len(word) <= available:
                current = word
            else:
                for start in range(0, len(word), available):
                    chunk = word[start:start + available]
                    if len(chunk) == available:
                        lines.append(indent + chunk)
                    else:
                        current = chunk
        elif len(current) + 1 + len(word) <= available:
            current = f"{current} {word}"
        else:
            lines.append(indent + current)
            if len(word) <= available:
                current = word
            else:
                current = ""
                for start in range(0, len(word), available):
                    chunk = word[start:start + available]
                    if len(chunk) == available:
                        lines.append(indent + chunk)
                    else:
                        current = chunk
    if current:
        lines.append(indent + current)
    return lines


def format_weight_value(value, unit):
    num = float(value or 0)
    if str(unit or "").lower() == "g":
        if abs(num - round(num)) < 1e-6:
            return str(int(round(num)))
        return f"{round(num, 3):g}".replace(".", ",")
    millis = int(round(num * 1000))
    decimals = 2 if millis % 10 == 0 else 3
    return f"{num:,.{decimals}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def item_weight_and_unit(item, mode):
    item_type = str(item.get("item_type") or "unit")
    if item_type in ("by_value", "value"):
        return "by_value", None, None
    if item_type not in ("weight_per_kg", "weight_per_g"):
        return "unit", int(item.get("quantity") or 1), "un"

    unit = "g" if item_type == "weight_per_g" else "kg"
    use_requested = mode == "summary" and item.get("requested_weight") is not None
    raw_weight = item.get("requested_weight") if use_requested else item.get("weight")
    if raw_weight is None:
        return "unit", int(item.get("quantity") or 1), "un"
    is_total = bool(item.get("requested_weight_total") if use_requested else item.get("weight_total"))
    qty = int(item.get("quantity") or 1)
    total_w = float(raw_weight) if is_total else float(raw_weight) * qty
    return item_type, total_w, unit


def _parse_datetime(raw):
    if not raw:
        return datetime.now()
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if dt.tzinfo is not None:
            dt = dt.astimezone()
        return dt
    except ValueError:
        return datetime.now()


def _same_style(a, b):
    return (
        a["font_size"] == b["font_size"]
        and a["bold"] == b["bold"]
        and a["inverted"] == b["inverted"]
        and a["centered"] == b["centered"]
    )


def _format_payment_line(order):
    payments = order.get("payments") or []
    if payments:
        parts = []
        for entry in payments:
            method = PAYMENT_LABELS.get(entry.get("payment_method"), str(entry.get("payment_method") or ""))
            parts.append(f"{method} {money(entry.get('amount'))}")
        return " + ".join(parts)
    method = order.get("payment_method")
    if not method:
        return ""
    return PAYMENT_LABELS.get(method, str(method))


def _cash_due_amount(order):
    payments = order.get("payments") or []
    if payments:
        for entry in payments:
            if entry.get("payment_method") == "cash":
                return float(entry.get("amount") or 0)
        return None
    if order.get("payment_method") == "cash":
        return float(order.get("total_price") or 0)
    return None


def _apply_inverted_fallback(style, supports_inverted):
    if style["inverted"] and not supports_inverted:
        return {**style, "inverted": False, "bold": True}
    return style


def _line_font_size(styles):
    """A linha do item tem um tamanho só."""
    if any(s["enabled"] and s["font_size"] == "large" for s in styles):
        return "large"
    return "medium" if any(s["font_size"] != "small" for s in styles) else "small"


def _is_large(entry):
    return entry["kind"] == "line" and entry["font_size"] == "large"


def _emit_wrapped(lines_out, text, style, paper_width, indent="", supports_inverted=True):
    effective = _apply_inverted_fallback(style, supports_inverted)
    cols = columns_for(paper_width, effective["font_size"])
    for wrapped in wrap_words(text, cols, indent=indent):
        lines_out.append({
            "kind": "line",
            "segments": [{"text": wrapped, "bold": effective["bold"], "inverted": effective["inverted"]}],
            "right": None,
            "font_size": effective["font_size"],
            "centered": effective["centered"],
            "bold": effective["bold"],
            "inverted": effective["inverted"],
        })


def _emit_pair_right(lines_out, left_text, right_text, style, paper_width, supports_inverted=True):
    effective = _apply_inverted_fallback(style, supports_inverted)
    cols = columns_for(paper_width, effective["font_size"])
    wrapped = wrap_words(left_text, cols)
    if not wrapped:
        return
    if len(wrapped[-1]) + 1 + len(right_text) <= cols:
        for line in wrapped[:-1]:
            lines_out.append({
                "kind": "line",
                "segments": [{"text": line, "bold": effective["bold"], "inverted": effective["inverted"]}],
                "right": None,
                "font_size": effective["font_size"],
                "centered": effective["centered"],
                "bold": effective["bold"],
                "inverted": effective["inverted"],
            })
        lines_out.append({
            "kind": "line",
            "segments": [{"text": wrapped[-1], "bold": effective["bold"], "inverted": effective["inverted"]}],
            "right": {"text": right_text, "bold": effective["bold"], "inverted": effective["inverted"]},
            "font_size": effective["font_size"],
            "centered": False,
            "bold": effective["bold"],
            "inverted": effective["inverted"],
        })
    else:
        for line in wrapped:
            lines_out.append({
                "kind": "line",
                "segments": [{"text": line, "bold": effective["bold"], "inverted": effective["inverted"]}],
                "right": None,
                "font_size": effective["font_size"],
                "centered": effective["centered"],
                "bold": effective["bold"],
                "inverted": effective["inverted"],
            })
        lines_out.append({
            "kind": "line",
            "segments": [],
            "right": {"text": right_text, "bold": effective["bold"], "inverted": effective["inverted"]},
            "font_size": effective["font_size"],
            "centered": False,
            "bold": effective["bold"],
            "inverted": effective["inverted"],
        })


def _emit_item_line(lines_out, qty_text, name_text, right_text, qty_style, name_style, price_style, paper_width, supports_inverted=True):
    q_style = _apply_inverted_fallback(qty_style, supports_inverted)
    n_style = _apply_inverted_fallback(name_style, supports_inverted)
    p_style = _apply_inverted_fallback(price_style, supports_inverted)
    font_size = _line_font_size((q_style, n_style, p_style))
    cols = columns_for(paper_width, font_size)

    prefix_len = len(qty_text) + (1 if qty_text and name_text else 0)
    full_left = " ".join(part for part in (qty_text, name_text) if part).strip()
    if not full_left and not right_text:
        return

    if font_size == "large" and qty_text and name_text:
        # No Grande o nome quebra mais: a continuação fica alinhada embaixo do nome.
        wrapped = wrap_words(name_text, cols, " " * prefix_len)
        wrapped[0] = f"{qty_text} {wrapped[0].lstrip()}"
    else:
        wrapped = wrap_words(full_left, cols) if full_left else [""]

    def segments_for_line(line_text, is_first):
        if not line_text:
            return []
        if is_first and qty_text:
            if line_text.startswith(qty_text):
                rest = line_text[len(qty_text):]
                segs = [{"text": qty_text, "bold": q_style["bold"], "inverted": q_style["inverted"]}]
                if rest:
                    segs.append({"text": rest, "bold": n_style["bold"], "inverted": n_style["inverted"]})
                return segs
            if len(line_text) <= prefix_len:
                return [{"text": line_text, "bold": q_style["bold"], "inverted": q_style["inverted"]}]
        return [{"text": line_text, "bold": n_style["bold"], "inverted": n_style["inverted"]}]

    right_obj = {"text": right_text, "bold": p_style["bold"], "inverted": p_style["inverted"]} if right_text else None
    if right_obj and len(wrapped[-1]) + 1 + len(right_text) <= cols:
        for idx, line_text in enumerate(wrapped):
            is_last = idx == len(wrapped) - 1
            segs = segments_for_line(line_text, idx == 0)
            lines_out.append({
                "kind": "line",
                "segments": segs,
                "right": right_obj if is_last else None,
                "font_size": font_size,
                "centered": False,
                "bold": n_style["bold"],
                "inverted": False,
            })
    else:
        for idx, line_text in enumerate(wrapped):
            segs = segments_for_line(line_text, idx == 0)
            lines_out.append({
                "kind": "line",
                "segments": segs,
                "right": None,
                "font_size": font_size,
                "centered": False,
                "bold": n_style["bold"],
                "inverted": False,
            })
        if right_obj:
            lines_out.append({
                "kind": "line",
                "segments": [],
                "right": right_obj,
                "font_size": font_size,
                "centered": False,
                "bold": p_style["bold"],
                "inverted": False,
            })


def _item_table_spec(blocks, paper_width, items):
    active = [
        blocks[k]
        for k in ("item_quantity_unit", "item_name", "item_unit_price", "item_total_price")
        if blocks[k]["enabled"]
    ]
    font_size = _line_font_size(active) if active else "medium"
    cols = columns_for(paper_width, font_size)
    show_qty = blocks["item_quantity_unit"]["enabled"]
    show_unit = blocks["item_unit_price"]["enabled"]
    show_total = blocks["item_total_price"]["enabled"]
    use_table = cols >= 42 and (show_unit or show_total)
    if not use_table:
        return {
            "use_table": False,
            "font_size": font_size,
            "cols": cols,
            "show_qty": show_qty,
            "show_unit": show_unit,
            "show_total": show_total,
            "qty_w": 0,
            "desc_w": cols,
            "unit_w": 0,
            "total_w": 0,
            "sub_indent": "    " if show_qty else "",
        }
    # As colunas de valor crescem com o maior valor do pedido, para ele nunca passar da margem.
    rows = [unwrap(raw) for raw in items]
    qty_w = 6 if show_qty else 0
    unit_w = max([10] + [len(money_plain(i.get("price_with_discount") or i.get("price"))) + 3 for i in rows]) if show_unit else 0
    unit_gap = 1 if show_unit else 0
    total_w = max([8] + [len(money_plain(i.get("total_price"))) for i in rows]) if show_total else 0
    total_gap = 1 if show_total else 0
    desc_w = max(10, cols - qty_w - unit_gap - unit_w - total_gap - total_w)
    return {
        "use_table": True,
        "font_size": font_size,
        "cols": cols,
        "show_qty": show_qty,
        "show_unit": show_unit,
        "show_total": show_total,
        "qty_w": qty_w,
        "desc_w": desc_w,
        "unit_w": unit_w,
        "total_w": total_w,
        "sub_indent": " " * qty_w,
    }


def _emit_table_header(lines_out, spec):
    parts = []
    if spec["show_qty"]:
        parts.append("UNID.".ljust(spec["qty_w"]))
    parts.append("DESCRIÇÃO".ljust(spec["desc_w"]))
    if spec["show_unit"]:
        parts.append(" " + "$ / un".rjust(spec["unit_w"]))
    if spec["show_total"]:
        parts.append(" " + "VALOR".rjust(spec["total_w"]))
    header_text = "".join(parts)
    lines_out.append({
        "kind": "line",
        "segments": [{"text": header_text, "bold": False, "inverted": False}],
        "right": None,
        "font_size": spec["font_size"],
        "centered": False,
        "bold": False,
        "inverted": False,
    })
    lines_out.append({"kind": "rule", "text": "-" * spec["cols"], "font_size": spec["font_size"]})


def _emit_tabular_item(lines_out, qty_text, name_text, unit_text, total_text, blocks, spec, supports_inverted=True):
    q_style = _apply_inverted_fallback(blocks["item_quantity_unit"], supports_inverted)
    n_style = _apply_inverted_fallback(blocks["item_name"], supports_inverted)
    u_style = _apply_inverted_fallback(blocks["item_unit_price"], supports_inverted)
    p_style = _apply_inverted_fallback(blocks["item_total_price"], supports_inverted)

    name_lines = wrap_words(name_text, spec["desc_w"]) if name_text else [""]
    first_name = name_lines[0] if name_lines else ""

    segs = []
    if spec["show_qty"]:
        if qty_text:
            segs.append({"text": qty_text, "bold": q_style["bold"], "inverted": q_style["inverted"]})
        pad_q = max(0, spec["qty_w"] - len(qty_text))
        if pad_q:
            segs.append({"text": " " * pad_q, "bold": False, "inverted": False})

    if first_name:
        segs.append({"text": first_name, "bold": n_style["bold"], "inverted": n_style["inverted"]})
    pad_d = max(0, spec["desc_w"] - len(first_name))
    if pad_d:
        segs.append({"text": " " * pad_d, "bold": False, "inverted": False})

    if spec["show_unit"]:
        pad_u = 1 + max(0, spec["unit_w"] - len(unit_text))
        segs.append({"text": " " * pad_u, "bold": False, "inverted": False})
        if unit_text:
            segs.append({"text": unit_text, "bold": u_style["bold"], "inverted": u_style["inverted"]})

    if spec["show_total"]:
        pad_t = 1 + max(0, spec["total_w"] - len(total_text))
        segs.append({"text": " " * pad_t, "bold": False, "inverted": False})
        if total_text:
            segs.append({"text": total_text, "bold": p_style["bold"], "inverted": p_style["inverted"]})

    lines_out.append({
        "kind": "line",
        "segments": segs,
        "right": None,
        "font_size": spec["font_size"],
        "centered": False,
        "bold": n_style["bold"],
        "inverted": False,
    })

    for extra_name in name_lines[1:]:
        cont_segs = []
        if spec["qty_w"]:
            cont_segs.append({"text": " " * spec["qty_w"], "bold": False, "inverted": False})
        cont_segs.append({"text": extra_name, "bold": n_style["bold"], "inverted": n_style["inverted"]})
        lines_out.append({
            "kind": "line",
            "segments": cont_segs,
            "right": None,
            "font_size": spec["font_size"],
            "centered": False,
            "bold": n_style["bold"],
            "inverted": False,
        })


def _safe_int(value, default=0):
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return default


def is_multishop_order(order, shop=None):
    attrs = unwrap(order)
    shop_attrs = unwrap(shop) if shop is not None else unwrap(attrs.get("shop"))
    if attrs.get("is_multishop") is True or shop_attrs.get("is_multishop") is True:
        return True
    if _safe_int(attrs.get("published_shops_count")) > 1:
        return True
    if _safe_int(shop_attrs.get("published_shops_count")) > 1:
        return True
    return False


def build_receipt_lines(job, paper_width=DEFAULT_WIDTH, supports_inverted=True):
    order = unwrap(job["order"])
    mode = "summary" if job.get("receipt_mode") == "summary" else "complete"
    blocks = resolve_blocks(mode, job.get("receipt_options"))
    customer = unwrap(order.get("customer"))
    shop = unwrap(order.get("shop"))
    address = unwrap(order.get("address"))
    withdrawal = bool(order.get("withdrawal"))
    table_number = order.get("table_number")
    multishop = is_multishop_order(order, shop)

    lines = []

    # --- Header ---
    shop_name = str(shop.get("name") or order.get("shop_name") or "").strip()
    if (blocks["shop_name"]["enabled"] or multishop) and shop_name:
        _emit_wrapped(lines, shop_name, blocks["shop_name"], paper_width, supports_inverted=supports_inverted)

    if blocks["shop_address"]["enabled"] and str(shop.get("address") or "").strip():
        _emit_wrapped(lines, shop["address"], blocks["shop_address"], paper_width, supports_inverted=supports_inverted)

    if blocks["shop_cnpj"]["enabled"] and str(shop.get("document") or "").strip():
        _emit_wrapped(lines, f"CNPJ: {shop['document']}", blocks["shop_cnpj"], paper_width, supports_inverted=supports_inverted)

    order_num_text = f"PEDIDO #{order.get('id')}" if order.get("id") is not None else ""
    order_type_text = f"MESA {table_number}" if table_number else ("RETIRADA" if withdrawal else "DELIVERY")
    b_num, b_type = blocks["order_number"], blocks["order_type"]
    if b_num["enabled"] and b_type["enabled"] and order_num_text and _same_style(b_num, b_type):
        combined = f"{order_num_text} · {order_type_text}"
        if len(combined) <= columns_for(paper_width, b_num["font_size"]):
            _emit_wrapped(lines, combined, b_num, paper_width, supports_inverted=supports_inverted)
        else:
            _emit_wrapped(lines, order_num_text, b_num, paper_width, supports_inverted=supports_inverted)
            _emit_wrapped(lines, order_type_text, b_type, paper_width, supports_inverted=supports_inverted)
    else:
        if b_num["enabled"] and order_num_text:
            _emit_wrapped(lines, order_num_text, b_num, paper_width, supports_inverted=supports_inverted)
        if b_type["enabled"]:
            _emit_wrapped(lines, order_type_text, b_type, paper_width, supports_inverted=supports_inverted)

    # Compact meta row: datetime · customer_name · customer_phone
    scheduled = order.get("scheduled_for")
    dt = _parse_datetime(scheduled or order.get("created_at"))
    dt_text = f"Agend. {dt:%d/%m/%Y %H:%M}" if scheduled else f"{dt:%d/%m/%Y %H:%M}"
    cust_name = str(customer.get("name") or order.get("customer_name") or "").strip()
    raw_phone = str(customer.get("cellphone") or order.get("customer_phone") or "").strip()
    cust_phone = "" if raw_phone.upper() == "N/A" else raw_phone

    meta_entries = []
    if blocks["datetime"]["enabled"] and dt_text:
        meta_entries.append((dt_text, blocks["datetime"]))
    if blocks["customer_name"]["enabled"] and cust_name:
        meta_entries.append((cust_name, blocks["customer_name"]))
    if blocks["customer_phone"]["enabled"] and cust_phone:
        meta_entries.append((cust_phone, blocks["customer_phone"]))

    idx = 0
    while idx < len(meta_entries):
        text_cur, style_cur = meta_entries[idx]
        group = [text_cur]
        while idx + 1 < len(meta_entries) and _same_style(style_cur, meta_entries[idx + 1][1]):
            idx += 1
            group.append(meta_entries[idx][0])
        cols = columns_for(paper_width, style_cur["font_size"])
        packed = []
        current = ""
        for item_text in group:
            candidate = f"{current} · {item_text}" if current else item_text
            if len(candidate) <= cols:
                current = candidate
            else:
                if current:
                    packed.append(current)
                current = item_text
        if current:
            packed.append(current)
        for line_text in packed:
            _emit_wrapped(lines, line_text, style_cur, paper_width, supports_inverted=supports_inverted)
        idx += 1

    if not withdrawal and blocks["customer_address"]["enabled"]:
        street = str(address.get("address") or "").strip()
        number = str(address.get("number") or "").strip()
        neighborhood = str(address.get("neighborhood") or "").strip()
        complement = str(address.get("complement") or "").strip()
        reference = str(address.get("reference") or "").strip()
        street_part = ", ".join(p for p in (street, number) if p)
        addr_line1 = " - ".join(p for p in (street_part, neighborhood) if p)
        addr_line2 = " · ".join(p for p in (complement, f"Ref.: {reference}" if reference else "") if p)
        if addr_line1:
            _emit_wrapped(lines, addr_line1, blocks["customer_address"], paper_width, supports_inverted=supports_inverted)
        if addr_line2:
            _emit_wrapped(lines, addr_line2, blocks["customer_address"], paper_width, supports_inverted=supports_inverted)

    delivery_person = str(order.get("delivery_person") or "").strip()
    if not withdrawal and blocks["delivery_person"]["enabled"] and delivery_person:
        _emit_wrapped(lines, f"Entregador: {delivery_person}", blocks["delivery_person"], paper_width, supports_inverted=supports_inverted)

    items = order.get("items", {}).get("data", []) if isinstance(order.get("items"), dict) else (order.get("items") or [])
    table_spec = _item_table_spec(blocks, paper_width, items)
    if lines and items:
        if blocks["items_title"]["enabled"]:
            t_style = _apply_inverted_fallback(blocks["items_title"], supports_inverted)
            cols = columns_for(paper_width, t_style["font_size"])
            label = " ITENS "
            pad = max(2, (cols - len(label)) // 2)
            title_line = ("-" * pad + label + "-" * (cols - pad - len(label)))[:cols]
            lines.append({
                "kind": "line",
                "segments": [{"text": title_line, "bold": t_style["bold"], "inverted": t_style["inverted"]}],
                "right": None,
                "font_size": t_style["font_size"],
                "centered": t_style["centered"],
                "bold": t_style["bold"],
                "inverted": t_style["inverted"],
            })
        else:
            lines.append({"kind": "rule", "text": "-" * columns_for(paper_width, "medium"), "font_size": "medium"})

    if items and table_spec["use_table"]:
        _emit_table_header(lines, table_spec)

    sub_indent = table_spec["sub_indent"]

    # --- Items ---
    for raw in items:
        item = unwrap(raw)
        catalog = unwrap(item.get("catalog_item"))
        display_name = str(
            item.get("print_name") or catalog.get("print_name") or catalog.get("name") or item.get("name") or "Item"
        ).strip()
        kind, qty_val, unit = item_weight_and_unit(item, mode)
        is_by_value = kind == "by_value"
        is_weight = kind in ("weight_per_kg", "weight_per_g")
        qty_units = max(1, int(item.get("quantity") or 1))
        unit_price = float(item.get("price_with_discount") or item.get("price") or 0)
        unit_suffix = unit if is_weight else "un"

        shown_name = display_name if blocks["item_name"]["enabled"] else ""

        if is_by_value:
            val = float(item.get("total_price") or item.get("price") or 0)
            _emit_item_line(
                lines,
                f"{money(val)} x",
                shown_name,
                "",
                blocks["item_quantity_unit"],
                blocks["item_name"],
                blocks["item_total_price"],
                paper_width,
                supports_inverted=supports_inverted,
            )
        elif table_spec["use_table"]:
            qty_cell = f"{qty_units:02d}x" if table_spec["show_qty"] else ""
            unit_cell = f"{money_plain(unit_price)}/{unit_suffix}" if (table_spec["show_unit"] and unit_price > 0) else ""
            total_cell = money_plain(item.get("total_price")) if table_spec["show_total"] else ""
            _emit_tabular_item(
                lines,
                qty_cell,
                shown_name,
                unit_cell,
                total_cell,
                blocks,
                table_spec,
                supports_inverted=supports_inverted,
            )
        else:
            shown_qty = f"{qty_units:02d}x" if table_spec["show_qty"] else ""
            shown_total = money(item.get("total_price")) if table_spec["show_total"] else ""
            _emit_item_line(
                lines,
                shown_qty,
                shown_name,
                shown_total,
                blocks["item_quantity_unit"],
                blocks["item_name"],
                blocks["item_total_price"],
                paper_width,
                supports_inverted=supports_inverted,
            )

        # Weight subline (individual or total + average when qty > 1)
        if is_weight and blocks["item_quantity_unit"]["enabled"]:
            weight_str = f"{format_weight_value(qty_val, unit)} {unit}"
            if qty_units > 1:
                avg_weight = round(qty_val / qty_units, 3)
                weight_line = f"Peso: {weight_str} (Peso médio: {format_weight_value(avg_weight, unit)} {unit}/un.)"
            else:
                weight_line = f"Peso: {weight_str}"
            _emit_wrapped(
                lines,
                weight_line,
                blocks["item_quantity_unit"],
                paper_width,
                indent=sub_indent,
                supports_inverted=supports_inverted,
            )

        # Unit price subline only in compact non-tabular mode (e.g. 58mm medium)
        if not table_spec["use_table"] and blocks["item_unit_price"]["enabled"] and not is_by_value and unit_price > 0:
            _emit_wrapped(
                lines,
                f"({money(unit_price)}/{unit_suffix})",
                blocks["item_unit_price"],
                paper_width,
                indent=sub_indent,
                supports_inverted=supports_inverted,
            )

        # Assembly steps
        if blocks["item_steps"]["enabled"]:
            for step in item.get("selected_steps") or []:
                if step.get("include_in_print") is False:
                    continue
                opt = str(step.get("option_name") or "").strip()
                if not opt:
                    continue
                step_name = str(step.get("step_name") or "").strip()
                raw_pl = step.get("print_label")
                if raw_pl is not None and str(raw_pl).strip() != "":
                    lbl = print_label(raw_pl, step_name)
                else:
                    lbl = None if step_name == "0" else (step_name or None)
                text = f"{lbl}: {opt}" if lbl else opt
                _emit_wrapped(lines, text, blocks["item_steps"], paper_width, indent=sub_indent, supports_inverted=supports_inverted)

        # Prepare, then item observation on its own labeled line
        if blocks["item_prepare"]["enabled"]:
            prepare, item_obs = prepare_and_observation(item.get("selected_prepare_methods"), item.get("observation"))
            if prepare:
                labels = item.get("print_labels") or {}
                prep_label = print_label(labels.get("prepare"), "Preparo")
                prep_text = f"{prep_label}: {prepare}" if prep_label else prepare
                _emit_wrapped(lines, prep_text, blocks["item_prepare"], paper_width, indent=sub_indent, supports_inverted=supports_inverted)
            if item_obs:
                _emit_wrapped(lines, f"Obs. do item: {item_obs}", blocks["item_prepare"], paper_width, indent=sub_indent, supports_inverted=supports_inverted)

        # Extras & complements
        if blocks["item_extras"]["enabled"]:
            extras_entries = list(item.get("selected_extras") or []) + list(item.get("complements") or [])
            formatted_extras = []
            for entry in extras_entries:
                ename = str(entry.get("name") or "").strip()
                if not ename:
                    continue
                eprice = float(entry.get("price") or 0)
                if mode == "complete" and eprice > 0:
                    formatted_extras.append(f"{ename} ({money(eprice)})")
                else:
                    formatted_extras.append(ename)
            if formatted_extras:
                labels = item.get("print_labels") or {}
                custom_extras = str(labels.get("extras") or "").strip()
                joined = ", ".join(formatted_extras)
                if custom_extras == "0":
                    extras_text = joined
                elif custom_extras and custom_extras.lower() not in ("adicionais", "adicional"):
                    extras_text = f"{custom_extras}: {joined}"
                else:
                    default_lbl = "Adicional" if len(formatted_extras) == 1 else "Adicionais"
                    extras_text = f"{default_lbl}: {joined}"
                _emit_wrapped(lines, extras_text, blocks["item_extras"], paper_width, indent=sub_indent, supports_inverted=supports_inverted)

    # --- Post-items section ---
    post_lines = []
    order_obs, delivery_obs = order_observations(order)
    if blocks["order_observation"]["enabled"] and order_obs:
        _emit_wrapped(post_lines, f"Obs. do pedido: {order_obs}", blocks["order_observation"], paper_width, supports_inverted=supports_inverted)
    if blocks["delivery_observation"]["enabled"] and delivery_obs:
        _emit_wrapped(post_lines, f"Obs. da entrega: {delivery_obs}", blocks["delivery_observation"], paper_width, supports_inverted=supports_inverted)

    if blocks["financial_summary"]["enabled"]:
        _emit_pair_right(post_lines, "Produtos:", money(order.get("total_items_price")), blocks["financial_summary"], paper_width, supports_inverted=supports_inverted)
        delivery_fee = float(order.get("delivery_fee") or 0)
        if not withdrawal and delivery_fee > 0:
            _emit_pair_right(post_lines, "Entrega:", money(delivery_fee), blocks["financial_summary"], paper_width, supports_inverted=supports_inverted)
        discount = float(order.get("discount_amount") or 0)
        if discount > 0:
            _emit_pair_right(post_lines, "Desconto:", f"-{money(discount)}", blocks["financial_summary"], paper_width, supports_inverted=supports_inverted)
        adjustments = (
            (order.get("payment_adjustment_amount"), "Desconto no pagamento:", "Acréscimo no pagamento:"),
            (order.get("pickup_adjustment_amount"), "Desconto na retirada:", "Acréscimo na retirada:"),
            (order.get("manual_adjustment"), "Desconto da loja:", "Acréscimo da loja:"),
        )
        for raw_adj, neg_label, pos_label in adjustments:
            val = float(raw_adj or 0)
            if abs(val) < 1e-6:
                continue
            sign = "-" if val < 0 else "+"
            label = neg_label if val < 0 else pos_label
            _emit_pair_right(post_lines, label, f"{sign}{money(abs(val))}", blocks["financial_summary"], paper_width, supports_inverted=supports_inverted)

    if blocks["order_total"]["enabled"]:
        _emit_pair_right(post_lines, "TOTAL:", money(order.get("total_price")), blocks["order_total"], paper_width, supports_inverted=supports_inverted)

    if blocks["payment"]["enabled"]:
        payment_text = _format_payment_line(order)
        if payment_text:
            _emit_wrapped(post_lines, f"Pagamento: {payment_text}", blocks["payment"], paper_width, supports_inverted=supports_inverted)
        cash_due = _cash_due_amount(order)
        change_for = float(order.get("change_for") or order.get("cash_change_for") or 0)
        if cash_due is not None and change_for > 0:
            change_back = max(0.0, change_for - cash_due)
            _emit_wrapped(post_lines, f"Troco para: {money(change_for)}", blocks["payment"], paper_width, supports_inverted=supports_inverted)
            _emit_wrapped(post_lines, f"Levar de troco: {money(change_back)}", blocks["payment"], paper_width, supports_inverted=supports_inverted)

    if blocks["footer"]["enabled"]:
        _emit_wrapped(post_lines, "Obrigado pela preferência!", blocks["footer"], paper_width, supports_inverted=supports_inverted)

    if post_lines:
        if lines:
            lines.append({"kind": "rule", "text": "-" * columns_for(paper_width, "medium"), "font_size": "medium"})
        lines.extend(post_lines)

    return lines


def plain_text_receipt(job, paper_width=DEFAULT_WIDTH, supports_inverted=True):
    rows = []
    for entry in build_receipt_lines(job, paper_width=paper_width, supports_inverted=supports_inverted):
        if entry["kind"] == "rule":
            rows.append(entry["text"])
            continue
        cols = columns_for(paper_width, entry["font_size"])
        left = "".join(seg["text"] for seg in entry["segments"])
        right = entry["right"]["text"] if entry["right"] else ""
        if right:
            gap = max(1, cols - len(left) - len(right))
            rows.append(f"{left}{' ' * gap}{right}")
        elif entry["centered"]:
            rows.append(" " * ((cols - len(left)) // 2) + left)
        else:
            rows.append(left)
    return "\n".join(rows)


@lru_cache(maxsize=32)
def _calibrated_font_px(paper_width, font_size):
    from PIL import ImageFont

    width = int(paper_width)
    margin = 6 if width <= 420 else 8
    cols = columns_for(width, font_size)
    usable = width - 2 * margin
    best = 12
    for size in range(10, 36):
        # Motor básico fixo: com o outro (raqm), a mesma fonte mede diferente e a letra varia entre PCs.
        fnt = ImageFont.truetype(REGULAR_FONT, size, layout_engine=ImageFont.Layout.BASIC)
        if fnt.getlength("0" * cols) <= usable:
            best = size
        else:
            break
    return best, margin


def build_receipt(job, paper_width=DEFAULT_WIDTH, supports_inverted=True):
    width = int(paper_width)
    lines = build_receipt_lines(job, paper_width=width, supports_inverted=supports_inverted)
    svg, height = _render_svg(lines, width)
    return svg, height, lines


def _render_svg(lines, width):
    margin = 6 if width <= 420 else 8
    y = 8
    svg_parts = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="__H__">', '<rect width="100%" height="100%" fill="white"/>']
    for entry in lines:
        px = FONT_PX[entry["font_size"]]
        if entry["kind"] == "rule":
            row_h = int(px * 1.1)
            mid_y = y + row_h // 2
            svg_parts.append(f'<line x1="{margin}" y1="{mid_y}" x2="{width - margin}" y2="{mid_y}" stroke="black" stroke-width="2" stroke-dasharray="6,4"/>')
            y += row_h
            continue
        has_inv = entry["inverted"] or any(s["inverted"] for s in entry["segments"]) or bool(entry["right"] and entry["right"]["inverted"])
        row_h = int(px * 1.24) + (6 if has_inv else 2)
        first_part = len(svg_parts)
        if entry["inverted"]:
            svg_parts.append(f'<rect x="{margin}" y="{y}" width="{width - 2 * margin}" height="{row_h - 1}" fill="black"/>')
        # Espaço normal repetido some no SVG e desmonta as colunas.
        left_text = "".join(s["text"] for s in entry["segments"]).replace(" ", "\u00a0")
        right_text = entry["right"]["text"].replace(" ", "\u00a0") if entry["right"] else ""
        text_y = y + px + (2 if has_inv else 0)
        fill = "white" if entry["inverted"] else "black"
        weight = 700 if entry["bold"] else 400
        if entry["centered"] and not right_text:
            svg_parts.append(f'<text x="{width // 2}" y="{text_y}" text-anchor="middle" fill="{fill}" font-family="Noto Sans Mono" font-size="{px}" font-weight="{weight}">{html.escape(left_text)}</text>')
        else:
            if left_text:
                svg_parts.append(f'<text x="{margin}" y="{text_y}" fill="{fill}" font-family="Noto Sans Mono" font-size="{px}" font-weight="{weight}">{html.escape(left_text)}</text>')
            if right_text:
                r_weight = 700 if entry["right"]["bold"] else 400
                r_fill = "white" if entry["right"]["inverted"] else "black"
                svg_parts.append(f'<text x="{width - margin}" y="{text_y}" text-anchor="end" fill="{r_fill}" font-family="Noto Sans Mono" font-size="{px}" font-weight="{r_weight}">{html.escape(right_text)}</text>')
        if _is_large(entry):
            svg_parts[first_part:] = [f'<g transform="translate(0,{y}) scale(1,{LARGE_HEIGHT}) translate(0,-{y})">', *svg_parts[first_part:], "</g>"]
            row_h = int(row_h * LARGE_HEIGHT)
        y += row_h
    height = y + 8
    svg_parts[0] = svg_parts[0].replace("__H__", str(height))
    svg_parts.append("</svg>")
    return "".join(svg_parts), height


def pillow_pixels(lines, _height_hint, paper_width=DEFAULT_WIDTH):
    from PIL import Image, ImageDraw, ImageFont

    width = int(paper_width)
    fonts = {}

    def get_font(font_size, bold=False):
        key = (font_size, bold)
        if key not in fonts:
            px, margin = _calibrated_font_px(width, font_size)
            fonts[key] = (ImageFont.truetype(BOLD_FONT if bold else REGULAR_FONT, px, layout_engine=ImageFont.Layout.BASIC), px, margin)
        return fonts[key]

    layout = []
    y = 6
    for entry in lines:
        _, px, margin = get_font(entry["font_size"], False)
        if entry["kind"] == "rule":
            row_h = max(14, int(px * 0.9))
            layout.append((entry, y, row_h, px, margin))
            y += row_h
            continue
        has_inv = entry["inverted"] or any(s["inverted"] for s in entry["segments"]) or bool(entry["right"] and entry["right"]["inverted"])
        row_h = int(px * 1.24) + (6 if has_inv else 2)
        layout.append((entry, y, row_h, px, margin))
        y += row_h

    total_height = max(24, y + 6)
    image = Image.new("L", (width, total_height), 255)
    draw = ImageDraw.Draw(image)

    for entry, top_y, row_h, px, margin in layout:
        if entry["kind"] == "rule":
            fnt, _, _ = get_font(entry["font_size"], False)
            draw.text((margin, top_y), entry["text"], font=fnt, fill=0)
            continue

        has_inv = entry["inverted"] or any(s["inverted"] for s in entry["segments"]) or bool(entry["right"] and entry["right"]["inverted"])
        text_y = top_y + (3 if has_inv else 1)

        if entry["inverted"]:
            draw.rectangle((margin, top_y, width - margin, top_y + row_h - 1), fill=0)

        right = entry["right"]
        if entry["centered"] and not right:
            full_text = "".join(s["text"] for s in entry["segments"])
            fnt, _, _ = get_font(entry["font_size"], entry["bold"])
            tw = draw.textlength(full_text, font=fnt)
            x = max(margin, (width - tw) / 2)
            draw.text((x, text_y), full_text, font=fnt, fill=255 if entry["inverted"] else 0)
            continue

        x = float(margin)
        for seg in entry["segments"]:
            fnt, _, _ = get_font(entry["font_size"], seg["bold"])
            seg_w = draw.textlength(seg["text"], font=fnt)
            if seg["inverted"] and not entry["inverted"]:
                draw.rectangle((x - 1, top_y, x + seg_w + 1, top_y + row_h - 1), fill=0)
            fill = 255 if (seg["inverted"] or entry["inverted"]) else 0
            draw.text((x, text_y), seg["text"], font=fnt, fill=fill)
            x += seg_w

        if right:
            rfnt, _, _ = get_font(entry["font_size"], right["bold"])
            rw = draw.textlength(right["text"], font=rfnt)
            rx = max(margin, width - margin - rw)
            if right["inverted"] and not entry["inverted"]:
                draw.rectangle((rx - 2, top_y, width - margin, top_y + row_h - 1), fill=0)
            rfill = 255 if (right["inverted"] or entry["inverted"]) else 0
            draw.text((rx, text_y), right["text"], font=rfnt, fill=rfill)

    if any(_is_large(entry) for entry, *_ in layout):
        image, total_height = _stretch_large_rows(image, layout)
    return image.point(lambda pixel: 0 if pixel < 160 else 255).tobytes(), total_height


def _stretch_large_rows(image, layout):
    """Remonta a imagem por faixas, esticando só a altura das linhas Grandes."""
    from PIL import Image

    width = image.width
    rows = [(entry, top, h, int(h * LARGE_HEIGHT) if _is_large(entry) else h) for entry, top, h, _, _ in layout]
    total = max(24, 6 + sum(new_h for *_, new_h in rows) + 6)
    out = Image.new("L", (width, total), 255)
    y = 6
    for _, top, h, new_h in rows:
        band = image.crop((0, top, width, top + h))
        out.paste(band if new_h == h else band.resize((width, new_h), Image.BICUBIC), (0, y))
        y += new_h
    return out, total


def escpos(rendered, paper_width=DEFAULT_WIDTH):
    svg, height, lines = rendered
    width = int(paper_width)
    try:
        pixels, height = pillow_pixels(lines, height, width)
    except ImportError:
        result = subprocess.run(
            ["magick", "svg:-", "-background", "white", "-alpha", "remove", "-colorspace", "Gray", "-threshold", "65%", "-depth", "8", "gray:-"],
            input=svg.encode(),
            check=True,
            capture_output=True,
        )
        pixels = result.stdout

    output = bytearray(b"\x1b@")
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
    # Minimal paper feed for cutter
    return bytes(output) + b"\x1b\x64\x04\x1d\x56\x42\x00"
