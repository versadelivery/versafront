import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildConfigurableWhatsAppMessage,
  buildReceiptLines,
  buildSamplePreviewOrder,
  plainTextReceipt,
  columnsFor,
  renderReceiptHtml,
  LARGE_HEIGHT,
} from './receipt-layout.ts';
import { cloneViaDefaults, LARGE_FONT_BLOCKS, NO_CENTER_BLOCKS, resolveViaLayout } from './printer-layout-schema.ts';

test('via do cliente segue todas as regras das seções 4, 5, 6, 12, 13 e 14', () => {
  const order = buildSamplePreviewOrder('delivery');
  const text = plainTextReceipt(order, 'complete', { paperWidthMm: 80 });
  const lines = text.split('\n');

  assert.match(lines[0], /Açougue da Praça/);
  assert.ok(text.includes('PEDIDO #1048 · DELIVERY'));
  assert.ok(text.includes('02/12/2026 19:42 · Ana Souza · (11) 99999-1234'));
  assert.ok(text.includes('Rua das Flores, 125 - Jardim América'));
  assert.ok(text.includes('ap. 34 · Ref.: portão preto'));
  assert.ok(text.includes('Entregador: Marcos'));
  assert.ok(text.includes('UNID.') && text.includes('DESCRIÇÃO') && text.includes('$ / un') && text.includes('VALOR'));
  assert.ok(lines.some((l) => l.startsWith('02x   Galinha Matriz') && l.includes('24,00/un') && l.endsWith('56,00')));
  assert.ok(!text.includes('cada'));
  assert.ok(lines.includes('      Preparo: Corte padrão - Coxa cortada'));
  assert.ok(lines.includes('      Obs. do item: sem miúdos'));
  assert.ok(text.includes('      Adicionais: Tempero da casa (R$ 4,00), Sal e\n      pimenta do reino'));
  assert.ok(lines.indexOf('      Obs. do item: sem miúdos') < lines.indexOf('      Adicionais: Tempero da casa (R$ 4,00), Sal e'));
  assert.ok(lines.some((l) => l.startsWith('01x   Galo Matriz') && !l.includes('/un') && l.endsWith('25,99')));
  assert.ok(lines.includes('      Montagem: Inteira'));
  assert.ok(!text.includes('R$ 0,00') && !text.includes(' 0,00/'));
  assert.ok(text.includes('Produtos:'));
  assert.ok(text.includes('R$ 99,99'));
  assert.ok(text.includes('Entrega:'));
  assert.ok(text.includes('R$ 6,00'));
  assert.ok(text.includes('Desconto:'));
  assert.ok(text.includes('-R$ 5,00'));
  assert.ok(text.includes('TOTAL:'));
  assert.ok(text.includes('R$ 100,99'));
  assert.ok(text.includes('Pagamento: PIX'));
  assert.ok(!text.includes('Troco para'));
  assert.ok(text.includes('Obrigado pela preferência!'));
  assert.ok(lines.every((l) => l.trim().length > 0));
});

test('via de produção oculta dados do cliente e destaca preparo invertido', () => {
  const order = buildSamplePreviewOrder('delivery');
  const lines = buildReceiptLines(order, 'summary', { paperWidthMm: 80 });
  const text = plainTextReceipt(order, 'summary', { paperWidthMm: 80 });

  assert.ok(!text.includes('Açougue da Praça'));
  assert.ok(!text.includes('CNPJ'));
  assert.ok(!text.includes('(11) 99999-1234'));
  assert.ok(!text.includes('Rua das Flores'));
  assert.ok(!text.includes('R$ 56,00'));
  assert.ok(!text.includes('Pagamento:'));
  assert.ok(!text.includes('UNID.'));
  assert.ok(text.includes('    Adicionais: Tempero da casa, Sal e pimenta do reino'));
  assert.ok(!text.includes('R$ 4,00'));

  const prep = lines.find((l) => l.segments.some((s) => s.text.includes('Obs. do item:')));
  assert.ok(prep);
  assert.equal(prep.bold, true);
  assert.equal(prep.inverted, true);
});

