import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { OrderStatusCards } from './OrderStatusCards';

//===================================================================

const statusPresentation = {
  new: { label: 'New' },
  in_progress: { label: 'In progress' },
  successful: { label: 'Successful' },
  rejected: { label: 'Rejected' },
};

const counts = {
  new: { count: 2, amount: 1250.5 },
  in_progress: { count: 0, amount: 0 },
  successful: { count: 3, amount: 250 },
  rejected: { count: 1, amount: 75.25 },
};

//===================================================================

test('four status cards keep the canonical order, tones, icons and money format', () => {
  const markup = renderToStaticMarkup(
    <OrderStatusCards
      counts={counts}
      statusPresentation={statusPresentation}
      activeStatus="in_progress"
      getStatusHref={(status) =>
        status === 'in_progress' ? '/orders' : `/orders/status-${status}`
      }
    />
  );

  assert.equal((markup.match(/<a /g) ?? []).length, 4);

  assert.match(
    markup,
    /New orders[\s\S]*In progress[\s\S]*Successful[\s\S]*Rejected/
  );

  assert.match(markup, /1,250\.50 ₴/);
  assert.match(markup, /0\.00 ₴/);
  assert.match(markup, /250\.00 ₴/);
  assert.match(markup, /75\.25 ₴/);
  assert.match(markup, /href="\/orders"/);
  assert.match(markup, /aria-label="Clear in progress filter"/);
  assert.match(markup, /activeCard/);

  for (const tone of ['blue', 'yellow', 'green', 'red'])
    assert.match(markup, new RegExp(tone));
});

//===================================================================

test('read-only usage still shows all four cards without navigation actions', () => {
  const markup = renderToStaticMarkup(
    <OrderStatusCards counts={counts} statusPresentation={statusPresentation} />
  );

  assert.equal((markup.match(/<article /g) ?? []).length, 4);
  assert.doesNotMatch(markup, /<a |<button /);
});
