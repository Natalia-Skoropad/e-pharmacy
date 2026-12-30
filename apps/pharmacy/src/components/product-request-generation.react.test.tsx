import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement, isValidElement, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  ProductEditorPanels,
  type ProductEditorPanelsProps,
  type ProductEditorTab,
} from '@e-pharmacy/ui/product-editor';

import {
  ADMIN_PRODUCT_INITIAL_VALUES,
  type AdminProductFormValues,
} from '@e-pharmacy/validation/products';

import { PRODUCT_REQUEST_INITIAL_VALUES } from '@e-pharmacy/validation/product-requests';

import { normalizeProductRequestsResponse } from '../lib/product-requests/product-requests';

import {
  ProductRequestEditorPanels,
  type ProductRequestEditorPanelsProps,
} from './product-requests/NewProductRequestPageContent/ProductRequestEditorPanels';

import { ProductRequestStatusBadges } from './product-requests/ProductRequestStatusBadges';
import { getProductRequestGenerationKey } from './product-requests/NewProductRequestPageContent/product-request-page-mode';

//===================================================================

(
  globalThis as typeof globalThis & {
    IS_REACT_ACT_ENVIRONMENT?: boolean;
  }
).IS_REACT_ACT_ENVIRONMENT = true;

//===================================================================

class FakeHtmlElement {}
class FakeHtmlIFrameElement extends FakeHtmlElement {}

//===================================================================

class FakeElement {
  readonly nodeType = 1;
  parentNode: FakeElement | null = null;
  readonly childNodes: FakeElement[] = [];
  readonly style: Record<string, string> = {};
  tagName = 'DIV';
  nodeName = 'DIV';
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  textContent = '';

  constructor(readonly ownerDocument: FakeDocument) {}

  addEventListener(): void {}
  removeEventListener(): void {}
  setAttribute(): void {}
  removeAttribute(): void {}

  appendChild(node: FakeElement): FakeElement {
    node.parentNode = this;
    this.childNodes.push(node);

    return node;
  }

  insertBefore(node: FakeElement, before: FakeElement): FakeElement {
    node.parentNode = this;

    const index = this.childNodes.indexOf(before);

    if (index < 0) this.childNodes.push(node);
    else this.childNodes.splice(index, 0, node);

    return node;
  }

  removeChild(node: FakeElement): FakeElement {
    const index = this.childNodes.indexOf(node);

    if (index >= 0) this.childNodes.splice(index, 1);

    node.parentNode = null;

    return node;
  }
}

//===================================================================

type FakeDocument = Readonly<{
  nodeType: 9;
  documentElement: FakeElement;
  body: FakeElement;
  activeElement: null;
  defaultView: FakeWindow;
  addEventListener: () => void;
  removeEventListener: () => void;
  createElement: (tagName: string) => FakeElement;
}>;

type FakeWindow = Readonly<{
  document: FakeDocument;
  HTMLElement: typeof FakeHtmlElement;
  HTMLIFrameElement: typeof FakeHtmlIFrameElement;
  getSelection: () => null;
}>;

//===================================================================

function installMinimalDom(): FakeDocument {
  const mutableDocument = {
    nodeType: 9 as const,
    documentElement: undefined as unknown as FakeElement,
    body: undefined as unknown as FakeElement,
    activeElement: null,
    defaultView: undefined as unknown as FakeWindow,
    addEventListener() {},
    removeEventListener() {},

    createElement(tagName: string) {
      const element = new FakeElement(mutableDocument as FakeDocument);
      element.tagName = tagName.toUpperCase();
      element.nodeName = element.tagName;
      return element;
    },
  };

  const document = mutableDocument as FakeDocument;

  mutableDocument.documentElement = new FakeElement(document);
  mutableDocument.body = new FakeElement(document);

  const window = {
    document,
    HTMLElement: FakeHtmlElement,
    HTMLIFrameElement: FakeHtmlIFrameElement,
    getSelection: () => null,
  } as const satisfies FakeWindow;

  mutableDocument.defaultView = window;

  Object.assign(globalThis, {
    window,
    document,
    HTMLElement: FakeHtmlElement,
    HTMLIFrameElement: FakeHtmlIFrameElement,
  });

  return document;
}

