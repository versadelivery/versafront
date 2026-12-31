import pytest
import receipt
from receipt import (
    BLOCK_ORDER,
    DEFAULT_BLOCKS,
    NO_CENTER_BLOCKS,
    build_receipt,
    build_receipt_lines,
    columns_for,
    escpos,
    pillow_pixels,
    plain_text_receipt,
    resolve_blocks,
)


def sample_order(**overrides):
    base = {
        "id": 1048,
        "created_at": "2026-12-02T19:42:00",
        "withdrawal": False,
        "delivery_person": "Marcos",
        "order_observation": "enviar talheres",
        "delivery_observation": "entregar na portaria",
        # Texto único da API para clientes antigos: nunca sai junto dos campos novos
        "observation": "enviar talheres\nOBS. DA ENTREGA: entregar na portaria",
        "total_items_price": 74.0,
        "delivery_fee": 6.0,
        "discount_amount": 5.0,
        "payment_adjustment_amount": 0.0,
        "pickup_adjustment_amount": 0.0,
        "manual_adjustment": 0.0,
        "total_price": 75.0,
        "payment_method": "manual_pix",
        "change_for": 100.0,
        "shop": {
            "name": "Bistrô da Praça",
            "address": "Av. Central, 400 - Centro",
            "document": "12.345.678/0001-90",
        },
        "customer": {
            "name": "Ana Souza",
            "cellphone": "(11) 99999-1234",
        },
        "address": {
            "address": "Rua das Flores",
            "number": "125",
            "neighborhood": "Centro",
            "complement": "ap. 34",
            "reference": "portão preto",
        },
        "items": [
            {
                "name": "X-Burger Artesanal Catálogo",
                "print_name": "X-Burger Artesanal",
                "item_type": "unit",
                "quantity": 2,
                "price": 24.0,
                "total_price": 56.0,
                "selected_extras": [{"name": "bacon", "price": 4.0}, {"name": "cheddar", "price": 0.0}],
                "complements": [],
                "selected_prepare_methods": [{"name": "sem cebola"}],
                "observation": "sem cebola, sem tomate",
                "selected_steps": [
                    {"step_name": "Ponto da carne", "print_label": "Ponto", "include_in_print": True, "option_name": "Ao ponto"},
                    {"step_name": "Embalagem", "print_label": "0", "include_in_print": False, "option_name": "Caixa"},
                ],
            },
            {
                "name": "Frango Inteiro",
                "item_type": "weight_per_kg",
                "quantity": 1,
                "weight": 1.62,
                "requested_weight": 1.5,
                "weight_total": True,
                "requested_weight_total": True,
                "price": 10.0,
                "total_price": 16.2,
                "selected_extras": [],
                "complements": [],
                "selected_prepare_methods": [],
                "selected_steps": [],
            },
            {
                "name": "Pimenta do reino",
                "item_type": "weight_per_g",
                "quantity": 1,
                "weight": 35,
                "requested_weight": 35,
                "weight_total": True,
                "requested_weight_total": True,
                "price": 0.0,
                "total_price": 1.8,
                "selected_extras": [],
                "complements": [],
                "selected_prepare_methods": [],
                "selected_steps": [],
            },
        ],
    }
    base.update(overrides)
    return base


