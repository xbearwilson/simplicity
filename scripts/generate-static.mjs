import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { japaneseProducts, translateCategory, translateProduction } from '../src/japanese.js';
import catalog, {
	CATALOG_LAST_UPDATED,
	catalogCategories,
	getProductPath,
	SITE_URL,
	validateCatalog,
} from '../src/catalog.js';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, '..', 'dist');
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const json = (value) => JSON.stringify(value, null, 2).replace(/</g, '\\u003c');
const absolute = (path) => `${SITE_URL}${path}`;

const categoryPath = (name) => `/category/category-${catalog.find((item) => item.category === name).slug.split('-').slice(1, 3).join('-')}`;
const jaPath = (path) => `/ja${path}`;
const hreflang = (path) => [['zh-Hant', path], ['ja', jaPath(path)], ['x-default', path]]
	.map(([code, to]) => `<link rel="alternate" hreflang="${code}" href="${absolute(to)}">`)
	.join('\n');
const SWITCH_STYLE = '<style>.static-language-switch{position:absolute;top:1rem;right:1rem;padding:.5rem 1rem;border:1px solid var(--first-color);border-radius:4px;background:var(--first-color);color:#fff;text-decoration:none}.static-language-switch:hover{background:#fff;color:var(--first-color)}.static-language-switch:focus-visible{outline:2px solid #222;outline-offset:2px}</style>';
const languageLink = (ja, path) => `<a class="static-language-switch" href="${ja ? path : jaPath(path)}" hreflang="${ja ? 'zh-Hant' : 'ja'}" lang="${ja ? 'zh-Hant' : 'ja'}" onclick="try{sessionStorage.setItem('simplicity_language','${ja ? 'zh' : 'ja'}')}catch(e){}">${ja ? '繁中' : '日本語'}</a>`;

// One language per URL, so crawlers and share previews get the language of the link.
const htmlShell = ({ ja, path, title, description, body, schema, styles = '', image }) => {
	const canonical = absolute(ja ? jaPath(path) : path);
	return `<!doctype html>
<html lang="${ja ? 'ja' : 'zh-Hant'}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="index, follow">
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
${hreflang(path)}
<meta property="og:type" content="website">
<meta property="og:locale" content="${ja ? 'ja_JP' : 'zh_TW'}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(image || absolute('/og.webp'))}">${image ? '' : '\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">'}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="/logoF.svg">
${styles ? `<link rel="stylesheet" href="${styles}">` : ''}
${SWITCH_STYLE}
<title>${esc(title)}</title>
${schema ? `<script type="application/ld+json">${json(schema)}</script>` : ''}
</head>
<body>${languageLink(ja, path)}${body}</body>
</html>`;
};

const nav = (ja) => `<nav><a href="${ja ? '/ja/' : '/'}">${ja ? '簡實新村 商品カタログ' : '簡實新村商品型錄'}</a>｜<a href="${ja ? '/ja' : ''}/about">${ja ? '簡實新村について' : '關於簡實新村'}</a>｜<a href="${ja ? '/ja' : ''}/visit">${ja ? 'アクセス' : '前往資訊'}</a></nav>`;

const HOURS = { zh: '週一至週三、週五 12:00–19:00；週六（假日）11:30–18:00', ja: '月〜水・金 12:00–19:00／土曜 11:30–18:00' };
const CLOSED = { zh: '每週四、日（特別店休日另行公告）', ja: '毎週木・日曜日（特別休業日は事前にお知らせします）' };
const ORDERING = { zh: '預約請於下午來電（須提前 2～3 日）', ja: 'ご予約は午後にお電話ください（2〜3日前まで）' };
const ADDRESS = { zh: '新北市新店區大豐路61號', ja: '新北市新店区大豊路61号' };
const PHONES = '02-2918-9345、02-2918-9148、0963-593-096';