test('observação do pedido, da entrega e do item saem separadas e rotuladas em toda via', () => {
  const order = buildSamplePreviewOrder('delivery');
  // Texto único da API para clientes antigos: nunca sai junto dos campos novos
  order.attributes.observation = 'ligar ao chegar\nOBS. DA ENTREGA: entregar na portaria';
  // Layout salvo antes do bloco novo: a escolha da loja fica e a entrega entra com o padrão
  const oldLayout = { complete: { order_observation: { enabled: true, bold: true, inverted: false, centered: false, font_size: 'medium' } } } as any;
  for (const text of [
    plainTextReceipt(order, 'complete', { paperWidthMm: 80 }),
    plainTextReceipt(order, 'complete', { paperWidthMm: 80, layoutConfig: oldLayout }),
    plainTextReceipt(order, 'summary', { paperWidthMm: 58 }),
    buildConfigurableWhatsAppMessage(order),
  ]) {
    assert.equal(text.split('Obs. do pedido: ligar ao chegar').length, 2);
    assert.equal(text.split('Obs. da entrega: entregar na portaria').length, 2);
    assert.ok(!text.includes('OBS. DA ENTREGA'));
    assert.ok(text.includes('Obs. do item: sem miúdos'));
  }

  const pickup = buildSamplePreviewOrder('pickup');
  pickup.attributes.delivery_observation = 'entregar na portaria';
  assert.ok(!plainTextReceipt(pickup, 'complete', { paperWidthMm: 80 }).includes('entrega:'));
  assert.ok(!buildConfigurableWhatsAppMessage(pickup).includes('entrega:'));
});

test('retirada oculta endereço, entregador e taxa de entrega', () => {
  const order = buildSamplePreviewOrder('pickup');
  const text = plainTextReceipt(order, 'complete', { paperWidthMm: 80 });
  assert.ok(text.includes('PEDIDO #1048 · RETIRADA'));
  assert.ok(!text.includes('Rua das Flores'));
  assert.ok(!text.includes('Entregador:'));
  assert.ok(!text.includes('Entrega:'));
});

test('troco aparece somente quando pagamento inclui dinheiro (único ou dividido)', () => {
  const cashOrder = buildSamplePreviewOrder('cash');
  const cashText = plainTextReceipt(cashOrder, 'complete', { paperWidthMm: 80 });
  assert.ok(cashText.includes('Troco para: R$ 120,00'));
  assert.ok(cashText.includes('Levar de troco: R$ 19,01'));

  const splitOrder = {
    id: '2001',
    attributes: {
      created_at: '2026-12-02T19:42:00',
      withdrawal: true,
      total_items_price: 70,
      total_price: 70,
      payment_method: 'credit',
      payments: [
        { payment_method: 'credit', amount: 30 },
        { payment_method: 'cash', amount: 40 },
      ],
      change_for: 50,
      items: { data: [{ attributes: { name: 'Combo', item_type: 'unit', quantity: 1, price: 70, total_price: 70 } }] },
    },
  };
  const splitText = plainTextReceipt(splitOrder, 'complete', { paperWidthMm: 80 });
  assert.ok(splitText.includes('Troco para: R$ 50,00'));
  assert.ok(splitText.includes('Levar de troco: R$ 10,00'));
});