def test_client_via_follows_spec_formatting_and_rules():
    job = {"receipt_mode": "complete", "order": sample_order()}
    text = plain_text_receipt(job, paper_width=576)
    lines = text.splitlines()

    assert "Bistrô da Praça" in lines[0]
    assert "PEDIDO #1048 · DELIVERY" in text
    assert "02/12/2026 19:42 · Ana Souza · (11) 99999-1234" in text
    assert "Rua das Flores, 125 - Centro" in text
    assert "ap. 34 · Ref.: portão preto" in text
    assert "Entregador: Marcos" in text

    assert "UNID." in text and "DESCRIÇÃO" in text and "$ / un" in text and "VALOR" in text
    assert any(l.startswith("02x   X-Burger Artesanal") and "24,00/un" in l and l.endswith("56,00") for l in lines)
    assert "cada" not in text
    assert "      Ponto: Ao ponto" in lines
    assert "Embalagem" not in text and "Caixa" not in text
    assert "      Preparo: sem cebola" in lines
    assert "      Obs. do item: sem tomate" in lines
    assert "      Adicionais: bacon (R$ 4,00), cheddar" in lines
    assert lines.index("      Ponto: Ao ponto") < lines.index("      Preparo: sem cebola") < lines.index("      Obs. do item: sem tomate") < lines.index("      Adicionais: bacon (R$ 4,00), cheddar")

    # Client via shows real adjusted weight (1,62 kg), not requested (1,50 kg)
    assert any(l.startswith("01x   Frango Inteiro") and "10,00/kg" in l and l.endswith("16,20") for l in lines)
    assert "      Peso: 1,62 kg" in lines
    # Unit price 0 is never printed, but subtotal is always printed
    assert any(l.startswith("01x   Pimenta do reino") and "/g" not in l and l.endswith("1,80") for l in lines)
    assert "      Peso: 35 g" in lines
    assert "R$ 0,00" not in text and " 0,00/" not in text

    # Totals and no troco on PIX
    assert "Produtos:" in text and "R$ 74,00" in text
    assert "Entrega:" in text and "R$ 6,00" in text
    assert "Desconto:" in text and "-R$ 5,00" in text
    assert "TOTAL:" in text and "R$ 75,00" in text
    assert "Pagamento: PIX" in text
    assert "Troco para" not in text
    assert "Obrigado pela preferência!" in text
    # No blank lines
    assert all(line.strip() != "" for line in lines)


def test_production_via_hides_client_fields_and_highlights_prepare():
    job = {"receipt_mode": "summary", "order": sample_order()}
    lines = build_receipt_lines(job, paper_width=576)
    text = plain_text_receipt(job, paper_width=576)

    assert "Bistrô da Praça" not in text
    assert "CNPJ" not in text
    assert "(11) 99999-1234" not in text
    assert "Rua das Flores" not in text
    assert "Entregador:" not in text
    assert "R$ 56,00" not in text
    assert "Pagamento:" not in text
    assert "Obrigado" not in text

    # Production via shows requested weight (1,50 kg) and extras without prices
    assert "01x Frango Inteiro" in text
    assert "    Peso: 1,50 kg" in text
    assert "    Adicionais: bacon, cheddar" in text
    assert "R$ 4,00" not in text
    assert "UNID." not in text

    prepare_line = next(l for l in lines if l["kind"] == "line" and "Preparo:" in "".join(s["text"] for s in l["segments"]))
    assert prepare_line["bold"] is True
    assert prepare_line["inverted"] is True


def test_order_and_delivery_observations_are_separate_and_labeled():
    # Layout salvo antes do bloco novo: a escolha da loja fica e a entrega entra com o padrão
    old_layout = {"blocks": {"order_observation": {"enabled": True, "bold": True}}}
    for mode, width, options in (("complete", 576, None), ("complete", 576, old_layout), ("summary", 384, None)):
        text = plain_text_receipt({"receipt_mode": mode, "receipt_options": options, "order": sample_order()}, width)
        assert text.count("Obs. do pedido: enviar talheres") == 1
        assert text.count("Obs. da entrega: entregar na portaria") == 1
        assert "OBS. DA ENTREGA" not in text

    pickup = plain_text_receipt({"receipt_mode": "complete", "order": sample_order(withdrawal=True)}, 576)
    assert "Obs. da entrega" not in pickup

    # API antiga (sem as chaves novas): o texto único sai como observação do pedido
    legacy = sample_order(observation="sem talher")
    del legacy["order_observation"], legacy["delivery_observation"]
    text = plain_text_receipt({"receipt_mode": "complete", "order": legacy}, 576)
    assert "Obs. do pedido: sem talher" in text and "Obs. da entrega" not in text


