/*
 * 55-gallery.js — DreamSkin.cc 皮肤市场区块（面板内嵌组件）。
 * 职责：createGallerySection(d)（d = { react, t, onImported }）返回 GallerySection：
 *   列表（分页/排序/搜索）+ 缩略图网格 + 点击一键导入（经 Host 代理下载落盘后
 *   回调 onImported(manifest) 由面板刷新导入表并选中）。
 *   滚动交互（2026-12-18）：展开 / 改筛选后把区块滚到面板视口顶部；滚到列表尾部
 *   自动取下一页（按钮兜底）；首屏失败给「重试」；吸顶栏里显示「已显示 / 共」。
 * 不引用：engine/form（导入结果经回调上抛）、ZIP 解析（Host 侧完成）、全局 DOM
 *   （滚动容器与 IntersectionObserver 都在 effect 里现取，取不到就退化为无此行为）。
 */
function createGallerySection(d) {
	const react = d.react;
	const el = react.createElement;
	const PAGE = 24;
	/** "default" = 不传 sort（站方默认推荐；上游显式 recommended 会 400）。 */
	const SORTS = ["default", "recent", "popular", "featured"];
	/** 哨兵提前量：距面板视口底部还有这么远就开始取下一页。 */
	const SENTINEL_MARGIN = "0px 0px 320px";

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
		/** 图库区根节点：展开 / 改筛选后把它滚到面板视口顶部。 */
		const rootRef = react.useRef(null);
		/** 列表尾部哨兵：滚到附近即取下一页。 */
		const sentinelRef = react.useRef(null);
		/** 请求进行中的同步镜像——IntersectionObserver 的回调闭包读不到最新的 state。 */
		const busyRef = react.useRef(false);
		/** 本次首屏加载落地后是否需要把区块滚到位（由展开 / 改筛选的 effect 置位）。 */
		const revealRef = react.useRef(false);

		const reveal = () => rootRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
		/** 等本次渲染提交、布局里有新卡片之后再滚：setState 之后 DOM 还没更新，此刻
		 *  scrollIntoView 只能滚到「旧布局」允许的位置——图库区还很短，滚不到位。 */
		const revealSoon = () => {
			if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => requestAnimationFrame(reveal));
			else setTimeout(reveal, 0);
		};

		const load = async (reset) => {
			const offset = reset ? 0 : items.length;
			const my = ++seqRef.current;
			setLoading(true);
			busyRef.current = true;
			setError(null);
			try {
				const body = await apiJson(`api/dsh-dream-skin-gallery/gallery?offset=${offset}&limit=${PAGE}${sort === "default" ? "" : `&sort=${encodeURIComponent(sort)}`}&q=${encodeURIComponent(query)}`);
				if (my !== seqRef.current) return;
				const fresh = Array.isArray(body.items) ? body.items : [];
				setItems(reset ? fresh : [...items, ...fresh]);
				setTotal(Number(body.total) || 0);
			} catch (e) {
				if (my === seqRef.current) setError(String(e?.message ?? e));
				// 失败语义：首屏（展开 / 改筛选 / 搜索）失败 → 清空，进入「错误 + 重试」态——
				// 旧结果是另一个筛选条件下的，留着会误导；追加下一页失败 → 保留已加载的，
				// 「加载更多」按钮本身就是重试。
				if (my === seqRef.current && reset) {
					setItems([]);
					setTotal(0);
				}
			} finally {
				if (my === seqRef.current) {
					busyRef.current = false;
					setLoading(false);
					// 加载落地后再滚：加载前列表还短，滚不到顶；失败也滚，让错误和
					// 「重试」进入视野。
					if (reset && revealRef.current) {
						revealRef.current = false;
						revealSoon();
					}
				}
			}
		};
		react.useEffect(() => {
			if (!open) return;
			revealRef.current = true;
			void load(true);
		}, [open, sort, query]);

		/** 滚到列表尾部自动取下一页。没有 IntersectionObserver（或拿不到哨兵 / 滚动容器）
		 * 时直接不装，剩下「加载更多」按钮兜底。出错后不自动重试——留给用户点。 */
		react.useEffect(() => {
			const sentinel = sentinelRef.current;
			if (!open || !sentinel || typeof IntersectionObserver !== "function") return;
			const observer = new IntersectionObserver(
				(entries) => {
					if (!entries.some((entry) => entry.isIntersecting)) return;
					if (busyRef.current || error !== null) return;
					void load(false);
				},
				{ root: sentinel.closest(".dsb_panel") || null, rootMargin: SENTINEL_MARGIN },
			);
			observer.observe(sentinel);
			return () => observer.disconnect();
		}, [open, items.length, total, loading, error]);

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
		if (!open) {
			return el("div", { className: "dsb_gallery", ref: rootRef }, head, el("div", { className: "dsb_cardHint" }, d.t("panel.gallery.hint")));
		}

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
			items.length > 0 && total > 0
				? el(
						"span",
						{ className: "dsb_cardHint dsb_galleryCount" },
						d.t("panel.gallery.progress").replace("{shown}", String(items.length)).replace("{total}", String(total)),
					)
				: null,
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
		/** 首屏就失败：一张卡片都没有，除了错误文案还必须有重试入口（上游偶发失败，
		 *  此前只能靠改排序触发重新加载）。 */
		const failedFirst = error !== null && items.length === 0;
		const hasMore = !loading && items.length > 0 && items.length < total;
		return el(
			"div",
			{ className: "dsb_gallery", ref: rootRef },
			head,
			el("div", { className: "dsb_cardHint" }, d.t("panel.gallery.hint")),
			controls,
			error !== null ? el("div", { className: "dsb_importError" }, `${d.t("panel.gallery.fail")}: ${error}`) : null,
			failedFirst
				? el(
						"div",
						{ className: "dsb_galleryMore" },
						el("button", { type: "button", className: "dsb_importButton", onClick: () => void load(true) }, d.t("panel.gallery.retry")),
					)
				: null,
			el("div", { className: "dsb_panelGrid dsb_galleryGrid" }, cards),
			el(
				"div",
				{ className: "dsb_galleryMore" },
				loading ? el("div", { className: "dsb_cardHint" }, d.t("panel.gallery.loading")) : null,
				!loading && cards.length === 0 && error === null ? el("div", { className: "dsb_cardHint" }, d.t("panel.gallery.empty")) : null,
				hasMore ? el("button", { type: "button", className: "dsb_importButton", onClick: () => void load(false) }, d.t("panel.gallery.more")) : null,
				hasMore ? el("div", { className: "dsb_gallerySentinel", ref: sentinelRef, "aria-hidden": "true" }) : null,
			),
		);
	}

	return { GallerySection };
}