//===================================================================

const fakeDocument = installMinimalDom();

//===================================================================

function createTestRoot(): Readonly<{ root: Root; container: FakeElement }> {
  const container = new FakeElement(fakeDocument);

  return { root: createRoot(container as unknown as Element), container };
}

//===================================================================

test('changing the product-request generation key remounts local UI state', async () => {
  const { root } = createTestRoot();

  let setDraftMarker: ((value: string) => void) | null = null;
  let visibleMarker = '';
  let mounts = 0;
  let unmounts = 0;

  function Probe() {
    const [marker, setMarker] = useState('clean');

    setDraftMarker = setMarker;
    visibleMarker = marker;

    useEffect(() => {
      mounts += 1;

      return () => {
        unmounts += 1;
      };
    }, []);

    return null;
  }

  const firstKey = getProductRequestGenerationKey({ requestId: 'request-a' });
  const secondKey = getProductRequestGenerationKey({ requestId: 'request-b' });

  await act(async () => {
    root.render(createElement(Probe, { key: firstKey }));
  });

  await act(async () => {
    setDraftMarker?.('dirty');
  });

  assert.equal(visibleMarker, 'dirty');

  await act(async () => {
    root.render(createElement(Probe, { key: firstKey }));
  });

  assert.equal(visibleMarker, 'dirty');
  assert.equal(mounts, 1);

  await act(async () => {
    root.render(createElement(Probe, { key: secondKey }));
  });

  assert.equal(visibleMarker, 'clean');
  assert.equal(mounts, 2);
  assert.equal(unmounts, 1);

  await act(async () => {
    root.unmount();
  });
});

//===================================================================

test('registry response renders the same status badges before and after resubmission', () => {
  const item = {
    id: '507f1f77bcf86cd799439011',
    createdAt: '2026-11-26T10:00:00.000Z',
    productName: 'Lactase Enzyme Capsules',
    productArticle: 'EPH-0478',
    categoryMode: 'catalog',

    category: {
      id: '507f1f77bcf86cd799439099',
      name: 'Care',
      slug: 'care',
    },

    status: 'on_moderation',
  };

  const render = (reviewState?: 'changes_requested') => {
    const response = normalizeProductRequestsResponse({
      items: [{ ...item, reviewState }],
      page: 1,
      perPage: 20,
      total: 1,
      totalPages: 1,
      earliestCreatedAt: '2026-11-26',
    });

    const request = response.items[0];

    assert.ok(request);

    return renderToStaticMarkup(
      <ProductRequestStatusBadges request={request} />
    );
  };

  const corrections = render('changes_requested');

  assert.match(corrections, /On moderation/);
  assert.match(corrections, /Needs changes/);
  assert.match(corrections, /neutral/);

  const resubmitted = render();

  assert.match(resubmitted, /On moderation/);
  assert.doesNotMatch(resubmitted, /Needs changes/);
});

//===================================================================

const editorProps: ProductRequestEditorPanelsProps = {
  activeEditorTab: 'product-data',
  saveAction: <button type="button">Save draft</button>,

  values: {
    ...PRODUCT_REQUEST_INITIAL_VALUES,
    name: 'Test product',
    pharmacyComment: 'Pharmacy note',
  },

  errors: {},
  validationMode: null,
  canEdit: true,
  isMutating: false,
  isFileProcessing: false,
  displayedImageSrc: null,
  productImage: [],
  productImageError: '',
  articleCheckStatus: 'idle',
  articleFormatError: '',
  categoryOptions: [],
  selectedCategoryValue: '',
  additionalFiles: [],
  additionalFilesError: '',
  updateValue: () => undefined,
  handleProductImageChange: async () => undefined,
  handleAdditionalFilesChange: async () => undefined,
  setAdditionalFilesError: () => undefined,
};

//===================================================================

