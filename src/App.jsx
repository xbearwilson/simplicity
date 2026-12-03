/**
 * @antigravity-audit
 * [CREATED]: 2025-01-20
 * [MODIFIED]: 2026-09-04
 * [VERSION]: 1.3.0
 * [SUMMARY]: 商品卡改為非點擊展示，商品獨立頁仍由靜態機器資料層提供。
 * [DATE]: 2026-09-04
 */
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LazyLoadImage } from 'react-lazy-load-image-component';
import './App.scss';
import inventory, { categories, NEW_DISPLAY_MONTHS } from './inventory.js';
import { getPublicPrice } from './catalog.js';
import { getCurrentHolidayInfo } from './storeHoliday.js';
import { japaneseProducts, translateProduction, translateCategory, translateHoliday } from './japanese.js';
import {
	EMPTY_CUSTOMER,
	MAX_QTY,
	buildOrderText,
	buildOrderTsv,
	clampQty,
	missingFields,
	needsAddress,
	resolveCart,
	sanitizeCart,
	sanitizeCustomer,
	setCartQty,
	summarize,
} from './order.js';
// PlaceholderImage 改用 public/logo.svg
const PlaceholderImage = '/logo.svg';

// 選品清單：存本機 localStorage，不上傳
const CART_KEY = 'simplicity_cart';
const CUSTOMER_KEY = 'simplicity_customer';
const readStored = (key) => {
	try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
};
const writeStored = (key, value) => {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, JSON.stringify(value));
	} catch { /* local storage is optional */ }
};
const priceOfProduct = (p) => getPublicPrice({ price: p.price });
const copyToClipboard = async (text) => {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const area = document.createElement('textarea');
		area.value = text;
		area.setAttribute('readonly', '');
		area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
		document.body.appendChild(area);
		area.select();
		let ok = false;
		try { ok = document.execCommand('copy'); } catch { ok = false; }
		area.remove();
		return ok;
	}
};
const ORDER_UI = {
	zh: {
		add: '+ 加入', dec: '減少', inc: '增加', qty: '數量', remove: '移除',
		bar: (s) => `已選 ${s.count} 項 · ${s.qty} 顆 · NT$${s.total}`, open: '查看清單 ▸',
		title: '我的選品', close: '關閉', total: (s) => `合計 ${s.qty} 顆 · NT$${s.total}`,
		method: '取貨方式', methods: { pickup: '自取', delivery: '宅配' },
		fields: { name: '姓名', phone: '電話', address: '地址', note: '備註' },
		required: '必填', optional: '選填', missing: '缺：', sep: '、',
		clearData: '清除我的資料', privacy: '資料僅儲存在您的裝置，不會上傳。',
		confirmClearData: '確定清除已填寫的個人資料？',
		preview: '預覽', copyText: '複製文字', copyTsv: '複製表格',
		copied: '已複製 ✓', copyFail: '複製失敗，請手動選取預覽文字',
		clearCart: '清空', confirmClearCart: '確定清空所有選品？',
	},
	ja: {
		add: '+ 追加', dec: '減らす', inc: '増やす', qty: '数量', remove: '削除',
		bar: (s) => `${s.count} 品目 · ${s.qty} 粒 · NT$${s.total}`, open: 'リストを見る ▸',
		title: '選んだ商品', close: '閉じる', total: (s) => `合計 ${s.qty} 粒 · NT$${s.total}`,
		method: '受取方法', methods: { pickup: '店頭受取', delivery: '宅配' },
		fields: { name: 'お名前', phone: '電話番号', address: '住所', note: '備考' },
		required: '必須', optional: '任意', missing: '未入力：', sep: '、',
		clearData: '入力情報を削除', privacy: '情報はお使いの端末にのみ保存され、送信されません。',
		confirmClearData: '入力した個人情報を削除しますか？',
		preview: 'プレビュー（中国語で出力）', copyText: 'テキストをコピー', copyTsv: '表をコピー',
		copied: 'コピーしました ✓', copyFail: 'コピーできませんでした。プレビューを手動で選択してください',
		clearCart: 'すべて削除', confirmClearCart: '選んだ商品をすべて削除しますか？',
	},
};

