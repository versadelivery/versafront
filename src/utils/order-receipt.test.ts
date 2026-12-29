import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadOrderReceipt } from './order-receipt.ts';
import { buildReceiptLines } from '../lib/receipt-layout.ts';
import { cloneViaDefaults } from '../lib/printer-layout-schema.ts';

test('PDF de pedido curto sai na largura do papel, sem cortar a direita', async () => {
  const order = {
    id: 1,
    attributes: {
      withdrawal: true,
      total_price: 10,
      payment_method: 'cash',
      items: [{ name: 'Suco', quantity: 1, price: 10, total_price: 10 }],
    },
  };
  // No Node o jsPDF salva na pasta atual.
  const previous = process.cwd();
  const folder = mkdtempSync(join(tmpdir(), 'cupom-'));
  process.chdir(folder);
  try {
    for (const paperWidthMm of [80, 58] as const) {
      for (const [mode, name] of [['complete', 'cliente'], ['summary', 'producao']] as const) {
        await downloadOrderReceipt(order, mode, undefined, undefined, paperWidthMm);
        const pdf = readFileSync(`pedido-1-${name}.pdf`, 'latin1');
        const [, width, height] = (pdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/) ?? []).map(Number);
        assert.equal(Math.round((width * 25.4) / 72), paperWidthMm);
        assert.ok(height >= width);
      }
    }
  } finally {
    process.chdir(previous);
    rmSync(folder, { recursive: true, force: true });
  }
});

test('PDF com Grande: só a linha Grande é espremida e o pedido curto segue na largura do papel', async () => {
  const layout = cloneViaDefaults('complete');
  layout.item_name.font_size = 'large';
  layout.footer.font_size = 'small';
  const config = { layout_config: { complete: layout } } as any;
  const order = { id: 2, attributes: { withdrawal: true, total_price: 10, items: [{ name: 'Suco', quantity: 1, price: 10, total_price: 10 }] } };
  const previous = process.cwd();
  const folder = mkdtempSync(join(tmpdir(), 'cupom-'));
  process.chdir(folder);
  try {
    for (const paperWidthMm of [80, 58] as const) {
      await downloadOrderReceipt(order, 'complete', undefined, config, paperWidthMm);
      const pdf = readFileSync('pedido-2-cliente.pdf', 'latin1');
      const [, width, height] = (pdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/) ?? []).map(Number);
      assert.equal(Math.round((width * 25.4) / 72), paperWidthMm);
      assert.ok(height >= width);
      const lines = buildReceiptLines(order, 'complete', { paperWidthMm, layoutConfig: config.layout_config });
      const scales = [...pdf.matchAll(/([\d.]+) Tz/g)].map((m) => Math.round(Number(m[1])));
      assert.deepEqual(scales, lines.map((l) => (l.kind === 'line' && l.fontSize === 'large' ? 63 : 100)));
      assert.ok(scales.includes(63) && scales.lastIndexOf(100) > scales.indexOf(63));
    }
  } finally {
    process.chdir(previous);
    rmSync(folder, { recursive: true, force: true });
  }
});