def test_troco_shows_only_for_cash_and_split_cash():
    cash_job = {"receipt_mode": "complete", "order": sample_order(payment_method="cash", change_for=100.0, total_price=75.0)}
    cash_text = plain_text_receipt(cash_job, 576)
    assert "Troco para: R$ 100,00" in cash_text
    assert "Levar de troco: R$ 25,00" in cash_text

    split_job = {
        "receipt_mode": "complete",
        "order": sample_order(
            payment_method="credit",
            payments=[{"payment_method": "credit", "amount": 35.0}, {"payment_method": "cash", "amount": 40.0}],
            change_for=50.0,
            total_price=75.0,
        ),
    }
    split_text = plain_text_receipt(split_job, 576)
    assert "Troco para: R$ 50,00" in split_text
    assert "Levar de troco: R$ 10,00" in split_text


def test_pickup_hides_address_delivery_person_and_fee():
    job = {"receipt_mode": "complete", "order": sample_order(withdrawal=True, delivery_fee=6.0)}
    text = plain_text_receipt(job, 576)
    assert "PEDIDO #1048 · RETIRADA" in text
    assert "Rua das Flores" not in text
    assert "Entregador:" not in text
    assert "Entrega:" not in text


def test_by_value_item_prints_value_as_quantity_in_both_vias():
    order = sample_order(items=[{
        "name": "Frango abatido",
        "item_type": "by_value",
        "quantity": 1,
        "price": 20.0,
        "total_price": 20.0,
    }])
    for mode in ("complete", "summary"):
        text = plain_text_receipt({"receipt_mode": mode, "order": order}, 576)
        assert "R$ 20,00 x Frango abatido" in text
        # Never repeats price on the right
        item_line = next(l for l in text.splitlines() if "Frango abatido" in l)
        assert item_line.count("R$ 20,00") == 1


def test_step_zero_label_and_include_in_print_precedence():
    order = sample_order(items=[{
        "name": "Pizza Média",
        "item_type": "unit",
        "quantity": 1,
        "price": 30.0,
        "total_price": 30.0,
        "selected_steps": [
            {"step_name": "Sabor", "print_label": "0", "include_in_print": True, "option_name": "Mista"},
            {"step_name": "Borda", "print_label": "0", "include_in_print": False, "option_name": "Cheddar"},
        ],
    }])
    text = plain_text_receipt({"receipt_mode": "summary", "order": order}, 576)
    assert "    Mista" in text.splitlines()
    assert "Sabor:" not in text
    assert "Cheddar" not in text


def test_no_center_enforced_and_inverted_fallback_uses_bold():
    blocks = resolve_blocks("complete", {"blocks": {k: {"centered": True} for k in NO_CENTER_BLOCKS}})
    for key in NO_CENTER_BLOCKS:
        assert blocks[key]["centered"] is False

    lines = build_receipt_lines({"receipt_mode": "summary", "order": sample_order()}, 576, supports_inverted=False)
    prep = next(l for l in lines if l["kind"] == "line" and "Preparo:" in "".join(s["text"] for s in l["segments"]))
    assert prep["inverted"] is False
    assert prep["bold"] is True


def test_58mm_wraps_without_mid_word_breaks_and_generates_escpos():
    job = {"receipt_mode": "complete", "order": sample_order()}
    text_58 = plain_text_receipt(job, paper_width=384)
    assert "(R$ 24,00/un)" in text_58
    assert "(R$ 10,00/kg)" in text_58
    assert "cada" not in text_58
    for line in text_58.splitlines():
        assert len(line) <= 45
    raw_bytes = escpos(build_receipt(job, 384), 384)
    assert raw_bytes.startswith(b"\x1b@")
    assert b"\x1d\x76\x30\x00" in raw_bytes
    assert raw_bytes.endswith(b"\x1b\x64\x04\x1d\x56\x42\x00")