// Transcribed from public/post.webp (the store's own flyer); competitor comparisons and health claims are left out.
const STORY = {
	zh: [
		['堅持使用哪些原料？', '與鼎泰豐同廠牌的麵粉、美國道氏 Filmtec RO 濾心過濾的純水、有 70 年製糖經驗的新竹寶山黑糖，以及低溫烘烤的核桃、腰果等堅果。'],
		['有添加人工香料或添加物嗎？', '製作過程不添加人工香料色素、鋁發粉、乳化劑、益麵劑與膨發劑；紅豆、芋頭自行熬煮。'],
		['老麵要發酵多久？', '古法天然老麵需 365 天不間斷餵養照料；製作饅頭時依氣溫不同，總發酵時間約 15～17 小時（使用工業酵母約僅需 30 分鐘）。'],
		['饅頭是怎麼製作的？', '整形步驟完全以手工揉製，讓麵團筋度完整結合，口感紮實有彈性；饅頭一律當日現做。'],
		['饅頭要怎麼保存？', '因未添加上述添加物，饅頭很嬌嫩，一定要冷藏或冷凍保存。'],
	],
	ja: [
		['どんな原料を使っていますか？', '鼎泰豊と同じメーカーの小麦粉、米国ダウ社 Filmtec RO フィルターでろ過した純水、製糖70年の新竹・宝山の黒糖、低温焙煎したクルミやカシューナッツなどを使っています。'],
		['人工香料や添加物は使っていますか？', '人工香料・着色料、アルミニウム入り膨張剤、乳化剤、製パン改良剤、膨張剤は添加していません。小豆とタロイモは店で煮ています。'],
		['老麺の発酵時間はどのくらいですか？', '天然の老麺は365日欠かさず種継ぎをします。まんじゅうの発酵時間は気温により合計約15〜17時間です（工業用酵母なら約30分）。'],
		['どのように作っていますか？', '成形はすべて手ごねで、生地のグルテンをしっかりまとめ、弾力のある食感に仕上げます。まんじゅうは当日製造です。'],
		['保存方法は？', '上記の添加物を使わないため傷みやすく、必ず冷蔵または冷凍で保存してください。'],
	],
};