test('peso pedido vs peso real, grama, por valor e regra do 0 vs incluir na impressão', () => {
  const order = {
    id: '3001',
    attributes: {
      created_at: '2026-12-02T19:42:00',
      withdrawal: true,
      total_items_price: 58.2,
      total_price: 58.2,
      payment_method: 'manual_pix',
      items: {
        data: [
          {
            attributes: {
              name: 'Frango',
              item_type: 'weight_per_kg',
              quantity: 1,
              weight: 1.62,
              requested_weight: 1.54,
              weight_total: true,
              requested_weight_total: true,
              price: 20,
              total_price: 32.4,
            },
          },
          {
            attributes: {
              name: 'Pimenta do reino',
              item_type: 'weight_per_g',
              quantity: 1,
              weight: 35,
              requested_weight: 35,
              weight_total: true,
              requested_weight_total: true,
              price: 0,
              total_price: 5.8,
            },
          },
          {
            attributes: {
              name: 'Frango abatido',
              item_type: 'by_value',
              quantity: 1,
              price: 20,
              total_price: 20,
              selected_steps: [
                { step_name: 'Corte', print_label: '0', include_in_print: true, option_name: 'Em cubos' },
                { step_name: 'Embalagem', print_label: '0', include_in_print: false, option_name: 'Bandeja' },
              ],
            },
          },
        ],
      },
    },
  };

  const clientText = plainTextReceipt(order, 'complete', { paperWidthMm: 80 });
  const prodText = plainTextReceipt(order, 'summary', { paperWidthMm: 80 });

  const clientLines = clientText.split('\n');
  assert.ok(clientLines.some((l) => l.startsWith('01x   Frango') && l.includes('20,00/kg') && l.endsWith('32,40')));
  assert.ok(clientText.includes('      Peso: 1,62 kg'));
  assert.ok(prodText.includes('01x Frango'));
  assert.ok(prodText.includes('    Peso: 1,54 kg'));
  assert.ok(clientLines.some((l) => l.startsWith('01x   Pimenta do reino') && !l.includes('/g') && l.endsWith('5,80')));
  assert.ok(clientText.includes('      Peso: 35 g'));
  assert.ok(clientText.includes('R$ 20,00 x Frango abatido'));
  assert.ok(prodText.includes('R$ 20,00 x Frango abatido'));
  const valueLine = clientLines.find((l) => l.includes('Frango abatido'))!;
  assert.equal(valueLine.split('R$ 20,00').length - 1, 1);
  assert.ok(prodText.includes('    Em cubos'));
  assert.ok(!prodText.includes('Corte:'));
  assert.ok(!prodText.includes('Bandeja'));
});

test('58mm quebra sem cortar palavras, bloqueia centralizado na linha do item e renderiza HTML com fundo preto', () => {
  const layout = resolveViaLayout('complete', {
    item_quantity_unit: { centered: true },
    item_name: { centered: true },
    item_unit_price: { centered: true },
    item_total_price: { centered: true },
  });
  for (const key of NO_CENTER_BLOCKS) {
    assert.equal(layout[key].centered, false);
  }

  const order = buildSamplePreviewOrder('delivery');
  const text58 = plainTextReceipt(order, 'complete', { paperWidthMm: 58 });
  assert.ok(text58.includes('(R$ 24,00/un)'));
  assert.ok(!text58.includes('cada'));
  for (const line of text58.split('\n')) {
    assert.ok(line.length <= 45, `Linha excedeu 45 cols em 58mm: "${line}" (${line.length})`);
  }

  const html = renderReceiptHtml(order, 'summary', { paperWidthMm: 80 });
  assert.ok(html.includes('class="row sz-m inv"'));
  assert.ok(html.includes('print-color-adjust: exact'));
});

test('item por peso com 2+ unidades imprime unidades, peso total e peso médio; 1 unidade mostra só peso individual', () => {
  const order = buildSamplePreviewOrder('weight');
  const clientText = plainTextReceipt(order, 'complete', { paperWidthMm: 80 });
  const prodText = plainTextReceipt(order, 'summary', { paperWidthMm: 80 });
  const clientLines = clientText.split('\n');

  assert.ok(clientLines.some((l) => l.startsWith('02x   Galinha Matriz') && l.includes('16,00/kg') && l.endsWith('52,80')));
  assert.ok(clientText.includes('      Peso: 3,30 kg (Peso médio: 1,65 kg/un.)'));
  assert.ok(clientLines.some((l) => l.startsWith('01x   Galo Matriz') && l.includes('16,00/kg') && l.endsWith('25,60')));
  assert.ok(clientText.includes('      Peso: 1,60 kg'));
  assert.equal(clientText.split('Peso médio').length - 1, 1);

  assert.ok(prodText.includes('02x Galinha Matriz'));
  assert.ok(prodText.includes('    Peso: 3,20 kg (Peso médio: 1,60 kg/un.)'));
  assert.ok(prodText.includes('01x Galo Matriz'));
  assert.ok(prodText.includes('    Peso: 1,60 kg'));
  assert.equal(prodText.split('Peso médio').length - 1, 1);
  assert.ok(!prodText.includes('Escolha:'));
  assert.ok(prodText.includes('    Inteira'));
});