def test_weight_item_multi_unit_shows_units_total_and_average_weight():
    order = sample_order(items=[
        {
            "name": "Galinha Matriz",
            "item_type": "weight_per_kg",
            "quantity": 2,
            "weight": 3.30,
            "weight_total": True,
            "requested_weight": 1.60,
            "requested_weight_total": False,
            "price": 16.0,
            "total_price": 52.80,
        },
        {
            "name": "Frango Individual",
            "item_type": "weight_per_kg",
            "quantity": 1,
            "weight": 1.60,
            "weight_total": False,
            "requested_weight": 1.60,
            "requested_weight_total": False,
            "price": 16.0,
            "total_price": 25.60,
        },
        {
            "name": "Coca-Cola 2L",
            "item_type": "unit",
            "quantity": 1,
            "price": 12.0,
            "total_price": 12.0,
        },
    ])

    client_text = plain_text_receipt({"receipt_mode": "complete", "order": order}, 576)
    client_lines = client_text.splitlines()
    assert any(l.startswith("02x   Galinha Matriz") and "16,00/kg" in l and l.endswith("52,80") for l in client_lines)
    assert "      Peso: 3,30 kg (Peso médio: 1,65 kg/un.)" in client_lines
    assert any(l.startswith("01x   Frango Individual") and "16,00/kg" in l and l.endswith("25,60") for l in client_lines)
    assert "      Peso: 1,60 kg" in client_lines
    assert any(l.startswith("01x   Coca-Cola 2L") and "12,00/un" in l and l.endswith("12,00") for l in client_lines)
    assert client_text.count("Peso médio") == 1
    assert "cada" not in client_text

    prod_text = plain_text_receipt({"receipt_mode": "summary", "order": order}, 576)
    prod_lines = prod_text.splitlines()
    assert "02x Galinha Matriz" in prod_lines
    assert "    Peso: 3,20 kg (Peso médio: 1,60 kg/un.)" in prod_lines
    assert "01x Frango Individual" in prod_lines
    assert "    Peso: 1,60 kg" in prod_lines
    assert prod_text.count("Peso médio") == 1


def test_font_sizes_grow_from_small_to_large():
    for width in (576, 384):
        small, medium, large = (receipt._calibrated_font_px(width, s)[0] for s in ("small", "medium", "large"))
        assert small < medium < large, (width, small, medium, large)


@pytest.mark.parametrize("width", [576, 384])
@pytest.mark.parametrize("font_size", ["medium", "small"])
def test_large_values_fit_and_never_split(width, font_size):
    order = sample_order(
        items=[{"name": "Pizza grande especial da casa com muçarela, calabresa e azeitona", "quantity": 100, "price": 12345.67, "total_price": 123456.78}],
        total_price=123456.78,
        payments=[
            {"payment_method": "cash", "amount": 23456.78},
            {"payment_method": "credit", "amount": 50000},
            {"payment_method": "manual_pix", "amount": 50000},
        ],
    )
    blocks = {key: {"font_size": font_size} for key in BLOCK_ORDER}
    job = {"receipt_mode": "complete", "order": order, "receipt_options": {"blocks": blocks}}
    text = plain_text_receipt(job, width)
    assert "123.456,78" in text
    for line in text.splitlines():
        assert len(line.lstrip()) <= columns_for(width, font_size), line
        assert not line.endswith("R$"), line


LARGE_KEYS = (
    "items_title", "item_quantity_unit", "item_name", "item_unit_price",
    "item_total_price", "item_steps", "item_prepare", "item_extras",
)


def _sized_job(mode, size, keys=LARGE_KEYS):
    blocks = {key: {"font_size": size} for key in keys}
    return {"receipt_mode": mode, "order": sample_order(), "receipt_options": {"blocks": blocks}}


