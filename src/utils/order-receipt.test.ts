import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadOrderReceipt } from './order-receipt.ts';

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