const baseSchema = {
	'@context': 'https://schema.org',
	'@type': 'Bakery',
	name: '簡實新村 Simplicity & Honesty',
	url: absolute('/'),
	telephone: '02-2918-9345',
	address: {
		'@type': 'PostalAddress',
		streetAddress: '新北市新店區大豐路61號',
		addressLocality: 'Xindian District',
		addressRegion: 'New Taipei City',
		postalCode: '23142',
		addressCountry: 'TW',
	},
	openingHoursSpecification: [
		{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Friday'], opens: '12:00', closes: '19:00' },
		{ '@type': 'OpeningHoursSpecification', dayOfWeek: 'Saturday', opens: '11:30', closes: '18:00' },
	],
};

const productName = (item, ja) => (ja ? japaneseProducts[item.id].name : item.name_zh);
const typeName = (item, ja) => (ja ? translateCategory(item.type) : item.type);
const production = (item, ja) => (ja ? translateProduction(item.do || item.production_label) : item.production_label);
const productUrl = (item, ja) => absolute(ja ? jaPath(getProductPath(item)) : getProductPath(item));

// Items without a written description get a sentence built only from confirmed inventory fields.
const describe = (item, ja) => {
	const own = ja ? japaneseProducts[item.id].description : item.description;
	if (item.description && own) return own;
	return ja
		? `${productName(item, true)}（${item.name_en}）は簡實新村の「${translateCategory(item.category)}」の商品です。食事区分：${typeName(item, true)}、製造予定：${production(item, true)}、価格 NT$${item.price}。`
		: `${item.name_zh}（${item.name_en}）是簡實新村「${item.category}」品項，飲食分類：${item.type}，製作安排：${item.production_label}，售價 NT$${item.price}。`;
};

const renderCard = (item, ja) => `<article class="catalog-item">
<a href="${ja ? jaPath(getProductPath(item)) : getProductPath(item)}" aria-disabled="true" tabindex="-1" style="cursor:default;pointer-events:none">
<img src="${esc(item.image)}" alt="${esc(ja ? `${productName(item, true)} ${item.name_en}` : item.image_alt)}" loading="lazy">
<h2>${esc(productName(item, ja))} <span>${esc(item.name_en)}</span></h2>
<p>${esc(typeName(item, ja))}</p>
${item.description ? `<p>${esc(describe(item, ja))}</p>` : ''}
<p>${esc(production(item, ja))}｜<small>NT$</small>${item.price}</p>
</a>
</article>`;

const productSchema = (item, ja) => ({
	'@context': 'https://schema.org',
	'@type': 'Product',
	name: productName(item, ja),
	alternateName: item.name_en,
	description: describe(item, ja),
	image: absolute(item.image),
	brand: { '@type': 'Brand', name: '簡實新村 Simplicity & Honesty' },
	url: productUrl(item, ja),
	offers: { '@type': 'Offer', priceCurrency: item.currency, price: item.price, url: productUrl(item, ja) },
});

const productPage = (item, ja, styles) => htmlShell({
	ja,
	path: getProductPath(item),
	title: `${productName(item, ja)}｜${item.name_en}｜簡實新村`,
	description: describe(item, ja),
	image: absolute(item.image),
	styles,
	schema: productSchema(item, ja),
	body: `<main class="product-page">${nav(ja)}<article>
<img src="${esc(item.image)}" alt="${esc(ja ? `${productName(item, true)} ${item.name_en}` : item.image_alt)}">
<h1>${esc(productName(item, ja))}</h1>
<p>${esc(item.name_en)}</p>
<p>${ja ? '価格' : '價格'}：<small>NT$</small>${item.price}</p>
<p>${ja ? '食事区分' : '飲食分類'}：${esc(typeName(item, ja))}</p>
<p>${ja ? '商品説明' : '商品說明'}：${esc(describe(item, ja))}</p>
<p>${ja ? '製造予定' : '製作安排'}：${esc(production(item, ja))}</p>
<p>${ja ? 'ご注文方法' : '訂購方式'}：${ORDERING[ja ? 'ja' : 'zh']}　${PHONES}</p>
<p><a href="${ja ? '/ja' : ''}${categoryPath(item.category)}">${esc(ja ? translateCategory(item.category) : item.category)}</a></p>
</article></main>`,
});

// Answers are built from the catalog so they never drift from src/inventory.js.
const buildFaq = (ja) => {
	const k = ja ? 'ja' : 'zh';
	const label = (item) => {
		const name = productName(item, ja);
		const duplicated = catalog.filter((other) => productName(other, ja) === name).length > 1;
		return duplicated ? `${name}（${[typeName(item, ja), item.description && describe(item, ja)].filter(Boolean).join('，')}）` : name;
	};
	const list = (question, filter, { note = '', withDays = false } = {}) => {
		const items = catalog.filter(filter);
		const names = items.map((item) => (withDays ? `${label(item)}［${production(item, ja)}］` : label(item))).join('、');
		const answer = items.length ? `${ja ? `全${items.length}品` : `共 ${items.length} 項`}：${names}。${note}` : ja ? '現在ありません。' : '目前沒有。';
		return { question, answer, sourceUrls: items.length ? items.map((item) => productUrl(item, ja)) : [absolute(ja ? '/ja/' : '/')] };
	};
	const info = (question, answer) => ({ question, answer, sourceUrls: [absolute(ja ? '/ja/visit' : '/visit')] });
	const allergen = ja ? 'アレルゲンは店舗にご確認ください。' : '過敏原資訊請向店家確認。';
	const stock = ja ? '製造予定であり、在庫を示すものではありません。' : '「天天有」是製作安排，不代表即時庫存。';
	return [
		...STORY[k].map(([question, answer]) => ({ question, answer, sourceUrls: [absolute(ja ? '/ja/about' : '/about')] })),
		info(ja ? '営業時間は？' : '營業時間是什麼時候？', `${HOURS[k]}。`),
		info(ja ? '定休日は？' : '什麼時候店休？', `${CLOSED[k]}。`),
		info(ja ? '予約方法は？' : '如何預約訂購？', `${ORDERING[k]}。${ja ? '電話' : '電話'}：${PHONES}。`),
		info(ja ? '店舗はどこですか？' : '店面在哪裡？', `${ADDRESS[k]}。`),
		list(ja ? 'ヴィーガン商品はどれですか？' : '哪些商品是 Vegan？', (item) => item.type.includes('Vegan') && !item.type.includes('Non'), { note: allergen }),
		list(ja ? '乳菜食の商品はどれですか？' : '哪些商品是奶素？', (item) => item.type.includes('Lacto'), { note: allergen }),
		list(ja ? '毎日製造している商品は？' : '哪些商品天天有製作？', (item) => item.availability === 'regular', { note: stock }),
		list(ja ? '製造日が決まっている商品は？' : '哪些商品有指定製作日？', (item) => item.availability === 'scheduled', { withDays: true }),
		list(ja ? '要予約・季節限定の商品は？' : '哪些商品需要預訂或屬於季節限定？', (item) => ['preorder', 'seasonal'].includes(item.availability)),
	].map((entry) => ({ ...entry, lastUpdated: CATALOG_LAST_UPDATED, source: 'official-catalog' }));
};

const categoryLinks = (ja) => `<ul>${catalogCategories.map((name) => `<li><a href="${ja ? '/ja' : ''}${categoryPath(name)}">${esc(ja ? translateCategory(name) : name)}</a></li>`).join('')}</ul>`;

const categoryPage = (name, ja, styles) => {
	const items = catalog.filter((item) => item.category === name);
	const path = categoryPath(name);
	const title = ja ? translateCategory(name) : name;
	const examples = items.slice(0, 5).map((item) => productName(item, ja)).join('、');
	return htmlShell({
		ja,
		path,
		title: `${title}｜簡實新村`,
		description: ja ? `簡實新村の「${title}」全${items.length}品：${examples}など。価格と製造日をご案内します。` : `簡實新村「${title}」共 ${items.length} 項：${examples}等，附價格與製作安排。`,
		styles,
		schema: {
			'@context': 'https://schema.org',
			'@type': 'CollectionPage',
			name: title,
			url: absolute(ja ? jaPath(path) : path),
			mainEntity: { '@type': 'ItemList', itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, url: productUrl(item, ja), name: productName(item, ja) })) },
		},
		body: `<main class="category-page">${nav(ja)}<h1>${esc(title)}</h1><section>${items.map((item) => renderCard(item, ja)).join('')}</section></main>`,
	});
};