test('mensagem configurável de WhatsApp/Copiar respeita blocos ligados/desligados, negrito, peso médio e troco só em dinheiro', () => {
  const order = buildSamplePreviewOrder('weight');
  const full = buildConfigurableWhatsAppMessage(order);
  assert.ok(full.includes('🏪 *Avícola Central*'));
  assert.ok(full.includes('02x *Galinha Matriz* — *R$ 52,80*'));
  assert.ok(full.includes('Peso: 3,30 kg (Peso médio: 1,65 kg/un.)'));
  assert.ok(full.includes('(R$ 16,00/kg)'));
  assert.ok(!full.includes('cada'));
  assert.ok(full.includes('Troco para: R$ 100,00'));
  assert.ok(full.includes('Levar de troco: R$ 16,60'));
  assert.ok(!full.includes('Escolha:'));

  const deliveryWa = buildConfigurableWhatsAppMessage(buildSamplePreviewOrder('delivery'));
  assert.ok(deliveryWa.includes('(R$ 24,00/un)'));
  assert.ok(deliveryWa.includes('(R$ 18,00/un)'));
  assert.ok(!deliveryWa.includes('cada'));

  const custom = buildConfigurableWhatsAppMessage(order, {
    blocks: {
      shop_cnpj: { enabled: false },
      customer_phone: { enabled: false },
      payment: { enabled: false },
      footer: { enabled: false },
      item_prepare: { enabled: true, bold: true },
    },
  });
  assert.ok(!custom.includes('CNPJ'));
  assert.ok(!custom.includes('(85) 99170-8654'));
  assert.ok(!custom.includes('Pagamento:'));
  assert.ok(!custom.includes('Obrigado'));
  assert.ok(custom.includes('*Preparo: Corte padrão - Coxa cortada*'));
});

const BLOCK_KEYS = Object.keys(resolveViaLayout('complete')) as (keyof ReturnType<typeof resolveViaLayout>)[];

test('letra menor: colunas iguais às do conector e HTML no tamanho novo', () => {
  assert.deepEqual(
    ([80, 58] as const).map((mm) => [columnsFor(mm, 'medium'), columnsFor(mm, 'small')]),
    [[56, 68], [37, 45]],
  );
  // Antes: 9,1 px (médio) e 6,8 px (pequeno) na impressão.
  const html = renderReceiptHtml(buildSamplePreviewOrder('delivery'), 'complete', { paperWidthMm: 80 });
  assert.ok(html.includes('calc(56ch + 2mm); padding: 2mm 1mm; font-size: 2.075mm'));
  assert.ok(html.includes('.sz-s { font-size: 0.8012em; }'));
  const connector = readFileSync(new URL('../../tools/versa-print-connector/receipt.py', import.meta.url), 'utf8');
  assert.ok(connector.includes('576: {"large": 46, "medium": 56, "small": 68}'));
  assert.ok(connector.includes('384: {"large": 30, "medium": 37, "small": 45}'));
});

test('valor grande cabe na linha, não se parte e não encosta no nome', () => {
  const order = {
    id: 1,
    attributes: {
      withdrawal: true,
      total_price: 123456.78,
      payments: [
        { payment_method: 'cash', amount: 23456.78 },
        { payment_method: 'credit', amount: 50000 },
        { payment_method: 'manual_pix', amount: 50000 },
      ],
      items: [{ name: 'Pizza grande especial da casa com muçarela, calabresa e azeitona', quantity: 100, price: 12345.67, total_price: 123456.78 }],
    },
  };
  for (const paperWidthMm of [80, 58] as const) {
    for (const font_size of ['medium', 'small'] as const) {
      const blocks = Object.fromEntries(BLOCK_KEYS.map((key) => [key, { font_size }]));
      const lines = plainTextReceipt(order, 'complete', { paperWidthMm, blocks }).split('\n');
      for (const line of lines) {
        assert.ok(line.trimStart().length <= columnsFor(paperWidthMm, font_size), line);
        assert.ok(!line.endsWith('R$'), line);
      }
      assert.ok(lines.some((line) => / (R\$ )?123\.456,78$/.test(line) && line.startsWith('100x')) || paperWidthMm === 58);
    }
  }
});

