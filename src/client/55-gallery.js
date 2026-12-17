/*
 * 55-gallery.js — DreamSkin.cc 皮肤市场区块（面板内嵌组件）。
 * 职责：createGallerySection(d)（d = { react, t, onImported }）返回 GallerySection：
 *   列表（分页/排序/搜索）+ 缩略图网格 + 点击一键导入（经 Host 代理下载落盘后
 *   回调 onImported(manifest) 由面板刷新导入表并选中）。
 * 不引用：engine/form（导入结果经回调上抛）、ZIP 解析（Host 侧完成）、全局 DOM。
 */
function createGallerySection(d) {
	const react = d.react;
	const el = react.createElement;
	const PAGE = 24;
	/** "default" = 不传 sort（站方默认推荐；上游显式 recommended 会 400）。 */
	const SORTS = ["default", "recent", "popular", "featured"];

	function GallerySection({ onImported }) {
	const [items, setItems] = react.useState([]);
	const [total, setTotal] = react.useState(0);
	const [loading, setLoading] = react.useState(false);
	const [importing, setImporting] = react.useState(null);
	const [error, setError] = react.useState(null);
	const [sort, setSort] = react.useState("default");
	const [query, setQuery] = react.useState("");
	const [draft, setDraft] = react.useState("");
	const [open, setOpen] = react.useState(false);

	/** 拉取一页（reset=true 从头；false 追加）。请求序号（ref 持有）防乱序回写。 */
	const seqRef = react.useRef(0);
	const load = async (reset) => {
		const offset = reset ? 0 : items.length;
		const my = ++seqRef.current;
		setLoading(true);
		setError(null);
		try {
			const body = await apiJson(`api/dsh-dream-skin-gallery/gallery?offset=${offset}&limit=${PAGE}${sort === "default" ? "" : `&sort=${encodeURIComponent(sort)}`}&q=${encodeURIComponent(query)}`);
			if (my !== seqRef.current) return;
			const fresh = Array.isArray(body.items) ? body.items : [];
			setItems(reset ? fresh : [...items, ...fresh]);
			setTotal(Number(body.total) || 0);
		} catch (e) {
			if (my === seqRef.current) setError(String(e?.message ?? e));
		} finally {
			if (my === seqRef.current) setLoading(false);
		}
	};
	react.useEffect(() => {
		if (open) void load(true);
	}, [open, sort, query]);

	const importOne = async (item) => {
		if (importing !== null) return;
		setImporting(item.id);
		setError(null);
		try {
			const manifest = await apiJson("api/dsh-dream-skin-gallery/gallery-import", { method: "POST", body: JSON.stringify({ id: item.id }) });
			onImported(manifest);
		} catch (e) {
			setError(`${item.name}: ${String(e?.message ?? e)}`);
		} finally {
			setImporting(null);
		}
	};

	const head = el(
		"button",
		{ type: "button", className: "dsb_galleryToggle", onClick: () => setOpen(!open) },
		el("span", { className: "dsb_sectionTitle" }, d.t("panel.gallery")),
		el("span", { className: "dsb_galleryChevron" }, open ? "▴" : "▾"),
	);
	if (!open) return el("div", { className: "dsb_gallery" }, head, el("div", { className: "dsb_cardHint" }, d.t("panel.gallery.hint")));

	const controls = el(
		"div",
		{ className: "dsb_galleryControls" },
		el(
			"select",
			{ className: "dsb_themeSelect dsb_gallerySort", value: sort, onChange: (e) => setSort(e.target.value) },
			SORTS.map((s) => el("option", { key: s, value: s }, d.t(`panel.gallery.sort.${s}`))),
		),
		el(
			"form",
			{
				className: "dsb_gallerySearch",
				onSubmit: (e) => {
					e.preventDefault();
					setQuery(draft.trim());
				},
			},
			el("input", { type: "search", placeholder: d.t("panel.gallery.search"), value: draft, onChange: (e) => setDraft(e.target.value) }),
			el("button", { type: "submit", className: "dsb_importButton" }, d.t("panel.gallery.search")),
		),
	);
	const cards = items.map((item) =>
		el(
			"button",
			{
				key: item.id,
				type: "button",
				className: importing === item.id ? "dsb_gCard dsb_busy" : "dsb_gCard",
				disabled: importing !== null,
				title: `${item.name} · ${item.author ?? ""} · ${item.license ?? ""}`,
				onClick: () => void importOne(item),
			},
			el("img", { className: "dsb_gThumb", src: item.thumb, alt: "", loading: "lazy" }),
			el("div", { className: "dsb_cardName" }, item.name),
			el(
				"div",
				{ className: "dsb_cardHint dsb_gMeta" },
				`${item.author ?? "?"} · ${item.license ?? ""}${item.downloads ? ` · ${item.downloads}${d.t("panel.gallery.downloads")}` : ""}`,
			),
			importing === item.id ? el("div", { className: "dsb_gBusy" }, d.t("panel.gallery.importing")) : null,
		),
	);
	return el(
		"div",
		{ className: "dsb_gallery" },
		head,
		el("div", { className: "dsb_cardHint" }, d.t("panel.gallery.hint")),
		controls,
		error !== null ? el("div", { className: "dsb_importError" }, `${d.t("panel.gallery.fail")}: ${error}`) : null,
		el("div", { className: "dsb_panelGrid dsb_galleryGrid" }, cards),
		loading ? el("div", { className: "dsb_cardHint" }, d.t("panel.import.busy")) : null,
		!loading && cards.length === 0 && error === null ? el("div", { className: "dsb_cardHint" }, d.t("panel.gallery.empty")) : null,
		!loading && items.length < total
			? el(
					"button",
					{ type: "button", className: "dsb_importButton", onClick: () => void load(false) },
					d.t("panel.gallery.more"),
				)
			: null,
	);
	}

	return { GallerySection };
}