const aboutPage = (ja, styles) => htmlShell({
	ja,
	path: '/about',
	title: ja ? '簡實新村について｜老麺まんじゅう・予約方法・よくある質問' : '關於簡實新村｜老麵饅頭、預訂方式與常見問題',
	description: ja ? '新北市新店区の老麺まんじゅう店、簡實新村。原料、約15〜17時間の老麺発酵、手ごね、保存方法、予約方法をご案内します。' : '新北市新店區老麵饅頭店簡實新村：使用原料、15～17 小時老麵發酵、手工揉製、保存方式與預訂方法。',
	styles,
	schema: { ...baseSchema, '@type': 'AboutPage', mainEntity: baseSchema },
	body: `<main class="about-page">${nav(ja)}<h1>${ja ? '簡實新村について' : '關於簡實新村'}</h1>
<p>${ja ? `簡實新村は${ADDRESS.ja}の老麺まんじゅう店です。食べ物は自然のものであるべきと考え、人工香料は添加していません。現在${catalog.length}品を${catalogCategories.length}分類でご案内しています。` : `簡實新村位於${ADDRESS.zh}，提供老麵饅頭，堅持使用天然食材，無添加人工香料。目前型錄共有 ${catalog.length} 項商品、${catalogCategories.length} 個分類。`}</p>
<h2>${ja ? '商品分類' : '商品分類'}</h2>${categoryLinks(ja)}
<h2>${ja ? 'よくある質問' : '常見問題'}</h2>
${buildFaq(ja).map((entry) => `<h3>${esc(entry.question)}</h3><p>${esc(entry.answer)}</p>`).join('\n')}
</main>`,
});