// --- Grande (large): só nos itens, menos colunas e letra mais alta ---
const ITEM_LINE = ['item_quantity_unit', 'item_name', 'item_unit_price', 'item_total_price'] as const;

const withSizes = (size: string, keys: readonly string[] = LARGE_FONT_BLOCKS) => {
  const config = { complete: cloneViaDefaults('complete'), summary: cloneViaDefaults('summary') } as any;
  for (const via of ['complete', 'summary']) for (const key of keys) config[via][key].font_size = size;
  return config;
};

const orderWith = (items: any[]) => ({ id: 1, attributes: { withdrawal: true, total_price: 10, items } });
const item = (name: string, extra: Record<string, unknown> = {}) => ({ name, quantity: 2, price: 28, total_price: 56, ...extra });
const EDGE_ITEMS = [
  item('Suco'),
  item('A'.repeat(28)),
  item('A'.repeat(29)),
  item('A'.repeat(25), { total_price: 1234.56 }),
  item('Picanha maturada especial da casa com alho', { quantity: 100, total_price: 123456.78 }),
  item('B'.repeat(70)),
  item('Frango', { item_type: 'weight_per_kg', weight: 1.62, weight_total: true }),
  item('Pimenta', { item_type: 'weight_per_g', quantity: 1, weight: 35, weight_total: true }),
  item('Frango', { item_type: 'by_value', quantity: 1, total_price: 20 }),
];

test('Grande cabe nas colunas e traz as mesmas palavras e valores do Médio em 58 e 80 mm, nas duas vias', () => {
  const orders = [
    ...(['delivery', 'pickup', 'cash', 'weight'] as const).map((s) => buildSamplePreviewOrder(s)),
    ...EDGE_ITEMS.map((i) => orderWith([i])),
  ];
  for (const order of orders) for (const via of ['complete', 'summary'] as const) for (const paperWidthMm of [58, 80] as const) {
    const render = (size: string) => {
      const options = { paperWidthMm, layoutConfig: withSizes(size) };
      // Sem espaços, quebras e tracejados; ordenado porque o valor fica na 1ª linha e o nome continua abaixo.
      const text = plainTextReceipt(order, via, options).split('\n').filter((l) => !/^\s*-+\s*$/.test(l));
      return { chars: [...text.join('').replace(/\s/g, '')].sort().join(''), values: (text.join('\n').match(/\d[\d.]*,\d{2}/g) ?? []).sort() };
    };
    assert.deepEqual(render('large'), render('medium'));
    for (const line of buildReceiptLines(order, via, { paperWidthMm, layoutConfig: withSizes('large') })) {
      if (line.kind !== 'line' || line.fontSize !== 'large') continue;
      const text = line.segments.map((s) => s.text).join('');
      assert.ok(text.trimEnd().length <= columnsFor(paperWidthMm, 'large'), text);
    }
  }
});

test('no Grande a continuação do nome começa embaixo do nome em 58 mm e na produção', () => {
  for (const [via, paperWidthMm] of [['complete', 58], ['summary', 58], ['summary', 80]] as const) {
    for (const quantity of [2, 100]) {
      const order = orderWith([item('Picanha maturada especial da casa com alho e ervas finas', { quantity })]);
      const lines = plainTextReceipt(order, via, { paperWidthMm, layoutConfig: withSizes('large') }).split('\n');
      const first = lines.findIndex((l) => l.includes('Picanha'));
      const column = lines[first].indexOf('Picanha');
      assert.ok(column > 0, lines[first]);
      assert.equal(lines[first + 1].search(/\S/), column, lines.slice(first, first + 2).join('\n'));
    }
  }
});