test('shared product editor keeps Pharmacy tab markup and note mapping', () => {
  const tabs: readonly [ProductEditorTab, string, string][] = [
    ['product-data', 'Product data', 'product-request-name'],
    ['characteristics', 'Characteristics', 'product-request-brand'],
    ['full-description', 'About product', 'product-request-full-description'],
    ['note-for-admin', 'Note for Admin', 'product-request-pharmacy-comment'],
    ['documents', 'Documents', 'product-request-documents'],
  ];

  for (const [tab, title, id] of tabs) {
    const markup = renderToStaticMarkup(
      <ProductRequestEditorPanels {...editorProps} activeEditorTab={tab} />
    );

    assert.match(markup, new RegExp(`id="${id}"`));
    assert.ok(markup.includes(title));
    assert.match(markup, /Save draft/);
    assert.equal((markup.match(/<section\b/g) ?? []).length, 1);

    for (const [otherTab, , otherId] of tabs) {
      if (otherTab !== tab) assert.ok(!markup.includes(`id="${otherId}"`));
    }
  }

  const changes: string[][] = [];

  const adapter = ProductRequestEditorPanels({
    ...editorProps,
    updateValue: (field, value) => changes.push([field, value]),
  });

  assert.ok(isValidElement<ProductEditorPanelsProps>(adapter));
  assert.equal(adapter.props.note, 'Pharmacy note');
  adapter.props.onNoteChange('Updated note');
  adapter.props.updateValue('name', 'Updated product');
  adapter.props.updateValue('categoryMode', 'custom');
  adapter.props.updateValue('categoryId', '');

  assert.deepEqual(changes, [
    ['pharmacyComment', 'Updated note'],
    ['name', 'Updated product'],
    ['categoryMode', 'custom'],
    ['categoryId', ''],
  ]);

  assert.equal(
    ProductRequestEditorPanels({ ...editorProps, activeEditorTab: 'details' }),
    null
  );
});

//===================================================================

test('request and clone document downloads stay with the Pharmacy adapter', async () => {
  const file = {
    id: 'file',
    documentId: 'file/id',
    name: 'file.pdf',
    type: 'application/pdf',
    size: 1,
  };

  for (const [requestId, cloneSourceRequestId, expected] of [
    [
      'request/id',
      'clone/id',
      '/api/product-requests/request%2Fid/documents/file%2Fid',
    ],
    [
      undefined,
      'clone/id',
      '/api/product-requests/clone%2Fid/documents/file%2Fid',
    ],
    [undefined, undefined, ''],
  ] as const) {
    const adapter = ProductRequestEditorPanels({
      ...editorProps,
      activeEditorTab: 'documents',
      requestId,
      cloneSourceRequestId,
    });

    assert.ok(isValidElement<ProductEditorPanelsProps>(adapter));
    assert.equal(await adapter.props.onDownloadFile?.(file), expected);
  }
});

//===================================================================

// Model the full Admin host callback, not the Pharmacy callback from editorProps.
const updateAdminValue: <TField extends keyof AdminProductFormValues>(
  field: TField,
  value: AdminProductFormValues[TField]
) => void = () => undefined;

const adminEditorProps: ProductEditorPanelsProps = {
  ...editorProps,
  variant: 'product',
  activeEditorTab: 'product-data',
  values: { ...ADMIN_PRODUCT_INITIAL_VALUES, name: 'Global product' },
  note: 'Internal note',
  noteError: 'Invalid internal note',
  onNoteChange: () => undefined,
  updateValue: updateAdminValue,
  validationMode: 'activation',
};

//===================================================================

test('global product editor omits request-only note and custom category while retaining validation', () => {
  const note = renderToStaticMarkup(
    <ProductEditorPanels
      {...adminEditorProps}
      activeEditorTab="note-for-admin"
    />
  );

  assert.equal(note, '');

  const data = renderToStaticMarkup(
    <ProductEditorPanels {...adminEditorProps} />
  );

  assert.doesNotMatch(data, /id="product-custom-category"/);
  assert.doesNotMatch(data, /class="[^"]*categoryFieldsGrid/);

  const characteristics = renderToStaticMarkup(
    <ProductEditorPanels
      {...adminEditorProps}
      activeEditorTab="characteristics"
      errors={{ brand: 'Brand is required' }}
    />
  );

  assert.match(characteristics, /Brand is required/);
  assert.match(characteristics, /id="product-brand"/);

  const documents = renderToStaticMarkup(
    <ProductEditorPanels {...adminEditorProps} activeEditorTab="documents" />
  );

  assert.match(documents, /before activating the product/);
  assert.doesNotMatch(documents, /sending the request for moderation/);
});