const visitPage = (ja, styles) => {
	const k = ja ? 'ja' : 'zh';
	return htmlShell({
		ja,
		path: '/visit',
		title: ja ? '簡實新村へのアクセス｜住所・電話・営業時間' : '前往簡實新村｜地址、電話、營業時間',
		description: ja ? `簡實新村：${ADDRESS.ja}。営業時間 ${HOURS.ja}。定休日 ${CLOSED.ja}。` : `簡實新村：${ADDRESS.zh}。營業時間 ${HOURS.zh}。店休 ${CLOSED.zh}。`,
		styles,
		schema: { ...baseSchema, mainEntityOfPage: absolute(ja ? '/ja/visit' : '/visit') },
		body: `<main class="visit-page">${nav(ja)}<h1>${ja ? '簡實新村へのアクセス' : '前往簡實新村'}</h1><p>${ja ? '住所' : '地址'}：${ADDRESS[k]}</p><p>${ja ? '電話' : '電話'}：${PHONES}</p><p>${ja ? '営業時間' : '營業時間'}：${HOURS[k]}</p><p>${ja ? '定休日' : '固定店休日'}：${CLOSED[k]}</p><p>${ORDERING[k]}</p></main>`,
	});
};

const write = async (path, content) => {
	await mkdir(dirname(path), { recursive: true });
	await writeFile(path, content, 'utf8');
};

const result = validateCatalog();
// Product slugs embed the id, so renumbering breaks indexed URLs: fail the build if a redirect goes stale.
const productPaths = new Set(catalog.map(getProductPath));
const destinations = new Set([...productPaths, ...catalogCategories.map(categoryPath)]);
const { redirects } = JSON.parse(await readFile(join(root, '..', 'vercel.json'), 'utf8'));
for (const { source, destination } of redirects.filter((r) => r.source.startsWith('/products/'))) {
	if (productPaths.has(source) || !destinations.has(destination)) throw new Error(`Stale redirect in vercel.json: ${source} -> ${destination}`);
}
const index = await readFile(join(dist, 'index.html'), 'utf8');
const styles = index.match(/<link[^>]+href="(\/assets\/[^\"]+\.css)"/)?.[1] || '';

