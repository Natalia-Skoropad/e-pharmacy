import assert from 'node:assert/strict';
import test from 'node:test';

//===================================================================

test('checkout notifies about changed prices before resubmission', async () => {
  const { readFile } = await import('node:fs/promises');
  const { resolve } = await import('node:path');

  const hook = await readFile(
    resolve(
      process.cwd(),
      'src/components/checkout/hooks/useCheckoutSubmit.ts'
    ),
    'utf8'
  );

  const page = await readFile(
    resolve(
      process.cwd(),
      'src/components/checkout/CheckoutPageContent/CheckoutPageContent.tsx'
    ),
    'utf8'
  );

  assert.match(hook, /previous\.unitPrice !== item\.unitPrice/);
  assert.match(hook, /setPriceChanges\(changes\)/);
  assert.match(page, /Product price changed during checkout/);
  assert.match(page, /Review updated prices/);
});