test('a linha do item tem um tamanho só', () => {
  const sizeOf = (layoutConfig: any, find: string) =>
    buildReceiptLines(orderWith([item('Suco', { observation: 'gelado' })]), 'complete', { paperWidthMm: 58, layoutConfig })
      .find((l) => l.segments.some((s) => s.text.includes(find)))?.fontSize;

  assert.equal(sizeOf(withSizes('large', ['item_name']), 'Suco'), 'large');
  assert.equal(sizeOf(withSizes('large', ['item_name']), 'Obs. do item'), 'medium');
  const smallWithLargeQty = withSizes('small', ITEM_LINE);
  smallWithLargeQty.complete.item_quantity_unit.font_size = 'large';
  assert.equal(sizeOf(smallWithLargeQty, 'Suco'), 'large');
  const disabledLarge = withSizes('large', ['item_total_price']);
  disabledLarge.complete.item_total_price.enabled = false;
  assert.equal(sizeOf(disabledLarge, 'Suco'), 'medium');
  assert.equal(sizeOf(withSizes('small', ITEM_LINE), 'Suco'), 'small');
  assert.equal(sizeOf(withSizes('large', ['item_prepare']), 'Obs. do item'), 'large');
});

test('Grande fora dos itens ou no WhatsApp cai no padrão', () => {
  assert.equal(resolveViaLayout('complete', { shop_name: { font_size: 'large' } }).shop_name.font_size, 'medium');
  assert.equal(resolveViaLayout('whatsapp', { item_name: { font_size: 'large' } }).item_name.font_size, 'medium');
  assert.equal(resolveViaLayout('summary', { item_name: { font_size: 'large' } }).item_name.font_size, 'large');
});

test('sem Grande o HTML não muda; com Grande só o tracejado não cresce', () => {
  const order = buildSamplePreviewOrder('delivery');
  assert.ok(!renderReceiptHtml(order, 'complete', { paperWidthMm: 58 }).includes('sz-l'));
  const html = renderReceiptHtml(order, 'complete', { paperWidthMm: 80, layoutConfig: withSizes('large') });
  assert.ok(html.includes('.sz-l { font-size: 1.9277em;'));
  assert.ok(html.includes('class="row sz-l'));
  assert.ok(!html.includes('rule sz-l'));
  assert.ok(html.includes('rule sz-r'));
});

test('o conector usa a mesma altura do Grande', () => {
  const python = readFileSync(new URL('../../tools/versa-print-connector/receipt.py', import.meta.url), 'utf8');
  assert.ok(python.includes(`LARGE_HEIGHT = ${LARGE_HEIGHT}`));
});

test('via de produção (summary) exibe shop.name no topo em grupos multiloja', () => {
  const multishopByFlag = buildSamplePreviewOrder('delivery');
  multishopByFlag.attributes.is_multishop = true;
  const textByFlag = plainTextReceipt(multishopByFlag, 'summary', { paperWidthMm: 80 });
  assert.match(textByFlag.split('\n')[0], /Açougue da Praça/);

  const multishopByCount = buildSamplePreviewOrder('delivery');
  multishopByCount.attributes.published_shops_count = 2;
  const textByCount = plainTextReceipt(multishopByCount, 'summary', { paperWidthMm: 80 });
  assert.match(textByCount.split('\n')[0], /Açougue da Praça/);

  const multishopOnShop = buildSamplePreviewOrder('delivery');
  (multishopOnShop.attributes.shop.data.attributes as any).published_shops_count = 3;
  const textOnShop = plainTextReceipt(multishopOnShop, 'summary', { paperWidthMm: 80 });
  assert.match(textOnShop.split('\n')[0], /Açougue da Praça/);

  const singleShop = buildSamplePreviewOrder('delivery');
  singleShop.attributes.is_multishop = false;
  singleShop.attributes.published_shops_count = 1;
  const textSingle = plainTextReceipt(singleShop, 'summary', { paperWidthMm: 80 });
  assert.ok(!textSingle.includes('Açougue da Praça'));
});