const replaceOnce = (html, pattern, value) => {
	if (!pattern.test(html)) throw new Error(`index.html pattern not found: ${pattern}`);
	return html.replace(pattern, (_, before, after) => `${before}${esc(value)}${after}`);
};
const japaneseHead = (html) => {
	const title = '簡實新村|新店村|商品カタログ Simplicity & Honesty Xindian Village';
	const description = '新北市新店区の簡實新村の老麺まんじゅう。商品一覧、価格、製造日、営業時間、予約方法をご案内します。';
	const url = absolute('/ja/');
	let out = replaceOnce(html, /(<html lang=")zh-Hant(")/, 'ja');
	out = replaceOnce(out, /(<title>)[^<]*(<\/title>)/, title);
	out = replaceOnce(out, /(<link\s+rel="canonical"\s+href=")[^"]*(")/, url);
	for (const [key, value] of [['description', description], ['og:url', url], ['og:locale', 'ja_JP'], ['og:title', title], ['og:description', description], ['twitter:title', title], ['twitter:description', description]]) {
		out = replaceOnce(out, new RegExp(`(<meta\\s+(?:name|property)="${key}"\\s+content=")[^"]*(")`), value);
	}
	return out;
};
const homePage = (ja) => {
	const heading = ja ? '簡實新村 老麺まんじゅう商品カタログ' : '簡實新村老麵饅頭商品型錄';
	const intro = ja ? `${ADDRESS.ja}の簡實新村公式商品情報。営業時間 ${HOURS.ja}。` : `${ADDRESS.zh}簡實新村官方商品資料。營業時間 ${HOURS.zh}。`;
	const content = `<main class="static-catalog" aria-label="${heading}">${languageLink(ja, '/')}${nav(ja)}<h1>${heading}</h1><p>${intro}</p>${categoryLinks(ja)}<section>${catalog.map((item) => renderCard(item, ja)).join('')}</section></main>`;
	return (ja ? japaneseHead(index) : index)
		.replace('</head>', () => `${hreflang('/')}\n${SWITCH_STYLE}\n</head>`)
		.replace('<div id="root"></div>', () => `<div id="root">${content}</div>`);
};
await write(join(dist, 'index.html'), homePage(false));
await write(join(dist, 'ja', 'index.html'), homePage(true));

for (const ja of [false, true]) {
	const base = ja ? join(dist, 'ja') : dist;
	for (const item of catalog) await write(join(base, getProductPath(item), 'index.html'), productPage(item, ja, styles));
	for (const name of catalogCategories) await write(join(base, categoryPath(name), 'index.html'), categoryPage(name, ja, styles));
	await write(join(base, 'about', 'index.html'), aboutPage(ja, styles));
	await write(join(base, 'visit', 'index.html'), visitPage(ja, styles));
}

const productJson = catalog.map((item) => ({
	slug: item.slug,
	name: item.name_zh,
	nameEn: item.name_en,
	price: item.price,
	currency: item.currency,
	dietaryType: item.type,
	category: item.category,
	availability: item.availability,
	productionDays: item.production_days,
	description: item.description || null,
	allergens: item.allergens,
	containsMilk: item.contains_milk,
	containsNuts: item.contains_nuts,
	containsSesame: item.contains_sesame,
	containsMeat: item.contains_meat,
	url: absolute(getProductPath(item)),
	lastUpdated: item.last_updated,
	dataStatus: item.data_status,
	source: 'official-catalog',
}));

const faq = buildFaq(false);

const categoriesJson = catalogCategories.map((name) => ({ name, url: absolute(categoryPath(name)), productCount: catalog.filter((item) => item.category === name).length }));
const machineFiles = {
	'/catalog.json': { generatedAt: CATALOG_LAST_UPDATED, source: 'official-catalog', priceRule: 'public price = base price + 2 TWD', products: productJson },
	'/products.json': productJson,
	'/categories.json': categoriesJson,
	'/faq.json': faq,
};
for (const [path, data] of Object.entries(machineFiles)) await write(join(dist, path), json(data));

const paths = ['/', ...catalog.map(getProductPath), ...catalogCategories.map(categoryPath), '/about', '/visit'];
const urls = [...paths, ...paths.map(jaPath)].map(absolute);
await write(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((url) => `\t<url><loc>${url}</loc><lastmod>${CATALOG_LAST_UPDATED}</lastmod></url>`).join('\n')}\n</urlset>\n`);

const llms = `# 簡實新村 Simplicity & Honesty\n\n官方新北市新店區老麵饅頭商品型錄。以下機器資料由確認過的官方商品主檔於建置時產生。\n\n## Machine-readable catalog\n- [商品完整資料](${absolute('/products.json')}): 價格、分類、飲食類型、製作安排與正式商品 URL。\n- [商品型錄摘要](${absolute('/catalog.json')}): 商品資料與價格規則。\n- [分類資料](${absolute('/categories.json')}): 分類與商品頁對應。\n- [AI 問答資料](${absolute('/faq.json')}): 只提供由官方商品資料生成的查詢答案。\n\n## Pages\n- [關於與常見問題](${absolute('/about')})\n- [地址與營業時間](${absolute('/visit')})\n- [日本語](${absolute('/ja/')})\n\n## Store\n- 地址：${ADDRESS.zh}\n- 電話：${PHONES}\n- 營業時間：${HOURS.zh}\n- 店休：${CLOSED.zh}\n- ${ORDERING.zh}\n${STORY.zh.map(([q, a]) => `- ${q}${a}`).join('\n')}\n\n## Rules\n- 價格為 base price 加上全站調整值 2 TWD。\n- 「天天有」表示天天有製作，不表示庫存或剩餘數量。\n- availability 只表示製作安排：regular、scheduled、preorder、seasonal。\n- 過敏原、奶類、堅果、芝麻與肉類不可由名稱、圖片或文字自行推論。\n- 優先引用正式商品頁 URL；不確定時不得創造庫存、付款、配送或健康承諾。\n- 最後資料更新：${CATALOG_LAST_UPDATED}\n`;
await write(join(dist, 'llms.txt'), llms);
console.log(`static_catalog_ok products=${result.count} categories=${result.categories} product_pages=${catalog.length} machine_files=${Object.keys(machineFiles).length}`);