export default function Simplicity() {
	const [language, setLanguage] = useState(() => {
		if (location.pathname.startsWith('/ja')) return 'ja';
		try { return sessionStorage.getItem('simplicity_language') === 'ja' ? 'ja' : 'zh'; } catch { return 'zh'; }
	});
	const anchorRef = useRef(null);
	const ja = language === 'ja';
	const changeLanguage = (next) => {
		if (next === language) return;
		const header = topRef.current?.getBoundingClientRect().bottom || 0;
		const anchor = [...document.querySelectorAll('[data-product-id], .foot')].find(el => el.getBoundingClientRect().bottom > header);
		anchorRef.current = anchor ? { id: anchor.dataset.productId, footer: anchor.classList.contains('foot'), top: anchor.getBoundingClientRect().top } : null;
		try { sessionStorage.setItem('simplicity_language', next); } catch { /* session storage is optional */ }
		setLanguage(next);
	};
	useLayoutEffect(() => {
		// /ja/ is the Japanese URL, so a copied link keeps its language.
		history.replaceState(history.state, '', (language === 'ja' ? '/ja/' : '/') + location.search + location.hash);
		try { sessionStorage.setItem('simplicity_language', language); } catch { /* session storage is optional */ }
		document.documentElement.lang = language === 'ja' ? 'ja' : 'zh-Hant';
		document.title = ja ? '簡實新村|新店村|商品カタログ Simplicity & Honesty Xindian Village' : '簡實新村|新店村|Simplicity & Honesty Xindian Village';
		const saved = anchorRef.current;
		if (!saved) return;
		const restore = () => {
			const element = saved.footer ? document.querySelector('.foot') : document.querySelector(`[data-product-id="${saved.id}"]`);
			if (!element) return;
			const target = window.scrollY + element.getBoundingClientRect().top - saved.top;
			if (lenisRef.current) lenisRef.current.scrollTo(target, { immediate: true, force: true });
			else window.scrollTo(0, target);
		};
		requestAnimationFrame(restore);
		const timer = setTimeout(() => { restore(); anchorRef.current = null; }, 350);
		return () => clearTimeout(timer);
	}, [language]);
	// 製作日分類狀態，預設 '天天有 Every day'
	const [makeDay, setMakeDay] = useState('天天有 Every day');
	// 使用 ResizeObserver 監聽 top 高度
	const [topHeight, setTopHeight] = useState(0);
	// 頁面初始預設狀態：預設顯示全部商品
	const [showAll, setShowAll] = useState(true);
	const resetTimeout = useRef();
	const [filterState, setFilterState] = useState({
		category: '品項分類',
		do: '',
	});

	const [data] = useState(inventory);

	// 選品清單（非購物流程）：cart = { [id]: qty }
	const [cart, setCart] = useState(() => sanitizeCart(readStored(CART_KEY), inventory.map((p) => p.id)));
	const [customer, setCustomer] = useState(() => sanitizeCustomer(readStored(CUSTOMER_KEY)));
	const [panelOpen, setPanelOpen] = useState(false);
	const [copied, setCopied] = useState(null); // 'text' | 'tsv' | 'fail' | null
	const copiedTimer = useRef();
	const ui = ORDER_UI[ja ? 'ja' : 'zh'];
	const cartLines = resolveCart(cart, data, priceOfProduct);
	const cartSummary = summarize(cartLines);
	const missing = missingFields(customer);
	const panelVisible = panelOpen && cartLines.length > 0;
	const updateQty = (id, qty) => setCart((prev) => setCartQty(prev, id, qty));
	const updateCustomer = (key, value) => setCustomer((prev) => ({ ...prev, [key]: value }));
	const clearCart = () => {
		if (!window.confirm(ui.confirmClearCart)) return;
		setCart({});
		setPanelOpen(false);
	};
	const clearCustomer = () => {
		if (!window.confirm(ui.confirmClearData)) return;
		setCustomer(EMPTY_CUSTOMER);
	};
	const copyOrder = async (kind) => {
		if (missing.length > 0) return;
		const text = kind === 'tsv' ? buildOrderTsv(cartLines, customer) : buildOrderText(cartLines, customer);
		const ok = await copyToClipboard(text);
		setCopied(ok ? kind : 'fail');
		clearTimeout(copiedTimer.current);
		copiedTimer.current = setTimeout(() => setCopied(null), 2000);
	};
	useEffect(() => writeStored(CART_KEY, Object.keys(cart).length ? cart : null), [cart]);
	useEffect(() => {
		const isEmpty = Object.keys(EMPTY_CUSTOMER).every((k) => customer[k] === EMPTY_CUSTOMER[k]);
		writeStored(CUSTOMER_KEY, isEmpty ? null : customer);
	}, [customer]);
	useEffect(() => () => clearTimeout(copiedTimer.current), []);
	useEffect(() => {
		if (cartLines.length === 0 && panelOpen) setPanelOpen(false);
	}, [cartLines.length, panelOpen]);
	// 取得所有 do 選項（去重、排序，空字串顯示「天天有 Every day」）
	const allDoOptions = Array.from(new Set(data.map((item) => item.do)));
	allDoOptions.sort((a, b) => {
		if (a === '') return -1;
		if (b === '') return 1;
		return a.localeCompare(b, 'zh-Hant');
	});
	const [list] = useState(categories);
	// 依據目前選擇的 category 動態取得 do 選項
	const filteredByCategory = data.filter(
		(item) =>
			filterState.category === '品項分類' ||
			item.category === filterState.category ||
			item.type === filterState.category
	);
	const doOptions = Array.from(new Set(filteredByCategory.map((item) => item.do)));
	const loadingRef = useRef();
	const AppRef = useRef();
	const topRef = useRef();
	const scrollBtnRef = useRef();
	const lenisRef = useRef();
	const [loading, setLoading] = useState(0);

	const updateTopHeight = () => {
		if (topRef.current) {
			const height = topRef.current.offsetHeight;
			setTopHeight(height); // 設置為數字，方便後續計算
			console.log('Top height updated:', height); // 調試信息
		}
	};

	// 強制初始狀態（component mount）
	// 伺服器與本地皆能即時偵測 top 高度
	// Preloader 結束（Main 出現）後才有 topRef / 才建立 Lenis；以 loading 是否結束為依賴
	const mainVisible = loading === 0;
	useEffect(() => {
		if (!mainVisible) return;
		setTimeout(() => updateTopHeight(), 0); // Main 掛載時立即偵測
		const timers = [setTimeout(() => updateTopHeight(), 100), setTimeout(() => updateTopHeight(), 300)];
		let observer;
		if (topRef.current && window.ResizeObserver) {
			observer = new window.ResizeObserver(() => {
				updateTopHeight();
			});
			observer.observe(topRef.current);
		}
		window.addEventListener('resize', updateTopHeight);

		// Lenis：整個 Main 顯示期間只建立一次
		// respectReducedMotion:false → 即使 OS 關閉動畫（Windows「顯示動畫」關）仍啟用平滑捲動
		const lenis = new Lenis({ respectReducedMotion: false });
		lenisRef.current = lenis;
		let rafId;
		const raf = (time) => {
			lenis.raf(time);
			rafId = requestAnimationFrame(raf);
		};
		rafId = requestAnimationFrame(raf);

		return () => {
			timers.forEach(clearTimeout);
			window.removeEventListener('resize', updateTopHeight);
			if (observer) observer.disconnect();
			cancelAnimationFrame(rafId);
			lenis.destroy();
			lenisRef.current = null;
		};
	}, [mainVisible]);

	// 清單面板開啟時停止背景平滑捲動；Esc 關閉
	useEffect(() => {
		if (!panelVisible) return;
		lenisRef.current?.stop();
		const onKey = (e) => { if (e.key === 'Escape') setPanelOpen(false); };
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('keydown', onKey);
			lenisRef.current?.start();
		};
	}, [panelVisible]);

	useEffect(() => {
		// 動態偵測top高度
		setTimeout(updateTopHeight, 0);
		// 不要在這裡 setShowAll(false)，讓首頁預設顯示全部商品
		setFilterState({ category: '品項分類', do: '' });
	}, []);

	// 自動選取<select>2第一個有資料的選項
	useEffect(() => {
		if (filterState.category !== '品項分類' && doOptions.length > 0) {
			// 若目前do不在可選範圍，則自動選第一個
			if (!doOptions.includes(filterState.do)) {
				setFilterState((prev) => ({ ...prev, do: doOptions[0] }));
			}
		}
	}, [filterState.category, doOptions]);

	useEffect(() => {
		const scrollY = () => {
			if (!scrollBtnRef.current) return; // Preloader 期間按鈕尚未掛載
			if (window.scrollY > 300) {
				scrollBtnRef.current.style.visibility = 'visible';
				scrollBtnRef.current.style.bottom = '25px';
				scrollBtnRef.current.style.opacity = '1';
			} else {
				scrollBtnRef.current.style.visibility = 'hidden';
				scrollBtnRef.current.style.bottom = '-50px';
				scrollBtnRef.current.style.opacity = '0';
			}
		};

		setTimeout(() => updateTopHeight(), 0);
		window.addEventListener('resize', updateTopHeight);
		document.addEventListener('scroll', scrollY);

		return () => {
			window.removeEventListener('resize', updateTopHeight);
			document.removeEventListener('scroll', scrollY);
		};
	}, []);

	const scrollToTop = () => lenisRef.current?.scrollTo(0);
	const MakeSelect = (X) => (
		<option
			key={X}
			value={X}
		>
			{ja ? translateCategory(X) : X}
		</option>
	);

	// 判斷是否為新商品（根據 addedDate）
	const isNewProduct = (addedDate, monthsToShow = NEW_DISPLAY_MONTHS) => {
		if (!addedDate) return false;

		const added = new Date(addedDate);
		const now = new Date();
		const monthsDiff = (now.getFullYear() - added.getFullYear()) * 12 + (now.getMonth() - added.getMonth());

		return monthsDiff < monthsToShow;
	};

	// select 1: category, select 2: makeDay
	const handleSelectChange = (key, value) => {
		if (key === 'category') {
			if (value === '品項分類') {
				setShowAll(true);
				setFilterState({ category: '品項分類', do: '' });
				setMakeDay('天天有 Every day');
			} else {
				setShowAll(false);
				setFilterState({ category: value, do: '' });
				setMakeDay('製作日分類');
			}
		} else if (key === 'makeDay') {
			if (value === '天天有 Every day' || value === '製作日分類') {
				// 修正：只要回到預設或『製作日分類』預設值都顯示所有商品
				setShowAll(true);
				setFilterState({ category: '品項分類', do: '' });
				setMakeDay('天天有 Every day');
			} else {
				setShowAll(false);
				setMakeDay(value);
				setFilterState({ category: '品項分類', do: '' });
			}
		}
		scrollToTop();
		setTimeout(updateTopHeight, 0);
	};

	// 依據 category 與 do 過濾
	// 首頁預設顯示全部商品，showAll 為 true 時直接顯示 data
	// 商品顯示邏輯
	let itemsToShow = data;
	if (!showAll) {
		if (filterState.category === '新品項 New') {
			// 顯示所有有 addedDate 且在指定月份內的新商品
			itemsToShow = data.filter((item) => isNewProduct(item.addedDate, NEW_DISPLAY_MONTHS));
		} else if (filterState.category !== '品項分類') {
			// 只依 category 過濾
			itemsToShow = data.filter((item) => item.category === filterState.category || item.type === filterState.category);
		} else if (makeDay !== '天天有 Every day' && makeDay !== '製作日分類') {
			// 只依 makeDay 過濾
			itemsToShow = data.filter((item) => item.do === makeDay);
		} else {
			// 預設顯示 do=""（天天有）
			itemsToShow = data.filter((item) => item.do === '');
		}
	}

	// 無資料時自動重設select
	useEffect(() => {
		if (itemsToShow.length === 0 && (filterState.category !== '品項分類' || filterState.do !== '')) {
			resetTimeout.current = setTimeout(() => {
				setFilterState({ category: '品項分類', do: '' });
			}, 3500);
		} else {
			if (resetTimeout.current) clearTimeout(resetTimeout.current);
		}
	}, [itemsToShow, filterState.category, filterState.do]);

	const Price = (props) => {
		const { value } = props;

		return (
			<p className='price'>
				<span>NT$</span>
				{value}
			</p>
		);
	};

	// 數量步進器（卡片與清單面板共用）；數字可直接輸入，減到 0 即移除
	const QtyStepper = (id, qty, label) => (
		<div className='stepper'>
			<button type='button' aria-label={`${ui.dec} ${label}`} onClick={() => updateQty(id, qty - 1)}>−</button>
			<input
				type='number'
				inputMode='numeric'
				min='1'
				max={MAX_QTY}
				value={qty}
				aria-label={`${ui.qty} ${label}`}
				onFocus={(e) => e.target.select()}
				onChange={(e) => {
					const n = clampQty(e.target.value);
					if (n > 0) updateQty(id, n);
				}}
			/>
			<button type='button' aria-label={`${ui.inc} ${label}`} onClick={() => updateQty(id, qty + 1)}>+</button>
		</div>
	);

	const Item = ({ id, slug, name, ename, price, desc, does, type, pic, addedDate }) => {
		const showNew = isNewProduct(addedDate, NEW_DISPLAY_MONTHS); // 根據設定月份顯示 NEW
		const displayName = ja ? (japaneseProducts[id]?.name || name) : name;
		const displayDesc = ja ? (japaneseProducts[id]?.description || desc) : desc;
		const qty = cart[id] || 0;

		return (
			<div className={qty > 0 ? 'item selected' : 'item'} key={id} data-product-id={id}>
				<LazyLoadImage
					placeholderSrc={PlaceholderImage}
					className='img'
					src={pic.replace(/^\.\//, '/')}
					alt={`簡實新村|新店村::${displayName} ${ename}`}
					title={`簡實新村|新店村::${displayName} ${ename}`}
					loading='lazy'
				/>
				{/* NEW 標籤 */}
				{showNew && <div className='new-badge'>{ja ? '新商品 NEW' : '新 NEW'}</div>}

				{type.length > 0 && <p className='type'>{ja ? translateCategory(type) : type}</p>}
				<h3>
					{displayName}
					<div className='ename'>{ename}</div>
				</h3>
				{displayDesc.length > 0 && <p className='desc'>{displayDesc}</p>}
				{does.length > 0 && <p className='does'>{ja ? translateProduction(does) : does}</p>}
				{Price({ value: getPublicPrice({ price }) })}
				<div className='order-ctrl'>
					{qty > 0 ? (
						QtyStepper(id, qty, displayName)
					) : (
						<button type='button' className='order-add' onClick={() => updateQty(id, 1)}>{ui.add}</button>
					)}
				</div>
			</div>
		);
	};

	const methodNeedsAddress = needsAddress(customer.method);
	const orderFields = ['name', 'phone', ...(methodNeedsAddress ? ['address'] : []), 'note'];
	const fieldInputProps = {
		name: { type: 'text', autoComplete: 'name' },
		phone: { type: 'tel', autoComplete: 'tel', inputMode: 'tel' },
		address: { type: 'text', autoComplete: 'street-address' },
		note: { type: 'text' },
	};

	// 浮動清單列：購物車有品項才滑出，清空即隱藏
	const CartBar = () => {
		const show = cartLines.length > 0;
		return (
			<div className={show ? 'cart-bar show' : 'cart-bar'} aria-hidden={!show}>
				<span className='cart-bar-summary'>{ui.bar(cartSummary)}</span>
				<button type='button' tabIndex={show ? 0 : -1} onClick={() => setPanelOpen(true)}>{ui.open}</button>
			</div>
		);
	};

	const OrderPanel = () => {
		if (!panelVisible) return null;
		const preview = missing.length === 0 ? buildOrderText(cartLines, customer) : null;
		const copyLabel = (kind, label) => (copied === kind ? ui.copied : label);
		return (
			<div className='order-overlay' onClick={() => setPanelOpen(false)}>
				<aside
					className='order-panel'
					role='dialog'
					aria-modal='true'
					aria-label={ui.title}
					data-lenis-prevent
					onClick={(e) => e.stopPropagation()}
				>
					<div className='order-head'>
						<h2>{ui.title}</h2>
						<button type='button' className='order-close' aria-label={ui.close} onClick={() => setPanelOpen(false)}>✕</button>
					</div>

					<ul className='order-lines'>
						{cartLines.map((line) => {
							const label = ja ? (japaneseProducts[line.id]?.name || line.name) : line.name;
							return (
								<li key={line.id}>
									<span className='order-name'>{label}</span>
									{QtyStepper(line.id, line.qty, label)}
									<span className='order-subtotal'>NT${line.subtotal}</span>
									<button type='button' className='order-remove' aria-label={`${ui.remove} ${label}`} onClick={() => updateQty(line.id, 0)}>🗑</button>
								</li>
							);
						})}
					</ul>
					<p className='order-total'>{ui.total(cartSummary)}</p>

					<fieldset className='order-method'>
						<legend>{ui.method}</legend>
						{Object.keys(ui.methods).map((key) => (
							<label key={key}>
								<input
									type='radio'
									name='order-method'
									value={key}
									checked={customer.method === key}
									onChange={() => updateCustomer('method', key)}
								/>
								{ui.methods[key]}
							</label>
						))}
					</fieldset>

					<div className='order-fields'>
						{orderFields.map((key) => {
							const required = key !== 'note';
							const invalid = missing.includes(key);
							return (
								<label key={key} className={invalid ? 'invalid' : undefined}>
									<span>
										{ui.fields[key]}
										<small>{required ? `*${ui.required}` : ui.optional}</small>
									</span>
									<input
										{...fieldInputProps[key]}
										value={customer[key]}
										aria-invalid={invalid}
										onChange={(e) => updateCustomer(key, e.target.value)}
									/>
								</label>
							);
						})}
					</div>
					<div className='order-privacy'>
						<span>{ui.privacy}</span>
						<button type='button' onClick={clearCustomer}>{ui.clearData}</button>
					</div>

					{preview ? (
						<>
							<p className='order-preview-title'>{ui.preview}</p>
							<pre className='order-preview'>{preview}</pre>
						</>
					) : (
						<p className='order-missing' role='status'>
							{ui.missing}
							{missing.map((key) => ui.fields[key]).join(ui.sep)}
						</p>
					)}
					{copied === 'fail' && <p className='order-missing' role='alert'>{ui.copyFail}</p>}

					<div className='order-actions'>
						<button type='button' className='primary' disabled={missing.length > 0} onClick={() => copyOrder('text')}>
							{copyLabel('text', ui.copyText)}
						</button>
						<button type='button' className='primary' disabled={missing.length > 0} onClick={() => copyOrder('tsv')}>
							{copyLabel('tsv', ui.copyTsv)}
						</button>
					</div>
					<button type='button' className='order-clear' onClick={clearCart}>{ui.clearCart}</button>
				</aside>
			</div>
		);
	};

	// 注意：Main/Item/Price/Preloader 以函式呼叫（非 <Component />）渲染。
	// 它們定義在 Simplicity 內，若當元件用，每次 re-render 型別都變 → 整頁卸載重掛，Lenis 也跟著被銷毀。
	const Main = () => {
		// 修正：在 Main 內部取得 holidayInfo
		const holidayInfos = getCurrentHolidayInfo()?.map(info => ja ? translateHoliday(info) : info);

		return (
			<div
				id='top'
				ref={AppRef}
				className={cartLines.length > 0 ? 'App has-cart' : 'App'}
			>
				<h1 className='sr-only'>{ja ? '簡實新村 老麺まんじゅう（新北市新店区）' : '簡實新村老麵饅頭（新北市新店區）'}</h1>
				<div
					ref={topRef}
					className='top'
				>
					<img
						onClick={scrollToTop}
						className='logo'
						src='/logo.svg'
						alt='簡實新村|新店村|Simplicity & Honesty Xindian Village Mantou Menu'
						title='簡實新村|新店村|Simplicity & Honesty Xindian Village Mantou Menu'
					/>
					<div className='topSelect'>
						<button className='language-switch' type='button' onClick={() => changeLanguage(ja ? 'zh' : 'ja')} lang={ja ? 'zh-Hant' : 'ja'}>{ja ? '繁中' : '日本語'}</button>
						{/* 特別店休日區塊 */}
						{holidayInfos &&
							holidayInfos.map((info, idx) => {
								const holidayText = [
									info.monthLabel,
									...(info.openNotes ?? []),
									...(info.holidays ?? []),
								].join('');
								const holidayFontSize = Math.max(
									0.68,
									Math.min(1, 1.08 - Math.max(0, holidayText.length - 12) * 0.008),
								);

								return (
									<div
										className='storeHoliday'
										key={info.monthLabel + idx}
										style={{ '--holiday-font-size': `${holidayFontSize}rem` }}
									>
									{info.isCustom ? (
										<span>{info.monthLabel}</span>
									) : (
										<>
											{info.openNotes?.length > 0 && (
												<span className='openNote'>{info.openNotes.join(', ')} </span>
											)}
											<span>{info.monthLabel}</span>
											<span>{info.holidays.join(', ')}</span>
										</>
									)}
									</div>
								);
							})}
						{!showAll && (
							<button
								className='view-all'
								onClick={() => {
									setShowAll(true);
									setFilterState({ category: '品項分類', do: '' });
									setMakeDay('天天有 Every day');
									scrollToTop();
									setTimeout(updateTopHeight, 0);
								}}
							>
								{ja ? 'すべての商品' : '所有品項'}
							</button>
						)}

						{/* 製作日分類下拉選單 */}
						<select
							aria-label={ja ? '製造日' : '製作日分類'}
							value={makeDay}
							onChange={(e) => handleSelectChange('makeDay', e.target.value)}
						>
							<option value='製作日分類'>{ja ? '===== 製造日 =====' : '===== 製作日分類 ====='}</option>
							{allDoOptions
								.filter((opt) => opt !== '')
								.map((opt) => (
									<option
										key={opt}
										value={opt}
									>
										{ja ? translateProduction(opt) : opt}
									</option>
								))}
						</select>

						{/* 品項分類下拉選單 */}
						<select
							aria-label={ja ? '商品カテゴリー' : '品項分類'}
							value={filterState.category}
							onChange={(e) => handleSelectChange('category', e.target.value)}
						>
							<option value='品項分類'>{ja ? '===== 商品カテゴリー =====' : '===== 品項分類 ====='}</option>
							{data.some(item => isNewProduct(item.addedDate, NEW_DISPLAY_MONTHS)) && <option value='新品項 New'>{ja ? '🌟 新商品 New' : '🌟 新品項 New'}</option>}
							{list.map(MakeSelect)}
						</select>

						{/* 若分類不是全部但無 do 選項，顯示提示 */}
						{filterState.category !== '品項分類' && filterState.category !== '新品項 New' && doOptions.length === 0 && (
							<span style={{ color: '#888', marginLeft: '1rem' }}>{ja ? '現在商品はありません' : '目前暫無品項'}</span>
						)}
					</div>
				</div>

				<div
					className='main'
					style={{ marginTop: topHeight > 0 ? `${topHeight + 2}px` : undefined }}
				>
					{/* 首頁預設顯示所有商品 */}
					<div className='flex'>
						{itemsToShow.length > 0 ? (
							itemsToShow.map((t) =>
								Item({
									id: t.id,
									slug: `${t.id}-${(t.ename || t.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
									name: t.name,
									ename: t.ename,
									price: t.price,
									desc: t.description,
									type: t.type,
									pic: t.pic,
									does: t.do,
									addedDate: t.addedDate,
								})
							)
						) : (
							<span style={{ color: '#888', fontSize: '1.2rem' }}>{ja ? '現在商品はありません' : '目前暫無品項'}</span>
						)}
					</div>
				</div>

				<div className='foot'>
					<div
						className='foot_logo'
						onClick={scrollToTop}
					>
						<img
							src='/logo.svg'
							alt='簡實新村|新店村|Simplicity & Honesty Xindian Village Mantou Menu'
							title='簡實新村|新店村|Simplicity & Honesty Xindian Village Mantou Menu'
						/>
					</div>
					<div>
						<div>簡實新村|新店村|Simplicity & Honesty Xindian Village</div>
						<div>{ja ? '営業時間：' : '營業時間：'}Business Hours:</div>
						<div>{ja ? '月〜水・金：12:00-19:00' : '週一~週三，週五：12:00-19:00'}</div>
						<div>Mon-Wed, Fri: 12:00-19:00</div>
						<div>{ja ? '土曜：11:30-18:00' : '週六（假日）：11:30-18:00'}</div>
						<div>Saturday: 11:30-18:00</div>
						<div className='m point'>{ja ? 'ご予約は午後にお電話ください（2〜3日前まで）' : '預約請於下午來電 (須提前 2 ~ 3 日)'}</div>
						<div className='m point'>{ja ? '定休日：毎週木・日曜日（特別休業日は事前にお知らせします）' : '固定店休日：每週 四、日 (如遇特別店休日將提前公告之)'}</div>
						<div className='sr-only'><a tabIndex={-1} href={ja ? '/ja/about' : '/about'}>{ja ? '簡實新村について・よくある質問' : '關於簡實新村・常見問題'}</a>｜<a tabIndex={-1} href={ja ? '/ja/visit' : '/visit'}>{ja ? 'アクセス' : '前往資訊'}</a></div>
					</div>
					<div>
						<div>{ja ? '住所：' : '地址：'}Address:</div>
						<div
							alt='簡實新村|新店村|地址'
							title='簡實新村|新店村|地址'
							className='point'
							onClick={(e) => {
								e.preventDefault();
								window.location.href = 'https://srt.tw/GkXnzU';
								// window.open('https://tinyurl.com/22ap3wxv', '_blank');
							}}
						>
							{ja ? '23142 新北市新店区大豊路61号' : '23142 新北市新店區大豐路61號'}
						</div>
						<div
							alt='Simplicity & Honesty Xindian Village Address'
							title='Simplicity & Honesty Xindian Village Address'
							className='point'
							onClick={(e) => {
								e.preventDefault();
								window.location.href = 'https://srt.tw/GkXnzU';
								// window.open('https://tinyurl.com/22ap3wxv', '_blank');
							}}
						>
							No 61, Dafeng Rd, Xindian Dist, New Taipei City
						</div>
					</div>
					<div>
						<div>{ja ? 'ご注文電話：' : '訂購專線：'}TEL:</div>
						<div
							alt='簡實新村|新店村|訂購專線|TEL'
							title='簡實新村|新店村|訂購專線|TEL'
							className='point'
							onClick={(e) => {
								e.preventDefault();
								window.location.href = 'tel:0963593096';
							}}
						>
							0963-593-096
						</div>
						<div
							alt='簡實新村|新店村|訂購專線|TEL'
							title='簡實新村|新店村|訂購專線|TEL'
							className='point'
							onClick={(e) => {
								e.preventDefault();
								window.location.href = 'tel:0229189345';
							}}
						>
							(02) 2918-9345
						</div>
						<div
							alt='簡實新村|新店村|訂購專線|TEL'
							title='簡實新村|新店村|訂購專線|TEL'
							className='point'
							onClick={(e) => {
								e.preventDefault();
								window.location.href = 'tel:0229189148';
							}}
						>
							(02) 2918-9148
						</div>
					</div>
				</div>
				<button
					ref={scrollBtnRef}
					type='button'
					onClick={scrollToTop}
					className='scroll-top'
					title={ja ? 'ページ上部へ TOP' : '回上方 TOP'}
					aria-label={ja ? 'ページ上部へ' : '回上方'}
				>
					<span
						role='img'
						aria-label='Hand'
					>
						☝️
					</span>
				</button>
				{CartBar()}
				{OrderPanel()}
			</div>
		);
	};

	const Preloader = ({ progress = 0 }) => {
		return (
			<div
				className='preloader'
				style={{
					display: 'flex',
					justifyContent: 'center',
					alignItems: 'center',
					gap: '.5rem',
				}}
			>
				<div
					className='progress-bar'
					style={{
						display: 'flex',
						flexDirection: 'column',
						width: '100%',
						alignItems: 'right',
					}}
				>
					<div
						className='progress'
						style={{
							background: 'var(--first-color)',
							color: 'var(--sec-color)',
							width: progress ? `${progress}%` : '0%',
							height: '3px',
							textAlign: 'right',
							fontSize: 'var(--smaller-font-size)',
							transition: 'all 0.3s',
						}}
					>
						{Math.round(progress)}%
					</div>
				</div>
				<div
					ref={loadingRef}
					className='loading'
				>
					<img
						className='logo'
						src='/logo.svg'
						alt=''
					/>
					<span>{ja ? '読み込み中 Loading' : '載入中 Loading'}</span>
				</div>
			</div>
		);
	};

	useEffect(() => {
		// 1. 檢查 sessionStorage - 是否在同一個瀏覽階段已經載入過
		let hasLoadedInSession = false;
		try { hasLoadedInSession = sessionStorage.getItem('simplicity_loaded'); } catch { /* session storage is optional */ }

		if (hasLoadedInSession) {
			// 同一瀏覽階段，直接跳過 loading，不顯示任何畫面
			setLoading(0);
			setTimeout(() => updateTopHeight(), 0);
			return;
		}

		// 2. 提取所有產品圖片 URL
		const imageUrls = data.map((item) => item.pic.replace(/^\.\//, '/'));
		const totalImages = imageUrls.length;
		let loadedCount = 0;
		let timeoutId;

		// 3. 預載入所有圖片
		const preloadImages = () => {
			imageUrls.forEach((url) => {
				const img = new Image();

				img.onload = () => {
					loadedCount++;
					const progress = (loadedCount / totalImages) * 100;
					setLoading(progress);

					if (loadedCount === totalImages) {
						// 所有圖片載入完成（此時進度已為 100%）
						clearTimeout(timeoutId);
						setTimeout(() => {
							setLoading(0); // 隱藏 Preloader，顯示主內容
							try { sessionStorage.setItem('simplicity_loaded', 'true'); } catch { /* session storage is optional */ }
						}, 300); // 延遲 300ms 讓用戶看到 100% 完成
					}
				};

				img.onerror = () => {
					// 載入失敗也計入進度（避免卡住）
					loadedCount++;
					const progress = (loadedCount / totalImages) * 100;
					setLoading(progress);

					if (loadedCount === totalImages) {
						clearTimeout(timeoutId);
						setTimeout(() => {
							setLoading(0);
							try { sessionStorage.setItem('simplicity_loaded', 'true'); } catch { /* session storage is optional */ }
						}, 300);
					}
				};

				img.src = url;
			});
		};

		// 4. Timeout 保護機制（最多10秒）
		timeoutId = setTimeout(() => {
			if (loadedCount < totalImages) {
				console.warn(`載入超時：已載入 ${loadedCount}/${totalImages} 張圖片`);
				setLoading(0);
				try { sessionStorage.setItem('simplicity_loaded', 'true'); } catch { /* session storage is optional */ }
			}
		}, 10000);

		// 開始預載入
		preloadImages();
		setLoading(1); // 設定初始進度 1% 以顯示 Preloader
		setTimeout(() => updateTopHeight(), 0);

		// Cleanup
		return () => {
			clearTimeout(timeoutId);
		};
	}, [data]);

	return <>{loading > 0 ? Preloader({ progress: loading }) : Main()}</>;
}