//===================================================================

test('global product photo can be replaced at its one-file limit without permitting removal', () => {
  const photo = {
    id: 'photo',
    name: 'photo.webp',
    type: 'image/webp',
    size: 100,
  };

  const admin = renderToStaticMarkup(
    <ProductEditorPanels
      {...adminEditorProps}
      productImage={[photo]}
      allowPhotoRemoval={false}
    />
  );

  const adminInput = admin.match(/<input\b[^>]*id="product-image"[^>]*>/)?.[0];

  assert.ok(adminInput);
  assert.doesNotMatch(adminInput, /\bdisabled(?:="")?/);
  assert.doesNotMatch(admin, /Remove image photo\.webp/);

  const request = renderToStaticMarkup(
    <ProductRequestEditorPanels {...editorProps} productImage={[photo]} />
  );

  const requestInput = request.match(
    /<input\b[^>]*id="product-request-image"[^>]*>/
  )?.[0];

  assert.ok(requestInput);
  assert.match(requestInput, /\bdisabled(?:="")?/);
  assert.match(request, /Remove image photo\.webp/);

  const busy = renderToStaticMarkup(
    <ProductEditorPanels {...adminEditorProps} isMutating />
  );

  const busyInput = busy.match(/<input\b[^>]*id="product-name"[^>]*>/)?.[0];

  assert.ok(busyInput);
  assert.match(busyInput, /\bdisabled(?:="")?/);
});

//===================================================================

test('accepted files can be kept only for the affected editable upload with an unresolved upload error', () => {
  const props: ProductEditorPanelsProps = {
    ...adminEditorProps,

    productImageError: 'Image could not be read.',
    additionalFilesError: 'Some documents could not be uploaded.',
    onKeepAcceptedImage: () => undefined,
    onKeepAcceptedDocuments: () => undefined,

    additionalFiles: [
      {
        id: 'accepted',
        documentId: 'accepted',
        name: 'accepted.pdf',
        type: 'application/pdf',
        size: 100,
      },
    ],
  };

  const image = renderToStaticMarkup(<ProductEditorPanels {...props} />);

  assert.match(image, /Image could not be read\./);
  assert.doesNotMatch(image, /Some documents could not be uploaded\./);
  assert.match(image, /Keep accepted files only/);

  const documents = renderToStaticMarkup(
    <ProductEditorPanels {...props} activeEditorTab="documents" />
  );

  assert.match(documents, /Some documents could not be uploaded\./);
  assert.doesNotMatch(documents, /Image could not be read\./);
  assert.match(documents, /Keep accepted files only/);
  assert.match(documents, /accepted\.pdf/);

  const required = renderToStaticMarkup(
    <ProductEditorPanels
      {...props}
      activeEditorTab="documents"
      additionalFilesError=""
      errors={{ additionalFiles: 'Document is required.' }}
    />
  );

  assert.match(required, /Document is required\./);
  assert.doesNotMatch(required, /Keep accepted files only/);

  for (const unavailable of [{ canEdit: false }, { isFileProcessing: true }]) {
    const markup = renderToStaticMarkup(
      <ProductEditorPanels
        {...props}
        {...unavailable}
        activeEditorTab="documents"
      />
    );

    assert.match(markup, /Some documents could not be uploaded\./);
    assert.doesNotMatch(markup, /Keep accepted files only/);
  }

  const pharmacy = renderToStaticMarkup(
    <ProductRequestEditorPanels
      {...editorProps}
      activeEditorTab="documents"
      additionalFilesError="Some documents could not be uploaded."
    />
  );

  assert.match(pharmacy, /Some documents could not be uploaded\./);
  assert.doesNotMatch(pharmacy, /Keep accepted files only/);
});
