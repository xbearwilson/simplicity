import { access, readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(projectRoot, 'dist');
const read = (path) => readFile(join(dist, path), 'utf8');
const productJson = JSON.parse(await read('products.json'));
const faqJson = JSON.parse(await read('faq.json'));
const sitemap = await read('sitemap.xml');
const home = await read('index.html');
const samplePath = join(dist, 'products', productJson[0].slug, 'index.html');
const sample = await readFile(samplePath, 'utf8');

if (productJson.length !== 87) throw new Error(`Expected 87 products, got ${productJson.length}`);
if (faqJson.length === 0) throw new Error('Expected machine FAQ entries');
if ((sitemap.match(/<loc>/g) || []).length !== 190) throw new Error('Unexpected sitemap URL count');
if (!home.includes('<div id="root">') || !home.includes('static-catalog') || !home.includes('白饅頭')) throw new Error('Homepage is not pre-rendered inside root');
if (!sample.includes('"@type": "Product"') || !sample.includes(`<small>NT$</small>${productJson[0].price}`)) throw new Error('Product page is incomplete');
if (sample.includes('FAQPage') || sample.includes('尚未提供') || sample.includes('請訂購前確認')) throw new Error('Forbidden FAQ or unknown-data copy found');
for (const path of ['about/index.html', 'visit/index.html', 'catalog.json', 'products.json', 'categories.json', 'faq.json', 'llms.txt', 'sitemap.xml']) await access(join(dist, path));
const homeJa = await read('ja/index.html');
if (!homeJa.includes('<html lang="ja">') || !homeJa.includes('content="ja_JP"') || !homeJa.includes('static-catalog')) throw new Error('Japanese homepage is incomplete');

// No 404: every internal link, asset, sitemap URL and redirect destination must exist in dist.
const links = new Set([...sitemap.matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map((match) => match[1]));
for (const file of await readdir(dist, { recursive: true })) {
	if (!file.endsWith('.html')) continue;
	for (const match of (await read(file)).matchAll(/(?:href|src)="(\/(?!\/)[^"#?]*)/g)) links.add(match[1]);
}
const { redirects } = JSON.parse(await readFile(join(projectRoot, 'vercel.json'), 'utf8'));
for (const { destination } of redirects) links.add(destination);
for (const link of links) {
	const target = link.endsWith('/') || !/\.[a-z0-9]+$/i.test(link) ? join(link, 'index.html') : link;
	await access(join(dist, decodeURIComponent(target))).catch(() => { throw new Error(`Broken internal link: ${link}`); });
}
console.log(`static_verify_ok products=${productJson.length} faq=${faqJson.length} sitemap_urls=190 links_checked=${links.size}`);