def test_large_grows_height_and_output_size():
    for mode in ("complete", "summary"):
        for width in (576, 384):
            large, medium = _sized_job(mode, "large"), _sized_job(mode, "medium")
            _, height = pillow_pixels(build_receipt_lines(large, width), 0, width)
            pixels, medium_height = pillow_pixels(build_receipt_lines(medium, width), 0, width)
            assert height > medium_height
            assert len(pixels) == width * medium_height
            assert len(escpos(build_receipt(large, width), width)) > len(escpos(build_receipt(medium, width), width))
            svg, svg_height, _ = build_receipt(large, width)
            assert "scale(1,1.6)" in svg and f'height="{svg_height}"' in svg
            assert svg_height > build_receipt(medium, width)[1]


def test_large_outside_item_blocks_is_ignored():
    job = _sized_job("complete", "large", ("shop_name", "order_total"))
    default = {"receipt_mode": "complete", "order": sample_order()}
    assert build_receipt(job, 576)[0] == build_receipt(default, 576)[0]


def test_large_wins_over_small_on_the_item_line():
    job = _sized_job("complete", "small", ("item_name", "item_unit_price", "item_total_price"))
    job["receipt_options"]["blocks"]["item_quantity_unit"] = {"font_size": "large"}
    line = next(l for l in build_receipt_lines(job, 384) if any("X-Burger" in s["text"] for s in l.get("segments", [])))
    assert line["font_size"] == "large"


def test_production_via_omits_shop_name_for_single_shop_indicators():
    for overrides in (
        {},
        {"is_multishop": False, "published_shops_count": 1},
        {"shop": {"name": "Bistrô da Praça", "published_shops_count": 1}},
    ):
        job = {"receipt_mode": "summary", "order": sample_order(**overrides)}
        text = plain_text_receipt(job, paper_width=576)
        assert "Bistrô da Praça" not in text


@pytest.mark.parametrize(
    "order_overrides",
    [
        {"is_multishop": True},
        {"published_shops_count": 2},
        {"published_shops_count": "3"},
        {
            "shop": {
                "data": {
                    "id": "4",
                    "type": "reduced_shop",
                    "attributes": {
                        "name": "Bistrô da Praça — Granja Lisboa",
                        "published_shops_count": 2,
                    },
                }
            }
        },
    ],
)
def test_production_via_shows_shop_name_for_multishop_orders(order_overrides):
    expected_name = (
        "Bistrô da Praça — Granja Lisboa"
        if "shop" in order_overrides
        else "Bistrô da Praça"
    )
    job = {
        "receipt_mode": "summary",
        # Server sends default summary blocks where shop_name.enabled is False
        "receipt_options": {"blocks": {"shop_name": {"enabled": False, "bold": True, "centered": True}}},
        "order": sample_order(**order_overrides),
    }
    lines = build_receipt_lines(job, paper_width=576)
    text = plain_text_receipt(job, paper_width=576)

    assert expected_name in text.splitlines()[0]
    assert lines[0]["bold"] is True
    assert lines[0]["centered"] is True
    # Production via still hides client-only fields
    assert "(11) 99999-1234" not in text
    assert "Pagamento:" not in text


def test_client_via_shows_shop_name_for_multishop_jsonapi_order():
    job = {
        "receipt_mode": "complete",
        "order": {
            "data": {
                "id": "2048",
                "type": "order",
                "attributes": {
                    **sample_order(is_multishop=True, published_shops_count=2),
                    "shop": {
                        "data": {
                            "id": "7",
                            "type": "reduced_shop",
                            "attributes": {
                                "name": "Casa do Sertanejo — Aldeota",
                                "address": "Av. Santos Dumont, 500",
                                "document": "12.345.678/0001-90",
                                "published_shops_count": 2,
                            },
                        }
                    },
                },
            }
        },
    }
    text = plain_text_receipt(job, paper_width=576)
    assert "Casa do Sertanejo — Aldeota" in text.splitlines()[0]
