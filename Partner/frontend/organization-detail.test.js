import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = (await readFile(new URL('./organization-detail.js', import.meta.url), 'utf8'))
  .replace("import { mountSidebar } from './sidebar.js';", 'const mountSidebar = () => {};');

async function setupPage() {
  const errors = [];
  const context = vm.createContext({
    console: { error: (...args) => errors.push(args) },
    document: {
      createElement: () => ({}),
      head: { append: () => {} },
      querySelector: () => ({ replaceChildren: () => {} }),
    },
  });
  vm.runInContext(source, context);
  await Promise.resolve();
  return { ...vm.runInContext('({ page, showOrganization })', context), errors };
}

test('renders organization fields safely and labels missing values', async () => {
  const { page, showOrganization } = await setupPage();
  assert.match(page.innerHTML, /Sample data shown/);

  await showOrganization(async () => ({
    name: '<Test & Co>',
    category: null,
    services: ['Food & care', '', null],
    about: '',
    location: '  ',
    phone_number: '+1 555 123',
    email: null,
    hours: null,
    timezone: null,
  }));
  assert.match(page.innerHTML, /&lt;Test &amp; Co&gt;/);
  assert.match(page.innerHTML, /Food &amp; care/);
  assert.match(page.innerHTML, /\+1 555 123/);
  assert.match(page.innerHTML, /Not provided/);
  assert.doesNotMatch(page.innerHTML, /<Test & Co>/);
});

test('shows loading, no organization, and errors without displaying sample data', async () => {
  const { page, showOrganization, errors } = await setupPage();
  let resolve;
  const loading = showOrganization(() => new Promise((done) => { resolve = done; }));
  assert.match(page.innerHTML, /Loading organization details/);
  resolve(null);
  await loading;
  assert.match(page.innerHTML, /No organization details found/);
  assert.doesNotMatch(page.innerHTML, /Community Support Network/);

  await showOrganization(async () => { throw new Error('database unavailable'); });
  assert.match(page.innerHTML, /Unable to load organization details/);
  assert.doesNotMatch(page.innerHTML, /Community Support Network/);
  assert.equal(errors.length, 1);
});
